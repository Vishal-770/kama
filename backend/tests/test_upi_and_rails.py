from uuid import uuid4

import pytest

pytestmark = pytest.mark.anyio


async def test_upi_handles_qr_and_pay(funded):
    a, b, _ = funded
    vpa_b1 = f"b1_{uuid4().hex[:8]}@kama"
    vpa_b2 = f"b2_{uuid4().hex[:8]}@kama"

    # Invalid VPA format rejected.
    bad_vpa = await b.post(
        "/upi/handles",
        json={"account_id": b.account, "vpa": "bad@otherbank"},
    )
    assert bad_vpa.status_code == 422

    h1 = await b.post(
        "/upi/handles",
        json={"account_id": b.account, "vpa": vpa_b1},
    )
    assert h1.status_code == 201, h1.text
    assert h1.json()["is_primary"] is True

    # Duplicate VPA rejected.
    dup = await a.post(
        "/upi/handles",
        json={"account_id": a.account, "vpa": vpa_b1},
    )
    assert dup.status_code == 409

    # Second handle + switch primary.
    h2 = await b.post(
        "/upi/handles",
        json={"account_id": b.account, "vpa": vpa_b2, "is_primary": False},
    )
    assert h2.status_code == 201
    switched = await b.patch(f"/upi/handles/{h2.json()['id']}/primary")
    assert switched.status_code == 200
    assert switched.json()["is_primary"] is True

    resolved = await a.get("/upi/resolve", params={"vpa": vpa_b1})
    assert resolved.status_code == 200
    assert resolved.json()["account_id"] == b.account

    assert (
        await a.get("/upi/resolve", params={"vpa": f"none_{uuid4().hex[:6]}@kama"})
    ).status_code == 404

    qr = await b.post(
        "/upi/qr",
        json={"vpa": vpa_b1, "amount": 12500, "note": "Chai", "reference": "REF123"},
    )
    assert qr.status_code == 200
    uri = qr.json()["uri"]
    assert "upi://pay?" in uri

    parsed = await a.post("/upi/qr/parse", json={"uri": uri})
    assert parsed.status_code == 200
    assert parsed.json()["vpa"] == vpa_b1
    assert parsed.json()["amount"] == 12500
    assert parsed.json()["resolved_account_id"] == b.account

    assert (
        await a.post("/upi/qr/parse", json={"uri": "https://example.com/pay"})
    ).status_code == 422

    # Pay via UPI idempotently + check key conflict.
    key = uuid4().hex
    paid = await a.post(
        "/upi/pay",
        json={"from_account_id": a.account, "vpa": vpa_b1, "amount": 12500},
        headers={"Idempotency-Key": key},
    )
    assert paid.status_code == 201, paid.text
    assert await a.balance() == 87500
    assert await b.balance() == 62500

    replayed = await a.post(
        "/upi/pay",
        json={"from_account_id": a.account, "vpa": vpa_b1, "amount": 12500},
        headers={"Idempotency-Key": key},
    )
    assert replayed.status_code == 201
    assert await a.balance() == 87500

    conflict = await a.post(
        "/upi/pay",
        json={"from_account_id": a.account, "vpa": vpa_b1, "amount": 15000},
        headers={"Idempotency-Key": key},
    )
    assert conflict.status_code == 409

    # Delete handle removes it.
    assert (await b.delete(f"/upi/handles/{h1.json()['id']}")).status_code == 204
    assert (await a.get("/upi/resolve", params={"vpa": vpa_b1})).status_code == 404


