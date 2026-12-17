"""Deterministic Asia/Kolkata monthly income calculation and graph assembly."""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Account, Transfer
from app.models.income import (
    ADJUSTMENT_PURPOSES,
    BUSINESS_COST_PURPOSES,
    EARNING_PURPOSES,
    HOUSEHOLD_DEBT_PURPOSES,
    OTHER_MOVEMENT_PURPOSES,
    REVIEW_PURPOSES,
    SUPPORTED_EVIDENCE_STATUSES,
    IncomeTransaction,
    TransactionCorrection,
    TransactionObservation,
)
from app.services.income_graph import (
    CIRCULAR_FLOW_WINDOW,
    IntermediaryEdge,
    detect_circular_flows,
)
from app.services.income_reconciliation import IST, mask_reference, sync_simulator_entries
from app.views.income import (
    CorrectionItem,
    DuplicateGroupItem,
    EarningsGraphView,
    GraphBucketNode,
    IncomeGraphResponse,
    IncomeSummary,
    IncomeTransactionDetail,
    IncomeTransactionItem,
    ObservationItem,
    OtherMovementView,
    ReviewGraphView,
)

def resolve_ist_month_bounds(
    month: str | None,
) -> tuple[str, datetime, datetime, datetime]:
    """
    Resolve YYYY-MM in Asia/Kolkata into:
    (month_str, start_utc, end_inclusive_utc, next_month_start_utc).
    """
    if month is None:
        now_ist = datetime.now(IST)
        year, mon = now_ist.year, now_ist.month
    else:
        parts = month.strip().split("-")
        if len(parts) != 2 or not (parts[0].isdigit() and parts[1].isdigit()):
            raise ValueError("Month must be in YYYY-MM format")
        year, mon = int(parts[0]), int(parts[1])
        if not (2000 <= year <= 2100 and 1 <= mon <= 12):
            raise ValueError("Month out of valid range")

    start_ist = datetime(year, mon, 1, 0, 0, 0, tzinfo=IST)
    if mon == 12:
        next_ist = datetime(year + 1, 1, 1, 0, 0, 0, tzinfo=IST)
    else:
        next_ist = datetime(year, mon + 1, 1, 0, 0, 0, tzinfo=IST)

    start_utc = start_ist.astimezone(UTC)
    next_utc = next_ist.astimezone(UTC)
    end_inclusive_utc = next_utc - timedelta(microseconds=1)
    return f"{year:04d}-{mon:02d}", start_utc, end_inclusive_utc, next_utc


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _tx_to_item(
    tx: IncomeTransaction, obs_count: int
) -> IncomeTransactionItem:
    return IncomeTransactionItem(
        id=tx.id,
        currency="INR",
        direction=tx.direction,  # type: ignore[arg-type]
        amount=tx.amount,
        transaction_at=tx.transaction_at,
        time_precision=tx.time_precision,  # type: ignore[arg-type]
        primary_source=tx.primary_source,  # type: ignore[arg-type]
        evidence_status=tx.evidence_status,
        is_supported=tx.evidence_status in SUPPORTED_EVIDENCE_STATUSES,
        purpose=tx.purpose,  # type: ignore[arg-type]
        earning_source_label=tx.earning_source_label,
        rule_purpose=tx.rule_purpose,
        is_user_corrected=tx.is_user_corrected,
        review_status=tx.review_status,
        review_reason=tx.review_reason,
        reference_type=tx.reference_type,
        masked_reference=mask_reference(tx.reference_value),
        account_hint=tx.account_hint,
        counterparty_hint=tx.counterparty_hint,
        linked_transaction_id=tx.linked_transaction_id,
        duplicate_group_id=tx.duplicate_group_id,
        observation_count=obs_count,
    )


def _summarize_evidence(items: list[IncomeTransaction]) -> str:
    if not items:
        return "none"
    statuses = {t.evidence_status for t in items}
    if statuses == {"corroborated"}:
        return "corroborated"
    if statuses <= SUPPORTED_EVIDENCE_STATUSES:
        return "supported"
    if statuses == {"gpay_only"}:
        return "gpay_only"
    return "mixed_evidence"


