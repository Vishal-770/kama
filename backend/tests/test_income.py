"""PostgreSQL integration tests for Income Graph import, reconciliation, calculations, corrections, and isolation."""

import asyncio
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import delete

from app.database.session import Session
from app.main import app
from app.models.income import (
    IncomeImportBatch,
    IncomeTransaction,
    TransactionCorrection,
    TransactionObservation,
)

pytestmark = pytest.mark.anyio


@pytest.fixture
async def income_clients(clients):
    names = [c.username for c in clients]
    try:
        yield clients
    finally:
        async with Session.begin() as db:
            await db.execute(
                delete(TransactionCorrection).where(TransactionCorrection.owner.in_(names))
            )
            await db.execute(
                delete(TransactionObservation).where(TransactionObservation.owner.in_(names))
            )
            await db.execute(
                delete(IncomeTransaction).where(IncomeTransaction.owner.in_(names))
            )
            await db.execute(
                delete(IncomeImportBatch).where(IncomeImportBatch.owner.in_(names))
            )


@pytest.mark.parametrize(
    ("method", "path"),
    [
        (method, path)
        for path, operations in app.openapi()["paths"].items()
        for method, operation in operations.items()
        if "income" in operation.get("tags", [])
    ],
)
async def test_income_requires_auth(method, path):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://localhost"
    ) as c:
        res = await c.request(method, path.format(transaction_id=1))
        assert res.status_code == 401


async def test_acceptance_fixture_reconciliation_and_idempotency(income_clients):
    a, b, _ = income_clients
    t0 = datetime(2026, 12, 10, 8, 0, tzinfo=UTC)

    observations = [
        # ₹18,000 delivery with BOTH SMS and GPay sharing reference
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_deliv_1",
            "direction": "credit",
            "amount": 1_800_000,
            "currency": "INR",
            "reference_type": "upi_ref",
            "reference_value": "412345678901",
            "transaction_at": t0.isoformat(),
            "time_precision": "exact",
            "observed_at": t0.isoformat(),
            "institution": "HDFC Bank",
            "account_hint": "hdfc:XX1234",
            "counterparty_hint": "Swiggy Delivery",
            "hint_purpose": "gig_payout",
            "hint_label": "Delivery",
        },
        {
            "source_type": "gpay_notification",
            "source_record_id": "gpay_deliv_1",
            "direction": "credit",
            "amount": 1_800_000,
            "currency": "INR",
            "reference_type": "upi_ref",
            "reference_value": "412345678901",
            "transaction_at": (t0 + timedelta(seconds=5)).isoformat(),
            "time_precision": "observed_only",
            "observed_at": (t0 + timedelta(seconds=5)).isoformat(),
            "institution": "Google Pay",
        },
        # ₹7,000 tailoring (SMS supported)
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_tailor_1",
            "direction": "credit",
            "amount": 700_000,
            "currency": "INR",
            "reference_type": "utr",
            "reference_value": "412345678902",
            "transaction_at": (t0 + timedelta(hours=1)).isoformat(),
            "time_precision": "exact",
            "observed_at": (t0 + timedelta(hours=1)).isoformat(),
            "institution": "HDFC Bank",
            "hint_purpose": "sales",
            "hint_label": "Tailoring",
        },
        # ₹15,000 loan
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_loan_1",
            "direction": "credit",
            "amount": 1_500_000,
            "currency": "INR",
            "reference_value": "412345678903",
            "transaction_at": (t0 + timedelta(hours=2)).isoformat(),
            "time_precision": "exact",
            "observed_at": (t0 + timedelta(hours=2)).isoformat(),
            "hint_purpose": "loan_received",
        },
        # ₹20,000 own-account transfer
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_own_1",
            "direction": "credit",
            "amount": 2_000_000,
            "currency": "INR",
            "reference_value": "412345678904",
            "transaction_at": (t0 + timedelta(hours=3)).isoformat(),
            "time_precision": "exact",
            "observed_at": (t0 + timedelta(hours=3)).isoformat(),
            "hint_purpose": "own_account_transfer",
        },
        # ₹3,000 repayment
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_repay_1",
            "direction": "credit",
            "amount": 300_000,
            "currency": "INR",
            "reference_value": "412345678905",
            "transaction_at": (t0 + timedelta(hours=4)).isoformat(),
            "time_precision": "exact",
            "observed_at": (t0 + timedelta(hours=4)).isoformat(),
            "hint_purpose": "repayment_received",
        },
        # ₹5,000 possible return credit
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_ret_1",
            "direction": "credit",
            "amount": 500_000,
            "currency": "INR",
            "reference_value": "412345678906",
            "transaction_at": (t0 + timedelta(hours=5)).isoformat(),
            "time_precision": "exact",
            "observed_at": (t0 + timedelta(hours=5)).isoformat(),
            "hint_purpose": "possible_return",
        },
        # ₹4,000 business cost
        {
            "source_type": "bank_sms",
            "source_record_id": "sms_cost_1",
            "direction": "debit",
            "amount": 400_000,
            "currency": "INR",
            "reference_value": "412345678907",
            "transaction_at": (t0 + timedelta(hours=6)).isoformat(),
            "time_precision": "exact",
            "observed_at": (t0 + timedelta(hours=6)).isoformat(),
            "hint_purpose": "business_cost",
            "hint_label": "Fuel & Materials",
        },
    ]

    # Concurrent retries + rescan must remain strictly idempotent
    r1, r2 = await asyncio.gather(
        a.post("/income/import", json={"observations": observations, "include_simulator": False}),
        a.post("/income/import", json={"observations": observations, "include_simulator": False}),
    )
    assert r1.status_code == 200 and r2.status_code == 200

    rescan = await a.post(
        "/income/import",
        json={
            "client_batch_id": "batch_acceptance_1",
            "observations": observations,
            "include_simulator": False,
        },
    )
    assert rescan.status_code == 200
    assert rescan.json()["duplicate_count"] == len(observations)

    graph = (await a.get("/income/graph?month=2026-12")).json()
    s = graph["summary"]
    assert s["total_bank_credits"] == 6_800_000
    assert s["other_movement_total"] == 3_800_000
    assert s["review_total"] == 500_000
    assert s["gross_earnings"] == 2_500_000
    assert s["supported_earnings"] == 2_500_000
    assert s["estimated_net_earnings"] == 2_100_000

    # Delivery row must have 2 observations and corroborated status
    deliv_id = graph["earnings_view"]["sources"][0]["transaction_ids"][0]
    detail = (await a.get(f"/income/transactions/{deliv_id}")).json()
    assert detail["evidence_status"] == "corroborated"
    assert len(detail["observations"]) == 2
    assert detail["masked_reference"] == "XXXX8901"

    # Cross-user access denial
    assert (await b.get(f"/income/transactions/{deliv_id}")).status_code == 404
    assert (
        await b.patch(
            f"/income/transactions/{deliv_id}/correction",
            json={"purpose": "salary"},
        )
    ).status_code == 404


