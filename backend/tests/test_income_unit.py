"""Pure-Python unit tests for Asia/Kolkata calculation, refunds, month boundaries, and circular flows."""

from datetime import UTC, datetime, timedelta

from app.models.income import IncomeTransaction
from app.services.income_calculation import (
    compute_income_graph_from_records,
    resolve_ist_month_bounds,
)
from app.services.income_graph import IntermediaryEdge
from app.services.income_reconciliation import (
    NormalizedObservation,
    classify_observation_rule,
    has_corroborating_evidence,
    within_reconciliation_window,
)


def _make_tx(
    tx_id: int,
    *,
    direction: str,
    amount: int,
    tx_at: datetime,
    purpose: str,
    evidence_status: str = "bank_sms_only",
    primary_source: str = "bank_sms",
    time_precision: str = "exact",
    review_status: str = "none",
    review_reason: str | None = None,
    label: str | None = None,
    counterparty: str | None = None,
    account_hint: str | None = "hdfc:XX1234",
    ref: str | None = None,
    linked_id: int | None = None,
    is_user_corrected: bool = False,
) -> IncomeTransaction:
    return IncomeTransaction(
        id=tx_id,
        owner="ravi",
        currency="INR",
        direction=direction,
        amount=amount,
        transaction_at=tx_at,
        time_precision=time_precision,
        primary_source=primary_source,
        evidence_status=evidence_status,
        purpose=purpose,
        earning_source_label=label,
        rule_purpose=purpose,
        is_user_corrected=is_user_corrected,
        review_status=review_status,
        review_reason=review_reason,
        reference_type="upi_ref" if ref else None,
        reference_value=ref,
        account_hint=account_hint,
        counterparty_hint=counterparty,
        linked_transaction_id=linked_id,
    )


def test_acceptance_fixture_totals():
    month_str, start_utc, end_utc, _ = resolve_ist_month_bounds("2026-12")
    t0 = datetime(2026, 12, 10, 6, 0, tzinfo=UTC)

    txs = [
        _make_tx(1, direction="credit", amount=1_800_000, tx_at=t0, purpose="gig_payout", label="Delivery", evidence_status="corroborated"),
        _make_tx(2, direction="credit", amount=700_000, tx_at=t0 + timedelta(hours=1), purpose="sales", label="Tailoring", evidence_status="bank_sms_only"),
        _make_tx(3, direction="credit", amount=1_500_000, tx_at=t0 + timedelta(hours=2), purpose="loan_received"),
        _make_tx(4, direction="credit", amount=2_000_000, tx_at=t0 + timedelta(hours=3), purpose="own_account_transfer"),
        _make_tx(5, direction="credit", amount=300_000, tx_at=t0 + timedelta(hours=4), purpose="repayment_received"),
        _make_tx(6, direction="credit", amount=500_000, tx_at=t0 + timedelta(hours=5), purpose="possible_return", review_status="needs_review", review_reason="possible_return"),
        _make_tx(7, direction="debit", amount=400_000, tx_at=t0 + timedelta(hours=6), purpose="business_cost", label="Fuel & Supplies"),
    ]
    tx_by_id = {t.id: t for t in txs}

    graph = compute_income_graph_from_records(
        month_str=month_str,
        start_utc=start_utc,
        end_inclusive_utc=end_utc,
        recent_txs=txs,
        period_txs=txs,
        tx_by_id=tx_by_id,
        obs_counts={t.id: 1 for t in txs},
        intermediary_edges=[],
    )
    s = graph.summary
    assert s.total_bank_credits == 6_800_000
    assert s.other_movement_total == 3_800_000
    assert s.review_total == 500_000
    assert s.gross_earnings == 2_500_000
    assert s.supported_earnings == 2_500_000
    assert s.business_costs == 400_000
    assert s.estimated_net_earnings == 2_100_000
    assert set(s.gross_earnings_ids) == {1, 2}
    assert set(s.other_movement_ids) == {3, 4, 5}
    assert s.review_ids == [6]


