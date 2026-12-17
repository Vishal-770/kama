from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query
from sqlalchemy import select

from app.dependencies.auth import DB, Current
from app.models.income import (
    BUSINESS_COST_PURPOSES,
    EARNING_PURPOSES,
    HOUSEHOLD_DEBT_PURPOSES,
    REVIEW_PURPOSES,
    IncomeTransaction,
    TransactionCorrection,
)
from app.services.income_calculation import (
    get_income_graph,
    get_income_summary,
    get_transaction_detail,
)
from app.services.income_reconciliation import (
    import_observations_batch,
    sync_simulator_entries,
)
from app.views.banking import MAX_INT
from app.views.income import (
    CorrectionInput,
    IncomeGraphResponse,
    IncomeImportRequest,
    IncomeImportResult,
    IncomeSummary,
    IncomeTransactionDetail,
)

router = APIRouter(prefix="/income", tags=["income"])
TxID = Annotated[int, Path(gt=0, le=MAX_INT)]
MonthParam = Annotated[
    str | None,
    Query(pattern=r"^\d{4}-\d{2}$", description="Asia/Kolkata calendar month (YYYY-MM)"),
]

CREDIT_ONLY_PURPOSES = EARNING_PURPOSES | {
    "loan_received",
    "repayment_received",
    "gift_received",
    "unknown_credit",
    "possible_return",
}
DEBIT_ONLY_PURPOSES = BUSINESS_COST_PURPOSES | HOUSEHOLD_DEBT_PURPOSES | {"unknown_debit"}


@router.post("/import", response_model=IncomeImportResult)
async def import_income_observations(
    body: IncomeImportRequest, current: Current, db: DB
):
    result = await import_observations_batch(db, current.username, body)
    await db.commit()
    return result


@router.post("/simulator/sync", response_model=IncomeImportResult)
async def sync_simulator_income(current: Current, db: DB):
    synced = await sync_simulator_entries(db, current.username)
    await db.commit()
    return IncomeImportResult(
        imported_count=synced,
        reconciled_count=0,
        duplicate_count=0,
        review_count=0,
        simulator_synced_count=synced,
        transaction_ids=[],
    )


@router.get("/summary", response_model=IncomeSummary)
async def income_summary(
    current: Current, db: DB, month: MonthParam = None
):
    try:
        summary = await get_income_summary(db, current.username, month)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    await db.commit()
    return summary


@router.get("/graph", response_model=IncomeGraphResponse)
async def income_graph(
    current: Current, db: DB, month: MonthParam = None
):
    try:
        graph = await get_income_graph(db, current.username, month)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    await db.commit()
    return graph


@router.get("/transactions/{transaction_id}", response_model=IncomeTransactionDetail)
async def income_transaction_detail(
    transaction_id: TxID, current: Current, db: DB
):
    detail = await get_transaction_detail(db, current.username, transaction_id)
    if detail is None:
        raise HTTPException(404, "Transaction not found")
    return detail


@router.patch(
    "/transactions/{transaction_id}/correction",
    response_model=IncomeTransactionDetail,
)
async def correct_income_transaction(
    transaction_id: TxID, body: CorrectionInput, current: Current, db: DB
):
    tx = await db.scalar(
        select(IncomeTransaction)
        .where(
            IncomeTransaction.id == transaction_id,
            IncomeTransaction.owner == current.username,
        )
        .with_for_update()
    )
    if tx is None:
        raise HTTPException(404, "Transaction not found")

    if tx.direction == "debit" and body.purpose in CREDIT_ONLY_PURPOSES:
        raise HTTPException(
            422, f"Cannot assign credit purpose '{body.purpose}' to a debit transaction"
        )
    if tx.direction == "credit" and body.purpose in DEBIT_ONLY_PURPOSES:
        raise HTTPException(
            422, f"Cannot assign debit purpose '{body.purpose}' to a credit transaction"
        )

    if body.linked_transaction_id is not None:
        if body.linked_transaction_id == tx.id:
            raise HTTPException(422, "A transaction cannot link to itself")
        target_exists = await db.scalar(
            select(IncomeTransaction.id).where(
                IncomeTransaction.id == body.linked_transaction_id,
                IncomeTransaction.owner == current.username,
            )
        )
        if target_exists is None:
            raise HTTPException(404, "Linked transaction not found")
        tx.linked_transaction_id = body.linked_transaction_id

    cleaned_label = (
        body.earning_source_label.strip() or None
        if body.earning_source_label is not None
        else tx.earning_source_label
    )
    cleaned_note = body.note.strip() or None if body.note is not None else None

    db.add(
        TransactionCorrection(
            owner=current.username,
            transaction_id=tx.id,
            changed_by=current.username,
            previous_purpose=tx.purpose,
            new_purpose=body.purpose,
            previous_label=tx.earning_source_label,
            new_label=cleaned_label,
            note=cleaned_note,
        )
    )

    tx.purpose = body.purpose
    tx.earning_source_label = cleaned_label
    tx.is_user_corrected = True
    if body.purpose in REVIEW_PURPOSES:
        tx.review_status = "needs_review"
        tx.review_reason = body.purpose
    elif body.resolve_review:
        tx.review_status = "resolved"
        tx.review_reason = None

    await db.commit()
    detail = await get_transaction_detail(db, current.username, tx.id)
    assert detail is not None
    return detail
