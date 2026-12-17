from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Account, Dispute, Entry
from app.services.banking import Rejected, active, audit, owned, record
from app.views.disputes import DisputeCreate, DisputeResolve


async def create_dispute(
    db: AsyncSession, actor: str, body: DisputeCreate
) -> Dispute:
    entry = await db.get(Entry, body.entry_id)
    if not entry:
        raise Rejected(404, "Transaction not found")
    account = await owned(db, actor, entry.account_id)
    if entry.amount >= 0:
        raise Rejected(422, "Only debit transactions can be disputed")

    dispute = Dispute(
        owner=actor,
        account_id=account.id,
        entry_id=entry.id,
        reason=body.reason,
        amount=-entry.amount,
        currency="INR",
        status="open",
        created_at=datetime.now(UTC),
    )
    db.add(dispute)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise Rejected(409, "Dispute already exists for this transaction") from exc
    audit(db, actor, "dispute_create", dispute.id)
    await db.commit()
    await db.refresh(dispute)
    return dispute


async def list_disputes(db: AsyncSession, actor: str) -> list[Dispute]:
    return list(
        await db.scalars(
            select(Dispute)
            .where(Dispute.owner == actor)
            .order_by(Dispute.id.desc())
        )
    )


async def resolve_dispute(
    db: AsyncSession, actor: str, dispute_id: int, body: DisputeResolve
) -> Dispute:
    now = datetime.now(UTC)
    dispute = await db.scalar(
        select(Dispute)
        .where(Dispute.id == dispute_id, Dispute.owner == actor)
        .with_for_update()
    )
    if not dispute:
        raise Rejected(404, "Dispute not found")
    if dispute.status != "open":
        raise Rejected(409, "Dispute is already resolved")

    if body.resolution == "refund":
        account = await db.scalar(
            select(Account)
            .where(Account.id == dispute.account_id, Account.owner == actor)
            .with_for_update()
        )
        if not account:
            raise Rejected(404, "Account not found")
        active(account)
        refund_entry = await record(db, account, dispute.amount, "deposit")
        refund_entry.description = f"Refund for dispute #{dispute.id}"
        dispute.refund_entry_id = refund_entry.id
        dispute.status = "refunded"
    else:
        dispute.status = "rejected"

    dispute.resolution_note = body.note
    dispute.resolved_at = now
    audit(db, actor, f"dispute_{dispute.status}", dispute.id)
    await db.commit()
    await db.refresh(dispute)
    return dispute