def test_ist_month_boundaries_and_negative_net():
    m_mar, mar_start, mar_end, _ = resolve_ist_month_bounds("2026-03")
    m_apr, apr_start, apr_end, _ = resolve_ist_month_bounds("2026-04")

    # 2026-03-31 18:00 UTC = 2026-03-31 23:30 IST (March)
    # 2026-03-31 19:00 UTC = 2026-04-01 00:30 IST (April)
    mar_tx = _make_tx(10, direction="credit", amount=200_000, tx_at=datetime(2026, 3, 31, 18, 0, tzinfo=UTC), purpose="gig_payout", label="Delivery")
    apr_earn = _make_tx(11, direction="credit", amount=200_000, tx_at=datetime(2026, 3, 31, 19, 0, tzinfo=UTC), purpose="gig_payout", label="Delivery")
    apr_cost = _make_tx(12, direction="debit", amount=500_000, tx_at=datetime(2026, 4, 2, 10, 0, tzinfo=UTC), purpose="business_cost")

    mar_graph = compute_income_graph_from_records(
        month_str=m_mar,
        start_utc=mar_start,
        end_inclusive_utc=mar_end,
        recent_txs=[mar_tx],
        period_txs=[mar_tx],
        tx_by_id={10: mar_tx},
        obs_counts={10: 1},
        intermediary_edges=[],
    )
    assert mar_graph.summary.gross_earnings == 200_000

    apr_graph = compute_income_graph_from_records(
        month_str=m_apr,
        start_utc=apr_start,
        end_inclusive_utc=apr_end,
        recent_txs=[apr_earn, apr_cost],
        period_txs=[apr_earn, apr_cost],
        tx_by_id={11: apr_earn, 12: apr_cost},
        obs_counts={11: 1, 12: 1},
        intermediary_edges=[],
    )
    assert apr_graph.summary.gross_earnings == 200_000
    assert apr_graph.summary.business_costs == 500_000
    assert apr_graph.summary.estimated_net_earnings == -300_000


def test_partial_and_cross_month_refund_adjustments():
    m_apr, apr_start, apr_end, _ = resolve_ist_month_bounds("2026-04")
    mar_cost = _make_tx(
        1,
        direction="debit",
        amount=400_000,
        tx_at=datetime(2026, 3, 28, 10, 0, tzinfo=UTC),
        purpose="business_cost",
    )
    apr_earn = _make_tx(
        2,
        direction="credit",
        amount=1_000_000,
        tx_at=datetime(2026, 4, 5, 10, 0, tzinfo=UTC),
        purpose="sales",
        label="Tailoring",
    )
    # Cross-month partial refund (₹1,500) on March business cost settled in April
    apr_refund = _make_tx(
        3,
        direction="credit",
        amount=150_000,
        tx_at=datetime(2026, 4, 6, 10, 0, tzinfo=UTC),
        purpose="refund",
        linked_id=1,
    )

    graph = compute_income_graph_from_records(
        month_str=m_apr,
        start_utc=apr_start,
        end_inclusive_utc=apr_end,
        recent_txs=[apr_earn, apr_refund],
        period_txs=[apr_earn, apr_refund],
        tx_by_id={1: mar_cost, 2: apr_earn, 3: apr_refund},
        obs_counts={1: 1, 2: 1, 3: 1},
        intermediary_edges=[],
    )
    assert graph.summary.gross_earnings == 1_000_000
    assert graph.summary.business_costs == -150_000
    assert graph.summary.estimated_net_earnings == 1_150_000
    assert graph.summary.refund_adjustments_net == 150_000


