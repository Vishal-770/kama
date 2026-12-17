from __future__ import annotations

import secrets
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config_loader import effective_limits
from app.models import (
    Account,
    CoopLedger,
    FixedDeposit,
    Institution,
    InsurancePolicy,
    Investment,
    Loan,
    LoanSchedule,
    PlatformEarning,
    ShgGroup,
    ShgMember,
)
from app.services.banking import Rejected, active, audit, owned, record
from app.services.clock import clock
from app.services.v3_foundations import deterministic_id, get_or_create_counterparty


async def apply_loan(
    db: AsyncSession,
    actor: str,
    *,
    disbursal_account_id: int,
    lender_code: str,
    loan_type: str,
    principal: int,
    tenure_months: int,
    rate_bps: int = 1400,
) -> Loan:
    if principal <= 0 or tenure_months <= 0:
        raise Rejected(422, "Principal and tenure must be positive")
    disb_acc = await owned(db, actor, disbursal_account_id, lock=True)
    active(disb_acc)

    inst = await db.scalar(select(Institution).where(Institution.code == lender_code))
    if not inst:
        inst = await db.scalar(select(Institution).where(Institution.type == "lender"))
    if not inst:
        lender_id = deterministic_id("inst", lender_code)
        inst = Institution(
            id=lender_id,
            code=lender_code,
            name=lender_code,
            type="lender",
        )
        db.add(inst)
        await db.flush()
    lender_id = inst.id

    now = clock.now()
    loan_acc = Account(
        owner=actor,
        person_id=disb_acc.person_id,
        account_code="L3",
        product_type=f"{loan_type}_{secrets.token_hex(3)}",
        nickname=f"{loan_type.title()} Loan",
        kyc_level=disb_acc.kyc_level,
        opened_on=now.date(),
        balance=0,
        currency="INR",
        status="active",
    )
    db.add(loan_acc)
    await db.flush()

    monthly_rate = (rate_bps / 10000.0) / 12.0
    if monthly_rate > 0:
        factor = (1 + monthly_rate) ** tenure_months
        emi = int(round(principal * monthly_rate * factor / (factor - 1)))
    else:
        emi = principal // tenure_months

    lid = deterministic_id("loan", f"{actor}:{loan_acc.id}:{now.isoformat()}")
    loan = Loan(
        id=lid,
        person_id=disb_acc.person_id or deterministic_id("per", actor),
        loan_account_id=loan_acc.id,
        disbursal_account_id=disb_acc.id,
        lender_id=lender_id,
        loan_type=loan_type,
        lender_type="nbfc" if "MFI" in lender_code else "bank",
        principal=principal,
        rate_bps=rate_bps,
        tenure_months=tenure_months,
        emi_amount=emi,
        outstanding=principal,
        dpd=0,
        dpd_bucket="0",
        status="active",
        disbursed_on=now.date(),
    )
    db.add(loan)
    await db.flush()

    remaining = principal
    for idx in range(1, tenure_months + 1):
        interest_part = int(round(remaining * monthly_rate))
        principal_part = min(remaining, emi - interest_part) if idx < tenure_months else remaining
        remaining -= principal_part
        db.add(
            LoanSchedule(
                id=f"{lid}_emi_{idx}",
                loan_id=lid,
                installment_no=idx,
                due_date=now.date() + timedelta(days=30 * idx),
                principal_part=principal_part,
                interest_part=interest_part,
                status="due",
            )
        )

    entry = await record(db, disb_acc, principal, "deposit")
    entry.channel = "LOAN_DISBURSAL"
    entry.loan_id = lid
    entry.description = f"Loan disbursal ({loan_type})"
    entry.created_at = now

    audit(db, actor, "loan_apply", loan_acc.id)
    await db.commit()
    await db.refresh(loan)
    return loan


async def pay_loan_emi(db: AsyncSession, actor: str, loan_id: str) -> Loan:
    loan = await db.scalar(select(Loan).where(Loan.id == loan_id).with_for_update())
    if not loan or loan.status != "active":
        raise Rejected(404, "Active loan not found")
    acc = await owned(db, actor, loan.disbursal_account_id, lock=True)
    active(acc)

    sched = await db.scalar(
        select(LoanSchedule)
        .where(LoanSchedule.loan_id == loan.id, LoanSchedule.status == "due")
        .order_by(LoanSchedule.installment_no.asc())
        .with_for_update()
    )
    if not sched:
        raise Rejected(409, "No due EMI remaining")
    amt = sched.principal_part + sched.interest_part
    if acc.balance < amt:
        raise Rejected(409, "INSUFFICIENT_FUNDS")

    now = clock.now()
    entry = await record(db, acc, -amt, "withdrawal")
    entry.channel = "EMI_DEBIT"
    entry.loan_id = loan.id
    entry.description = f"EMI #{sched.installment_no} for loan {loan.id}"
    entry.created_at = now

    sched.status = "paid"
    loan.outstanding = max(0, loan.outstanding - sched.principal_part)
    if loan.outstanding == 0:
        loan.status = "closed"

    audit(db, actor, "loan_emi", acc.id)
    await db.commit()
    await db.refresh(loan)
    return loan


