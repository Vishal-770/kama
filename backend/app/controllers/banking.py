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
    from app.core.config_loader import get_config
    from app.services.v3_foundations import get_or_create_person

    account_code = body.account_code if body else "B"
    product_type = body.product_type if body else "regular_savings"
    holder_type = body.holder_type if body else "single"
    business_id = body.business_id if body else None

    types_cfg = get_config("account_types")["types"]
    type_meta = types_cfg.get(account_code)
    if not type_meta or product_type not in type_meta.get("allowed_products", []):
        raise HTTPException(
            422, f"Invalid account_code/product_type: {account_code}/{product_type}"
        )

    if holder_type == "minor" and account_code in ("C", "D", "L1", "L2", "L3"):
        raise HTTPException(422, f"Minor holder not allowed for account code {account_code}")
    if account_code == "D" and holder_type != "group":
        raise HTTPException(422, "Group account (Code D) requires holder_type='group'")
    if account_code == "G" and holder_type not in ("joint", "minor"):
        raise HTTPException(422, "Joint/Family account (Code G) requires holder_type='joint' or 'minor'")
    if business_id is not None and account_code not in ("C", "L2"):
        raise HTTPException(422, f"business_id is not allowed for account code {account_code}")

    person = await get_or_create_person(db, current.username)
    if business_id is not None:
        from app.models import BusinessProfile

        biz = await db.get(BusinessProfile, business_id)
        if not biz or biz.owner_person_id != person.id:
            raise HTTPException(404, "Business profile not found")

    is_virtual_no_branch = account_code in ("W", "H")
    account = await db.scalar(
        insert(Account)
        .values(
            owner=current.username,
            person_id=person.id,
            currency="INR",
            nickname=body.nickname if body else None,
            account_code=account_code,
            product_type=product_type,
            holder_type=holder_type,
            business_id=business_id,
            kyc_level=person.kyc_level,
            bank_name=(
                "Kama Wallet"
                if account_code == "W"
                else "Kama Household"
                if account_code == "H"
                else "Kama Bank"
            ),
            branch=None if is_virtual_no_branch else "Digital",
            ifsc="N/A" if is_virtual_no_branch else "KAMA0000001",
            min_balance_rule=0,
            overdraft_limit=0,
        )
        .on_conflict_do_nothing(constraint="OWNER_CURRENCY_CODE_PRODUCT_KEY")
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
    if body.nickname is not None:
        account.nickname = body.nickname
    if body.min_balance_rule is not None:
        if account.account_code not in ("B", "C"):
            raise HTTPException(
                422, f"min_balance_rule cannot be set on account code {account.account_code}"
            )
        account.min_balance_rule = body.min_balance_rule
    if body.overdraft_limit is not None:
        if account.account_code not in ("A", "B", "C", "L2") or account.holder_type == "minor":
            raise HTTPException(
                422, f"overdraft_limit is not allowed for {account.account_code}/{account.holder_type}"
            )
        account.overdraft_limit = body.overdraft_limit
    if body.business_id is not None:
        if account.account_code not in ("C", "L2"):
            raise HTTPException(
                422, f"business_id is not allowed on account code {account.account_code}"
            )
        from app.models import BusinessProfile

        biz = await db.get(BusinessProfile, body.business_id)
        if not biz or biz.owner_person_id != account.person_id:
            raise HTTPException(404, "Business profile not found")
        account.business_id = body.business_id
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
    channel: str | None = None
    status: str | None = None
    counterparty_type: str | None = None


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
    if filters.channel:
        query = query.where(Entry.channel == filters.channel)
    if filters.status:
        query = query.where(Entry.status == filters.status)
    if filters.counterparty_type:
        query = query.where(Entry.counterparty_type == filters.counterparty_type)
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
