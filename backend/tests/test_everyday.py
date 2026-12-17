import csv
from datetime import UTC, datetime, timedelta
from io import BytesIO, StringIO

import httpx
import pytest
from PIL import Image
from pypdf import PdfReader
from sqlalchemy import update

from app.database.session import Session
from app.main import app
from app.models import Entry
from app.services import banking

pytestmark = pytest.mark.anyio


@pytest.mark.parametrize(
    ("method", "path"),
    [
        (method, path)
        for path, operations in app.openapi()["paths"].items()
        for method, operation in operations.items()
        if set(operation.get("tags", []))
        & {"profiles", "beneficiaries", "dashboard", "notifications", "statements"}
    ],
)
async def test_requires_session(method, path):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://localhost"
    ) as c:
        assert (await c.request(method, path.format(id=1))).status_code == 401


async def test_profile(clients):
    a, b, _ = clients
    original = (await a.get("/users/me")).json()
    assert original["username"] == a.username and original["full_name"] is None
    assert "password_hash" not in original
    data = {"full_name": "Asha Rao", "phone_number": "+911234567890"}
    result = await a.patch("/users/me", json=data)
    assert (
        result.status_code == 200
        and result.json()["phone_number"] == data["phone_number"]
    )
    assert (await a.get("/users/me")).json()["full_name"] == "Asha Rao"
    assert (await b.get("/users/me")).json()["full_name"] is None
    assert (await a.get("/auth/me")).json().keys() == {
        "username",
        "email",
        "created_at",
    }
    for invalid in (
        {"username": b.username},
        {"password_hash": "x"},
        {"phone_number": "12"},
        {},
        {"full_name": " "},
    ):
        assert (await a.patch("/users/me", json=invalid)).status_code == 422


async def test_avatar(clients):
    a, b, _ = clients
    path = "/users/me/avatar"
    for data, expected in [(b"fake", 415), (b"x" * (2 * 1024 * 1024 + 1), 413)]:
        assert (
            await a.post(path, files={"file": ("file.png", data, "image/png")})
        ).status_code == expected
    for fmt in ("PNG", "JPEG"):
        source = BytesIO()
        Image.new("RGB", (700, 350), "red").save(source, fmt)
        result = await a.post(
            path, files={"file": ("avatar", source.getvalue(), "image/" + fmt.lower())}
        )
        assert result.status_code == 200 and result.json()["avatar_url"] == path
        uploaded = await a.get(path)
        assert uploaded.headers["content-type"] == "image/jpeg"
        assert Image.open(BytesIO(uploaded.content)).size == (512, 256)
    assert (await b.get(path)).status_code == 404


async def save(a, b):
    target = (await a.get(f"/users/{b.username}/recipient")).json()
    return await a.post(
        "/beneficiaries",
        json={
            "recipient_account_id": target["account_id"],
            "username": target["username"],
            "nickname": "Friend",
        },
    )


async def test_beneficiary_lifecycle(funded):
    a, b, c = funded
    created = await save(a, b)
    assert created.status_code == 201
    row = created.json()
    assert row["username"] == b.username and row["masked_account_number"].startswith(
        "****"
    )
    assert "balance" not in row and "account_number" not in row
    assert (await save(a, b)).status_code == 409
    assert (await a.get("/beneficiaries")).json() == [row]
    assert (await c.get("/beneficiaries")).json() == []
    path = f"/beneficiaries/{row['id']}"
    assert (await a.get(path)).json() == row
    assert (await c.get(path)).status_code == 404
    assert (await c.patch(path, json={"nickname": "Someone"})).status_code == 404
    assert (await c.delete(path)).status_code == 404
    assert (
        await a.patch(
            path, json={"recipient_account_id": a.account, "nickname": "Someone"}
        )
    ).status_code == 422
    assert (await a.patch(path, json={"nickname": "Family"})).json()[
        "nickname"
    ] == "Family"
    assert await a.balance() == 100000 and await b.balance() == 50000
    payment = (await a.send_payment(b, "send")).json()
    assert (await a.delete(path)).status_code == 204
    assert (await a.get(path)).status_code == 404
    assert (await a.get("/transfers")).json()["items"] == [payment]
    assert await a.balance() == 80000


async def test_invalid_and_closed_recipient(funded):
    a, b, c = funded
    body = {
        "recipient_account_id": b.account,
        "username": c.username,
        "nickname": "Invalid",
    }
    assert (await a.post("/beneficiaries", json=body)).status_code == 404
    await save(a, b)
    await b.cash(50000, "withdrawals")
    await b.post(f"/accounts/{b.account}/close")
    assert (await a.get("/beneficiaries")).json()[0]["status"] == "closed"
    assert (await a.send_payment(b, "closed")).status_code == 409


