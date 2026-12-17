from __future__ import annotations

import secrets
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config_loader import effective_limits, get_config
from app.models import (
    Card,
    CardStatement,
    CircleDelegation,
    Entry,
    Instrument,
    IvrSession,
    LiteBalance,
    Merchant,
    MerchantSettlement,
    NachMandate,
    PhysicalPoint,
    Wallet,
)
from app.services.banking import Rejected, active, audit, owned, record
from app.services.clock import clock
from app.services.v3_foundations import deterministic_id, get_or_create_counterparty


def transition_status(entry: Entry, to_state: str) -> None:
    transitions = get_config("status_machine")["transitions"]
    allowed = transitions.get(entry.status, [])
    if to_state not in allowed:
        raise Rejected(409, f"Illegal status transition {entry.status} -> {to_state}")
    entry.status = to_state


async def reverse_entry(db: AsyncSession, entry: Entry) -> Entry:
    existing = await db.scalar(select(Entry).where(Entry.reversal_of == entry.id))
    if existing:
        return existing
    if entry.status != "success":
        transition_status(entry, "reversed")
    else:
        entry.status = "reversed"
    from app.models import Account

    acc = await db.scalar(select(Account).where(Account.id == entry.account_id).with_for_update())
    if not acc:
        raise Rejected(404, "Account not found")
    rev = await record(db, acc, -entry.amount, "transfer")
    rev.channel = "REVERSAL"
    rev.reversal_of = entry.id
    rev.description = f"Reversal of txn #{entry.id}"
    rev.created_at = clock.now()
    await db.flush()
    return rev


async def upi_lite_topup(
    db: AsyncSession, actor: str, account_id: int, amount: int
) -> dict[str, Any]:
    if amount <= 0:
        raise Rejected(422, "Amount must be positive")
    limits = effective_limits(clock.now())["upi_lite"]
    cap = int(limits["balance_cap_paise"])
    account = await owned(db, actor, account_id, lock=True)
    active(account)
    if amount > account.balance:
        raise Rejected(409, "Insufficient balance")

    lite = await db.scalar(
        select(LiteBalance).where(LiteBalance.account_id == account.id).with_for_update()
    )
    if not lite:
        lite = LiteBalance(account_id=account.id, balance=0, updated_at=clock.now())
        db.add(lite)
        await db.flush()
    if lite.balance + amount > cap:
        raise Rejected(422, "UPI Lite balance cap exceeded")

    entry = await record(db, account, -amount, "withdrawal")
    entry.channel = "UPI_LITE"
    entry.sub_channel = "topup"
    entry.channel_app = "app"
    entry.rail_reference = f"LITE{secrets.token_hex(6).upper()}"
    entry.description = "UPI Lite top-up"
    entry.created_at = clock.now()

    lite.balance += amount
    lite.updated_at = clock.now()
    audit(db, actor, "upi_lite_topup", account.id)
    await db.commit()
    return {"account_id": account.id, "lite_balance": lite.balance, "entry_id": entry.id}


async def upi_lite_pay(
    db: AsyncSession, actor: str, account_id: int, vpa: str, amount: int
) -> dict[str, Any]:
    if amount <= 0:
        raise Rejected(422, "Amount must be positive")
    limits = effective_limits(clock.now())["upi_lite"]
    per_tx_cap = int(limits["per_txn_cap_paise"])
    if amount > per_tx_cap:
        raise Rejected(422, "Amount exceeds UPI Lite per-transaction cap")

    account = await owned(db, actor, account_id)
    active(account)
    lite = await db.scalar(
        select(LiteBalance).where(LiteBalance.account_id == account.id).with_for_update()
    )
    if not lite or lite.balance < amount:
        raise Rejected(409, "Insufficient UPI Lite balance")

    lite.balance -= amount
    lite.updated_at = clock.now()
    cp = await get_or_create_counterparty(db, counterparty_type="person", name=vpa, vpa=vpa)
    entry = Entry(
        account_id=account.id,
        person_id=account.person_id,
        amount=0,
        category="transfer",
        channel="UPI_LITE",
        channel_app="app",
        rail_reference=f"LITEPAY{secrets.token_hex(5).upper()}",
        counterparty_id=cp.id,
        counterparty_type="person",
        counterparty_vpa=vpa,
        description=f"UPI Lite to {vpa}",
        balance_after=account.balance,
        notify=False,
        status="success",
        created_at=clock.now(),
    )
    db.add(entry)
    await db.flush()
    audit(db, actor, "upi_lite_pay", account.id)
    await db.commit()
    return {"account_id": account.id, "lite_balance": lite.balance, "entry_id": entry.id}


