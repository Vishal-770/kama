from __future__ import annotations

import hashlib
import json
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config_loader import config_version_hash, get_config, to_ist_iso
from app.models import (
    Account,
    BureauEnquiry,
    BureauTradeline,
    DatasetRun,
    Entry,
    ExternalAccount,
    IdentityDocument,
    Institution,
    NoiseLog,
    Person,
    PersonTruth,
    TxnLabel,
)
from app.services.banking import Rejected
from app.services.clock import clock
from app.services.v3_foundations import (
    assert_data_only,
    deterministic_id,
    get_or_create_counterparty,
    reconcile_ledger,
)
from app.services.v3_identity import (
    gstin_check_char,
    hash_identifier,
    verhoeff_check_digit,
)

REPORTS_DIR = Path(__file__).resolve().parents[2] / "reports"


def _seeded_aadhaar(rng: random.Random) -> str:
    prefix = rng.choice(["0", "1"])
    body = prefix + "".join(str(rng.randint(0, 9)) for _ in range(10))
    return body + verhoeff_check_digit(body)


def _seeded_pan(rng: random.Random) -> str:
    digits = "".join(str(rng.randint(0, 9)) for _ in range(4))
    return f"ZZZPZ{digits}A"


def _seeded_gstin(pan: str, state_code: str = "29") -> str:
    first14 = f"{state_code}{pan}1Z"
    return first14 + gstin_check_char(first14)


