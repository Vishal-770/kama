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
    AuthChallenge,
    BillPayment,
    Card,
    Dispute,
    Entry,
    ExternalTransfer,
    IdempotencyKey,
    LoginSession,
    PaymentMandate,
    PaymentRequest,
    Person,
    TransactionPin,
    Transfer,
    UpiHandle,
    User,
)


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
            await db.execute(delete(Dispute).where(Dispute.owner.in_(names)))
            await db.execute(delete(BillPayment).where(BillPayment.owner.in_(names)))
            await db.execute(
                delete(ExternalTransfer).where(ExternalTransfer.owner.in_(names))
            )
            await db.execute(
                delete(PaymentMandate).where(PaymentMandate.owner.in_(names))
            )
            await db.execute(delete(UpiHandle).where(UpiHandle.owner.in_(names)))
            await db.execute(
                delete(PaymentRequest).where(PaymentRequest.requester_username.in_(names))
            )
            await db.execute(delete(Card).where(Card.owner.in_(names)))
            await db.execute(
                delete(AuthChallenge).where(AuthChallenge.username.in_(names))
            )
            await db.execute(
                delete(TransactionPin).where(TransactionPin.username.in_(names))
            )
            await db.execute(delete(Entry).where(Entry.account_id.in_(ids)))
            await db.execute(delete(Transfer).where(Transfer.from_account_id.in_(ids)))
            await db.execute(delete(Account).where(Account.owner.in_(names)))
            await db.execute(delete(Person).where(Person.user_id.in_(names)))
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
