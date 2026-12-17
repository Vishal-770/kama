from datetime import UTC, date, datetime, time
from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException, Path, Query
from pydantic import Field
from sqlalchemy import func, or_, select, tuple_
from sqlalchemy.dialects.postgresql import insert

from app.core.security import rate_limited
from app.dependencies.auth import DB, Current
from app.models import Account, Entry, Transfer
from app.services import banking as bank
from app.views.banking import (
    MAX_INT,
    AccountInfo,
    Balance,
    Cash,
    Category,
    Input,
    OpenAccount,
    Page,
    Payment,
    Preview,
    Recipient,
    Rename,
    Transaction,
    TransferInfo,
)

router = APIRouter(tags=["banking"])
ID = Annotated[int, Path(gt=0, le=MAX_INT)]
Key = Annotated[
    str,
    Header(alias="Idempotency-Key", min_length=1, max_length=128, pattern=r"^[!-~]+$"),
]


@router.post("/accounts", status_code=201, response_model=AccountInfo)
async def create_account(current: Current, db: DB, body: OpenAccount | None = None):
    account = await db.scalar(
        insert(Account)
        .values(
            owner=current.username,
            currency="INR",
            nickname=body.nickname if body else None,
        )
        .on_conflict_do_nothing(constraint="OWNER_CURRENCY_KEY")
        .returning(Account)
    )
    if account is None:
        raise HTTPException(409, "An account already exists")
    bank.audit(db, current.username, "open_account", account.id)
    await db.commit()
    return account


@router.get("/accounts", response_model=list[AccountInfo])
async def accounts(current: Current, db: DB):
    return (
        await db.scalars(
            select(Account).where(
                Account.owner == current.username, Account.currency == "INR"
            )
        )
    ).all()


@router.get("/accounts/{id}", response_model=AccountInfo)
async def account(id: ID, current: Current, db: DB):
    return await bank.owned(db, current.username, id)


@router.get("/accounts/{id}/balance", response_model=Balance)
async def balance(id: ID, current: Current, db: DB):
    return await bank.owned(db, current.username, id)


@router.patch("/accounts/{id}", response_model=AccountInfo)
async def rename(id: ID, body: Rename, current: Current, db: DB):
    account = await bank.owned(db, current.username, id, lock=True)
    bank.active(account)
    account.nickname = body.nickname
    bank.audit(db, current.username, "rename_account", id)
    await db.commit()
    await db.refresh(account)
    return account


@router.post("/accounts/{id}/close", response_model=AccountInfo)
async def close(id: ID, current: Current, db: DB):
    account = await bank.owned(db, current.username, id, lock=True)
    bank.active(account)
    if account.balance:
        raise HTTPException(409, "Balance must be zero")
    account.status = "closed"
    bank.audit(db, current.username, "close_account", id)
    await db.commit()
    await db.refresh(account)
    return account


@router.get("/users/{username}/recipient", response_model=Recipient)
async def recipient(username: str, current: Current, db: DB):
    if rate_limited("recipient:" + current.username):
        raise HTTPException(429, "Try again later", headers={"Retry-After": "60"})
    target = await db.scalar(
        select(Account).where(
            Account.owner == username.lower(),
            Account.owner != current.username,
            Account.status == "active",
            Account.currency == "INR",
        )
    )
    if not target:
        raise HTTPException(404, "Recipient not found")
    return Recipient(account_id=target.id, username=target.owner)


@router.post("/deposits", response_model=Transaction, status_code=201)
async def deposit(body: Cash, key: Key, current: Current, db: DB):
    return await bank.post(db, current.username, "deposit", key, body)


@router.post("/withdrawals", response_model=Transaction, status_code=201)
async def withdraw(body: Cash, key: Key, current: Current, db: DB):
    return await bank.post(db, current.username, "withdrawal", key, body)


@router.post("/transfers/preview", response_model=Preview)
async def preview(body: Payment, current: Current, db: DB):
    _, target = await bank.validate_transfer(db, current.username, body)
    return Preview(account_id=target.id, username=target.owner, amount=body.amount)


@router.post("/transfers", response_model=TransferInfo, status_code=201)
async def transfer(body: Payment, key: Key, current: Current, db: DB):
    return await bank.post(db, current.username, "transfer", key, body)


def participant(actor):
    ids = select(Account.id).where(Account.owner == actor, Account.currency == "INR")
    return select(Transfer).where(
        Transfer.currency == "INR",
        or_(Transfer.from_account_id.in_(ids), Transfer.to_account_id.in_(ids)),
    )


