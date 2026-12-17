import secrets
from datetime import UTC, datetime
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ExternalTransfer, IdempotencyKey
from app.services.banking import Rejected, active, audit, owned, record
from app.services.security_challenges import consume_challenge, payload_digest
from app.views.external_transfers import (
    ExternalTransferCreate,
    ExternalTransferInfo,
    IfscDetails,
)

BANK_DIRECTORY: dict[str, tuple[str, str, str]] = {
    "SBIN": ("State Bank of India", "MG Road Branch", "Bengaluru"),
    "HDFC": ("HDFC Bank", "Indiranagar Branch", "Bengaluru"),
    "ICIC": ("ICICI Bank", "Bandra Kurla Complex", "Mumbai"),
    "UTIB": ("Axis Bank", "Connaught Place", "New Delhi"),
    "KKBK": ("Kotak Mahindra Bank", "Nariman Point", "Mumbai"),
    "IDIB": ("Indian Bank", "Anna Salai", "Chennai"),
    "CNRB": ("Canara Bank", "Jayanagar", "Bengaluru"),
    "FDRL": ("Federal Bank", "Marine Drive", "Kochi"),
    "BARB": ("Bank of Baroda", "Alkapuri", "Vadodara"),
    "PUNB": ("Punjab National Bank", "Sector 17", "Chandigarh"),
}

IMPS_MAX = 50_000_000  # ₹5,00,000 in paise
RTGS_MIN = 20_000_000  # ₹2,00,000 in paise


def lookup_ifsc(code: str) -> IfscDetails:
    normalized = code.strip().upper()
    if len(normalized) != 11 or normalized[4] != "0":
        raise Rejected(422, "Invalid IFSC format")
    bank_code = normalized[:4]
    if bank_code not in BANK_DIRECTORY:
        raise Rejected(404, "IFSC bank code not found")
    bank_name, branch, city = BANK_DIRECTORY[bank_code]
    return IfscDetails(
        ifsc=normalized,
        bank_code=bank_code,
        bank_name=bank_name,
        branch=branch,
        city=city,
    )


async def create_external_transfer(
    db: AsyncSession, actor: str, key: str, body: ExternalTransferCreate
):
    fingerprint = sha256(body.model_dump_json().encode()).hexdigest()
    operation = "external_transfer"
    identity = (actor, operation, key)
    await db.execute(
        insert(IdempotencyKey)
        .values(actor=actor, operation=operation, key=key, fingerprint=fingerprint)
        .on_conflict_do_nothing()
    )
    receipt = await db.get(IdempotencyKey, identity)
    if receipt.fingerprint != fingerprint:
        audit(db, actor, operation, body.from_account_id, "key_conflict")
        await db.commit()
        raise Rejected(409, "Idempotency key already used with different inputs")
    if receipt.response is not None:
        if "error" in receipt.response:
            raise Rejected(receipt.response["status"], receipt.response["error"])
        return receipt.response

    try:
        async with db.begin_nested():
            ifsc_info = lookup_ifsc(body.ifsc)
            if body.rail == "IMPS" and body.amount > IMPS_MAX:
                raise Rejected(422, "IMPS limit exceeded")
            if body.rail == "RTGS" and body.amount < RTGS_MIN:
                raise Rejected(422, "RTGS requires minimum ₹2,00,000")

            await consume_challenge(
                db,
                actor,
                body.challenge_id,
                "external_transfer",
                payload_digest(
                    "external_transfer",
                    from_account_id=body.from_account_id,
                    ifsc=ifsc_info.ifsc,
                    amount=body.amount,
                    currency="INR",
                ),
            )

            account = await owned(db, actor, body.from_account_id, lock=True)
            active(account)
            if body.amount > account.balance:
                raise Rejected(409, "Insufficient balance")

            entry = await record(db, account, -body.amount, "withdrawal")
            entry.description = (
                body.description
                or f"{body.rail} to {body.beneficiary_name} ({ifsc_info.ifsc})"
            )
            utr = f"KAMA{body.rail[:1]}{secrets.token_hex(6).upper()}"
            ext = ExternalTransfer(
                owner=actor,
                from_account_id=account.id,
                entry_id=entry.id,
                beneficiary_name=body.beneficiary_name,
                account_number_last4=body.account_number[-4:],
                ifsc=ifsc_info.ifsc,
                bank_name=ifsc_info.bank_name,
                rail=body.rail,
                amount=body.amount,
                currency="INR",
                utr=utr,
                description=body.description,
                status="settled",
                created_at=datetime.now(UTC),
            )
            db.add(ext)
            await db.flush()
            result = ExternalTransferInfo.model_validate(ext)
    except Rejected as error:
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, body.from_account_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, body.from_account_id)
    await db.commit()
    return result


async def list_external_transfers(
    db: AsyncSession, actor: str
) -> list[ExternalTransfer]:
    return list(
        await db.scalars(
            select(ExternalTransfer)
            .where(ExternalTransfer.owner == actor)
            .order_by(ExternalTransfer.id.desc())
        )
    )
