"""INR posting rules. Authentication has already opened the request transaction."""

from datetime import UTC, datetime
from hashlib import sha256

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import settings
from app.models import Account, AuditLog, Entry, IdempotencyKey, Notification, Transfer
from app.views.banking import MAX_INT, Cash, Payment, Transaction, TransferInfo


class Rejected(Exception):
    def __init__(self, status: int, detail: str):
        self.status = status
        self.detail = detail
        super().__init__(detail)


def audit(db, actor, operation, resource_id, outcome="completed"):
    db.add(
        AuditLog(
            actor=actor, operation=operation, resource_id=resource_id, outcome=outcome
        )
    )


async def owned(db, actor, account_id, *, lock=False):
    query = select(Account).where(
        Account.id == account_id, Account.owner == actor, Account.currency == "INR"
    )
    account = await db.scalar(query.with_for_update() if lock else query)
    if not account:
        raise Rejected(404, "Account not found")
    return account


def active(account):
    if account.status != "active":
        raise Rejected(409, "Account closed")


async def validate_transfer(db, actor, body: Payment, *, lock=False):
    if body.from_account_id == body.to_account_id:
        raise Rejected(422, "Choose a different recipient")
    query = (
        select(Account)
        .where(
            Account.id.in_([body.from_account_id, body.to_account_id]),
            Account.currency == "INR",
        )
        .order_by(Account.id)
    )
    # Opposite-direction payments must acquire their locks in the same order.
    accounts = {
        a.id: a for a in await db.scalars(query.with_for_update() if lock else query)
    }
    source = accounts.get(body.from_account_id)
    target = accounts.get(body.to_account_id)
    if not source or source.owner != actor or not target:
        raise Rejected(404, "Account not found")
    active(source)
    active(target)
    if source.balance < body.amount:
        raise Rejected(409, "Insufficient balance")
    if target.balance > MAX_INT - body.amount:
        raise Rejected(409, "Balance limit exceeded")
    return source, target


def transaction(entry, reference=None):
    return Transaction(
        id=entry.id,
        account_id=entry.account_id,
        amount=entry.amount,
        type="credit" if entry.amount > 0 else "debit",
        category=entry.category,
        description=entry.description,
        balance_after=entry.balance_after,
        transfer_id=entry.transfer_id,
        reference_number=reference,
        created_at=entry.created_at,
    )


async def record(db, account, amount, category, transfer=None):
    account.balance += amount
    entry = Entry(
        account_id=account.id,
        amount=amount,
        balance_after=account.balance,
        category=category,
        transfer_id=transfer.id if transfer else None,
        description=transfer.description if transfer else None,
        created_at=datetime.now(UTC),
    )
    db.add(entry)
    await db.flush()
    event = category
    if transfer:
        event = "transfer_received" if amount > 0 else "transfer_sent"
    db.add(Notification(recipient=account.owner, entry_id=entry.id, event=event))
    return entry


async def execute(db, actor, operation, body):
    if isinstance(body, Payment):
        from app.services.security_challenges import consume_challenge, payload_digest

        await consume_challenge(
            db,
            actor,
            body.challenge_id,
            "transfer",
            payload_digest(
                "transfer",
                from_account_id=body.from_account_id,
                to_account_id=body.to_account_id,
                amount=body.amount,
                currency="INR",
            ),
        )
        source, target = await validate_transfer(db, actor, body, lock=True)
        transfer = Transfer(
            **body.model_dump(exclude={"challenge_id"}),
            currency="INR",
            created_at=datetime.now(UTC),
        )
        db.add(transfer)
        await db.flush()
        await record(db, source, -body.amount, "transfer", transfer)
        await record(db, target, body.amount, "transfer", transfer)
        return TransferInfo.model_validate(transfer)
    account = await owned(db, actor, body.account_id, lock=True)
    active(account)
    if operation == "deposit":
        if body.amount > settings.simulator_deposit_limit:
            raise Rejected(422, "Simulator deposit limit exceeded")
        if account.balance > MAX_INT - body.amount:
            raise Rejected(409, "Balance limit exceeded")
        amount = body.amount
    else:
        if body.amount > account.balance:
            raise Rejected(409, "Insufficient balance")
        amount = -body.amount
    return transaction(await record(db, account, amount, operation))


async def post(
    db: AsyncSession, actor: str, operation: str, key: str, body: Cash | Payment
):
    fingerprint = sha256(body.model_dump_json().encode()).hexdigest()
    identity = (actor, operation, key)
    # PostgreSQL waits for the winning transaction before resolving the conflict.
    await db.execute(
        insert(IdempotencyKey)
        .values(actor=actor, operation=operation, key=key, fingerprint=fingerprint)
        .on_conflict_do_nothing()
    )
    receipt = await db.get(IdempotencyKey, identity)
    source_id = body.from_account_id if isinstance(body, Payment) else body.account_id
    if receipt.fingerprint != fingerprint:
        audit(db, actor, operation, source_id, "key_conflict")
        await db.commit()
        raise Rejected(409, "Idempotency key already used with different inputs")
    if receipt.response is not None:
        if "error" in receipt.response:
            raise Rejected(receipt.response["status"], receipt.response["error"])
        return receipt.response

    try:
        async with db.begin_nested():
            result = await execute(db, actor, operation, body)
    except Rejected as error:
        # Preserve a deterministic rejection without committing any financial writes.
        receipt.response = {"error": error.detail, "status": error.status}
        audit(db, actor, operation, source_id, "rejected")
        await db.commit()
        raise

    receipt.response = result.model_dump(mode="json")
    audit(db, actor, operation, source_id)
    await db.commit()
    return result