def _purpose_label(purpose: str) -> str:
    labels = {
        "salary": "Salary",
        "sales": "Sales",
        "gig_payout": "Gig Payouts",
        "freelance": "Freelance",
        "business_cost": "Business Costs",
        "loan_received": "Loans Received",
        "repayment_received": "Repayments Received",
        "gift_received": "Gifts Received",
        "own_account_transfer": "Own-Account Transfers",
        "cash_deposit": "Cash Deposits",
        "household_spend": "Household Spending",
        "debt_payment": "Debt Payments",
        "refund": "Linked Refunds & Reversals",
        "reversal": "Linked Reversals",
    }
    return labels.get(purpose, purpose.replace("_", " ").title())


async def _load_period_context(
    db: AsyncSession, owner: str, month: str | None
):
    month_str, start_utc, end_inclusive_utc, next_utc = resolve_ist_month_bounds(
        month
    )
    await sync_simulator_entries(db, owner)

    lookback_utc = start_utc - CIRCULAR_FLOW_WINDOW
    recent_txs = (
        await db.scalars(
            select(IncomeTransaction)
            .where(
                IncomeTransaction.owner == owner,
                IncomeTransaction.transaction_at >= lookback_utc,
                IncomeTransaction.transaction_at < next_utc,
            )
            .order_by(IncomeTransaction.transaction_at.desc(), IncomeTransaction.id.desc())
        )
    ).all()

    tx_by_id: dict[int, IncomeTransaction] = {t.id: t for t in recent_txs}

    # Fetch any cross-month linked originals referenced by period adjustments.
    missing_linked_ids = {
        t.linked_transaction_id
        for t in recent_txs
        if t.linked_transaction_id and t.linked_transaction_id not in tx_by_id
    }
    if missing_linked_ids:
        linked_rows = (
            await db.scalars(
                select(IncomeTransaction).where(
                    IncomeTransaction.owner == owner,
                    IncomeTransaction.id.in_(missing_linked_ids),
                )
            )
        ).all()
        for row in linked_rows:
            tx_by_id[row.id] = row

    period_txs = [
        t
        for t in recent_txs
        if start_utc <= _ensure_utc(t.transaction_at) < next_utc
    ]

    all_ids = list(tx_by_id.keys())
    obs_counts: dict[int, int] = {}
    if all_ids:
        count_rows = (
            await db.execute(
                select(
                    TransactionObservation.canonical_transaction_id,
                    func.count(TransactionObservation.id),
                )
                .where(TransactionObservation.canonical_transaction_id.in_(all_ids))
                .group_by(TransactionObservation.canonical_transaction_id)
            )
        ).all()
        obs_counts = {cid: int(cnt) for cid, cnt in count_rows}

    # Load simulator transfer edges as authorized intermediary fixtures if present.
    intermediary_edges: list[IntermediaryEdge] = []
    owner_acc_ids = (
        await db.scalars(
            select(Account.id).where(Account.owner == owner, Account.currency == "INR")
        )
    ).all()
    if owner_acc_ids:
        sim_transfers = (
            await db.execute(
                select(Transfer)
                .where(
                    Transfer.created_at >= lookback_utc,
                    Transfer.created_at < next_utc,
                    Transfer.from_account_id.notin_(owner_acc_ids),
                    Transfer.to_account_id.notin_(owner_acc_ids),
                )
            )
        ).scalars().all()
        if sim_transfers:
            acc_ids = {
                aid
                for tr in sim_transfers
                for aid in (tr.from_account_id, tr.to_account_id)
            }
            acc_owners = dict(
                (
                    await db.execute(
                        select(Account.id, Account.owner).where(Account.id.in_(acc_ids))
                    )
                ).all()
            )
            for tr in sim_transfers:
                f_owner = acc_owners.get(tr.from_account_id)
                t_owner = acc_owners.get(tr.to_account_id)
                if f_owner and t_owner:
                    intermediary_edges.append(
                        IntermediaryEdge(
                            edge_id=f"sim_tr:{tr.id}",
                            from_party=f_owner,
                            to_party=t_owner,
                            amount=tr.amount,
                            timestamp=tr.created_at,
                            source="bank_simulator",
                            masked_reference=mask_reference(
                                str(tr.reference_number).upper()
                            ),
                            reason="Authorized simulator intermediary transfer",
                        )
                    )

    return (
        month_str,
        start_utc,
        end_inclusive_utc,
        next_utc,
        recent_txs,
        period_txs,
        tx_by_id,
        obs_counts,
        intermediary_edges,
    )