async def test_dashboard(funded):
    a, b, c = funded
    assert (await c.get("/dashboard")).json() == {
        "accounts": [],
        "total_balance": 0,
        "currency": "INR",
        "recent_transactions": [],
    }
    receipt = (await a.send_payment(b, "payment")).json()
    await a.cash(1000, "withdrawals")
    dashboard = (await a.get("/dashboard")).json()
    assert dashboard["total_balance"] == 79000
    assert [x["id"] for x in dashboard["accounts"]] == [a.account]
    assert (
        dashboard["recent_transactions"]
        == (await a.get("/transactions")).json()["items"]
    )
    assert (
        dashboard["recent_transactions"][1]["reference_number"]
        == receipt["reference_number"]
    )
    flow = (await a.get("/dashboard/cashflow")).json()
    assert flow["simulated_deposits"] == 100000 and flow["incoming"] == 0
    assert flow["outgoing"] == 21000 and flow["net_change"] == 79000
    other = (await b.get("/dashboard/cashflow")).json()
    assert other["incoming"] == 20000 and other["net_change"] == 70000
    spending = (await a.get("/dashboard/spending")).json()
    assert spending["categories"] == {"transfer": 20000, "withdrawal": 1000}
    assert spending["total"] == 21000
    assert (await b.get("/dashboard/spending")).json()["total"] == 0
    assert (
        await a.get("/dashboard/cashflow?from_date=2020-01-01&to_date=2019-01-01")
    ).status_code == 422


async def test_notifications(funded):
    a, b, c = funded
    await a.send_payment(b, "same")
    await a.send_payment(b, "same")
    assert (await a.send_payment(b, "overdraft", 100001)).status_code == 409
    path = "/notifications"
    count = path + "/unread-count"
    assert (await a.get(count)).json() == {"count": 2}
    assert (await b.get(count)).json() == {"count": 2}
    assert (await c.get(count)).json() == {"count": 0}
    first = (await a.get(path + "?limit=1")).json()
    assert first["has_more"]
    assert first["items"][0]["event"] == "transfer_sent"
    assert (await b.get(path)).json()["items"][0]["event"] == "transfer_received"
    second = (await a.get(path, params={"cursor": first["next_cursor"]})).json()
    assert second["items"][0]["event"] == "deposit"
    mark = path + f"/{first['items'][0]['id']}/read"
    assert (await b.patch(mark)).status_code == 404
    stamp = (await a.patch(mark)).json()["read_at"]
    assert stamp and (await a.patch(mark)).json()["read_at"] == stamp
    assert (await a.get(count)).json()["count"] == 1
    assert (await a.post(path + "/read-all")).status_code == 204
    assert (await a.get(count)).json()["count"] == 0
    assert (await b.get(count)).json()["count"] == 2


async def test_no_alert_after_rollback(funded, monkeypatch):
    a, b, _ = funded
    original = banking.record

    async def fail_after_record(*args):
        await original(*args)
        raise RuntimeError("rollback")

    monkeypatch.setattr(banking, "record", fail_after_record)
    with pytest.raises(RuntimeError, match="rollback"):
        await a.send_payment(b, "retry")
    for user in (a, b):
        assert (await user.get("/notifications/unread-count")).json()["count"] == 1


@pytest.mark.parametrize("fmt", ["pdf", "csv"])
async def test_statement_period_and_download(funded, fmt):
    a, b, _ = funded
    now = datetime.now(UTC)
    yesterday = now - timedelta(days=1)
    async with Session.begin() as db:
        await db.execute(
            update(Entry)
            .where(Entry.account_id == a.account)
            .values(created_at=now - timedelta(days=2))
        )
    result = await a.post(
        "/transfers",
        headers={"Idempotency-Key": "pay"},
        json={**a.payment(b), "description": "  =1+1"},
    )
    assert result.status_code == 201
    async with Session.begin() as db:
        await db.execute(
            update(Entry)
            .where(Entry.transfer_id == result.json()["id"])
            .values(created_at=yesterday)
        )
    await a.cash(1000, "withdrawals")
    day = yesterday.date().isoformat()
    body = {"from_date": day, "to_date": day, "format": fmt}
    path = f"/accounts/{a.account}/statements"
    assert (await b.post(path, json=body)).status_code == 404
    assert (await b.get(path)).status_code == 404
    res = await a.post(path, json=body)
    assert res.status_code == 201, res.text
    statement = res.json()
    assert (
        statement["opening_balance"] == 100000 and statement["closing_balance"] == 80000
    )
    assert "content" not in statement
    assert (await a.get(path)).json()["items"] == [statement]
    flow = (
        await a.get("/dashboard/cashflow", params={"from_date": day, "to_date": day})
    ).json()
    assert flow["net_change"] == -20000
    link = f"/statements/{statement['id']}/download"
    assert (await b.get(link)).status_code == 404
    file = await a.get(link)
    assert file.status_code == 200 and "no-store" in file.headers["cache-control"]
    if fmt == "csv":
        opening, debit, closing = list(csv.DictReader(StringIO(file.text)))
        assert (
            int(opening["balance_paise"]) + int(debit["amount_paise"])
            == int(closing["balance_paise"])
            == 80000
        )
        assert debit["description"] == "'=1+1"
    else:
        text = PdfReader(BytesIO(file.content)).pages[0].extract_text()
        assert "1,000.00" in text and "-200.00" in text and "800.00" in text
    await a.cash(100)
    assert (await a.get(link)).content == file.content


async def test_empty_statement(clients):
    a = clients[0]
    await a.open_account()
    path = f"/accounts/{a.account}/statements"
    body = {"from_date": "2025-01-01", "to_date": "2025-01-02", "format": "csv"}
    result = await a.post(path, json=body)
    assert result.json()["opening_balance"] == result.json()["closing_balance"] == 0
    assert (await a.post(path, json={**body, "format": "html"})).status_code == 422
    assert (
        await a.post(path, json={**body, "from_date": "2025-02-01"})
    ).status_code == 422
