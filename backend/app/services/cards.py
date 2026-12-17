import secrets
from datetime import UTC, datetime
from hashlib import sha256

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Card, Entry, IdempotencyKey
from app.services.banking import (
    Rejected,
    active,
    audit,
    owned,
    record,
    transaction,
)
from app.services.security_challenges import consume_challenge, payload_digest
from app.views.cards import CardCreate, CardLimitsUpdate, CardPurchase


async def create_card(db: AsyncSession, actor: str, body: CardCreate) -> Card:
    account = await owned(db, actor, body.account_id)
    active(account)
    if body.per_tx_limit > body.daily_limit:
        raise Rejected(422, "Per-transaction limit cannot exceed daily limit")

    now = datetime.now(UTC)
    card = Card(
        account_id=account.id,
        owner=actor,
        label=body.label,
        last4=f"{secrets.randbelow(10000):04d}",
        network=body.network,
        expiry_month=now.month,
        expiry_year=now.year + 4,
        status="active",
        per_tx_limit=body.per_tx_limit,
        daily_limit=body.daily_limit,
        created_at=now,
        updated_at=now,
    )
    db.add(card)
    await db.flush()
    audit(db, actor, "card_create", card.id)
    await db.commit()
    await db.refresh(card)
    return card


async def list_cards(db: AsyncSession, actor: str) -> list[Card]:
    return list(
        await db.scalars(
            select(Card).where(Card.owner == actor).order_by(Card.id.desc())
        )
    )


async def transition_card(
    db: AsyncSession, actor: str, card_id: int, target_status: str
) -> Card:
    card = await db.scalar(
        select(Card).where(Card.id == card_id, Card.owner == actor).with_for_update()
    )
    if not card:
        raise Rejected(404, "Card not found")
    if card.status == "closed":
        raise Rejected(409, "Card is closed")
    if target_status == "frozen" and card.status != "active":
        raise Rejected(409, "Only active cards can be frozen")
    if target_status == "active" and card.status != "frozen":
        raise Rejected(409, "Only frozen cards can be unfrozen")

    card.status = target_status
    card.updated_at = datetime.now(UTC)
    audit(db, actor, f"card_{target_status}", card.id)
    await db.commit()
    await db.refresh(card)
    return card


async def update_card_limits(
    db: AsyncSession, actor: str, card_id: int, body: CardLimitsUpdate
) -> Card:
    card = await db.scalar(
        select(Card).where(Card.id == card_id, Card.owner == actor).with_for_update()
    )
    if not card:
        raise Rejected(404, "Card not found")
    if card.status == "closed":
        raise Rejected(409, "Card is closed")
    if body.per_tx_limit > body.daily_limit:
        raise Rejected(422, "Per-transaction limit cannot exceed daily limit")

    card.per_tx_limit = body.per_tx_limit
    card.daily_limit = body.daily_limit
    card.updated_at = datetime.now(UTC)
    audit(db, actor, "card_limits_update", card.id)
    await db.commit()
    await db.refresh(card)
    return card


async def purchase_with_card(
    db: AsyncSession, actor: str, card_id: int, key: str, body: CardPurchase
):
    fingerprint = sha256(f"{card_id}:{body.model_dump_json()}".encode()).hexdigest()
    operation = "card_purchase"
    identity = (actor, operation, key)
    await db.execute(
        insert(IdempotencyKey)
        .values(actor=actor, operation=operation, key=key, fingerprint=fingerprint)
        .on_conflict_do_nothing()
    )
    receipt = await db.get(IdempotencyKey, identity)
    if receipt.fingerprint != fingerprint:
        audit(db, actor, operation, card_id, "key_conflict")
        await db.commit()
        raise Rejected(409, "Idempotency key already used with different inputs")
    if receipt.response is not None:
        if "error" in receipt.response:
            raise Rejected(receipt.response["status"], receipt.response["error"])
        return receipt.response

    try:
        async with db.begin_nested():
            now = datetime.now(UTC)
            card = await db.scalar(
                select(Card)
                .where(Card.id == card_id, Card.owner == actor)
                .with_for_update()
            )
            if not card:
                raise Rejected(404, "Card not found")
            if card.status != "active":
                raise Rejected(409, "Card is not active")

            await consume_challenge(
                db,
                actor,
                body.challenge_id,
                "card_purchase",
                payload_digest(
                    "card_purchase",
                    card_id=card.id,
                    amount=body.amount,
                    currency="INR",
                ),
            )

            if body.amount > card.per_tx_limit:
                raise Rejected(422, "Amount exceeds card per-transaction limit")

            day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
            daily_spent = (
                await db.scalar(
                    select(func.coalesce(func.sum(-Entry.amount), 0)).where(
                        Entry.account_id == card.account_id,
                        Entry.category == "withdrawal",
                        Entry.description.like(f"Card *{card.last4} purchase%"),
                        Entry.created_at >= day_start,
                    )
                )
                or 0
            )
            if daily_spent + body.amount > card.daily_limit:
                raise Rejected(422, "Daily card limit exceeded")

            account = await owned(db, actor, card.account_id, lock=True)
            active(account)
            if body.amount > account.balance:
                raise Rejected(409, "Insufficient balance")

            entry = await record(db, account, -body.amount, "withdrawal")
            entry.description = f"Card *{card.last4} purchase at {body.merchant}"
            result = transaction(entry)
    except Rejected as error:
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, card_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, card_id)
    await db.commit()
    return result