async def upi_lite_refund(
    db: AsyncSession, actor: str, account_id: int
) -> dict[str, Any]:
    account = await owned(db, actor, account_id, lock=True)
    active(account)
    lite = await db.scalar(
        select(LiteBalance).where(LiteBalance.account_id == account.id).with_for_update()
    )
    if not lite or lite.balance <= 0:
        raise Rejected(409, "No UPI Lite balance to refund")
    amt = lite.balance
    lite.balance = 0
    lite.updated_at = clock.now()
    entry = await record(db, account, amt, "deposit")
    entry.channel = "UPI_LITE"
    entry.sub_channel = "refund"
    entry.channel_app = "app"
    entry.rail_reference = f"LITEREF{secrets.token_hex(5).upper()}"
    entry.description = "UPI Lite balance refund"
    entry.created_at = clock.now()
    audit(db, actor, "upi_lite_refund", account.id)
    await db.commit()
    return {"account_id": account.id, "refunded": amt, "balance": account.balance}


async def create_circle_delegation(
    db: AsyncSession,
    actor: str,
    account_id: int,
    secondary_username: str,
    per_tx_limit: int,
    total_limit: int,
    expires_hours: int = 168,
) -> CircleDelegation:
    account = await owned(db, actor, account_id)
    active(account)
    if per_tx_limit > total_limit:
        raise Rejected(422, "per_tx_limit cannot exceed total_limit")
    now = clock.now()
    delegation = CircleDelegation(
        id=deterministic_id("cir", f"{actor}:{account_id}:{secondary_username}:{now.isoformat()}"),
        primary_account_id=account.id,
        primary_owner=actor,
        secondary_username=secondary_username.lower(),
        per_tx_limit=per_tx_limit,
        total_limit=total_limit,
        spent_total=0,
        status="active",
        expires_at=now + timedelta(hours=expires_hours),
        created_at=now,
    )
    db.add(delegation)
    audit(db, actor, "upi_circle_create", account.id)
    await db.commit()
    await db.refresh(delegation)
    return delegation


async def pay_with_circle(
    db: AsyncSession, actor: str, delegation_id: str, vpa: str, amount: int
) -> Entry:
    now = clock.now()
    delegation = await db.scalar(
        select(CircleDelegation)
        .where(CircleDelegation.id == delegation_id, CircleDelegation.secondary_username == actor)
        .with_for_update()
    )
    if not delegation:
        raise Rejected(404, "Circle delegation not found")
    if delegation.status != "active" or delegation.expires_at <= now:
        raise Rejected(409, "Circle delegation is inactive or expired")
    if amount > delegation.per_tx_limit:
        raise Rejected(422, "Amount exceeds Circle per-transaction limit")
    if delegation.spent_total + amount > delegation.total_limit:
        raise Rejected(422, "Amount exceeds Circle total limit")

    from app.models import Account

    primary_acc = await db.scalar(
        select(Account).where(Account.id == delegation.primary_account_id).with_for_update()
    )
    if not primary_acc:
        raise Rejected(404, "Primary account not found")
    active(primary_acc)
    if amount > primary_acc.balance:
        raise Rejected(409, "Insufficient balance")

    delegation.spent_total += amount
    cp = await get_or_create_counterparty(db, counterparty_type="person", name=vpa, vpa=vpa)
    entry = await record(db, primary_acc, -amount, "transfer")
    entry.channel = "UPI_CIRCLE"
    entry.channel_app = "app"
    entry.counterparty_id = cp.id
    entry.counterparty_vpa = vpa
    entry.rail_reference = f"CIR{secrets.token_hex(6).upper()}"
    entry.description = f"UPI Circle by @{actor} to {vpa}"
    entry.created_at = now
    audit(db, actor, "upi_circle_pay", primary_acc.id)
    await db.commit()
    await db.refresh(entry)
    return entry


