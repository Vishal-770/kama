from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.dependencies.auth import DB, Current
from app.models import Account, Entry, Transfer
from app.services.banking import transaction
from app.views.dashboard import Cashflow, Dashboard, Period, Spending

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
Dates = Annotated[Period, Query()]


@router.get("", response_model=Dashboard)
async def dashboard(current: Current, db: DB):
    # A single snapshot keeps the balance and the last ten entries consistent.
    rows = (
        await db.execute(
            select(Account, Entry, Transfer.reference_number)
            .outerjoin(Entry, Entry.account_id == Account.id)
            .outerjoin(Transfer, Transfer.id == Entry.transfer_id)
            .where(Account.owner == current.username, Account.currency == "INR")
            .order_by(Entry.created_at.desc(), Entry.id.desc())
            .limit(10)
        )
    ).all()
    accounts = [rows[0][0]] if rows else []
    return {
        "accounts": accounts,
        "total_balance": sum(a.balance for a in accounts),
        "recent_transactions": [
            transaction(e, reference) for _, e, reference in rows if e
        ],
    }


async def entry_totals(db, actor, start, end):
    # The unique owner/INR constraint and the ban on self-transfers
    # mean a transfer can never be internal to an owner.
    rows = await db.execute(
        select(
            Entry.category,
            func.sum(Entry.amount).filter(Entry.amount > 0),
            func.sum(Entry.amount).filter(Entry.amount < 0),
        )
        .join(Account)
        .where(
            Account.owner == actor,
            Account.currency == "INR",
            Entry.created_at.between(start, end),
        )
        .group_by(Entry.category)
    )
    return [
        (category, int(credit or 0), -int(debit or 0))
        for category, credit, debit in rows
    ]


async def totals(db, actor, period):
    return await entry_totals(db, actor, period.start, period.end)


@router.get("/cashflow", response_model=Cashflow)
async def cashflow(period: Dates, current: Current, db: DB):
    rows = await totals(db, current.username, period)
    deposits = sum(credit for category, credit, _ in rows if category == "deposit")
    incoming = sum(credit for _, credit, _ in rows) - deposits
    outgoing = sum(debit for _, _, debit in rows)
    return Cashflow(
        **period.model_dump(),
        incoming=incoming,
        simulated_deposits=deposits,
        outgoing=outgoing,
        net_change=incoming + deposits - outgoing,
    )


@router.get("/spending", response_model=Spending)
async def spending(period: Dates, current: Current, db: DB):
    rows = await totals(db, current.username, period)
    categories = {category: debit for category, _, debit in rows if debit}
    return Spending(
        **period.model_dump(), total=sum(categories.values()), categories=categories
    )