def test_circular_flow_2leg_3leg_and_incomplete_trail():
    m_dec, dec_start, dec_end, _ = resolve_ist_month_bounds("2026-12")
    t0 = datetime(2026, 12, 10, 6, 0, tzinfo=UTC)

    # 2-leg cycle via PartnerA
    d_2leg = _make_tx(1, direction="debit", amount=500_000, tx_at=t0, purpose="household_spend", counterparty="PartnerA", ref="REF111")
    c_2leg = _make_tx(2, direction="credit", amount=500_000, tx_at=t0 + timedelta(days=1), purpose="unknown_credit", counterparty="PartnerA", ref="REF112")

    # 3-leg cycle: Self -> BrokerX -> BrokerY -> Self
    d_3leg = _make_tx(3, direction="debit", amount=750_000, tx_at=t0, purpose="household_spend", counterparty="BrokerX")
    c_3leg = _make_tx(4, direction="credit", amount=750_000, tx_at=t0 + timedelta(days=2), purpose="unknown_credit", counterparty="BrokerY")
    mid_edge = IntermediaryEdge(
        edge_id="sim_1",
        from_party="BrokerX",
        to_party="BrokerY",
        amount=750_000,
        timestamp=t0 + timedelta(days=1),
        source="bank_simulator",
        masked_reference="XXXX9999",
        reason="Simulator intermediary leg",
    )

    # Incomplete trail: Self -> VendorZ, then unknown credit with missing counterparty
    d_inc = _make_tx(5, direction="debit", amount=300_000, tx_at=t0, purpose="household_spend", counterparty="VendorZ")
    c_inc = _make_tx(6, direction="credit", amount=300_000, tx_at=t0 + timedelta(days=1), purpose="possible_return", counterparty=None, review_status="needs_review")

    # Linked own_account_transfer must be excluded from cycle detection
    d_own = _make_tx(7, direction="debit", amount=900_000, tx_at=t0, purpose="own_account_transfer", counterparty="SelfBank", linked_id=8)
    c_own = _make_tx(8, direction="credit", amount=900_000, tx_at=t0 + timedelta(hours=1), purpose="own_account_transfer", counterparty="SelfBank", linked_id=7)

    all_txs = [d_2leg, c_2leg, d_3leg, c_3leg, d_inc, c_inc, d_own, c_own]
    graph = compute_income_graph_from_records(
        month_str=m_dec,
        start_utc=dec_start,
        end_inclusive_utc=dec_end,
        recent_txs=all_txs,
        period_txs=all_txs,
        tx_by_id={t.id: t for t in all_txs},
        obs_counts={t.id: 1 for t in all_txs},
        intermediary_edges=[mid_edge],
    )

    flows = {cf.returning_transaction_id: cf for cf in graph.review_view.circular_flows}
    assert set(flows.keys()) == {2, 4, 6}
    assert flows[2].status == "possible_circular_flow"
    assert flows[2].path_nodes == ["hdfc:XX1234", "PartnerA", "hdfc:XX1234"]
    assert flows[4].status == "possible_circular_flow"
    assert flows[4].path_nodes == ["hdfc:XX1234", "BrokerX", "BrokerY", "hdfc:XX1234"]
    assert flows[6].status == "incomplete_trail"
    assert any(leg.is_missing_leg for leg in flows[6].legs)


def test_reconciliation_helpers_and_rule_classifier():
    assert has_corroborating_evidence("hdfc:XX1234", None, "XX1234", None)
    assert has_corroborating_evidence(None, "Swiggy Payout", None, "swiggy")
    assert not has_corroborating_evidence("hdfc:XX1234", "MerchantA", "sbi:XX9999", "MerchantB")

    t1 = datetime(2026, 12, 10, 10, 0, tzinfo=UTC)
    assert within_reconciliation_window(t1, "exact", t1 + timedelta(minutes=10), "observed_only")
    assert not within_reconciliation_window(t1, "exact", t1 + timedelta(minutes=45), "observed_only")

    obs = NormalizedObservation(
        source_type="bank_sms",
        source_record_id="sms_1",
        direction="credit",
        amount=1_800_000,
        currency="INR",
        reference_type="upi_ref",
        reference_value="123456789012",
        transaction_at=t1,
        time_precision="exact",
        observed_at=t1,
        institution="HDFC Bank",
        account_hint="XX1234",
        counterparty_hint="Swiggy Delivery",
        payment_method="UPI",
        source_classification="SUCCESSFUL_CREDIT",
        hint_purpose=None,
        hint_label=None,
    )
    purpose, label, rev_status, _ = classify_observation_rule(obs)
    assert purpose == "gig_payout"
    assert label == "Delivery"
    assert rev_status == "none"