async def cash_operation(
    db: AsyncSession,
    actor: str,
    *,
    account_id: int,
    amount: int,
    direction: str,
    channel_app: str,
    point_code: str | None = None,
) -> Entry:
    if amount <= 0:
        raise Rejected(422, "Amount must be positive")
    if channel_app in ("cdm", "agent", "atm") and not point_code:
        raise Rejected(422, f"{channel_app.upper()} requires point_code")

    point = None
    if point_code:
        point = await db.scalar(select(PhysicalPoint).where(PhysicalPoint.code == point_code))
        if not point:
            raise Rejected(404, "Physical point not found")

    account = await owned(db, actor, account_id, lock=True)
    active(account)
    limits = effective_limits(clock.now())["cash"]
    now = clock.now()

    if direction == "deposit":
        cap = (
            int(limits["full_kyc_daily_deposit_cap_paise"])
            if account.kyc_level in ("full", "video")
            else int(limits["min_kyc_daily_deposit_cap_paise"])
        )
        if amount > cap:
            raise Rejected(422, "KYC_LIMIT: Cash deposit exceeds KYC cap")
        entry = await record(db, account, amount, "deposit")
        entry.channel = (
            "CASH_DEP_CDM"
            if channel_app == "cdm"
            else "CASH_DEP_AGENT"
            if channel_app == "agent"
            else "CASH_DEP_BRANCH"
        )
        entry.channel_app = channel_app
        entry.description = f"Cash deposit ({point.code if point else channel_app})"
        entry.created_at = now
    else:
        if amount > account.balance + account.overdraft_limit:
            raise Rejected(409, "INSUFFICIENT_FUNDS")
        entry = await record(db, account, -amount, "withdrawal")
        entry.channel = "ATM_WD" if channel_app == "atm" else "BRANCH_WD"
        entry.channel_app = channel_app
        entry.description = f"Cash withdrawal ({point.code if point else channel_app})"
        entry.created_at = now

        if channel_app == "atm":
            month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
            wd_count = (
                await db.scalar(
                    select(func.count(Entry.id)).where(
                        Entry.account_id == account.id,
                        Entry.channel == "ATM_WD",
                        Entry.created_at >= month_start,
                    )
                )
                or 0
            )
            free_count = int(limits["atm_free_monthly_count"])
            fee_paise = int(limits["atm_fee_paise"])
            if wd_count > free_count and account.balance >= fee_paise:
                fee_entry = await record(db, account, -fee_paise, "withdrawal")
                fee_entry.channel = "BANK_CHARGE"
                fee_entry.channel_app = "system"
                fee_entry.description = "ATM usage fee beyond free limit"
                fee_entry.created_at = now

    audit(db, actor, f"cash_{direction}", account.id)
    await db.commit()
    await db.refresh(entry)
    return entry


async def issue_cheque(
    db: AsyncSession, actor: str, issuer_account_id: int, cheque_no: str, amount: int
) -> Instrument:
    account = await owned(db, actor, issuer_account_id)
    active(account)
    inst = Instrument(
        id=deterministic_id("chq", f"{issuer_account_id}:{cheque_no}"),
        instrument_type="cheque",
        cheque_no=cheque_no,
        issuer_account_id=account.id,
        amount=amount,
        status="issued",
        issued_at=clock.now(),
    )
    db.add(inst)
    audit(db, actor, "cheque_issue", account.id)
    await db.commit()
    await db.refresh(inst)
    return inst


async def deposit_cheque(
    db: AsyncSession, actor: str, payee_account_id: int, cheque_no: str
) -> Instrument:
    payee_acc = await owned(db, actor, payee_account_id)
    active(payee_acc)
    inst = await db.scalar(
        select(Instrument).where(Instrument.cheque_no == cheque_no).with_for_update()
    )
    if not inst:
        raise Rejected(404, "Cheque not found")
    if inst.status != "issued":
        raise Rejected(409, "Cheque already deposited or processed")
    now = clock.now()
    inst.payee_account_id = payee_acc.id
    inst.status = "deposited"
    inst.deposited_at = now

    days = int(effective_limits(now)["cheque"]["clearing_working_days"])
    await clock.schedule_job(
        db,
        "cheque_clear",
        now + timedelta(days=days),
        {"instrument_id": inst.id},
        job_id=f"chq_clr_{inst.id}",
    )
    audit(db, actor, "cheque_deposit", payee_acc.id)
    await db.commit()
    await db.refresh(inst)
    return inst