async def test_two_same_amount_payments_and_correction_preserves_evidence(income_clients):
    a, _, _ = income_clients
    t0 = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)

    # Two independent ₹500 GPay-only payments 2 hours apart
    res = await a.post(
        "/income/import",
        json={
            "include_simulator": False,
            "observations": [
                {
                    "source_type": "gpay_notification",
                    "source_record_id": "gpay_500_a",
                    "direction": "credit",
                    "amount": 50_000,
                    "currency": "INR",
                    "transaction_at": t0.isoformat(),
                    "time_precision": "observed_only",
                    "observed_at": t0.isoformat(),
                    "institution": "Google Pay",
                },
                {
                    "source_type": "gpay_notification",
                    "source_record_id": "gpay_500_b",
                    "direction": "credit",
                    "amount": 50_000,
                    "currency": "INR",
                    "transaction_at": (t0 + timedelta(hours=2)).isoformat(),
                    "time_precision": "observed_only",
                    "observed_at": (t0 + timedelta(hours=2)).isoformat(),
                    "institution": "Google Pay",
                },
            ],
        },
    )
    assert res.status_code == 200
    assert res.json()["imported_count"] == 2
    tx_ids = res.json()["transaction_ids"]
    assert len(tx_ids) == 2

    # Correct first GPay-only unknown credit into Tailoring: must preserve gpay_only evidence_status
    patched = await a.patch(
        f"/income/transactions/{tx_ids[0]}/correction",
        json={
            "purpose": "sales",
            "earning_source_label": "Tailoring",
            "note": "Cash customer paid via UPI",
        },
    )
    assert patched.status_code == 200
    body = patched.json()
    assert body["purpose"] == "sales"
    assert body["evidence_status"] == "gpay_only"
    assert body["is_user_corrected"] is True
    assert len(body["corrections"]) == 1
    assert body["corrections"][0]["changed_by"] == a.username

    summary = (await a.get("/income/summary?month=2026-12")).json()
    assert summary["gross_earnings"] == 50_000
    assert summary["supported_earnings"] == 0
    assert summary["unsupported_earnings"] == 50_000
    assert summary["partial_evidence_coverage"] is True


