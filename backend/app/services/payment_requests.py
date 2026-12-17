from datetime import UTC, datetime, timedelta
from hashlib import sha256

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import IdempotencyKey, PaymentRequest, Transfer, User
from app.services.banking import (
    Rejected,
    active,
    audit,
    owned,
    record,
    validate_transfer,
)
from app.services.security_challenges import consume_challenge, payload_digest
from app.views.banking import Payment
from app.views.payment_requests import (
    PaymentRequestCreate,
    PaymentRequestInfo,
    PaymentRequestPay,
)


async def create_payment_request(
    db: AsyncSession, actor: str, body: PaymentRequestCreate
) -> PaymentRequest:
    payer = body.payer_username.lower()
    if payer == actor:
        raise Rejected(422, "Cannot request payment from yourself")

    account = await owned(db, actor, body.requester_account_id)
    active(account)

    payer_user = await db.get(User, payer)
    if not payer_user:
        raise Rejected(404, "Payer not found")

    now = datetime.now(UTC)
    req = PaymentRequest(
        requester_username=actor,
        requester_account_id=account.id,
        payer_username=payer,
        amount=body.amount,
        currency="INR",
        description=body.description,
        status="pending",
        expires_at=now + timedelta(hours=body.expires_in_hours),
        created_at=now,
    )
    db.add(req)
    await db.flush()
    audit(db, actor, "payment_request_create", req.id)
    await db.commit()
    await db.refresh(req)
    return req


async def list_payment_requests(
    db: AsyncSession,
    actor: str,
    *,
    role: str | None = None,
    status: str | None = None,
) -> list[PaymentRequest]:
    if role == "requester":
        condition = PaymentRequest.requester_username == actor
    elif role == "payer":
        condition = PaymentRequest.payer_username == actor
    else:
        condition = or_(
            PaymentRequest.requester_username == actor,
            PaymentRequest.payer_username == actor,
        )
    stmt = select(PaymentRequest).where(condition)
    if status:
        stmt = stmt.where(PaymentRequest.status == status)
    stmt = stmt.order_by(PaymentRequest.id.desc())
    return list(await db.scalars(stmt))


async def pay_payment_request(
    db: AsyncSession,
    actor: str,
    request_id: int,
    key: str,
    body: PaymentRequestPay,
):
    fingerprint = sha256(
        f"{request_id}:{body.model_dump_json()}".encode()
    ).hexdigest()
    operation = "payment_request_pay"
    identity = (actor, operation, key)
    await db.execute(
        insert(IdempotencyKey)
        .values(actor=actor, operation=operation, key=key, fingerprint=fingerprint)
        .on_conflict_do_nothing()
    )
    receipt = await db.get(IdempotencyKey, identity)
    if receipt.fingerprint != fingerprint:
        audit(db, actor, operation, request_id, "key_conflict")
        await db.commit()
        raise Rejected(409, "Idempotency key already used with different inputs")
    if receipt.response is not None:
        if "error" in receipt.response:
            raise Rejected(receipt.response["status"], receipt.response["error"])
        return receipt.response

    try:
        async with db.begin_nested():
            now = datetime.now(UTC)
            req = await db.scalar(
                select(PaymentRequest)
                .where(PaymentRequest.id == request_id)
                .with_for_update()
            )
            if not req or req.payer_username != actor:
                raise Rejected(404, "Payment request not found")
            if req.status != "pending":
                raise Rejected(409, "Payment request is not pending")
            if req.expires_at <= now:
                req.status = "expired"
                raise Rejected(409, "Payment request expired")

            await consume_challenge(
                db,
                actor,
                body.challenge_id,
                "payment_request_pay",
                payload_digest(
                    "payment_request_pay",
                    request_id=req.id,
                    from_account_id=body.from_account_id,
                    amount=req.amount,
                    currency=req.currency,
                ),
            )

            payment = Payment(
                from_account_id=body.from_account_id,
                to_account_id=req.requester_account_id,
                amount=req.amount,
                description=req.description or f"Payment request #{req.id}",
            )
            source, target = await validate_transfer(db, actor, payment, lock=True)
            transfer = Transfer(
                **payment.model_dump(exclude={"challenge_id"}),
                currency="INR",
                created_at=now,
            )
            db.add(transfer)
            await db.flush()
            await record(db, source, -payment.amount, "transfer", transfer)
            await record(db, target, payment.amount, "transfer", transfer)

            req.status = "paid"
            req.transfer_id = transfer.id
            req.responded_at = now
            result = PaymentRequestInfo.model_validate(req)
    except Rejected as error:
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, request_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, request_id)
    await db.commit()
    return result


async def decline_payment_request(
    db: AsyncSession, actor: str, request_id: int
) -> PaymentRequest:
    req = await db.scalar(
        select(PaymentRequest).where(PaymentRequest.id == request_id).with_for_update()
    )
    if not req or req.payer_username != actor:
        raise Rejected(404, "Payment request not found")
    if req.status != "pending":
        raise Rejected(409, "Payment request is not pending")
    req.status = "declined"
    req.responded_at = datetime.now(UTC)
    audit(db, actor, "payment_request_decline", req.id)
    await db.commit()
    await db.refresh(req)
    return req


async def cancel_payment_request(
    db: AsyncSession, actor: str, request_id: int
) -> PaymentRequest:
    req = await db.scalar(
        select(PaymentRequest).where(PaymentRequest.id == request_id).with_for_update()
    )
    if not req or req.requester_username != actor:
        raise Rejected(404, "Payment request not found")
    if req.status != "pending":
        raise Rejected(409, "Payment request is not pending")
    req.status = "cancelled"
    req.responded_at = datetime.now(UTC)
    audit(db, actor, "payment_request_cancel", req.id)
    await db.commit()
    await db.refresh(req)
    return req
