from datetime import UTC, datetime
from decimal import Decimal
from hashlib import sha256
from urllib.parse import parse_qs, urlencode, urlparse

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Account, IdempotencyKey, Transfer, UpiHandle, User
from app.services.banking import (
    Rejected,
    active,
    audit,
    owned,
    record,
    validate_transfer,
)
from app.services.security_challenges import consume_challenge, payload_digest
from app.views.banking import Payment, TransferInfo
from app.views.upi import (
    UpiHandleCreate,
    UpiPay,
    UpiQrCreate,
    UpiQrParsed,
    UpiQrPayload,
    UpiResolution,
)


async def register_handle(
    db: AsyncSession, actor: str, body: UpiHandleCreate
) -> UpiHandle:
    account = await owned(db, actor, body.account_id)
    active(account)

    existing_count = len(
        list(
            await db.scalars(
                select(UpiHandle).where(
                    UpiHandle.owner == actor, UpiHandle.status == "active"
                )
            )
        )
    )
    make_primary = body.is_primary or existing_count == 0
    if make_primary:
        await db.execute(
            update(UpiHandle)
            .where(UpiHandle.owner == actor, UpiHandle.is_primary.is_(True))
            .values(is_primary=False)
        )

    handle = UpiHandle(
        owner=actor,
        account_id=account.id,
        vpa=body.vpa,
        is_primary=make_primary,
        status="active",
        created_at=datetime.now(UTC),
    )
    db.add(handle)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise Rejected(409, "UPI handle already registered") from exc
    audit(db, actor, "upi_handle_create", handle.id)
    await db.commit()
    await db.refresh(handle)
    return handle


async def list_handles(db: AsyncSession, actor: str) -> list[UpiHandle]:
    return list(
        await db.scalars(
            select(UpiHandle)
            .where(UpiHandle.owner == actor, UpiHandle.status == "active")
            .order_by(UpiHandle.is_primary.desc(), UpiHandle.id.desc())
        )
    )


async def set_primary_handle(
    db: AsyncSession, actor: str, handle_id: int
) -> UpiHandle:
    handle = await db.scalar(
        select(UpiHandle).where(
            UpiHandle.id == handle_id,
            UpiHandle.owner == actor,
            UpiHandle.status == "active",
        )
    )
    if not handle:
        raise Rejected(404, "UPI handle not found")
    await db.execute(
        update(UpiHandle)
        .where(UpiHandle.owner == actor, UpiHandle.is_primary.is_(True))
        .values(is_primary=False)
    )
    handle.is_primary = True
    audit(db, actor, "upi_handle_primary", handle.id)
    await db.commit()
    await db.refresh(handle)
    return handle


async def delete_handle(db: AsyncSession, actor: str, handle_id: int) -> None:
    handle = await db.scalar(
        select(UpiHandle).where(UpiHandle.id == handle_id, UpiHandle.owner == actor)
    )
    if not handle:
        raise Rejected(404, "UPI handle not found")
    await db.delete(handle)
    audit(db, actor, "upi_handle_delete", handle_id)
    await db.commit()


async def resolve_vpa(db: AsyncSession, vpa: str) -> UpiResolution:
    normalized = vpa.strip().lower()
    row = (
        await db.execute(
            select(UpiHandle, Account, User)
            .join(Account, Account.id == UpiHandle.account_id)
            .join(User, User.username == UpiHandle.owner)
            .where(
                UpiHandle.vpa == normalized,
                UpiHandle.status == "active",
                Account.status == "active",
                Account.currency == "INR",
            )
        )
    ).first()
    if not row:
        raise Rejected(404, "UPI ID not found")
    handle, account, user = row
    return UpiResolution(
        vpa=handle.vpa,
        account_id=account.id,
        username=user.username,
        full_name=user.full_name,
    )


async def generate_qr(
    db: AsyncSession, actor: str, body: UpiQrCreate
) -> UpiQrPayload:
    handle = await db.scalar(
        select(UpiHandle).where(
            UpiHandle.vpa == body.vpa,
            UpiHandle.owner == actor,
            UpiHandle.status == "active",
        )
    )
    if not handle:
        raise Rejected(404, "UPI handle not found")
    user = await db.get(User, actor)
    payee_name = (user.full_name if user and user.full_name else actor)

    params: dict[str, str] = {"pa": handle.vpa, "pn": payee_name, "cu": "INR"}
    if body.amount is not None:
        params["am"] = f"{Decimal(body.amount) / Decimal(100):.2f}"
    if body.note:
        params["tn"] = body.note
    if body.reference:
        params["tr"] = body.reference

    uri = f"upi://pay?{urlencode(params)}"
    return UpiQrPayload(
        uri=uri,
        vpa=handle.vpa,
        payee_name=payee_name,
        amount=body.amount,
        note=body.note,
        reference=body.reference,
    )


async def parse_qr(db: AsyncSession, uri: str) -> UpiQrParsed:
    parsed = urlparse(uri)
    if parsed.scheme.lower() != "upi" or parsed.netloc.lower() != "pay":
        raise Rejected(422, "Invalid UPI QR URI")
    qs = parse_qs(parsed.query)
    pa = qs.get("pa", [""])[0].strip().lower()
    if not pa:
        raise Rejected(422, "Missing payee VPA in QR URI")

    amount_paise: int | None = None
    if "am" in qs and qs["am"][0]:
        try:
            rupees = Decimal(qs["am"][0])
            if rupees <= 0:
                raise ValueError
            amount_paise = int((rupees * 100).to_integral_exact())
        except Exception as exc:
            raise Rejected(422, "Invalid amount in UPI QR URI") from exc

    resolved_account_id: int | None = None
    resolved_username: str | None = None
    try:
        res = await resolve_vpa(db, pa)
        resolved_account_id = res.account_id
        resolved_username = res.username
    except Rejected:
        pass

    return UpiQrParsed(
        vpa=pa,
        payee_name=qs.get("pn", [None])[0],
        amount=amount_paise,
        note=qs.get("tn", [None])[0],
        reference=qs.get("tr", [None])[0],
        resolved_account_id=resolved_account_id,
        resolved_username=resolved_username,
    )


async def pay_upi(db: AsyncSession, actor: str, key: str, body: UpiPay):
    fingerprint = sha256(body.model_dump_json().encode()).hexdigest()
    operation = "upi_pay"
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
            target_handle = await db.scalar(
                select(UpiHandle).where(
                    UpiHandle.vpa == body.vpa, UpiHandle.status == "active"
                )
            )
            if not target_handle:
                raise Rejected(404, "Recipient UPI ID not found")

            await consume_challenge(
                db,
                actor,
                body.challenge_id,
                "upi_pay",
                payload_digest(
                    "upi_pay",
                    from_account_id=body.from_account_id,
                    vpa=body.vpa,
                    amount=body.amount,
                    currency="INR",
                ),
            )

            payment = Payment(
                from_account_id=body.from_account_id,
                to_account_id=target_handle.account_id,
                amount=body.amount,
                description=body.description or f"UPI to {target_handle.vpa}",
            )
            source, target = await validate_transfer(db, actor, payment, lock=True)
            now = datetime.now(UTC)
            transfer = Transfer(
                **payment.model_dump(exclude={"challenge_id"}),
                currency="INR",
                created_at=now,
            )
            db.add(transfer)
            await db.flush()
            await record(db, source, -payment.amount, "transfer", transfer)
            await record(db, target, payment.amount, "transfer", transfer)
            result = TransferInfo.model_validate(transfer)
    except Rejected as error:
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, body.from_account_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, body.from_account_id)
    await db.commit()
    return result
