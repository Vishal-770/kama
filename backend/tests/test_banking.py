import asyncio
from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import delete, select

from app.core.security import SESSION_LIFETIME, access_token, settings
from app.database.session import Session, engine
from app.main import app
from app.models import (
    Account,
    AuditLog,
    Entry,
    IdempotencyKey,
    LoginSession,
    Transfer,
    User,
)
from app.services import banking

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


class Client(httpx.AsyncClient):
    def __init__(self, session):
        self.username = session.username
        super().__init__(
            transport=httpx.ASGITransport(app=app),
            base_url="https://localhost",
            headers={
                "Authorization": "Bearer " + access_token(session.username, session.id)
            },
        )

    async def open_account(self):
        result = await self.post("/accounts")
        assert result.status_code == 201, result.text
        self.account = result.json()["id"]
        return result.json()

    async def cash(self, amount, path="deposits", key=None):
        return await self.post(
            "/" + path,
            json={"account_id": self.account, "amount": amount},
            headers={"Idempotency-Key": key or uuid4().hex},
        )

    def payment(self, target, amount=20000):
        return {
            "from_account_id": self.account,
            "to_account_id": target.account,
            "amount": amount,
            "description": "Dinner",
        }

    async def send_payment(self, target, key, amount=20000):
        return await self.post(
            "/transfers",
            json=self.payment(target, amount),
            headers={"Idempotency-Key": key},
        )

    async def balance(self):
        result = await self.get(f"/accounts/{self.account}/balance")
        assert result.status_code == 200
        return result.json()["balance"]


@pytest.fixture
async def clients(monkeypatch):
    monkeypatch.setattr(settings, "simulator_deposit_limit", 1_000_000)
    names = ["bank_" + uuid4().hex for _ in range(3)]
    async with Session.begin() as db:
        db.add_all(
            User(username=n, email=n + "@example.com", password_hash="unused")
            for n in names
        )
        await db.flush()
        sessions = [
            LoginSession(
                username=n,
                client="mobile",
                user_agent="pytest",
                expires_at=datetime.now(UTC) + SESSION_LIFETIME,
            )
            for n in names
        ]
        db.add_all(sessions)
    clients = [Client(s) for s in sessions]
    try:
        yield clients
    finally:
        for c in clients:
            await c.aclose()
        async with Session.begin() as db:
            ids = select(Account.id).where(Account.owner.in_(names))
            await db.execute(delete(Entry).where(Entry.account_id.in_(ids)))
            await db.execute(delete(Transfer).where(Transfer.from_account_id.in_(ids)))
            await db.execute(delete(Account).where(Account.owner.in_(names)))
            await db.execute(delete(AuditLog).where(AuditLog.actor.in_(names)))
            await db.execute(
                delete(IdempotencyKey).where(IdempotencyKey.actor.in_(names))
            )
            await db.execute(
                delete(LoginSession).where(LoginSession.username.in_(names))
            )
            await db.execute(delete(User).where(User.username.in_(names)))
        await engine.dispose()


@pytest.fixture
async def funded(clients):
    a, b, _ = clients
    await a.open_account()
    await b.open_account()
    assert (await a.cash(100000)).status_code == 201
    assert (await b.cash(50000)).status_code == 201
    return clients


async def test_open_inr_account(clients):
    a = clients[0]
    for body in (
        {"currency": "USD"},
        {"currency": "INR"},
        {"balance": 500},
        {"owner": "someone"},
    ):
        assert (await a.post("/accounts", json=body)).status_code == 422
    account = await a.open_account()
    assert account["owner"] == a.username and account["balance"] == 0
    assert account["currency"] == "INR" and account["account_number"]
    assert (await a.post("/accounts")).status_code == 409


async def test_list_own_accounts(funded):
    a = funded[0]
    assert [x["id"] for x in (await a.get("/accounts")).json()] == [a.account]


async def test_account_details(funded):
    a, b, _ = funded
    path = f"/accounts/{a.account}"
    assert (await a.get(path)).json()["status"] == "active"
    assert (await b.get(path)).status_code == 404


async def test_balance(funded):
    a, b, _ = funded
    path = f"/accounts/{a.account}/balance"
    assert (await a.get(path)).json() == {"balance": 100000, "currency": "INR"}
    assert (await b.get(path)).status_code == 404


async def test_rename_only(funded):
    a, b, _ = funded
    path = f"/accounts/{a.account}"
    assert (await a.patch(path, json={"nickname": "Savings"})).json()[
        "nickname"
    ] == "Savings"
    assert (
        await a.patch(path, json={"nickname": "USD", "currency": "USD"})
    ).status_code == 422
    assert (await b.patch(path, json={"nickname": "Other"})).status_code == 404


