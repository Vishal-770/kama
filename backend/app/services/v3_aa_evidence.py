from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AaAccessLog,
    AaConsent,
    AaSession,
    Account,
    BureauEnquiry,
    BureauTradeline,
    CustomerConfirmation,
    Entry,
    ExternalAccount,
    SelfDeclaredCash,
)
from app.services.banking import Rejected, audit
from app.services.clock import clock
from app.services.v3_foundations import deterministic_id, get_or_create_person


async def create_aa_consent(
    db: AsyncSession,
    actor: str,
    *,
    purpose: str,
    fi_types: list[str],
    fip_ids: list[str],
    date_from,
    date_to,
    expires_hours: int = 24,
) -> AaConsent:
    person = await get_or_create_person(db, actor)
    now = clock.now()
    cid = deterministic_id("aac", f"{person.id}:{purpose}:{now.isoformat()}")
    consent = AaConsent(
        id=cid,
        person_id=person.id,
        purpose=purpose,
        fi_types=fi_types,
        fip_ids=fip_ids,
        date_from=date_from,
        date_to=date_to,
        status="pending",
        expires_at=now + timedelta(hours=expires_hours),
        created_at=now,
    )
    db.add(consent)
    audit(db, actor, "aa_consent_create", 0)
    await db.commit()
    await db.refresh(consent)
    return consent


async def approve_aa_consent(
    db: AsyncSession, actor: str, consent_id: str, *, approve: bool
) -> AaConsent:
    person = await get_or_create_person(db, actor)
    consent = await db.scalar(
        select(AaConsent)
        .where(AaConsent.id == consent_id, AaConsent.person_id == person.id)
        .with_for_update()
    )
    if not consent:
        raise Rejected(404, "AA consent not found")
    now = clock.now()
    if approve:
        if consent.status != "pending":
            raise Rejected(409, "Consent is not pending")
        consent.status = "active"
        consent.approved_at = now
    else:
        consent.status = "revoked"
        consent.revoked_at = now
    audit(db, actor, "aa_consent_approve" if approve else "aa_consent_revoke", 0)
    await db.commit()
    await db.refresh(consent)
    return consent


async def fetch_aa_data(
    db: AsyncSession, actor: str, consent_id: str, *, mode: str = "aa_realistic"
) -> dict[str, Any]:
    person = await get_or_create_person(db, actor)
    consent = await db.scalar(
        select(AaConsent).where(
            AaConsent.id == consent_id, AaConsent.person_id == person.id
        )
    )
    if not consent:
        raise Rejected(404, "AA consent not found")
    now = clock.now()
    if consent.status != "active" or consent.expires_at <= now:
        raise Rejected(403, "AA consent is not active or has expired")

    accounts = list(
        await db.scalars(select(Account).where(Account.person_id == person.id))
    )
    acc_ids = [a.id for a in accounts]
    entries = []
    if acc_ids:
        entries = list(
            await db.scalars(
                select(Entry)
                .where(
                    Entry.account_id.in_(acc_ids),
                    Entry.created_at >= consent.date_from,
                    Entry.created_at <= consent.date_to,
                )
                .order_by(Entry.created_at.asc(), Entry.id.asc())
            )
        )

    rows = []
    for e in entries:
        if e.fip_id and e.fip_id not in consent.fip_ids:
            continue
        item: dict[str, Any] = {
            "txn_id": e.id,
            "account_id": e.account_id,
            "amount_paise": abs(e.amount),
            "direction": "CR" if e.amount >= 0 else "DR",
            "booked_at": e.created_at.isoformat(),
            "mode": e.channel,
            "balance_after_paise": e.balance_after,
            "narration": e.narration_raw or e.description,
            "rail_reference": e.rail_reference,
        }
        if mode == "clean":
            item.update(
                {
                    "device_id": e.device_id,
                    "geo_lat": e.geo_lat,
                    "geo_lon": e.geo_lon,
                    "mcc": e.mcc,
                    "counterparty_type": e.counterparty_type,
                }
            )
        rows.append(item)

    db.add(
        AaAccessLog(
            id=deterministic_id("aal", f"{consent.id}:{now.isoformat()}"),
            consent_id=consent.id,
            export_mode=mode,
            rows_returned=len(rows),
            accessed_at=now,
        )
    )
    audit(db, actor, "aa_fi_fetch", 0)
    await db.commit()
    return {"consent_id": consent.id, "mode": mode, "accounts": len(accounts), "transactions": rows}


async def create_confirmation(
    db: AsyncSession,
    actor: str,
    *,
    payee_person_id: str,
    amount: int,
    paid_date: date,
) -> CustomerConfirmation:
    payer = await get_or_create_person(db, actor)
    matched = await db.scalar(
        select(Entry.id)
        .where(
            Entry.person_id == payee_person_id,
            Entry.amount == amount,
        )
        .limit(1)
    )
    conf = CustomerConfirmation(
        id=deterministic_id("cnf", f"{payer.id}:{payee_person_id}:{amount}:{paid_date}"),
        payer_person_id=payer.id,
        payee_person_id=payee_person_id,
        amount=amount,
        paid_date=paid_date,
        matched_txn_id=matched,
        created_at=clock.now(),
    )
    db.add(conf)
    audit(db, actor, "confirmation_create", 0)
    await db.commit()
    await db.refresh(conf)
    return conf