async def clear_cheque_job(db: AsyncSession, payload: dict[str, Any]) -> None:
    from app.models import Account

    inst = await db.scalar(
        select(Instrument).where(Instrument.id == payload["instrument_id"]).with_for_update()
    )
    if not inst or inst.status != "deposited" or not inst.payee_account_id:
        return
    issuer = await db.scalar(
        select(Account).where(Account.id == inst.issuer_account_id).with_for_update()
    )
    payee = await db.scalar(
        select(Account).where(Account.id == inst.payee_account_id).with_for_update()
    )
    now = clock.now()
    if not issuer or not payee or issuer.balance + issuer.overdraft_limit < inst.amount:
        inst.status = "bounced"
        inst.bounce_reason = "INSUFFICIENT_FUNDS"
        chq_cfg = effective_limits(now)["cheque"]
        issuer_fee = int(chq_cfg["bounce_charge_issuer_paise"])
        if issuer and issuer.balance >= issuer_fee:
            fee_e = await record(db, issuer, -issuer_fee, "withdrawal")
            fee_e.channel = "BOUNCE_CHARGE"
            fee_e.instrument_id = inst.id
            fee_e.description = f"Cheque {inst.cheque_no} bounce charge"
            fee_e.created_at = now
        return

    dr = await record(db, issuer, -inst.amount, "transfer")
    dr.channel = "CHEQUE_OUT"
    dr.instrument_id = inst.id
    dr.rail_reference = inst.cheque_no
    dr.description = f"Cheque {inst.cheque_no} cleared"
    dr.created_at = now

    cr = await record(db, payee, inst.amount, "transfer")
    cr.channel = "CHEQUE_IN"
    cr.instrument_id = inst.id
    cr.rail_reference = inst.cheque_no
    cr.linked_txn_id = dr.id
    dr.linked_txn_id = cr.id
    cr.description = f"Cheque {inst.cheque_no} credited"
    cr.created_at = now

    inst.status = "cleared"
    inst.cleared_at = now


clock.register_handler("cheque_clear", clear_cheque_job)


async def create_wallet(
    db: AsyncSession, actor: str, account_id: int, provider: str = "KamaPay"
) -> Wallet:
    account = await owned(db, actor, account_id)
    active(account)
    w = Wallet(
        id=deterministic_id("wal", f"{actor}:{account_id}:{provider}"),
        person_id=account.person_id,
        linked_bank_account_id=account.id,
        provider=provider,
        kyc_tier=account.kyc_level,
        balance=0,
        monthly_loaded=0,
        created_at=clock.now(),
    )
    db.add(w)
    audit(db, actor, "wallet_create", account.id)
    await db.commit()
    await db.refresh(w)
    return w


async def load_wallet(
    db: AsyncSession, actor: str, wallet_id: str, amount: int
) -> Wallet:
    if amount <= 0:
        raise Rejected(422, "Amount must be positive")
    w = await db.scalar(select(Wallet).where(Wallet.id == wallet_id).with_for_update())
    if not w:
        raise Rejected(404, "Wallet not found")
    acc = await owned(db, actor, w.linked_bank_account_id, lock=True)
    active(acc)
    cap_cfg = effective_limits(clock.now())["wallet"]
    cap = (
        int(cap_cfg["full_kyc_monthly_load_cap_paise"])
        if w.kyc_tier in ("full", "video")
        else int(cap_cfg["min_kyc_monthly_load_cap_paise"])
    )
    if w.monthly_loaded + amount > cap:
        raise Rejected(422, "KYC_LIMIT: Wallet monthly load cap exceeded")
    if acc.balance < amount:
        raise Rejected(409, "INSUFFICIENT_FUNDS")

    now = clock.now()
    dr = await record(db, acc, -amount, "transfer")
    dr.channel = "WALLET_LOAD"
    dr.wallet_id = w.id
    dr.description = f"Load wallet {w.provider}"
    dr.created_at = now
    w.balance += amount
    w.monthly_loaded += amount
    audit(db, actor, "wallet_load", acc.id)
    await db.commit()
    await db.refresh(w)
    return w


async def wallet_to_bank(
    db: AsyncSession,
    actor: str,
    wallet_id: str,
    amount: int,
    source_tag: str = "own_money",
) -> Wallet:
    if amount <= 0:
        raise Rejected(422, "Amount must be positive")
    if source_tag not in ("own_money", "customer_money"):
        raise Rejected(422, "Invalid source_tag")
    w = await db.scalar(select(Wallet).where(Wallet.id == wallet_id).with_for_update())
    if not w:
        raise Rejected(404, "Wallet not found")
    if w.balance < amount:
        raise Rejected(409, "Insufficient wallet balance")
    acc = await owned(db, actor, w.linked_bank_account_id, lock=True)
    active(acc)
    now = clock.now()
    w.balance -= amount
    cr = await record(db, acc, amount, "deposit")
    cr.channel = "WALLET_TO_BANK"
    cr.wallet_id = w.id
    cr.source_tag = source_tag
    cr.description = f"Wallet to bank ({source_tag})"
    cr.created_at = now
    audit(db, actor, "wallet_to_bank", acc.id)
    await db.commit()
    await db.refresh(w)
    return w
