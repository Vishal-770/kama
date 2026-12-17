import json
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.security import passwords
from app.models import AuthChallenge, TransactionPin
from app.services.banking import Rejected, audit
from app.views.security_challenges import ChallengeCreate, ChallengeVerify, PinSet, PinStatus

MAX_PIN_ATTEMPTS = 5
LOCKOUT_MINUTES = 15
CHALLENGE_TTL_MINUTES = 5


def payload_digest(
    operation: str,
    *,
    from_account_id: int | None = None,
    to_account_id: int | None = None,
    request_id: int | None = None,
    card_id: int | None = None,
    mandate_id: int | None = None,
    vpa: str | None = None,
    biller_id: str | None = None,
    ifsc: str | None = None,
    amount: int,
    currency: str = "INR",
) -> str:
    canonical = json.dumps(
        {
            "operation": operation,
            "from_account_id": from_account_id,
            "to_account_id": to_account_id,
            "request_id": request_id,
            "card_id": card_id,
            "mandate_id": mandate_id,
            "vpa": vpa,
            "biller_id": biller_id,
            "ifsc": ifsc,
            "amount": amount,
            "currency": currency,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return sha256(canonical.encode()).hexdigest()


async def get_pin_status(db: AsyncSession, actor: str) -> PinStatus:
    record = await db.get(TransactionPin, actor)
    if not record:
        return PinStatus(has_pin=False)
    return PinStatus(
        has_pin=True,
        locked_until=record.locked_until,
        updated_at=record.updated_at,
    )


async def set_transaction_pin(db: AsyncSession, actor: str, body: PinSet) -> PinStatus:
    now = datetime.now(UTC)
    existing = await db.scalar(
        select(TransactionPin).where(TransactionPin.username == actor).with_for_update()
    )
    if existing:
        if existing.locked_until and existing.locked_until > now:
            raise Rejected(423, "Transaction PIN is temporarily locked")
        if not body.current_pin:
            raise Rejected(400, "Current transaction PIN is required")
        valid = await run_in_threadpool(
            passwords.verify, body.current_pin, existing.pin_hash
        )
        if not valid:
            existing.failed_attempts += 1
            if existing.failed_attempts >= MAX_PIN_ATTEMPTS:
                existing.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
            audit(db, actor, "transaction_pin_set", 0, "rejected")
            await db.commit()
            raise Rejected(403, "Invalid current transaction PIN")
        existing.pin_hash = await run_in_threadpool(passwords.hash, body.pin)
        existing.failed_attempts = 0
        existing.locked_until = None
        existing.updated_at = now
        record = existing
    else:
        pin_hash = await run_in_threadpool(passwords.hash, body.pin)
        record = TransactionPin(
            username=actor,
            pin_hash=pin_hash,
            failed_attempts=0,
            locked_until=None,
            updated_at=now,
        )
        db.add(record)
    audit(db, actor, "transaction_pin_set", 0)
    await db.commit()
    return PinStatus(
        has_pin=True,
        locked_until=record.locked_until,
        updated_at=record.updated_at,
    )


async def create_challenge(
    db: AsyncSession, actor: str, body: ChallengeCreate
) -> AuthChallenge:
    pin_record = await db.get(TransactionPin, actor)
    if not pin_record:
        raise Rejected(409, "Transaction PIN is not configured")

    if body.operation == "transfer":
        if body.from_account_id is None or body.to_account_id is None:
            raise Rejected(422, "Transfer challenge requires source and target accounts")
    elif body.operation == "payment_request_pay":
        if body.request_id is None or body.from_account_id is None:
            raise Rejected(
                422, "Payment request challenge requires request_id and from_account_id"
            )
    elif body.operation == "card_purchase":
        if body.card_id is None:
            raise Rejected(422, "Card purchase challenge requires card_id")
    elif body.operation == "upi_pay":
        if body.from_account_id is None or not body.vpa:
            raise Rejected(422, "UPI challenge requires from_account_id and vpa")
    elif body.operation == "bill_pay":
        if body.from_account_id is None or not body.biller_id:
            raise Rejected(
                422, "Bill payment challenge requires from_account_id and biller_id"
            )
    elif body.operation == "external_transfer":
        if body.from_account_id is None or not body.ifsc:
            raise Rejected(
                422, "External transfer challenge requires from_account_id and ifsc"
            )
    elif body.operation == "mandate_execute":
        if body.mandate_id is None:
            raise Rejected(422, "Mandate challenge requires mandate_id")

    now = datetime.now(UTC)
    challenge = AuthChallenge(
        username=actor,
        operation=body.operation,
        payload_hash=payload_digest(
            body.operation,
            from_account_id=body.from_account_id,
            to_account_id=body.to_account_id,
            request_id=body.request_id,
            card_id=body.card_id,
            mandate_id=body.mandate_id,
            vpa=body.vpa.lower() if body.vpa else None,
            biller_id=body.biller_id,
            ifsc=body.ifsc.upper() if body.ifsc else None,
            amount=body.amount,
            currency=body.currency,
        ),
        status="pending",
        expires_at=now + timedelta(minutes=CHALLENGE_TTL_MINUTES),
        created_at=now,
    )
    db.add(challenge)
    audit(db, actor, "challenge_create", 0)
    await db.commit()
    await db.refresh(challenge)
    return challenge


async def verify_challenge(
    db: AsyncSession, actor: str, challenge_id: UUID, body: ChallengeVerify
) -> AuthChallenge:
    now = datetime.now(UTC)
    challenge = await db.scalar(
        select(AuthChallenge)
        .where(AuthChallenge.id == challenge_id, AuthChallenge.username == actor)
        .with_for_update()
    )
    if not challenge:
        raise Rejected(404, "Challenge not found")
    if challenge.status != "pending":
        raise Rejected(409, "Challenge is no longer pending")
    if challenge.expires_at <= now:
        challenge.status = "expired"
        audit(db, actor, "challenge_verify", 0, "expired")
        await db.commit()
        raise Rejected(409, "Challenge expired")

    pin_record = await db.scalar(
        select(TransactionPin).where(TransactionPin.username == actor).with_for_update()
    )
    if not pin_record:
        raise Rejected(409, "Transaction PIN is not configured")
    if pin_record.locked_until and pin_record.locked_until > now:
        raise Rejected(423, "Transaction PIN is temporarily locked")

    valid = await run_in_threadpool(passwords.verify, body.pin, pin_record.pin_hash)
    if not valid:
        pin_record.failed_attempts += 1
        if pin_record.failed_attempts >= MAX_PIN_ATTEMPTS:
            pin_record.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
        challenge.status = "failed"
        audit(db, actor, "challenge_verify", 0, "rejected")
        await db.commit()
        raise Rejected(403, "Invalid transaction PIN")

    pin_record.failed_attempts = 0
    pin_record.locked_until = None
    challenge.status = "verified"
    challenge.verified_at = now
    audit(db, actor, "challenge_verify", 0)
    await db.commit()
    await db.refresh(challenge)
    return challenge


async def consume_challenge(
    db: AsyncSession,
    actor: str,
    challenge_id: UUID | None,
    operation: str,
    expected_hash: str,
) -> None:
    pin_record = await db.get(TransactionPin, actor)
    if challenge_id is None:
        if pin_record is not None:
            raise Rejected(403, "Transaction PIN challenge verification required")
        return

    now = datetime.now(UTC)
    challenge = await db.scalar(
        select(AuthChallenge)
        .where(AuthChallenge.id == challenge_id, AuthChallenge.username == actor)
        .with_for_update()
    )
    if not challenge:
        raise Rejected(403, "Challenge not found")
    if challenge.operation != operation or challenge.payload_hash != expected_hash:
        raise Rejected(403, "Challenge does not match operation parameters")
    if challenge.status == "consumed" or challenge.consumed_at is not None:
        raise Rejected(409, "Challenge already consumed")
    if challenge.status != "verified":
        raise Rejected(403, "Challenge is not verified")
    if challenge.expires_at <= now:
        challenge.status = "expired"
        raise Rejected(409, "Challenge expired")

    challenge.status = "consumed"
    challenge.consumed_at = now