def compute_income_graph_from_records(
    *,
    month_str: str,
    start_utc: datetime,
    end_inclusive_utc: datetime,
    recent_txs: list[IncomeTransaction],
    period_txs: list[IncomeTransaction],
    tx_by_id: dict[int, IncomeTransaction],
    obs_counts: dict[int, int],
    intermediary_edges: list[IntermediaryEdge],
) -> IncomeGraphResponse:
    circular_flows, flagged_return_ids = detect_circular_flows(
        recent_txs,
        period_start_utc=start_utc,
        period_end_utc=end_inclusive_utc,
        intermediary_edges=intermediary_edges,
    )

    total_bank_credits = 0
    gross_earnings = 0
    supported_earnings = 0
    business_costs = 0
    other_movement_total = 0
    review_total = 0
    household_spending = 0
    debt_payments = 0
    refund_adjustments_net = 0

    exact_count = 0
    date_only_count = 0
    observed_only_count = 0

    gross_earnings_ids: list[int] = []
    supported_earnings_ids: list[int] = []
    business_cost_ids: list[int] = []
    other_movement_ids: list[int] = []
    review_ids: list[int] = []

    earning_txs: list[IncomeTransaction] = []
    cost_txs: list[IncomeTransaction] = []
    other_txs: list[IncomeTransaction] = []
    review_txs: list[IncomeTransaction] = []
    unknown_txs: list[IncomeTransaction] = []
    unresolved_adj_txs: list[IncomeTransaction] = []
    dup_groups: dict[str, list[IncomeTransaction]] = defaultdict(list)

    own_transfer_credits: list[IncomeTransaction] = []
    own_transfer_debits: list[IncomeTransaction] = []

    for tx in period_txs:
        if tx.time_precision == "exact":
            exact_count += 1
        elif tx.time_precision == "date_only":
            date_only_count += 1
        else:
            observed_only_count += 1

        if tx.direction == "credit" and tx.purpose not in ADJUSTMENT_PURPOSES:
            total_bank_credits += tx.amount

        is_in_review = (
            tx.review_status == "needs_review"
            or (tx.purpose in REVIEW_PURPOSES and tx.review_status != "resolved")
            or tx.id in flagged_return_ids
        )

        if is_in_review:
            review_txs.append(tx)
            review_ids.append(tx.id)
            if tx.direction == "credit":
                review_total += tx.amount
            if tx.purpose in ADJUSTMENT_PURPOSES:
                unresolved_adj_txs.append(tx)
            elif tx.duplicate_group_id or tx.purpose == "possible_duplicate":
                grp = tx.duplicate_group_id or f"dup:{tx.id}"
                dup_groups[grp].append(tx)
            elif tx.id not in flagged_return_ids:
                unknown_txs.append(tx)
            continue

        if tx.purpose in EARNING_PURPOSES and tx.direction == "credit":
            earning_txs.append(tx)
            gross_earnings += tx.amount
            gross_earnings_ids.append(tx.id)
            if tx.evidence_status in SUPPORTED_EVIDENCE_STATUSES:
                supported_earnings += tx.amount
                supported_earnings_ids.append(tx.id)
            continue

        if tx.purpose in BUSINESS_COST_PURPOSES and tx.direction == "debit":
            cost_txs.append(tx)
            business_costs += tx.amount
            business_cost_ids.append(tx.id)
            continue

        if tx.purpose in OTHER_MOVEMENT_PURPOSES:
            other_txs.append(tx)
            other_movement_ids.append(tx.id)
            if tx.direction == "credit":
                other_movement_total += tx.amount
            if tx.purpose == "own_account_transfer":
                if tx.direction == "credit":
                    own_transfer_credits.append(tx)
                else:
                    own_transfer_debits.append(tx)
            continue

        if tx.purpose in HOUSEHOLD_DEBT_PURPOSES:
            other_txs.append(tx)
            if tx.purpose == "household_spend":
                household_spending += tx.amount
            else:
                debt_payments += tx.amount
            continue

        if tx.purpose in ADJUSTMENT_PURPOSES:
            original = (
                tx_by_id.get(tx.linked_transaction_id)
                if tx.linked_transaction_id
                else None
            )
            if original is None:
                review_txs.append(tx)
                review_ids.append(tx.id)
                unresolved_adj_txs.append(tx)
                if tx.direction == "credit":
                    review_total += tx.amount
                continue

            # Explicit settlement-month adjustment rule for same-month & cross-month refunds/reversals.
            if original.purpose in EARNING_PURPOSES and tx.direction == "debit":
                earning_txs.append(tx)
                gross_earnings -= tx.amount
                gross_earnings_ids.append(tx.id)
                if original.evidence_status in SUPPORTED_EVIDENCE_STATUSES:
                    supported_earnings -= tx.amount
                    supported_earnings_ids.append(tx.id)
                refund_adjustments_net -= tx.amount
            elif original.purpose in BUSINESS_COST_PURPOSES and tx.direction == "credit":
                cost_txs.append(tx)
                business_costs -= tx.amount
                business_cost_ids.append(tx.id)
                refund_adjustments_net += tx.amount
            else:
                other_txs.append(tx)
                other_movement_ids.append(tx.id)
                refund_adjustments_net += (
                    tx.amount if tx.direction == "credit" else -tx.amount
                )

    # Offset matched own-account transfer debit+credit pairs in consolidated cash flow.
    transfer_pair_offset = 0
    unmatched_debits = list(own_transfer_debits)
    for cr in own_transfer_credits:
        pair_idx = next(
            (
                idx
                for idx, db_tx in enumerate(unmatched_debits)
                if (
                    db_tx.id == cr.linked_transaction_id
                    or cr.id == db_tx.linked_transaction_id
                    or db_tx.amount == cr.amount
                )
            ),
            None,
        )
        if pair_idx is not None:
            matched_db = unmatched_debits.pop(pair_idx)
            transfer_pair_offset += min(cr.amount, matched_db.amount)

    non_review_credits = sum(
        t.amount
        for t in period_txs
        if t.direction == "credit"
        and t not in review_txs
    )
    non_review_debits = sum(
        t.amount
        for t in period_txs
        if t.direction == "debit"
        and t not in review_txs
    )
    consolidated_cash_flow = non_review_credits - non_review_debits

    estimated_net_earnings = gross_earnings - business_costs
    unsupported_earnings = max(0, gross_earnings - supported_earnings)
    missing_cost_coverage = business_costs == 0 and gross_earnings > 0
    partial_evidence_coverage = unsupported_earnings > 0

    summary = IncomeSummary(
        month=month_str,
        period_start=start_utc,
        period_end=end_inclusive_utc,
        total_bank_credits=total_bank_credits,
        gross_earnings=gross_earnings,
        supported_earnings=supported_earnings,
        unsupported_earnings=unsupported_earnings,
        business_costs=business_costs,
        estimated_net_earnings=estimated_net_earnings,
        other_movement_total=other_movement_total,
        review_total=review_total,
        household_spending=household_spending,
        debt_payments=debt_payments,
        transfer_pair_offset=transfer_pair_offset,
        consolidated_cash_flow=consolidated_cash_flow,
        refund_adjustments_net=refund_adjustments_net,
        exact_timestamp_count=exact_count,
        date_only_timestamp_count=date_only_count,
        observed_only_timestamp_count=observed_only_count,
        missing_cost_coverage=missing_cost_coverage,
        partial_evidence_coverage=partial_evidence_coverage,
        gross_earnings_ids=gross_earnings_ids,
        supported_earnings_ids=supported_earnings_ids,
        business_cost_ids=business_cost_ids,
        other_movement_ids=other_movement_ids,
        review_ids=review_ids,
    )

    # Earnings graph nodes grouped by source label / purpose
    source_groups: dict[str, list[IncomeTransaction]] = defaultdict(list)
    for tx in earning_txs:
        if tx.purpose in ADJUSTMENT_PURPOSES:
            orig = tx_by_id.get(tx.linked_transaction_id or -1)
            label = (
                (orig.earning_source_label or _purpose_label(orig.purpose))
                if orig
                else "Earning Adjustment"
            )
            source_groups[f"adj:{label}"].append(tx)
        else:
            label = tx.earning_source_label or _purpose_label(tx.purpose)
            source_groups[label].append(tx)

    source_nodes: list[GraphBucketNode] = []
    for key, items in source_groups.items():
        if key.startswith("adj:"):
            label = f"{key[4:]} (Adjustment)"
            amt = -sum(i.amount for i in items)
            sup_amt = amt
        else:
            label = key
            amt = sum(i.amount for i in items)
            sup_amt = sum(
                i.amount
                for i in items
                if i.evidence_status in SUPPORTED_EVIDENCE_STATUSES
            )
        source_nodes.append(
            GraphBucketNode(
                key=key,
                label=label,
                amount=amt,
                supported_amount=sup_amt,
                transaction_count=len(items),
                evidence_summary=_summarize_evidence(items),
                transaction_ids=[i.id for i in items],
            )
        )
    source_nodes.sort(key=lambda n: n.amount, reverse=True)

    cost_nodes: list[GraphBucketNode] = []
    if cost_txs:
        cost_groups: dict[str, list[IncomeTransaction]] = defaultdict(list)
        for tx in cost_txs:
            label = (
                "Refund on Business Cost"
                if tx.purpose in ADJUSTMENT_PURPOSES
                else (tx.earning_source_label or "Business Cost")
            )
            cost_groups[label].append(tx)
        for label, items in cost_groups.items():
            amt = sum(
                -i.amount if i.purpose in ADJUSTMENT_PURPOSES else i.amount
                for i in items
            )
            cost_nodes.append(
                GraphBucketNode(
                    key=f"cost:{label}",
                    label=label,
                    amount=amt,
                    supported_amount=amt,
                    transaction_count=len(items),
                    evidence_summary=_summarize_evidence(items),
                    transaction_ids=[i.id for i in items],
                )
            )

    earnings_view = EarningsGraphView(
        sources=source_nodes,
        gross_earnings=gross_earnings,
        supported_earnings=supported_earnings,
        business_costs=business_costs,
        estimated_net_earnings=estimated_net_earnings,
        cost_items=cost_nodes,
        transactions=[_tx_to_item(t, obs_counts.get(t.id, 1)) for t in earning_txs],
    )

    # Other movement buckets
    other_groups: dict[str, list[IncomeTransaction]] = defaultdict(list)
    for tx in other_txs:
        other_groups[tx.purpose].append(tx)

    other_buckets: list[GraphBucketNode] = []
    for purpose_key, items in other_groups.items():
        amt = sum(i.amount for i in items)
        other_buckets.append(
            GraphBucketNode(
                key=purpose_key,
                label=_purpose_label(purpose_key),
                amount=amt,
                supported_amount=sum(
                    i.amount
                    for i in items
                    if i.evidence_status in SUPPORTED_EVIDENCE_STATUSES
                ),
                transaction_count=len(items),
                evidence_summary=_summarize_evidence(items),
                transaction_ids=[i.id for i in items],
            )
        )
    other_buckets.sort(key=lambda b: b.amount, reverse=True)

    other_movement_view = OtherMovementView(
        buckets=other_buckets,
        total_other_movement=other_movement_total,
        transfer_pair_offset=transfer_pair_offset,
        consolidated_cash_flow=consolidated_cash_flow,
        transactions=[_tx_to_item(t, obs_counts.get(t.id, 1)) for t in other_txs],
    )

    duplicate_group_items = [
        DuplicateGroupItem(
            group_id=gid,
            amount=sum(i.amount for i in items),
            reason=items[0].review_reason or "ambiguous_match",
            transaction_ids=[i.id for i in items],
        )
        for gid, items in dup_groups.items()
    ]

    review_view = ReviewGraphView(
        unknown_items=[
            _tx_to_item(t, obs_counts.get(t.id, 1)) for t in unknown_txs
        ],
        duplicate_groups=duplicate_group_items,
        unresolved_adjustments=[
            _tx_to_item(t, obs_counts.get(t.id, 1)) for t in unresolved_adj_txs
        ],
        circular_flows=circular_flows,
        review_total=review_total,
        transactions=[_tx_to_item(t, obs_counts.get(t.id, 1)) for t in review_txs],
    )

    return IncomeGraphResponse(
        summary=summary,
        earnings_view=earnings_view,
        other_movement_view=other_movement_view,
        review_view=review_view,
    )


