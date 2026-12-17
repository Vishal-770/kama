from datetime import UTC, datetime, timedelta
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import IdempotencyKey, PaymentMandate, Transfer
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
from app.views.mandates import MandateCreate, MandateExecute, MandateInfo


def _advance_next_run(current: datetime, frequency: str) -> datetime:
    if frequency == "daily":
        return current + timedelta(days=1)
    if frequency == "weekly":
        return current + timedelta(weeks=1)
    if frequency == "monthly":
        return current + timedelta(days=30)
    return current


async def create_mandate(
    db: AsyncSession, actor: str, body: MandateCreate
) -> PaymentMandate:
    payment = Payment(
        from_account_id=body.from_account_id,
        to_account_id=body.to_account_id,
        amount=body.amount,
        description=body.payee_label,
    )
    await validate_transfer(db, actor, payment)
    now = datetime.now(UTC)
    mandate = PaymentMandate(
        owner=actor,
        from_account_id=body.from_account_id,
        to_account_id=body.to_account_id,
        payee_label=body.payee_label,
        amount=body.amount,
        currency="INR",
        frequency=body.frequency,
        status="active",
        next_run_at=body.start_at or now,
        created_at=now,
        updated_at=now,
    )
    db.add(mandate)
    await db.flush()
    audit(db, actor, "mandate_create", mandate.id)
    await db.commit()
    await db.refresh(mandate)
    return mandate


async def list_mandates(
    db: AsyncSession, actor: str, *, status: str | None = None
) -> list[PaymentMandate]:
    stmt = select(PaymentMandate).where(PaymentMandate.owner == actor)
    if status:
        stmt = stmt.where(PaymentMandate.status == status)
    return list(await db.scalars(stmt.order_by(PaymentMandate.id.desc())))


async def transition_mandate(
    db: AsyncSession, actor: str, mandate_id: int, target_status: str
) -> PaymentMandate:
    mandate = await db.scalar(
        select(PaymentMandate)
        .where(PaymentMandate.id == mandate_id, PaymentMandate.owner == actor)
        .with_for_update()
    )
    if not mandate:
        raise Rejected(404, "Mandate not found")
    if mandate.status in {"revoked", "completed"}:
        raise Rejected(409, f"Mandate is {mandate.status}")
    if target_status == "paused" and mandate.status != "active":
        raise Rejected(409, "Only active mandates can be paused")
    if target_status == "active" and mandate.status != "paused":
        raise Rejected(409, "Only paused mandates can be resumed")

    mandate.status = target_status
    mandate.updated_at = datetime.now(UTC)
    audit(db, actor, f"mandate_{target_status}", mandate.id)
    await db.commit()
    await db.refresh(mandate)
    return mandate


async def execute_mandate(
    db: AsyncSession, actor: str, mandate_id: int, key: str, body: MandateExecute
):
    fingerprint = sha256(f"{mandate_id}:{body.model_dump_json()}".encode()).hexdigest()
    operation = "mandate_execute"
    identity = (actor, operation, key)
    await db.execute(
        insert(IdempotencyKey)
        .values(actor=actor, operation=operation, key=key, fingerprint=fingerprint)
        .on_conflict_do_nothing()
    )
    receipt = await db.get(IdempotencyKey, identity)
    if receipt.fingerprint != fingerprint:
        audit(db, actor, operation, mandate_id, "key_conflict")
        await db.commit()
        raise Rejected(409, "Idempotency key already used with different inputs")
    if receipt.response is not None:
        if "error" in receipt.response:
            raise Rejected(receipt.response["status"], receipt.response["error"])
        return receipt.response

    try:
        async with db.begin_nested():
            now = datetime.now(UTC)
            mandate = await db.scalar(
                select(PaymentMandate)
                .where(PaymentMandate.id == mandate_id, PaymentMandate.owner == actor)
                .with_for_update()
            )
            if not mandate:
                raise Rejected(404, "Mandate not found")
            if mandate.status != "active":
                raise Rejected(409, "Mandate is not active")

            await consume_challenge(
                db,
                actor,
                body.challenge_id,
                "mandate_execute",
                payload_digest(
                    "mandate_execute",
                    mandate_id=mandate.id,
                    amount=mandate.amount,
                    currency=mandate.currency,
                ),
            )

            payment = Payment(
                from_account_id=mandate.from_account_id,
                to_account_id=mandate.to_account_id,
                amount=mandate.amount,
                description=f"AutoPay: {mandate.payee_label}",
            )
            source, target = await validate_transfer(db, actor, payment, lock=True)
            active(source)
            active(target)
            transfer = Transfer(
                **payment.model_dump(exclude={"challenge_id"}),
                currency="INR",
                created_at=now,
            )
            db.add(transfer)
            await db.flush()
            await record(db, source, -payment.amount, "transfer", transfer)
            await record(db, target, payment.amount, "transfer", transfer)

            mandate.execution_count += 1
            mandate.last_run_at = now
            mandate.updated_at = now
            if mandate.frequency == "one_time":
                mandate.status = "completed"
            else:
                mandate.next_run_at = _advance_next_run(now, mandate.frequency)
            result = MandateInfo.model_validate(mandate)
    except Rejected as error:
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, mandate_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, mandate_id)
    await db.commit()
    return result