async def test_gpay_reference_upgrade_and_simulator_source_reservation(income_clients):
    """Tests GPay record acquiring a reference later + merging with late SMS, plus reserving bank_simulator for server sync."""
    a, b, _ = income_clients
    await a.open_account()
    initial_balance = await a.balance()

    # Client cannot forge bank_simulator in /income/import
    forged = await a.post(
        "/income/import",
        json={
            "include_simulator": False,
            "observations": [
                {
                    "source_type": "bank_simulator",
                    "source_record_id": "sim_fake_1",
                    "direction": "credit",
                    "amount": 100_000,
                    "currency": "INR",
                    "observed_at": datetime.now(UTC).isoformat(),
                    "time_precision": "exact",
                }
            ],
        },
    )
    assert forged.status_code == 422

    # Unreferenced GPay notification arrives first
    t0 = datetime(2026, 12, 14, 11, 0, tzinfo=UTC)
    r1 = await a.post(
        "/income/import",
        json={
            "include_simulator": False,
            "observations": [
                {
                    "source_type": "gpay_notification",
                    "source_record_id": "gpay_notif_abc1",
                    "direction": "credit",
                    "amount": 120_000,
                    "currency": "INR",
                    "transaction_at": t0.isoformat(),
                    "time_precision": "observed_only",
                    "observed_at": t0.isoformat(),
                    "institution": "Google Pay",
                }
            ],
        },
    )
    assert r1.status_code == 200
    tx_id = r1.json()["transaction_ids"][0]

    # Bank SMS with UPI reference arrives separately (unmatched yet because GPay lacked reference)
    r_sms = await a.post(
        "/income/import",
        json={
            "include_simulator": False,
            "observations": [
                {
                    "source_type": "bank_sms",
                    "source_record_id": "sms_ref_late_1",
                    "direction": "credit",
                    "amount": 120_000,
                    "currency": "INR",
                    "reference_type": "upi_ref",
                    "reference_value": "512345678900",
                    "transaction_at": (t0 + timedelta(seconds=10)).isoformat(),
                    "time_precision": "exact",
                    "observed_at": (t0 + timedelta(seconds=10)).isoformat(),
                    "hint_purpose": "gig_payout",
                    "hint_label": "Delivery",
                }
            ],
        },
    )
    assert r_sms.status_code == 200

    # GPay record upgrades in-place to gpay_ref_xyz1 with supersedes_source_record_id -> reconciles cleanly into 1 corroborated tx!
    r_upg = await a.post(
        "/income/import",
        json={
            "include_simulator": False,
            "observations": [
                {
                    "source_type": "gpay_notification",
                    "source_record_id": "gpay_ref_xyz1",
                    "supersedes_source_record_id": "gpay_notif_abc1",
                    "direction": "credit",
                    "amount": 120_000,
                    "currency": "INR",
                    "reference_type": "upi_ref",
                    "reference_value": "512345678900",
                    "transaction_at": t0.isoformat(),
                    "time_precision": "observed_only",
                    "observed_at": t0.isoformat(),
                    "institution": "Google Pay",
                }
            ],
        },
    )
    assert r_upg.status_code == 200
    assert r_upg.json()["reconciled_count"] == 1
    merged_id = r_upg.json()["transaction_ids"][0]
    detail = (await a.get(f"/income/transactions/{merged_id}")).json()
    assert detail["evidence_status"] == "corroborated"
    assert len(detail["observations"]) == 2
    assert await a.balance() == initial_balance
    # Original orphan GPay tx should have been merged cleanly into the corroborated row
    if merged_id != tx_id:
        assert (await a.get(f"/income/transactions/{tx_id}")).status_code == 404

    # _load_period_context must NOT read unrelated users' transfers into intermediary_edges
    await b.open_account()
    assert (await b.cash(200_000, path="deposits")).status_code == 201
    c_other = income_clients[2]
    await c_other.open_account()
    assert (await b.send_payment(c_other, "inter_user_secret", amount=50_000)).status_code == 201
    a_graph = (await a.get("/income/graph?month=2026-12")).json()
    assert a_graph["review_view"]["circular_flows"] == []
