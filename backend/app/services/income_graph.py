"""Directed transaction graph analysis for bounded 2- and 3-leg circular flows."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.models.income import IncomeTransaction
from app.services.income_reconciliation import mask_reference, normalize_hint
from app.views.income import CircularFlowCase, CircularFlowLeg

CIRCULAR_FLOW_WINDOW = timedelta(days=7)

EXCLUDED_FROM_CYCLE_SEARCH = frozenset(
    {"own_account_transfer", "refund", "reversal", "possible_duplicate"}
)


@dataclass(frozen=True)
class IntermediaryEdge:
    edge_id: str
    from_party: str
    to_party: str
    amount: int
    timestamp: datetime
    source: str
    masked_reference: str | None
    reason: str


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _self_label(tx: IncomeTransaction) -> str:
    return tx.account_hint or f"Account ({tx.owner})"


def detect_circular_flows(
    transactions: list[IncomeTransaction],
    *,
    period_start_utc: datetime,
    period_end_utc: datetime,
    intermediary_edges: list[IntermediaryEdge] | None = None,
) -> tuple[list[CircularFlowCase], set[int]]:
    """
    Search reconciled transactions for 2- and 3-leg same-amount return paths
    within CIRCULAR_FLOW_WINDOW, plus incomplete trails where intermediary
    evidence is missing.

    Returns (cases_in_period, returning_transaction_ids_requiring_review).
    """
    edges = intermediary_edges or []

    # Screen out linked internal transfers, linked refunds/reversals, and duplicates.
    eligible: list[IncomeTransaction] = []
    for tx in transactions:
        if tx.purpose in EXCLUDED_FROM_CYCLE_SEARCH:
            continue
        if tx.linked_transaction_id is not None:
            continue
        eligible.append(tx)

    debits = [
        tx
        for tx in eligible
        if tx.direction == "debit" and tx.time_precision in ("exact", "date_only", "observed_only")
    ]
    credits_in_period = [
        tx
        for tx in eligible
        if tx.direction == "credit"
        and period_start_utc <= _ensure_utc(tx.transaction_at) <= period_end_utc
    ]

    debits.sort(key=lambda t: (_ensure_utc(t.transaction_at), t.id))
    credits_in_period.sort(key=lambda t: (_ensure_utc(t.transaction_at), t.id))

    cases: list[CircularFlowCase] = []
    flagged_return_ids: set[int] = set()
    matched_returning_ids: set[int] = set()

    for ret_tx in credits_in_period:
        # Respect explicit user resolution away from review
        if ret_tx.is_user_corrected and ret_tx.review_status == "resolved":
            continue

        ret_time = _ensure_utc(ret_tx.transaction_at)
        ret_cp = normalize_hint(ret_tx.counterparty_hint)
        self_node = _self_label(ret_tx)

        prior_same_amount_debits = [
            d
            for d in debits
            if d.id != ret_tx.id
            and d.amount == ret_tx.amount
            and _ensure_utc(d.transaction_at) < ret_time
            and (ret_time - _ensure_utc(d.transaction_at)) <= CIRCULAR_FLOW_WINDOW
        ]

        # 1. Try 2-leg complete path: Self -> A -> Self
        two_leg_debit: IncomeTransaction | None = None
        if ret_cp:
            for d in reversed(prior_same_amount_debits):
                d_cp = normalize_hint(d.counterparty_hint)
                if d_cp and d_cp == ret_cp:
                    two_leg_debit = d
                    break

        if two_leg_debit is not None:
            party_a = two_leg_debit.counterparty_hint or ret_tx.counterparty_hint or "Counterparty"
            case = CircularFlowCase(
                case_id=f"cf_2leg_{ret_tx.id}",
                status="possible_circular_flow",
                returning_transaction_id=ret_tx.id,
                amount=ret_tx.amount,
                path_nodes=[self_node, party_a, self_node],
                summary=f"2-leg same-amount return via {party_a} within 7 days",
                legs=[
                    CircularFlowLeg(
                        transaction_id=two_leg_debit.id,
                        direction="debit",
                        amount=two_leg_debit.amount,
                        timestamp=two_leg_debit.transaction_at,
                        time_precision=two_leg_debit.time_precision,  # type: ignore[arg-type]
                        source=two_leg_debit.primary_source,
                        masked_reference=mask_reference(two_leg_debit.reference_value),
                        from_label=self_node,
                        to_label=party_a,
                        reason="Outgoing payment of matching INR amount within 7-day window",
                        is_missing_leg=False,
                    ),
                    CircularFlowLeg(
                        transaction_id=ret_tx.id,
                        direction="credit",
                        amount=ret_tx.amount,
                        timestamp=ret_tx.transaction_at,
                        time_precision=ret_tx.time_precision,  # type: ignore[arg-type]
                        source=ret_tx.primary_source,
                        masked_reference=mask_reference(ret_tx.reference_value),
                        from_label=party_a,
                        to_label=self_node,
                        reason="Returning credit from same counterparty for identical amount",
                        is_missing_leg=False,
                    ),
                ],
            )
            cases.append(case)
            matched_returning_ids.add(ret_tx.id)
            flagged_return_ids.add(ret_tx.id)
            continue

        # 2. Try 3-leg complete path: Self -> A -> B -> Self
        three_leg_match: tuple[IncomeTransaction, IntermediaryEdge] | None = None
        if ret_cp and edges:
            for d in reversed(prior_same_amount_debits):
                d_cp = normalize_hint(d.counterparty_hint)
                if not d_cp or d_cp == ret_cp:
                    continue
                d_time = _ensure_utc(d.transaction_at)
                for edge in edges:
                    if (
                        edge.amount == ret_tx.amount
                        and normalize_hint(edge.from_party) == d_cp
                        and normalize_hint(edge.to_party) == ret_cp
                        and d_time <= _ensure_utc(edge.timestamp) <= ret_time
                    ):
                        three_leg_match = (d, edge)
                        break
                if three_leg_match is not None:
                    break

        if three_leg_match is not None:
            d_tx, mid_edge = three_leg_match
            party_a = d_tx.counterparty_hint or mid_edge.from_party
            party_b = ret_tx.counterparty_hint or mid_edge.to_party
            case = CircularFlowCase(
                case_id=f"cf_3leg_{ret_tx.id}",
                status="possible_circular_flow",
                returning_transaction_id=ret_tx.id,
                amount=ret_tx.amount,
                path_nodes=[self_node, party_a, party_b, self_node],
                summary=f"3-leg return path {party_a} -> {party_b} within 7 days",
                legs=[
                    CircularFlowLeg(
                        transaction_id=d_tx.id,
                        direction="debit",
                        amount=d_tx.amount,
                        timestamp=d_tx.transaction_at,
                        time_precision=d_tx.time_precision,  # type: ignore[arg-type]
                        source=d_tx.primary_source,
                        masked_reference=mask_reference(d_tx.reference_value),
                        from_label=self_node,
                        to_label=party_a,
                        reason="Initial outgoing payment starting potential 3-leg return",
                        is_missing_leg=False,
                    ),
                    CircularFlowLeg(
                        transaction_id=None,
                        direction=None,
                        amount=mid_edge.amount,
                        timestamp=mid_edge.timestamp,
                        time_precision="exact",
                        source=mid_edge.source,
                        masked_reference=mid_edge.masked_reference,
                        from_label=party_a,
                        to_label=party_b,
                        reason=mid_edge.reason,
                        is_missing_leg=False,
                    ),
                    CircularFlowLeg(
                        transaction_id=ret_tx.id,
                        direction="credit",
                        amount=ret_tx.amount,
                        timestamp=ret_tx.transaction_at,
                        time_precision=ret_tx.time_precision,  # type: ignore[arg-type]
                        source=ret_tx.primary_source,
                        masked_reference=mask_reference(ret_tx.reference_value),
                        from_label=party_b,
                        to_label=self_node,
                        reason="Returning credit completing 3-leg same-amount path",
                        is_missing_leg=False,
                    ),
                ],
            )
            cases.append(case)
            matched_returning_ids.add(ret_tx.id)
            flagged_return_ids.add(ret_tx.id)
            continue

        # 3. Incomplete trail: matching same-amount prior debit with missing/different intermediary,
        #    or explicit possible_return candidate lacking full intermediary trail.
        is_candidate_return = (
            ret_tx.purpose == "possible_return"
            or ret_tx.review_reason == "possible_return"
            or (
                ret_tx.purpose == "unknown_credit"
                and len(prior_same_amount_debits) > 0
            )
        )
        if is_candidate_return and ret_tx.id not in matched_returning_ids:
            prior_debit = (
                prior_same_amount_debits[-1] if prior_same_amount_debits else None
            )
            legs: list[CircularFlowLeg] = []
            path_nodes: list[str] = [self_node]

            if prior_debit is not None:
                party_a = prior_debit.counterparty_hint or "Unknown intermediary"
                path_nodes.append(party_a)
                legs.append(
                    CircularFlowLeg(
                        transaction_id=prior_debit.id,
                        direction="debit",
                        amount=prior_debit.amount,
                        timestamp=prior_debit.transaction_at,
                        time_precision=prior_debit.time_precision,  # type: ignore[arg-type]
                        source=prior_debit.primary_source,
                        masked_reference=mask_reference(prior_debit.reference_value),
                        from_label=self_node,
                        to_label=party_a,
                        reason="Prior outgoing payment of same amount within 7 days",
                        is_missing_leg=False,
                    )
                )
                party_b = ret_tx.counterparty_hint or "Unverified sender"
                path_nodes.append("Missing intermediary leg")
                legs.append(
                    CircularFlowLeg(
                        transaction_id=None,
                        direction=None,
                        amount=ret_tx.amount,
                        timestamp=None,
                        time_precision=None,
                        source=None,
                        masked_reference=None,
                        from_label=party_a,
                        to_label=party_b,
                        reason="Incomplete trail: intermediary transfer evidence is unavailable",
                        is_missing_leg=True,
                    )
                )
                path_nodes.append(self_node)
                legs.append(
                    CircularFlowLeg(
                        transaction_id=ret_tx.id,
                        direction="credit",
                        amount=ret_tx.amount,
                        timestamp=ret_tx.transaction_at,
                        time_precision=ret_tx.time_precision,  # type: ignore[arg-type]
                        source=ret_tx.primary_source,
                        masked_reference=mask_reference(ret_tx.reference_value),
                        from_label=party_b,
                        to_label=self_node,
                        reason="Returning credit matches prior debit amount without complete intermediary path",
                        is_missing_leg=False,
                    )
                )
            else:
                party_b = ret_tx.counterparty_hint or "Unverified sender"
                path_nodes.extend(["Missing outgoing/intermediary leg", party_b, self_node])
                legs.append(
                    CircularFlowLeg(
                        transaction_id=None,
                        direction=None,
                        amount=ret_tx.amount,
                        timestamp=None,
                        time_precision=None,
                        source=None,
                        masked_reference=None,
                        from_label=self_node,
                        to_label=party_b,
                        reason="Incomplete trail: no matching outgoing or intermediary leg observed",
                        is_missing_leg=True,
                    )
                )
                legs.append(
                    CircularFlowLeg(
                        transaction_id=ret_tx.id,
                        direction="credit",
                        amount=ret_tx.amount,
                        timestamp=ret_tx.transaction_at,
                        time_precision=ret_tx.time_precision,  # type: ignore[arg-type]
                        source=ret_tx.primary_source,
                        masked_reference=mask_reference(ret_tx.reference_value),
                        from_label=party_b,
                        to_label=self_node,
                        reason="Credit flagged as possible return awaiting verification",
                        is_missing_leg=False,
                    )
                )

            cases.append(
                CircularFlowCase(
                    case_id=f"cf_incomplete_{ret_tx.id}",
                    status="incomplete_trail",
                    returning_transaction_id=ret_tx.id,
                    amount=ret_tx.amount,
                    path_nodes=path_nodes,
                    summary="Incomplete trail: observable return candidate with missing intermediary evidence",
                    legs=legs,
                )
            )
            matched_returning_ids.add(ret_tx.id)
            flagged_return_ids.add(ret_tx.id)

    return cases, flagged_return_ids
