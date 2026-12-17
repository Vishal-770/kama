from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config_loader import get_config
from app.models import (
    Account,
    Counterparty,
    Entry,
    Household,
    Institution,
    Person,
    PersonLink,
    PhysicalPoint,
    User,
)
from app.services.banking import Rejected, audit, owned
from app.services.clock import clock

FORBIDDEN_SUFFIXES = ("_features", "_stats", "_score", "_class")
FORBIDDEN_COLUMNS = {
    "is_recurring",
    "weekday",
    "local_hour",
    "history_months",
    "account_age_days",
    "class",
    "confidence",
    "reason_code",
    "model_version",
}


def deterministic_id(prefix: str, seed_text: str) -> str:
    return f"{prefix}_{hashlib.sha256(seed_text.encode()).hexdigest()[:16]}"


async def seed_institutions_and_points(db: AsyncSession) -> dict[str, int]:
    cfg = get_config("institutions")
    inst_count = 0
    for item in cfg["institutions"]:
        iid = deterministic_id("inst", item["code"])
        res = await db.execute(
            insert(Institution)
            .values(
                id=iid,
                code=item["code"],
                type=item["type"],
                name=item["name"],
                payout_cycle=item.get("payout_cycle"),
                trust_level=item.get("trust_level", "high"),
                narration_style_id=item.get("narration_style_id"),
                city=item.get("city"),
            )
            .on_conflict_do_nothing(index_elements=["code"])
        )
        inst_count += res.rowcount or 0

    pt_count = 0
    for item in cfg["physical_points"]:
        pid = deterministic_id("pt", item["code"])
        res = await db.execute(
            insert(PhysicalPoint)
            .values(
                id=pid,
                point_type=item["point_type"],
                code=item["code"],
                name=item["name"],
                city=item.get("city"),
                operator=item.get("operator"),
            )
            .on_conflict_do_nothing(index_elements=["code"])
        )
        pt_count += res.rowcount or 0

    await db.commit()
    return {"institutions_inserted": inst_count, "physical_points_inserted": pt_count}


async def get_or_create_person(db: AsyncSession, username: str) -> Person:
    person = await db.scalar(select(Person).where(Person.user_id == username))
    if person:
        return person
    user = await db.get(User, username)
    pid = deterministic_id("per", username)
    person = Person(
        id=pid,
        user_id=username,
        full_name=(user.full_name if user and user.full_name else username),
        language="en",
        income_pattern="mixed",
        kyc_level="min",
    )
    db.add(person)
    await db.flush()
    return person


async def get_or_create_counterparty(
    db: AsyncSession,
    *,
    counterparty_type: str,
    name: str,
    vpa: str | None = None,
    account_masked: str | None = None,
    ifsc: str | None = None,
    mcc: str | None = None,
    city: str | None = None,
    institution_id: str | None = None,
) -> Counterparty:
    if vpa:
        existing = await db.scalar(select(Counterparty).where(Counterparty.vpa == vpa))
        if existing:
            return existing
    key = vpa or f"{counterparty_type}:{name}:{account_masked or ''}:{ifsc or ''}"
    cid = deterministic_id("cp", key)
    existing = await db.get(Counterparty, cid)
    if existing:
        return existing
    cp = Counterparty(
        id=cid,
        counterparty_type=counterparty_type,
        name=name[:120],
        vpa=vpa,
        account_masked=account_masked,
        ifsc=ifsc,
        mcc=mcc,
        city=city,
        is_institution=institution_id is not None,
        institution_id=institution_id,
    )
    db.add(cp)
    await db.flush()
    return cp


async def freeze_account(
    db: AsyncSession, actor: str, account_id: int, *, freeze: bool
) -> Account:
    account = await owned(db, actor, account_id, lock=True)
    if account.status == "closed":
        raise Rejected(409, "Account is closed")
    account.status = "frozen" if freeze else "active"
    account.status_changed_at = clock.now()
    audit(db, actor, "account_freeze" if freeze else "account_unfreeze", account.id)
    await db.commit()
    await db.refresh(account)
    return account


async def run_dormancy_check(db: AsyncSession) -> int:
    cfg = get_config("account_types")
    months = int(cfg["dormancy_months"])
    cutoff = clock.now() - timedelta(days=30 * months)
    accounts = list(
        await db.scalars(
            select(Account).where(
                Account.status == "active",
                func.coalesce(Account.last_activity_at, Account.created_at) < cutoff,
            )
        )
    )
    for acc in accounts:
        acc.status = "dormant"
        acc.status_changed_at = clock.now()
    if accounts:
        await db.commit()
    return len(accounts)


async def reconcile_ledger(db: AsyncSession) -> dict[str, Any]:
    issues: list[dict[str, Any]] = []

    rows = (
        await db.execute(
            select(
                Account.id,
                Account.balance,
                Account.overdraft_limit,
                func.coalesce(func.sum(Entry.amount), 0).label("ledger_sum"),
            )
            .outerjoin(Entry, Entry.account_id == Account.id)
            .group_by(Account.id)
        )
    ).all()

    for acc_id, balance, od_limit, ledger_sum in rows:
        if balance != ledger_sum:
            issues.append(
                {
                    "type": "balance_mismatch",
                    "account_id": acc_id,
                    "balance": balance,
                    "ledger_sum": int(ledger_sum),
                }
            )
        if balance < -(od_limit or 0):
            issues.append(
                {
                    "type": "negative_balance",
                    "account_id": acc_id,
                    "balance": balance,
                }
            )

    # Check linked_txn_id pairs
    linked_entries = list(
        await db.scalars(select(Entry).where(Entry.linked_txn_id.is_not(None)))
    )
    by_id = {e.id: e for e in linked_entries}
    for e in linked_entries:
        other = by_id.get(e.linked_txn_id) if e.linked_txn_id else None
        if not other:
            other = await db.get(Entry, e.linked_txn_id)
        if not other or other.linked_txn_id != e.id or other.amount != -e.amount:
            issues.append({"type": "broken_linked_pair", "entry_id": e.id})

    # Check reversals
    reversals = list(
        await db.scalars(select(Entry).where(Entry.reversal_of.is_not(None)))
    )
    for rev in reversals:
        orig = await db.get(Entry, rev.reversal_of)
        if not orig or rev.amount != -orig.amount:
            issues.append({"type": "invalid_reversal", "entry_id": rev.id})

    return {"passed": len(issues) == 0, "issue_count": len(issues), "issues": issues}


async def assert_data_only(db: AsyncSession) -> dict[str, Any]:
    violations: list[str] = []
    cols = (
        await db.execute(
            text(
                """
                SELECT table_name, column_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                """
            )
        )
    ).all()
    for table_name, col_name in cols:
        if table_name == "dataset_runs" and col_name == "history_months":
            continue
        if table_name.endswith(FORBIDDEN_SUFFIXES):
            violations.append(f"forbidden_table:{table_name}")
        if col_name in FORBIDDEN_COLUMNS or col_name.endswith(FORBIDDEN_SUFFIXES):
            violations.append(f"forbidden_column:{table_name}.{col_name}")
    return {"passed": len(violations) == 0, "violations": sorted(set(violations))}