async def test_close(funded):
    a, b, _ = funded
    path = f"/accounts/{a.account}/close"
    assert (await a.post(path)).status_code == 409
    await a.cash(100000, "withdrawals")
    assert (await b.post(path)).status_code == 404
    assert (await a.post(path)).json()["status"] == "closed"
    assert (await a.cash(1)).status_code == 409
    assert (await b.send_payment(a, "closed")).status_code == 409
    assert (await a.post("/accounts")).status_code == 409
    assert len((await a.get("/transactions")).json()["items"]) == 2


async def test_recipient_lookup(funded):
    a, b, _ = funded
    path = f"/users/{b.username}/recipient"
    assert (await a.get(path)).json() == {
        "account_id": b.account,
        "username": b.username,
        "currency": "INR",
    }
    assert (await b.get(path)).status_code == 404
    for _ in range(14):
        assert (await a.get(path)).status_code == 200
    assert (await a.get(path)).status_code == 429


async def test_deposit(clients):
    a = clients[0]
    await a.open_account()
    for invalid in (0, -1, 1.5, True, 2**63, 1000001):
        assert (await a.cash(invalid)).status_code == 422
    assert (
        await a.post("/deposits", json={"account_id": a.account, "amount": 1})
    ).status_code == 422
    first = await a.cash(500, key="same")
    assert first.json()["balance_after"] == 500
    assert (await a.cash(500, key="same")).json() == first.json()
    assert (await a.cash(501, key="same")).status_code == 409
    assert await a.balance() == 500


async def test_deposit_history(funded):
    a = funded[0]
    await a.cash(10, "withdrawals")
    rows = (await a.get("/deposits")).json()["items"]
    assert [r["amount"] for r in rows] == [100000]


async def test_withdrawal(funded):
    a, b, _ = funded
    assert (await a.cash(100001, "withdrawals")).status_code == 409
    assert (
        await b.post(
            "/withdrawals",
            headers={"Idempotency-Key": "foreign"},
            json={"account_id": a.account, "amount": 1},
        )
    ).status_code == 404
    result = await a.cash(100, "withdrawals", "one")
    assert result.json()["amount"] == -100
    assert (await a.cash(100, "withdrawals", "one")).json() == result.json()
    assert await a.balance() == 99900


async def test_withdrawal_history(funded):
    a = funded[0]
    await a.cash(1, "withdrawals")
    rows = (await a.get("/withdrawals")).json()["items"]
    assert [r["amount"] for r in rows] == [-1]


async def test_preview(funded):
    a, b, _ = funded
    preview = await a.post("/transfers/preview", json=a.payment(b))
    assert preview.json() == {
        "account_id": b.account,
        "username": b.username,
        "amount": 20000,
        "currency": "INR",
    }
    assert await a.balance() == 100000 and await b.balance() == 50000
    await a.cash(99000, "withdrawals")
    assert (await a.send_payment(b, "stale")).status_code == 409


async def test_transfer_and_concurrent_replay(funded):
    a, b, _ = funded
    assert (await a.send_payment(a, "self")).status_code == 422
    assert (
        await b.post(
            "/transfers", json=a.payment(b), headers={"Idempotency-Key": "theft"}
        )
    ).status_code == 404
    first, second = await asyncio.gather(
        a.send_payment(b, "pay"), a.send_payment(b, "pay")
    )
    assert first.status_code == second.status_code == 201
    assert first.json() == second.json()
    assert (await a.send_payment(b, "pay", 10)).status_code == 409
    for client, signed, balance in ((a, -20000, 80000), (b, 20000, 70000)):
        rows = (await client.get("/transactions")).json()["items"]
        assert len(rows) == 2 and rows[0]["amount"] == signed
        assert rows[0]["reference_number"] == first.json()["reference_number"]
        assert sum(r["amount"] for r in rows) == await client.balance() == balance
    async with Session() as db:
        outcomes = (
            await db.scalars(
                select(AuditLog.outcome).where(
                    AuditLog.actor == a.username, AuditLog.operation == "transfer"
                )
            )
        ).all()
        assert sorted(outcomes) == ["completed", "key_conflict", "rejected"]


async def test_transfer_list(funded):
    a, b, c = funded
    receipt = (await a.send_payment(b, "payment")).json()
    for user in (a, b):
        assert (await user.get("/transfers")).json()["items"] == [receipt]
    assert (await c.get("/transfers")).json()["items"] == []


async def test_transfer_details(funded):
    a, b, c = funded
    receipt = (await a.send_payment(b, "payment")).json()
    path = "/transfers/" + str(receipt["id"])
    assert (await b.get(path)).json() == receipt
    assert (await c.get(path)).status_code == 404


