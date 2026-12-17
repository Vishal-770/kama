from uuid import uuid4

import pytest

pytestmark = pytest.mark.anyio


async def test_transaction_pin_and_transfer_challenge(funded):
    a, b, _ = funded

    status = await a.get("/auth/transaction-pin")
    assert status.status_code == 200
    assert status.json()["has_pin"] is False

    # Cannot create challenge before PIN is configured.
    no_pin_ch = await a.post(
        "/auth/challenges",
        json={
            "operation": "transfer",
            "from_account_id": a.account,
            "to_account_id": b.account,
            "amount": 5000,
        },
    )
    assert no_pin_ch.status_code == 409

    set_res = await a.put("/auth/transaction-pin", json={"pin": "1234"})
    assert set_res.status_code == 200
    assert set_res.json()["has_pin"] is True

    # Transfer without challenge is rejected once PIN is configured.
    blocked = await a.send_payment(b, uuid4().hex, amount=5000)
    assert blocked.status_code == 403

    # Create challenge bound to exact transfer payload.
    ch = await a.post(
        "/auth/challenges",
        json={
            "operation": "transfer",
            "from_account_id": a.account,
            "to_account_id": b.account,
            "amount": 5000,
        },
    )
    assert ch.status_code == 201
    challenge_id = ch.json()["id"]

    # Cross-user verification is rejected.
    cross = await b.post(f"/auth/challenges/{challenge_id}/verify", json={"pin": "1234"})
    assert cross.status_code == 404

    # Wrong PIN fails verification.
    bad = await a.post(f"/auth/challenges/{challenge_id}/verify", json={"pin": "9999"})
    assert bad.status_code == 403

    # Create fresh challenge and verify with correct PIN.
    ch2 = await a.post(
        "/auth/challenges",
        json={
            "operation": "transfer",
            "from_account_id": a.account,
            "to_account_id": b.account,
            "amount": 5000,
        },
    )
    assert ch2.status_code == 201
    cid2 = ch2.json()["id"]

    ok = await a.post(f"/auth/challenges/{cid2}/verify", json={"pin": "1234"})
    assert ok.status_code == 200
    assert ok.json()["status"] == "verified"

    # Mismatched amount is rejected.
    mismatch = await a.post(
        "/transfers",
        json={**a.payment(b, 6000), "challenge_id": cid2},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert mismatch.status_code == 403

    # Cross-user consume is rejected.
    cross_consume = await b.post(
        "/transfers",
        json={**b.payment(a, 5000), "challenge_id": cid2},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert cross_consume.status_code == 403

    # Exact payload succeeds and consumes challenge.
    paid = await a.post(
        "/transfers",
        json={**a.payment(b, 5000), "challenge_id": cid2},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert paid.status_code == 201
    assert await a.balance() == 95000
    assert await b.balance() == 55000

    # Reusing consumed challenge is rejected.
    replay = await a.post(
        "/transfers",
        json={**a.payment(b, 5000), "challenge_id": cid2},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert replay.status_code == 409


async def test_payment_requests_lifecycle_and_edge_cases(funded):
    a, b, c = funded

    # Self-request rejected.
    self_req = await b.post(
        "/payment-requests",
        json={
            "payer_username": b.username,
            "requester_account_id": b.account,
            "amount": 1000,
        },
    )
    assert self_req.status_code == 422

    # Unknown payer rejected.
    unknown = await b.post(
        "/payment-requests",
        json={
            "payer_username": "nobody_" + uuid4().hex[:6],
            "requester_account_id": b.account,
            "amount": 1000,
        },
    )
    assert unknown.status_code == 404

    # b requests 15000 paise from a.
    req = await b.post(
        "/payment-requests",
        json={
            "payer_username": a.username,
            "requester_account_id": b.account,
            "amount": 15000,
            "description": "Split bill",
        },
    )
    assert req.status_code == 201, req.text
    req_id = req.json()["id"]
    assert req.json()["status"] == "pending"

    listed = await a.get("/payment-requests", params={"role": "payer"})
    assert listed.status_code == 200
    assert any(item["id"] == req_id for item in listed.json())

    # Uninvolved third party cannot pay/decline/cancel.
    assert (await c.post(f"/payment-requests/{req_id}/decline")).status_code == 404
    assert (await a.post(f"/payment-requests/{req_id}/cancel")).status_code == 404

    # a pays the request idempotently.
    key = uuid4().hex
    paid = await a.post(
        f"/payment-requests/{req_id}/pay",
        json={"from_account_id": a.account},
        headers={"Idempotency-Key": key},
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["status"] == "paid"
    assert paid.json()["transfer_id"] is not None
    assert await a.balance() == 85000
    assert await b.balance() == 65000

    # Same idempotency key replays result cleanly.
    replayed = await a.post(
        f"/payment-requests/{req_id}/pay",
        json={"from_account_id": a.account},
        headers={"Idempotency-Key": key},
    )
    assert replayed.status_code == 200
    assert await a.balance() == 85000

    # Paying again with a different key is rejected as already settled.
    second_pay = await a.post(
        f"/payment-requests/{req_id}/pay",
        json={"from_account_id": a.account},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert second_pay.status_code == 409

    # Second request declined by a; cannot be paid or cancelled afterward.
    req2 = await b.post(
        "/payment-requests",
        json={
            "payer_username": a.username,
            "requester_account_id": b.account,
            "amount": 2000,
        },
    )
    assert req2.status_code == 201
    r2_id = req2.json()["id"]
    declined = await a.post(f"/payment-requests/{r2_id}/decline")
    assert declined.status_code == 200
    assert declined.json()["status"] == "declined"
    assert (await b.post(f"/payment-requests/{r2_id}/cancel")).status_code == 409

    # Third request cancelled by b; cannot be declined afterward.
    req3 = await b.post(
        "/payment-requests",
        json={
            "payer_username": a.username,
            "requester_account_id": b.account,
            "amount": 3000,
        },
    )
    assert req3.status_code == 201
    r3_id = req3.json()["id"]
    cancelled = await b.post(f"/payment-requests/{r3_id}/cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert (await a.post(f"/payment-requests/{r3_id}/decline")).status_code == 409


async def test_virtual_cards_and_limits(funded):
    a, b, _ = funded

    # Invalid limits (per_tx_limit > daily_limit) rejected.
    bad_card = await a.post(
        "/cards",
        json={
            "account_id": a.account,
            "label": "Bad Card",
            "per_tx_limit": 60000,
            "daily_limit": 50000,
        },
    )
    assert bad_card.status_code == 422

    created = await a.post(
        "/cards",
        json={
            "account_id": a.account,
            "label": "Travel Card",
            "network": "VISA",
            "per_tx_limit": 30000,
            "daily_limit": 50000,
        },
    )
    assert created.status_code == 201, created.text
    card = created.json()
    card_id = card["id"]
    assert card["status"] == "active"
    assert len(card["last4"]) == 4

    # Cross-user card access rejected.
    assert (await b.post(f"/cards/{card_id}/freeze")).status_code == 404

    # Purchase above per-tx limit fails.
    over_tx = await a.post(
        f"/cards/{card_id}/purchases",
        json={"amount": 35000, "merchant": "Airline"},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert over_tx.status_code == 422

    # Purchase within limits succeeds.
    p1 = await a.post(
        f"/cards/{card_id}/purchases",
        json={"amount": 25000, "merchant": "Cafe"},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert p1.status_code == 201
    assert await a.balance() == 75000

    # Freeze blocks purchases until unfrozen.
    frozen = await a.post(f"/cards/{card_id}/freeze")
    assert frozen.status_code == 200
    assert frozen.json()["status"] == "frozen"

    blocked = await a.post(
        f"/cards/{card_id}/purchases",
        json={"amount": 5000, "merchant": "Bookstore"},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert blocked.status_code == 409

    unfrozen = await a.post(f"/cards/{card_id}/unfreeze")
    assert unfrozen.status_code == 200
    assert unfrozen.json()["status"] == "active"

    # Update limits (invalid then valid) and close card.
    bad_limits = await a.patch(
        f"/cards/{card_id}/limits",
        json={"per_tx_limit": 90000, "daily_limit": 80000},
    )
    assert bad_limits.status_code == 422

    limits = await a.patch(
        f"/cards/{card_id}/limits",
        json={"per_tx_limit": 40000, "daily_limit": 80000},
    )
    assert limits.status_code == 200
    assert limits.json()["daily_limit"] == 80000

    closed = await a.post(f"/cards/{card_id}/close")
    assert closed.status_code == 200
    assert closed.json()["status"] == "closed"

    assert (await a.post(f"/cards/{card_id}/unfreeze")).status_code == 409
    assert (
        await a.patch(
            f"/cards/{card_id}/limits",
            json={"per_tx_limit": 10000, "daily_limit": 20000},
        )
    ).status_code == 409


async def test_pin_rotation_lockout_and_daily_card_limit(funded):
    a, b, _ = funded

    assert (await a.put("/auth/transaction-pin", json={"pin": "1111"})).status_code == 200
    assert (await a.put("/auth/transaction-pin", json={"pin": "2222"})).status_code == 400
    assert (
        await a.put(
            "/auth/transaction-pin", json={"pin": "2222", "current_pin": "9999"}
        )
    ).status_code == 403
    assert (
        await a.put(
            "/auth/transaction-pin", json={"pin": "2222", "current_pin": "1111"}
        )
    ).status_code == 200

    # 5 wrong PIN attempts lock the PIN (423).
    await b.put("/auth/transaction-pin", json={"pin": "4321"})
    for _ in range(5):
        ch = await b.post(
            "/auth/challenges",
            json={
                "operation": "transfer",
                "from_account_id": b.account,
                "to_account_id": a.account,
                "amount": 1000,
            },
        )
        res = await b.post(
            f"/auth/challenges/{ch.json()['id']}/verify", json={"pin": "0000"}
        )
        assert res.status_code == 403

    ch_locked = await b.post(
        "/auth/challenges",
        json={
            "operation": "transfer",
            "from_account_id": b.account,
            "to_account_id": a.account,
            "amount": 1000,
        },
    )
    assert (
        await b.post(
            f"/auth/challenges/{ch_locked.json()['id']}/verify", json={"pin": "4321"}
        )
    ).status_code == 423
    assert (
        await b.put(
            "/auth/transaction-pin", json={"pin": "5678", "current_pin": "4321"}
        )
    ).status_code == 423

    # Card daily limit enforced across multiple purchases.
    card = (
        await a.post(
            "/cards",
            json={
                "account_id": a.account,
                "label": "Daily Cap",
                "per_tx_limit": 30000,
                "daily_limit": 40000,
            },
        )
    ).json()
    cid = card["id"]

    ch_c1 = (
        await a.post(
            "/auth/challenges",
            json={"operation": "card_purchase", "card_id": cid, "amount": 25000},
        )
    ).json()["id"]
    await a.post(f"/auth/challenges/{ch_c1}/verify", json={"pin": "2222"})
    p1 = await a.post(
        f"/cards/{cid}/purchases",
        json={"amount": 25000, "merchant": "Shop1", "challenge_id": ch_c1},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert p1.status_code == 201

    ch_c2 = (
        await a.post(
            "/auth/challenges",
            json={"operation": "card_purchase", "card_id": cid, "amount": 20000},
        )
    ).json()["id"]
    await a.post(f"/auth/challenges/{ch_c2}/verify", json={"pin": "2222"})
    p2 = await a.post(
        f"/cards/{cid}/purchases",
        json={"amount": 20000, "merchant": "Shop2", "challenge_id": ch_c2},
        headers={"Idempotency-Key": uuid4().hex},
    )
    assert p2.status_code == 422