async def generate_person(
    db: AsyncSession,
    *,
    persona_name: str,
    seed: int,
    months: int = 12,
    run_id: str | None = None,
) -> dict[str, Any]:
    personas = get_config("personas")["personas"]
    if persona_name not in personas:
        raise Rejected(422, f"Unknown persona: {persona_name}")
    p_cfg = personas[persona_name]
    rng = random.Random(seed)
    now = clock.now()
    start = now - timedelta(days=30 * months)

    pid = f"per_{hashlib.sha256(f'{persona_name}:{seed}'.encode()).hexdigest()[:14]}"
    existing = await db.get(Person, pid)
    if existing:
        return {"person_id": pid, "accounts": [], "txns": 0, "reused": True}

    person = Person(
        id=pid,
        full_name=f"Sandbox {persona_name.replace('_', ' ').title()} {seed % 1000}",
        state="Karnataka",
        district="Bengaluru",
        pin_code="560001",
        language="en",
        occupation_tag=persona_name,
        income_pattern=p_cfg["income_pattern"],
        kyc_level="full" if "C" in p_cfg["accounts"] else "min",
        first_account_opened_on=start.date(),
    )
    db.add(person)
    await db.flush()

    aadhaar = _seeded_aadhaar(rng)
    pan = _seeded_pan(rng)
    db.add(
        IdentityDocument(
            id=deterministic_id("doc", f"{pid}:aadhaar"),
            person_id=pid,
            doc_type="aadhaar_type_id",
            number_last4=aadhaar[-4:],
            number_hash=hash_identifier(aadhaar),
            name_on_document=person.full_name,
            verification_status="simulated_verified",
            is_primary_proof=True,
            is_synthetic=True,
        )
    )
    db.add(
        IdentityDocument(
            id=deterministic_id("doc", f"{pid}:pan"),
            person_id=pid,
            doc_type="pan",
            number_last4=pan[-4:],
            number_hash=hash_identifier(pan),
            name_on_document=person.full_name,
            verification_status="simulated_verified",
            is_synthetic=True,
        )
    )

    accounts: list[Account] = []
    for idx, code in enumerate(p_cfg["accounts"]):
        acc = Account(
            owner=None,
            person_id=pid,
            account_code=code,
            product_type=f"sim_{code.lower()}",
            nickname=f"{persona_name[:12]} {code}",
            kyc_level=person.kyc_level,
            opened_on=start.date(),
            balance=0,
            currency="INR",
            status="active",
        )
        db.add(acc)
        accounts.append(acc)
    await db.flush()

    primary = accounts[0]
    monthly_series: dict[str, int] = {}
    txns_created = 0
    obligations_total = 0

    cp_employer = await get_or_create_counterparty(
        db, counterparty_type="platform", name=f"Payer {persona_name}", vpa=f"{persona_name}@kama"
    )
    cp_shop = await get_or_create_counterparty(
        db, counterparty_type="merchant", name="Kirana Store", vpa="kirana@kama", mcc="5411"
    )

    for m in range(months):
        ts = start + timedelta(days=30 * m + 1)
        mult = p_cfg["seasonality"][m % 12]
        base_inc = rng.randint(p_cfg["monthly_income_min_paise"], p_cfg["monthly_income_max_paise"])
        inc_amt = int(base_inc * mult)
        expense_amt = int(inc_amt * rng.uniform(0.45, 0.75))

        primary.balance += inc_amt
        e_in = Entry(
            account_id=primary.id,
            person_id=pid,
            amount=inc_amt,
            category="deposit",
            channel="UPI_P2P" if p_cfg["income_pattern"] == "per_task" else "NEFT",
            channel_app="app",
            counterparty_id=cp_employer.id,
            counterparty_type=cp_employer.counterparty_type,
            counterparty_vpa=cp_employer.vpa,
            rail_reference=f"SIM{seed}{m:02d}CR",
            description=f"Monthly {persona_name} income",
            narration_raw=f"CR/{persona_name.upper()}/M{m+1}",
            balance_after=primary.balance,
            status="success",
            created_at=ts,
            initiated_at=ts,
            value_date=ts.date(),
            settled_at=ts,
        )
        db.add(e_in)
        await db.flush()
        db.add(
            TxnLabel(
                txn_id=e_in.id,
                run_id=run_id,
                true_class="I1" if p_cfg["income_pattern"] in ("steady", "benefit_based") else "I2",
                true_income_source_id=cp_employer.id,
                is_fraud=False,
            )
        )
        monthly_series[ts.strftime("%Y-%m")] = inc_amt
        txns_created += 1

        primary.balance -= expense_amt
        e_out = Entry(
            account_id=primary.id,
            person_id=pid,
            amount=-expense_amt,
            category="withdrawal",
            channel="UPI_P2M",
            channel_app="qr",
            counterparty_id=cp_shop.id,
            counterparty_type="merchant",
            counterparty_vpa=cp_shop.vpa,
            mcc="5411",
            merchant_name=cp_shop.name,
            rail_reference=f"SIM{seed}{m:02d}DR",
            description="Household & business expenses",
            narration_raw=f"UPI/DR/{cp_shop.vpa}",
            balance_after=primary.balance,
            status="success",
            created_at=ts + timedelta(days=5),
            initiated_at=ts + timedelta(days=5),
            value_date=(ts + timedelta(days=5)).date(),
            settled_at=ts + timedelta(days=5),
        )
        db.add(e_out)
        await db.flush()
        db.add(
            TxnLabel(
                txn_id=e_out.id,
                run_id=run_id,
                true_class="O1",
                is_fraud=False,
            )
        )
        obligations_total += expense_amt // months
        txns_created += 1

    # Add Bureau rows for credit-holding personas
    if any(c in ("L1", "L2", "L3") for c in p_cfg["accounts"]):
        db.add(
            BureauTradeline(
                id=deterministic_id("tl", f"{pid}:1"),
                person_id=pid,
                sanctioned_limit=5_000_000,
                current_balance=1_200_000,
                dpd_bucket="0",
            )
        )
        db.add(
            BureauEnquiry(
                id=deterministic_id("enq", f"{pid}:1"),
                person_id=pid,
                purpose="loan",
                amount_requested=5_000_000,
            )
        )

    floor_val = min(monthly_series.values()) if monthly_series else 0
    db.add(
        PersonTruth(
            person_id=pid,
            run_id=run_id,
            persona=persona_name,
            true_monthly_income_series=monthly_series,
            true_lean_month_floor_paise=floor_val,
            true_obligations_paise=obligations_total,
            will_default=False,
            months_simulated=months,
        )
    )
    await db.flush()
    return {
        "person_id": pid,
        "accounts": [a.id for a in accounts],
        "txns": txns_created,
        "reused": False,
    }


async def generate_population(
    db: AsyncSession,
    *,
    persona_mix: dict[str, float],
    count: int,
    seed: int,
    dataset_role: str = "train",
    months: int = 12,
) -> DatasetRun:
    if dataset_role == "holdout":
        existing_train = await db.scalar(
            select(DatasetRun).where(
                DatasetRun.dataset_role == "train", DatasetRun.seed == seed
            )
        )
        if existing_train:
            raise Rejected(422, "Holdout dataset must use a different seed from train")

    run_id = f"run_{dataset_role}_{seed}_{hashlib.sha256(str(sorted(persona_mix.items())).encode()).hexdigest()[:8]}"
    now = clock.now()
    persona_names = list(persona_mix.keys())
    weights = [persona_mix[k] for k in persona_names]
    rng = random.Random(seed)
    counts_by_persona: dict[str, int] = {k: 0 for k in persona_names}

    for idx in range(count):
        chosen = rng.choices(persona_names, weights=weights, k=1)[0]
        counts_by_persona[chosen] += 1
        await generate_person(
            db,
            persona_name=chosen,
            seed=seed * 100000 + idx,
            months=months,
            run_id=run_id,
        )

    recon = await reconcile_ledger(db)
    lint = await assert_data_only(db)

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    report_path = REPORTS_DIR / f"{run_id}.json"
    report_data = {
        "run_id": run_id,
        "seed": seed,
        "dataset_role": dataset_role,
        "population_size": count,
        "counts_by_persona": counts_by_persona,
        "reconciliation": recon,
        "data_only_lint": lint,
    }
    report_path.write_text(json.dumps(report_data, indent=2), encoding="utf-8")

    run = DatasetRun(
        id=run_id,
        seed=seed,
        schema_version="v3.0",
        config_version_hash=config_version_hash(),
        dataset_role=dataset_role,
        persona_mix=persona_mix,
        population_size=count,
        history_months=months,
        clock_start=now - timedelta(days=30 * months),
        clock_end=now,
        reconciliation_passed=recon["passed"],
        data_only_lint_passed=lint["passed"],
        generation_report_ref=str(report_path),
    )
    db.add(run)
    await db.commit()
    await db.refresh(run)
    return run