async def test_transactions(funded):
    a, b, _ = funded
    await a.send_payment(b, "payment")
    page = (await a.get("/transactions?limit=1")).json()
    assert page["has_more"] and page["items"][0]["type"] == "debit"
    next_page = (
        await a.get("/transactions", params={"cursor": page["next_cursor"]})
    ).json()
    assert next_page["items"][0]["category"] == "deposit" and not next_page["has_more"]
    rows = (await a.get("/transactions?category=transfer&type=debit")).json()["items"]
    assert rows == page["items"]
    assert (await a.get("/transactions?to_date=2000-01-01")).json()["items"] == []
    assert (
        await a.get("/transactions?from_date=2020-01-01&to_date=2000-01-01")
    ).status_code == 422


async def test_account_transactions(funded):
    a, b, _ = funded
    path = f"/accounts/{a.account}/transactions"
    assert (await a.get(path)).json()["items"][0]["amount"] == 100000
    assert (await b.get(path)).status_code == 404


async def test_transaction_details(funded):
    a, b, _ = funded
    receipt = (await a.cash(1)).json()
    path = "/transactions/" + str(receipt["id"])
    assert (await a.get(path)).json() == receipt
    assert (await b.get(path)).status_code == 404


async def test_racing_withdrawals(funded):
    a = funded[0]
    results = await asyncio.gather(
        a.cash(60000, "withdrawals"), a.cash(60000, "withdrawals")
    )
    assert sorted(r.status_code for r in results) == [201, 409]
    assert await a.balance() == 40000


async def test_failure_after_debit(funded, monkeypatch):
    a, b, _ = funded
    record = banking.record

    async def fail_credit(db, account, amount, *args):
        if amount > 0:
            raise RuntimeError("simulated credit failure")
        return await record(db, account, amount, *args)

    with monkeypatch.context() as patch:
        patch.setattr(banking, "record", fail_credit)
        with pytest.raises(RuntimeError, match="simulated credit failure"):
            await a.send_payment(b, "retry")
    assert await a.balance() == 100000 and await b.balance() == 50000
    assert (await a.get("/transfers")).json()["items"] == []
    assert len((await a.get("/transactions")).json()["items"]) == 1
    assert (await a.send_payment(b, "retry")).status_code == 201


@pytest.mark.parametrize(
    ("method", "path"),
    [
        (method, path)
        for path, operations in app.openapi()["paths"].items()
        for method, operation in operations.items()
        if "banking" in operation.get("tags", [])
    ],
)
async def test_banking_requires_login(method, path):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://localhost"
    ) as client:
        response = await client.request(method, path.format(id=1, username="other"))
        assert response.status_code == 401


async def test_currency_is_read_only(funded):
    a, b, _ = funded
    for path, body in [
        ("/deposits", {"account_id": a.account, "amount": 10}),
        ("/withdrawals", {"account_id": a.account, "amount": 10}),
        ("/transfers/preview", a.payment(b)),
        ("/transfers", a.payment(b)),
    ]:
        result = await a.post(
            path,
            json={**body, "currency": "USD"},
            headers={"Idempotency-Key": uuid4().hex},
        )
        assert result.status_code == 422
    assert await a.balance() == 100000


async def test_rejected_retry_keeps_original_result(funded):
    a = funded[0]
    assert (await a.cash(110000, "withdrawals", "attempt")).status_code == 409
    await a.cash(10000)
    assert (await a.cash(110000, "withdrawals", "attempt")).status_code == 409
    assert (await a.cash(110000, "withdrawals", "new-attempt")).status_code == 201


async def test_opposite_transfers(funded):
    a, b, _ = funded
    results = await asyncio.wait_for(
        asyncio.gather(a.send_payment(b, "key"), b.send_payment(a, "key")), timeout=10
    )
    assert [response.status_code for response in results] == [201, 201]
    assert await a.balance() == 100000 and await b.balance() == 50000


async def test_browser_preflight():
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://localhost"
    ) as client:
        response = await client.options(
            "/deposits",
            headers={
                "Origin": settings.web_origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type,idempotency-key",
            },
        )
        assert response.status_code == 200
        assert "PATCH" in response.headers["access-control-allow-methods"]


async def test_database_rejects_currency_change(funded):
    from sqlalchemy import update
    from sqlalchemy.exc import IntegrityError

    a = funded[0]
    async with Session() as db:
        with pytest.raises(IntegrityError) as error:
            await db.execute(
                update(Account).where(Account.id == a.account).values(currency="USD")
            )
        assert error.value.orig.sqlstate == "23514"
    assert await a.balance() == 100000