async def open_fd_rd(
    db: AsyncSession,
    actor: str,
    *,
    funding_account_id: int,
    deposit_type: str,
    principal: int,
    tenure_months: int,
) -> FixedDeposit:
    if deposit_type not in ("fd", "rd"):
        raise Rejected(422, "deposit_type must be fd or rd")
    if principal <= 0 or tenure_months <= 0:
        raise Rejected(422, "Principal and tenure must be positive")
    funding = await owned(db, actor, funding_account_id, lock=True)
    active(funding)
    if funding.balance < principal:
        raise Rejected(409, "INSUFFICIENT_FUNDS")

    now = clock.now()
    dep_acc = Account(
        owner=actor,
        person_id=funding.person_id,
        account_code="S",
        product_type=f"{deposit_type}_{secrets.token_hex(3)}",
        nickname=f"{deposit_type.upper()} Deposit",
        kyc_level=funding.kyc_level,
        opened_on=now.date(),
        balance=0,
        currency="INR",
        status="active",
    )
    db.add(dep_acc)
    await db.flush()

    dr = await record(db, funding, -principal, "transfer")
    cr = await record(db, dep_acc, principal, "transfer")
    dr.channel = "SIP_RD" if deposit_type == "rd" else "OWN_TRANSFER"
    cr.channel = dr.channel
    dr.linked_txn_id = cr.id
    cr.linked_txn_id = dr.id
    dr.description = f"Open {deposit_type.upper()}"
    cr.description = f"{deposit_type.upper()} funded"
    dr.created_at = now
    cr.created_at = now

    fd = FixedDeposit(
        id=deterministic_id("fd", f"{actor}:{dep_acc.id}:{now.isoformat()}"),
        deposit_account_id=dep_acc.id,
        funding_account_id=funding.id,
        deposit_type=deposit_type,
        principal=principal,
        rate_bps=650,
        tenure_months=tenure_months,
        premature_break=False,
        status="active",
        maturity_date=now.date() + timedelta(days=30 * tenure_months),
        created_at=now,
    )
    db.add(fd)
    audit(db, actor, "fd_open", dep_acc.id)
    await db.commit()
    await db.refresh(fd)
    return fd


async def break_fd(db: AsyncSession, actor: str, fd_id: str) -> FixedDeposit:
    fd = await db.scalar(
        select(FixedDeposit).where(FixedDeposit.id == fd_id).with_for_update()
    )
    if not fd or fd.status != "active":
        raise Rejected(404, "Active deposit not found")
    dep_acc = await owned(db, actor, fd.deposit_account_id, lock=True)
    funding = await owned(db, actor, fd.funding_account_id, lock=True)
    now = clock.now()
    penalty_bps = int(effective_limits(now)["fd"]["premature_penalty_bps"])
    penalty = (dep_acc.balance * penalty_bps) // 10000
    payout = max(0, dep_acc.balance - penalty)

    if dep_acc.balance > 0:
        dr = await record(db, dep_acc, -dep_acc.balance, "transfer")
        dr.channel = "OWN_TRANSFER"
        dr.description = "Premature FD/RD break"
        dr.created_at = now
        if payout > 0:
            cr = await record(db, funding, payout, "transfer")
            cr.channel = "OWN_TRANSFER"
            cr.description = "FD/RD premature payout"
            cr.created_at = now

    fd.premature_break = True
    fd.status = "broken"
    dep_acc.status = "closed"
    audit(db, actor, "fd_break", dep_acc.id)
    await db.commit()
    await db.refresh(fd)
    return fd


async def trade_investment(
    db: AsyncSession,
    actor: str,
    *,
    account_id: int,
    asset_type: str,
    symbol: str,
    units_x1000: int,
    amount_paise: int,
    side: str,
) -> Investment:
    if amount_paise <= 0 or units_x1000 <= 0:
        raise Rejected(422, "Amount and units must be positive")
    acc = await owned(db, actor, account_id, lock=True)
    active(acc)
    now = clock.now()

    if side == "buy":
        if acc.balance < amount_paise:
            raise Rejected(409, "INSUFFICIENT_FUNDS")
        entry = await record(db, acc, -amount_paise, "withdrawal")
        entry.channel = "INVEST_BUY"
        entry.description = f"Buy {symbol} ({asset_type})"
    else:
        entry = await record(db, acc, amount_paise, "deposit")
        entry.channel = "INVEST_SELL"
        entry.description = f"Sell {symbol} ({asset_type})"
    entry.created_at = now

    inv = Investment(
        id=deterministic_id("inv", f"{actor}:{symbol}:{now.isoformat()}:{secrets.token_hex(3)}"),
        account_id=acc.id,
        asset_type=asset_type,
        symbol=symbol,
        units_x1000=units_x1000 if side == "buy" else -units_x1000,
        invested_paise=amount_paise,
        created_at=now,
    )
    db.add(inv)
    audit(db, actor, f"invest_{side}", acc.id)
    await db.commit()
    await db.refresh(inv)
    return inv


async def create_shg_group(
    db: AsyncSession,
    actor: str,
    *,
    group_type: str,
    name: str,
    contribution_amount: int,
    frequency: str,
) -> ShgGroup:
    now = clock.now()
    grp_acc = Account(
        owner=actor,
        account_code="D",
        product_type=f"{group_type}_{secrets.token_hex(3)}",
        nickname=name[:64],
        opened_on=now.date(),
        balance=0,
        currency="INR",
        status="active",
    )
    db.add(grp_acc)
    await db.flush()
    grp = ShgGroup(
        id=deterministic_id("grp", f"{actor}:{name}:{now.isoformat()}"),
        group_type=group_type,
        name=name,
        group_account_id=grp_acc.id,
        contribution_amount=contribution_amount,
        frequency=frequency,
        status="active",
        cycle_index=0,
        created_at=now,
    )
    db.add(grp)
    audit(db, actor, "shg_create", grp_acc.id)
    await db.commit()
    await db.refresh(grp)
    return grp