@router.get("/transfers/{id}", response_model=TransferInfo)
async def get_transfer(id: ID, current: Current, db: DB):
    result = await db.scalar(participant(current.username).where(Transfer.id == id))
    if not result:
        raise HTTPException(404, "Transfer not found")
    return result


class Pagination(Input):
    cursor: int | None = Field(None, gt=0, le=MAX_INT)
    limit: int = Field(20, ge=1, le=100)


class History(Pagination):
    type: Literal["credit", "debit"] | None = None
    category: Category | None = None
    from_date: date | None = None
    to_date: date | None = None
    q: str | None = Field(None, min_length=1, max_length=100)
    min_amount: int | None = Field(None, gt=0, le=MAX_INT)
    max_amount: int | None = Field(None, gt=0, le=MAX_INT)


class AllHistory(History):
    account_id: int | None = Field(None, gt=0, le=MAX_INT)


async def paginate(db, query, model, filters):
    if filters.cursor:
        anchor = (
            await db.execute(
                query.with_only_columns(
                    model.created_at, model.id, maintain_column_froms=True
                ).where(model.id == filters.cursor)
            )
        ).first()
        if anchor is None:
            raise HTTPException(422, "Invalid cursor")
        query = query.where(tuple_(model.created_at, model.id) < tuple_(*anchor))
    rows = (
        await db.execute(
            query.order_by(model.created_at.desc(), model.id.desc()).limit(
                filters.limit + 1
            )
        )
    ).all()
    more = len(rows) > filters.limit
    rows = rows[: filters.limit]
    return {
        "items": [bank.transaction(*row) if model is Entry else row[0] for row in rows],
        "has_more": more,
        "next_cursor": rows[-1][0].id if more else None,
    }


@router.get("/transfers", response_model=Page[TransferInfo])
async def transfers(filters: Annotated[Pagination, Query()], current: Current, db: DB):
    return await paginate(db, participant(current.username), Transfer, filters)


def ledger(actor):
    return (
        select(Entry, Transfer.reference_number)
        .join(Account, Account.id == Entry.account_id)
        .outerjoin(Transfer, Transfer.id == Entry.transfer_id)
        .where(Account.owner == actor, Account.currency == "INR")
    )


async def history(db, actor, filters, account_id=None, category=None):
    query = ledger(actor)
    if account_id is not None:
        await bank.owned(db, actor, account_id)
        query = query.where(Entry.account_id == account_id)
    if category or filters.category:
        query = query.where(Entry.category == (category or filters.category))
    if filters.type:
        query = query.where(
            Entry.amount > 0 if filters.type == "credit" else Entry.amount < 0
        )
    if filters.from_date and filters.to_date and filters.from_date > filters.to_date:
        raise HTTPException(422, "Invalid date range")
    if filters.from_date:
        query = query.where(
            Entry.created_at >= datetime.combine(filters.from_date, time.min, UTC)
        )
    if filters.to_date:
        query = query.where(
            Entry.created_at <= datetime.combine(filters.to_date, time.max, UTC)
        )
    if filters.q:
        query = query.where(Entry.description.ilike(f"%{filters.q}%"))
    if (
        filters.min_amount is not None
        and filters.max_amount is not None
        and filters.min_amount > filters.max_amount
    ):
        raise HTTPException(422, "Invalid amount range")
    if filters.min_amount is not None:
        query = query.where(func.abs(Entry.amount) >= filters.min_amount)
    if filters.max_amount is not None:
        query = query.where(func.abs(Entry.amount) <= filters.max_amount)
    return await paginate(db, query, Entry, filters)


@router.get("/transactions", response_model=Page[Transaction])
async def transactions(
    filters: Annotated[AllHistory, Query()], current: Current, db: DB
):
    return await history(db, current.username, filters, filters.account_id)


@router.get("/accounts/{id}/transactions", response_model=Page[Transaction])
async def account_history(
    id: ID, filters: Annotated[History, Query()], current: Current, db: DB
):
    return await history(db, current.username, filters, id)


@router.get("/transactions/{id}", response_model=Transaction)
async def get_transaction(id: ID, current: Current, db: DB):
    row = (await db.execute(ledger(current.username).where(Entry.id == id))).first()
    if not row:
        raise HTTPException(404, "Transaction not found")
    return bank.transaction(*row)


@router.get("/deposits", response_model=Page[Transaction])
async def deposits(filters: Annotated[Pagination, Query()], current: Current, db: DB):
    return await history(
        db, current.username, History(**filters.model_dump()), category="deposit"
    )


@router.get("/withdrawals", response_model=Page[Transaction])
async def withdrawals(
    filters: Annotated[Pagination, Query()], current: Current, db: DB
):
    return await history(
        db, current.username, History(**filters.model_dump()), category="withdrawal"
    )