async def test_mandates_lifecycle_and_execution(funded):
    a, b, _ = funded

    m = await a.post(
        "/mandates",
        json={
            "from_account_id": a.account,
            "to_account_id": b.account,
            "payee_label": "Monthly Rent",
            "amount": 10000,
            "frequency": "monthly",
        },
    )
    assert m.status_code == 201, m.text
    mid = m.json()["id"]

    paused = await a.post(f"/mandates/{mid}/pause")
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"

    blocked = await a.post(
        f"/mandates/{mid}/execute",
        json={},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert blocked.status_code == 409

    resumed = await a.post(f"/mandates/{mid}/resume")
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "active"

    exec_key = uuid4().hex
    executed = await a.post(
        f"/mandates/{mid}/execute",
        json={},
        headers={"Idempotency-Key": exec_key},
    )
    assert executed.status_code == 200
    assert executed.json()["execution_count"] == 1
    assert await a.balance() == 90000
    assert await b.balance() == 60000

    # Idempotent replay does not double-debit.
    replayed = await a.post(
        f"/mandates/{mid}/execute",
        json={},
        headers={"Idempotency-Key": exec_key},
    )
    assert replayed.status_code == 200
    assert await a.balance() == 90000

    revoked = await a.post(f"/mandates/{mid}/revoke")
    assert revoked.status_code == 200
    assert revoked.json()["status"] == "revoked"
    assert (await a.post(f"/mandates/{mid}/pause")).status_code == 409

    # One-time mandate auto-completes after execution.
    one_time = await a.post(
        "/mandates",
        json={
            "from_account_id": a.account,
            "to_account_id": b.account,
            "payee_label": "One Time Fee",
            "amount": 5000,
            "frequency": "one_time",
        },
    )
    assert one_time.status_code == 201
    oid = one_time.json()["id"]
    done = await a.post(
        f"/mandates/{oid}/execute",
        json={},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert done.status_code == 200
    assert done.json()["status"] == "completed"
    assert (
        await a.post(
            f"/mandates/{oid}/execute",
            json={},
            headers={"Idempotency-Key": uuid4().hex},
        )
    ).status_code == 409


async def test_bill_payments_external_ifsc_disputes_and_search(funded):
    a, b, _ = funded

    billers = await a.get("/bills/billers", params={"category": "electricity"})
    assert billers.status_code == 200
    assert any(item["biller_id"] == "bescom" for item in billers.json())

    # Out-of-range bill amount rejected.
    too_low = await a.post(
        "/bills/pay",
        json={
            "account_id": a.account,
            "biller_id": "bescom",
            "consumer_number": "1234567890",
            "amount": 100,
        },
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert too_low.status_code == 422

    bill = await a.post(
        "/bills/pay",
        json={
            "account_id": a.account,
            "biller_id": "bescom",
            "consumer_number": "1234567890",
            "amount": 15000,
        },
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert bill.status_code == 201, bill.text
    assert bill.json()["status"] == "completed"
    entry_id = bill.json()["entry_id"]

    bills_list = await a.get("/bills/payments")
    assert bills_list.status_code == 200
    assert len(bills_list.json()) == 1

    ifsc = await a.get("/external-banks/ifsc/HDFC0001234")
    assert ifsc.status_code == 200
    assert ifsc.json()["bank_name"] == "HDFC Bank"

    assert (await a.get("/external-banks/ifsc/INVALID")).status_code == 422
    assert (await a.get("/external-banks/ifsc/ZZZZ0001234")).status_code == 404

    # RTGS below minimum fails.
    bad_rtgs = await a.post(
        "/external-transfers",
        json={
            "from_account_id": a.account,
            "beneficiary_name": "Vendor",
            "account_number": "123456789012",
            "ifsc": "HDFC0001234",
            "rail": "RTGS",
            "amount": 10000,
        },
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert bad_rtgs.status_code == 422

    imps = await a.post(
        "/external-transfers",
        json={
            "from_account_id": a.account,
            "beneficiary_name": "Vendor",
            "account_number": "123456789012",
            "ifsc": "HDFC0001234",
            "rail": "IMPS",
            "amount": 20000,
        },
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert imps.status_code == 201, imps.text
    assert imps.json()["account_number_last4"] == "9012"
    assert await a.balance() == 65000

    ext_list = await a.get("/external-transfers")
    assert ext_list.status_code == 200
    assert len(ext_list.json()) == 1

    # Search transactions by query and amount range.
    found = await a.get(
        "/transactions",
        params={"q": "BESCOM", "min_amount": 10000, "max_amount": 20000},
    )
    assert found.status_code == 200
    assert len(found.json()["items"]) == 1

    bad_range = await a.get(
        "/transactions", params={"min_amount": 50000, "max_amount": 10000}
    )
    assert bad_range.status_code == 422

    # Credit entry cannot be disputed.
    b_txs = await b.get("/transactions", params={"type": "credit"})
    credit_id = b_txs.json()["items"][0]["id"]
    assert (
        await b.post("/disputes", json={"entry_id": credit_id, "reason": "Test credit"})
    ).status_code == 422

    # Dispute the bill debit and resolve with refund.
    dispute = await a.post(
        "/disputes",
        json={"entry_id": entry_id, "reason": "Duplicate bill charge"},
    )
    assert dispute.status_code == 201, dispute.text
    did = dispute.json()["id"]

    # Duplicate dispute for same entry rejected.
    assert (
        await a.post(
            "/disputes",
            json={"entry_id": entry_id, "reason": "Another dispute"},
        )
    ).status_code == 409

    resolved = await a.post(
        f"/disputes/{did}/resolve",
        json={"resolution": "refund", "note": "Verified duplicate"},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "refunded"
    assert resolved.json()["refund_entry_id"] is not None
    assert await a.balance() == 80000

    # Already resolved dispute cannot be resolved again.
    assert (
        await a.post(
            f"/disputes/{did}/resolve",
            json={"resolution": "reject", "note": "Retry"},
        )
    ).status_code == 409
