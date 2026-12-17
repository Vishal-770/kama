import secrets
from datetime import UTC, datetime
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import BillPayment, IdempotencyKey
from app.services.banking import Rejected, active, audit, owned, record
from app.services.security_challenges import consume_challenge, payload_digest
from app.views.bill_payments import BillPayCreate, BillPaymentInfo, BillerInfo

BILLERS: dict[str, BillerInfo] = {
    "bescom": BillerInfo(
        biller_id="bescom",
        name="BESCOM Electricity",
        category="electricity",
        sample_consumer_id="1234567890",
        min_amount=10000,
        max_amount=5_000_000,
    ),
    "jio-prepaid": BillerInfo(
        biller_id="jio-prepaid",
        name="Jio Prepaid Recharge",
        category="mobile",
        sample_consumer_id="9876543210",
        min_amount=1900,
        max_amount=500_000,
    ),
    "airtel-fiber": BillerInfo(
        biller_id="airtel-fiber",
        name="Airtel Xstream Fiber",
        category="broadband",
        sample_consumer_id="08012345678",
        min_amount=49900,
        max_amount=1_000_000,
    ),
    "tata-play": BillerInfo(
        biller_id="tata-play",
        name="Tata Play DTH",
        category="dth",
        sample_consumer_id="1029384756",
        min_amount=10000,
        max_amount=500_000,
    ),
    "igl-gas": BillerInfo(
        biller_id="igl-gas",
        name="Indraprastha Gas",
        category="gas",
        sample_consumer_id="IGL90817263",
        min_amount=10000,
        max_amount=2_000_000,
    ),
    "bwssb-water": BillerInfo(
        biller_id="bwssb-water",
        name="BWSSB Water Board",
        category="water",
        sample_consumer_id="BW77889900",
        min_amount=10000,
        max_amount=1_000_000,
    ),
}


def list_billers(category: str | None = None) -> list[BillerInfo]:
    items = list(BILLERS.values())
    if category:
        items = [b for b in items if b.category == category]
    return items


async def pay_bill(
    db: AsyncSession, actor: str, key: str, body: BillPayCreate
):
    fingerprint = sha256(body.model_dump_json().encode()).hexdigest()
    operation = "bill_pay"
    identity = (actor, operation, key)
    await db.execute(
        insert(IdempotencyKey)
        .values(actor=actor, operation=operation, key=key, fingerprint=fingerprint)
        .on_conflict_do_nothing()
    )
    receipt = await db.get(IdempotencyKey, identity)
    if receipt.fingerprint != fingerprint:
        audit(db, actor, operation, body.account_id, "key_conflict")
        await db.commit()
        raise Rejected(409, "Idempotency key already used with different inputs")
    if receipt.response is not None:
        if "error" in receipt.response:
            raise Rejected(receipt.response["status"], receipt.response["error"])
        return receipt.response

    try:
        async with db.begin_nested():
            biller = BILLERS.get(body.biller_id)
            if not biller:
                raise Rejected(404, "Biller not found")
            if body.amount < biller.min_amount or body.amount > biller.max_amount:
                raise Rejected(422, "Amount outside biller allowed range")

            await consume_challenge(
                db,
                actor,
                body.challenge_id,
                "bill_pay",
                payload_digest(
                    "bill_pay",
                    from_account_id=body.account_id,
                    biller_id=body.biller_id,
                    amount=body.amount,
                    currency="INR",
                ),
            )

            account = await owned(db, actor, body.account_id, lock=True)
            active(account)
            if body.amount > account.balance:
                raise Rejected(409, "Insufficient balance")

            entry = await record(db, account, -body.amount, "withdrawal")
            entry.description = f"Bill: {biller.name} ({body.consumer_number})"
            ref = f"BBPS{secrets.token_hex(6).upper()}"
            bill = BillPayment(
                owner=actor,
                account_id=account.id,
                entry_id=entry.id,
                biller_id=biller.biller_id,
                biller_name=biller.name,
                category=biller.category,
                consumer_number=body.consumer_number,
                amount=body.amount,
                currency="INR",
                reference_number=ref,
                status="completed",
                created_at=datetime.now(UTC),
            )
            db.add(bill)
            await db.flush()
            result = BillPaymentInfo.model_validate(bill)
    except Rejected as error:
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, body.account_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, body.account_id)
    await db.commit()
    return result


async def list_bill_payments(db: AsyncSession, actor: str) -> list[BillPayment]:
    return list(
        await db.scalars(
            select(BillPayment)
            .where(BillPayment.owner == actor)
            .order_by(BillPayment.id.desc())
        )
    )
