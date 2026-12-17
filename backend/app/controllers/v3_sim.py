from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.dependencies.admin import require_sim_admin
from app.dependencies.auth import DB
from app.models import (
    BureauEnquiry,
    BureauTradeline,
    DatasetRun,
    IdentityConflict,
    NoiseLog,
    PersonTruth,
    TxnLabel,
)
from app.services import v3_foundations as found_svc
from app.services import v3_simulator as sim_svc
from app.services.banking import Rejected
from app.services.clock import clock
from app.views.v3 import (
    ClockAdvance,
    FraudInjectRequest,
    PersonaGenRequest,
    PopulationGenRequest,
)

router = APIRouter(
    prefix="/sim",
    tags=["simulator-admin"],
    dependencies=[Depends(require_sim_admin)],
)


@router.post("/seed-institutions")
async def seed_institutions(db: DB):
    return await found_svc.seed_institutions_and_points(db)


@router.get("/clock")
async def get_clock():
    return {"clock_utc": clock.now().isoformat(), "simulated": clock.is_simulated()}


@router.post("/clock/advance")
async def advance_clock(body: ClockAdvance, db: DB):
    return await clock.advance(
        db, days=body.days, hours=body.hours, minutes=body.minutes
    )


@router.post("/clock/reset")
async def reset_clock():
    clock.reset_real()
    return {"clock_utc": clock.now().isoformat(), "simulated": False}


@router.post("/personas/generate", status_code=201)
async def gen_persona(body: PersonaGenRequest, db: DB):
    res = await sim_svc.generate_person(
        db, persona_name=body.persona_name, seed=body.seed, months=body.months
    )
    await db.commit()
    return res


@router.post("/population/generate", status_code=201)
async def gen_population(body: PopulationGenRequest, db: DB):
    run = await sim_svc.generate_population(
        db,
        persona_mix=body.persona_mix,
        count=body.count,
        seed=body.seed,
        dataset_role=body.dataset_role,
        months=body.months,
    )
    return {
        "run_id": run.id,
        "dataset_role": run.dataset_role,
        "population_size": run.population_size,
        "config_version_hash": run.config_version_hash,
        "reconciliation_passed": run.reconciliation_passed,
        "data_only_lint_passed": run.data_only_lint_passed,
    }


@router.post("/fraud/inject", status_code=201)
async def inject_fraud(body: FraudInjectRequest, db: DB):
    return await sim_svc.inject_fraud(
        db,
        pattern=body.pattern,
        account_id=body.account_id,
        seed=body.seed,
        intensity=body.intensity,
    )


@router.get("/reconcile")
async def reconcile(db: DB):
    return await found_svc.reconcile_ledger(db)


@router.get("/data-only-lint")
async def data_only_lint(db: DB):
    return await found_svc.assert_data_only(db)


@router.get("/runs")
async def list_runs(db: DB):
    rows = list(await db.scalars(select(DatasetRun).order_by(DatasetRun.created_at.desc())))
    return [
        {
            "id": r.id,
            "seed": r.seed,
            "dataset_role": r.dataset_role,
            "population_size": r.population_size,
            "reconciliation_passed": r.reconciliation_passed,
            "data_only_lint_passed": r.data_only_lint_passed,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/runs/{run_id}")
async def get_run(run_id: str, db: DB):
    run = await db.get(DatasetRun, run_id)
    if not run:
        raise Rejected(404, "DatasetRun not found")
    return run


@router.get("/labels/export")
async def export_labels(db: DB, limit: int = Query(default=1000, ge=1, le=10000)):
    rows = list(await db.scalars(select(TxnLabel).order_by(TxnLabel.txn_id.asc()).limit(limit)))
    return [
        {
            "txn_id": r.txn_id,
            "true_class": r.true_class,
            "true_subtype": r.true_subtype,
            "is_fraud": r.is_fraud,
            "fraud_pattern": r.fraud_pattern,
            "fraud_group_id": r.fraud_group_id,
        }
        for r in rows
    ]


@router.get("/truth/{person_id}")
async def get_person_truth(person_id: str, db: DB):
    row = await db.get(PersonTruth, person_id)
    if not row:
        raise Rejected(404, "PersonTruth not found")
    return {
        "person_id": row.person_id,
        "persona": row.persona,
        "true_monthly_income_series": row.true_monthly_income_series,
        "true_lean_month_floor_paise": row.true_lean_month_floor_paise,
        "true_obligations_paise": row.true_obligations_paise,
        "will_default": row.will_default,
    }


@router.get("/export")
async def export_data(
    db: DB,
    mode: str = Query(default="clean"),
    noise_rate: float = Query(default=0.0, ge=0.0, le=1.0),
    seed: int = Query(default=1, ge=1),
):
    return await sim_svc.export_transactions(db, mode=mode, noise_rate=noise_rate, seed=seed)


@router.get("/export/noise-log/{export_id}")
async def get_noise_log(export_id: str, db: DB):
    rows = list(await db.scalars(select(NoiseLog).where(NoiseLog.export_run_id == export_id)))
    return [
        {
            "txn_id": r.txn_id,
            "noise_type": r.noise_type,
            "original_value": r.original_value,
            "noisy_value": r.noisy_value,
        }
        for r in rows
    ]


@router.get("/bureau/{person_id}")
async def get_bureau(person_id: str, db: DB):
    tradelines = list(await db.scalars(select(BureauTradeline).where(BureauTradeline.person_id == person_id)))
    enquiries = list(await db.scalars(select(BureauEnquiry).where(BureauEnquiry.person_id == person_id)))
    return {
        "person_id": person_id,
        "tradelines": [
            {"id": t.id, "sanctioned_limit": t.sanctioned_limit, "current_balance": t.current_balance, "dpd_bucket": t.dpd_bucket}
            for t in tradelines
        ],
        "enquiries": [
            {"id": e.id, "purpose": e.purpose, "amount_requested": e.amount_requested, "created_at": e.created_at}
            for e in enquiries
        ],
    }


@router.get("/identity/conflicts")
async def list_conflicts(db: DB):
    rows = list(await db.scalars(select(IdentityConflict).order_by(IdentityConflict.detected_at.desc())))
    return [
        {
            "id": r.id,
            "conflict_type": r.conflict_type,
            "subject_id": r.subject_id,
            "related_subject_id": r.related_subject_id,
            "details": r.details,
            "status": r.status,
        }
        for r in rows
    ]