async def inject_fraud(
    db: AsyncSession,
    *,
    pattern: str,
    account_id: int,
    seed: int,
    intensity: int = 3,
) -> dict[str, Any]:
    enums = get_config("enums")["fraud_pattern"]
    if pattern not in enums:
        raise Rejected(422, f"Unsupported fraud_pattern: {pattern}")

    acc = await db.scalar(select(Account).where(Account.id == account_id).with_for_update())
    if not acc:
        raise Rejected(404, "Account not found")

    rng = random.Random(seed)
    now = clock.now()
    group_id = deterministic_id("fg", f"{pattern}:{account_id}:{seed}")
    created_ids: list[int] = []

    for i in range(intensity):
        amt = 4900000 if pattern == "structuring" else 100000 * rng.randint(1, 5)
        is_debit = pattern in ("pass_through", "account_takeover") and i % 2 == 1
        delta = -min(amt, max(0, acc.balance)) if is_debit else amt
        acc.balance += delta
        e = Entry(
            account_id=acc.id,
            person_id=acc.person_id,
            amount=delta,
            category="withdrawal" if delta < 0 else "deposit",
            channel="CASH_DEP_CDM" if pattern == "structuring" else "UPI_P2P",
            channel_app="cdm" if pattern == "structuring" else "app",
            device_id=f"dev_shared_{seed}" if pattern == "shared_device" else None,
            rail_reference=f"FRD{seed}{i}",
            description=f"Simulated {pattern} #{i+1}",
            balance_after=acc.balance,
            status="success",
            created_at=now + timedelta(minutes=i * 2),
        )
        db.add(e)
        await db.flush()
        db.add(
            TxnLabel(
                txn_id=e.id,
                true_class="F",
                is_fraud=True,
                fraud_pattern=pattern,
                fraud_group_id=group_id,
            )
        )
        created_ids.append(e.id)

    await db.commit()
    return {"fraud_pattern": pattern, "fraud_group_id": group_id, "txn_ids": created_ids}


async def export_transactions(
    db: AsyncSession,
    *,
    mode: str = "clean",
    noise_rate: float = 0.0,
    seed: int = 1,
    limit: int = 500,
) -> dict[str, Any]:
    export_id = deterministic_id("exp", f"{mode}:{noise_rate}:{seed}:{clock.now().isoformat()}")
    rows = list(
        await db.scalars(select(Entry).order_by(Entry.created_at.asc(), Entry.id.asc()).limit(limit))
    )
    rng = random.Random(seed)
    exported: list[dict[str, Any]] = []

    for row in rows:
        item: dict[str, Any] = {
            "txn_id": row.id,
            "account_id": row.account_id,
            "amount_paise": abs(row.amount),
            "direction": "CR" if row.amount >= 0 else "DR",
            "booked_at_ist": to_ist_iso(row.created_at),
            "channel": row.channel,
            "narration": row.narration_raw or row.description,
            "balance_after_paise": row.balance_after,
            "rail_reference": row.rail_reference,
        }
        if mode == "clean":
            item.update(
                {
                    "device_id": row.device_id,
                    "geo_lat": row.geo_lat,
                    "geo_lon": row.geo_lon,
                    "mcc": row.mcc,
                    "counterparty_type": row.counterparty_type,
                }
            )
        if noise_rate > 0 and rng.random() < noise_rate:
            orig = item.get("narration")
            item["narration"] = None
            db.add(
                NoiseLog(
                    id=deterministic_id("nl", f"{export_id}:{row.id}"),
                    export_run_id=export_id,
                    txn_id=row.id,
                    noise_type="missing_narration",
                    original_value=str(orig)[:255] if orig else None,
                    noisy_value=None,
                )
            )
        exported.append(item)

    if noise_rate > 0:
        await db.commit()
    return {"export_run_id": export_id, "mode": mode, "count": len(exported), "rows": exported}