async def get_income_summary(
    db: AsyncSession, owner: str, month: str | None
) -> IncomeSummary:
    graph = await get_income_graph(db, owner, month)
    return graph.summary


async def get_income_graph(
    db: AsyncSession, owner: str, month: str | None
) -> IncomeGraphResponse:
    (
        month_str,
        start_utc,
        end_inclusive_utc,
        _next_utc,
        recent_txs,
        period_txs,
        tx_by_id,
        obs_counts,
        intermediary_edges,
    ) = await _load_period_context(db, owner, month)
    return compute_income_graph_from_records(
        month_str=month_str,
        start_utc=start_utc,
        end_inclusive_utc=end_inclusive_utc,
        recent_txs=recent_txs,
        period_txs=period_txs,
        tx_by_id=tx_by_id,
        obs_counts=obs_counts,
        intermediary_edges=intermediary_edges,
    )


async def get_transaction_detail(
    db: AsyncSession, owner: str, transaction_id: int
) -> IncomeTransactionDetail | None:
    tx = await db.scalar(
        select(IncomeTransaction).where(
            IncomeTransaction.id == transaction_id,
            IncomeTransaction.owner == owner,
        )
    )
    if tx is None:
        return None

    observations = (
        await db.scalars(
            select(TransactionObservation)
            .where(
                TransactionObservation.canonical_transaction_id == tx.id,
                TransactionObservation.owner == owner,
            )
            .order_by(TransactionObservation.observed_at.asc(), TransactionObservation.id.asc())
        )
    ).all()

    corrections = (
        await db.scalars(
            select(TransactionCorrection)
            .where(
                TransactionCorrection.transaction_id == tx.id,
                TransactionCorrection.owner == owner,
            )
            .order_by(TransactionCorrection.created_at.desc(), TransactionCorrection.id.desc())
        )
    ).all()

    linked_item: IncomeTransactionItem | None = None
    if tx.linked_transaction_id is not None:
        linked_tx = await db.scalar(
            select(IncomeTransaction).where(
                IncomeTransaction.id == tx.linked_transaction_id,
                IncomeTransaction.owner == owner,
            )
        )
        if linked_tx is not None:
            linked_obs_cnt = await db.scalar(
                select(func.count(TransactionObservation.id)).where(
                    TransactionObservation.canonical_transaction_id == linked_tx.id
                )
            )
            linked_item = _tx_to_item(linked_tx, int(linked_obs_cnt or 0))

    base = _tx_to_item(tx, len(observations))
    return IncomeTransactionDetail(
        **base.model_dump(),
        observations=[
            ObservationItem(
                id=o.id,
                source_type=o.source_type,  # type: ignore[arg-type]
                source_record_id=o.source_record_id,
                direction=o.direction,  # type: ignore[arg-type]
                amount=o.amount,
                currency="INR",
                reference_type=o.reference_type,
                masked_reference=mask_reference(o.reference_value),
                transaction_at=o.transaction_at,
                time_precision=o.time_precision,  # type: ignore[arg-type]
                observed_at=o.observed_at,
                institution=o.institution,
                account_hint=o.account_hint,
                counterparty_hint=o.counterparty_hint,
                payment_method=o.payment_method,
                source_classification=o.source_classification,
                simulator_entry_id=o.simulator_entry_id,
                simulator_transfer_id=o.simulator_transfer_id,
            )
            for o in observations
        ],
        corrections=[
            CorrectionItem(
                id=c.id,
                changed_by=c.changed_by,
                previous_purpose=c.previous_purpose,
                new_purpose=c.new_purpose,
                previous_label=c.previous_label,
                new_label=c.new_label,
                note=c.note,
                created_at=c.created_at,
            )
            for c in corrections
        ],
        linked_transaction=linked_item,
    )
