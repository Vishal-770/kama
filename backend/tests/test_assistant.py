"""Integration and grounding tests for Ask Kama assistant, FinMemory, and Gemini fallback."""

import asyncio
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import delete, update

from app.core.security import settings
from app.database.session import Session
from app.main import app
from app.models import Entry
from app.models.assistant import (
    AssistantConversation,
    AssistantMessage,
    AssistantPreference,
)
from app.models.income import (
    IncomeImportBatch,
    IncomeTransaction,
    TransactionCorrection,
    TransactionObservation,
)
from app.services import assistant_provider

pytestmark = pytest.mark.anyio


@pytest.fixture
async def assistant_clients(clients):
    names = [c.username for c in clients]
    try:
        yield clients
    finally:
        async with Session.begin() as db:
            await db.execute(
                delete(AssistantMessage).where(AssistantMessage.owner.in_(names))
            )
            await db.execute(
                delete(AssistantConversation).where(
                    AssistantConversation.owner.in_(names)
                )
            )
            await db.execute(
                delete(AssistantPreference).where(AssistantPreference.owner.in_(names))
            )
            await db.execute(
                delete(TransactionCorrection).where(
                    TransactionCorrection.owner.in_(names)
                )
            )
            await db.execute(
                delete(TransactionObservation).where(
                    TransactionObservation.owner.in_(names)
                )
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
        if "assistant" in operation.get("tags", [])
    ],
)
async def test_assistant_requires_session(method, path):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="https://localhost"
    ) as c:
        assert (await c.request(method, path)).status_code == 401


async def test_spending_follow_up_earnings_and_cross_user_isolation(
    assistant_clients,
):
    a, b, _ = assistant_clients
    await a.open_account()
    await b.open_account()

    # Seed simulator activity for user A: ₹10,000 deposit, ₹2,500 withdrawal this month, ₹1,200 withdrawal last month
    assert (await a.cash(1_000_000, path="deposits")).status_code == 201
    assert (await a.cash(250_000, path="withdrawals")).status_code == 201
    r_prev = await a.cash(120_000, path="withdrawals")
    assert r_prev.status_code == 201
    prev_entry_id = r_prev.json()["id"]

    # Backdate prev_entry_id to last month in Asia/Kolkata
    now = datetime.now(UTC)
    first_of_this_month = now.replace(day=1, hour=12, minute=0, second=0, microsecond=0)
    last_month_dt = first_of_this_month - timedelta(days=10)
    async with Session.begin() as db:
        await db.execute(
            update(Entry)
            .where(Entry.id == prev_entry_id)
            .values(created_at=last_month_dt)
        )

    # Seed income observations for user A: ₹18,000 delivery + ₹3,000 repayment + ₹5,000 possible return
    t0 = now - timedelta(hours=2)
    imp = await a.post(
        "/income/import",
        json={
            "include_simulator": False,
            "observations": [
                {
                    "source_type": "bank_sms",
                    "source_record_id": "asst_sms_deliv",
                    "direction": "credit",
                    "amount": 1_800_000,
                    "currency": "INR",
                    "reference_value": "998877665501",
                    "transaction_at": t0.isoformat(),
                    "time_precision": "exact",
                    "observed_at": t0.isoformat(),
                    "hint_purpose": "gig_payout",
                    "hint_label": "Delivery",
                },
                {
                    "source_type": "bank_sms",
                    "source_record_id": "asst_sms_repay",
                    "direction": "credit",
                    "amount": 300_000,
                    "currency": "INR",
                    "reference_value": "998877665502",
                    "transaction_at": t0.isoformat(),
                    "time_precision": "exact",
                    "observed_at": t0.isoformat(),
                    "hint_purpose": "repayment_received",
                },
                {
                    "source_type": "bank_sms",
                    "source_record_id": "asst_sms_ret",
                    "direction": "credit",
                    "amount": 500_000,
                    "currency": "INR",
                    "reference_value": "998877665503",
                    "transaction_at": t0.isoformat(),
                    "time_precision": "exact",
                    "observed_at": t0.isoformat(),
                    "hint_purpose": "possible_return",
                },
            ],
        },
    )
    assert imp.status_code == 200

    # 1. Spending question this month
    q1 = await a.post(
        "/assistant/chat",
        json={
            "message": "Where did most of my money go?",
            "client_message_id": "turn_1",
        },
    )
    assert q1.status_code == 200
    msg1 = q1.json()["assistant_message"]
    assert msg1["resolved_intent"] == "spending_summary"
    assert "₹2,500.00" in msg1["content"]
    assert any(l["kind"] == "bank_entry" and l["amount"] == 250_000 for l in msg1["source_links"])

    # Duplicate retry with same client_message_id must not duplicate turns
    q1_retry = await a.post(
        "/assistant/chat",
        json={
            "message": "Where did most of my money go?",
            "client_message_id": "turn_1",
        },
    )
    assert q1_retry.status_code == 200
    assert q1_retry.json()["assistant_message"]["id"] == msg1["id"]

    # 2. Follow-up "What about last month?" carries over spending_summary
    q2 = await a.post(
        "/assistant/chat",
        json={"message": "What about last month?", "client_message_id": "turn_2"},
    )
    assert q2.status_code == 200
    msg2 = q2.json()["assistant_message"]
    assert msg2["resolved_intent"] == "spending_summary"
    assert msg2["period_month"] == last_month_dt.strftime("%Y-%m")
    assert "₹1,200.00" in msg2["content"]
    assert any(l["target_id"] == prev_entry_id for l in msg2["source_links"])

    # 3. Earnings question must keep deposits & repayments out of gross earnings
    q3 = await a.post(
        "/assistant/chat",
        json={"message": "How much did I earn after fuel?", "client_message_id": "turn_3"},
    )
    assert q3.status_code == 200
    msg3 = q3.json()["assistant_message"]
    assert msg3["resolved_intent"] == "income_summary"
    assert "₹18,000.00" in msg3["content"]
    assert "fuel" in msg3["content"].lower()
    assert "₹31,000.00" not in msg3["content"]  # deposit + repayment not counted as earnings

    # 4. Cross-user isolation: B sees zero messages, zero preferences, and cannot access A's records
    b_hist = await b.get("/assistant/chat")
    assert b_hist.status_code == 200 and b_hist.json()["messages"] == []
    b_prefs = await b.get("/assistant/preferences")
    assert b_prefs.status_code == 200 and b_prefs.json()["occupation"] is None

    # B asking with a forged transaction ID from A cannot see A's income tx
    a_income_id = imp.json()["transaction_ids"][0]
    b_forged = await b.post(
        "/assistant/chat",
        json={"message": f"Explain transaction #{a_income_id}"},
    )
    assert b_forged.status_code == 200
    assert b_forged.json()["assistant_message"]["source_links"] == []
    assert "could not find" in b_forged.json()["assistant_message"]["content"].lower()


async def test_finmemory_confirmation_and_separate_clear_controls(assistant_clients):
    a, _, _ = assistant_clients
    await a.open_account()
    assert (await a.cash(500_000, path="deposits")).status_code == 201
    assert (await a.cash(150_000, path="withdrawals")).status_code == 201

    # Saying occupation in chat suggests saving it, without auto-saving across sessions
    res = await a.post(
        "/assistant/chat",
        json={"message": "I do delivery work. Where did my money go this month?"},
    )
    assert res.status_code == 200
    asst = res.json()["assistant_message"]
    assert asst["memory_suggestion"] is not None
    assert asst["memory_suggestion"]["field"] == "occupation"
    assert "delivery" in asst["memory_suggestion"]["value"].lower()

    # Not yet persisted until user explicitly confirms
    prefs_before = (await a.get("/assistant/preferences")).json()
    assert prefs_before["occupation"] is None

    # Confirm via PUT /assistant/preferences
    saved = await a.put(
        "/assistant/preferences",
        json={"occupation": "delivery work", "preferred_language": "English"},
    )
    assert saved.status_code == 200
    assert saved.json()["occupation"] == "delivery work"

    # Saved occupation personalizes subsequent answers
    q_after = await a.post(
        "/assistant/chat",
        json={"message": "Where did my money go this month?"},
    )
    assert "delivery work" in q_after.json()["assistant_message"]["content"].lower()

    # Clearing chat history preserves FinMemory preferences
    assert (await a.delete("/assistant/chat")).status_code == 204
    assert (await a.get("/assistant/chat")).json()["messages"] == []
    assert (await a.get("/assistant/preferences")).json()["occupation"] == "delivery work"

    # Clearing preferences clears FinMemory separately
    assert (await a.delete("/assistant/preferences")).status_code == 204
    assert (await a.get("/assistant/preferences")).json()["occupation"] is None


async def test_malformed_and_hallucinated_model_output_triggers_fallback(
    assistant_clients, monkeypatch
):
    a, _, _ = assistant_clients
    await a.open_account()
    assert (await a.cash(500_000, path="deposits")).status_code == 201
    assert (await a.cash(200_000, path="withdrawals")).status_code == 201

    # 1. Hallucinated rupee amount + forged source ID from model -> rejected by grounding guard
    async def fake_hallucinated_provider(**kwargs):
        return {
            "answer": "You spent ₹99,999.00 this month!",
            "cited_fact_ids": ["bank_entry:9999999"],
            "mentioned_amounts_paise": [9_999_900],
            "clarification_question": None,
        }

    monkeypatch.setattr(
        assistant_provider, "call_gemini_provider", fake_hallucinated_provider
    )
    r1 = await a.post(
        "/assistant/chat",
        json={"message": "Where did my money go this month?", "client_message_id": "halluc_1"},
    )
    assert r1.status_code == 200
    m1 = r1.json()["assistant_message"]
    assert m1["used_fallback"] is True
    assert "₹99,999.00" not in m1["content"]
    assert "₹2,000.00" in m1["content"]

    # 2. Malformed non-schema model output -> falls back safely
    async def fake_malformed_provider(**kwargs):
        return {"unexpected": 123}

    monkeypatch.setattr(
        assistant_provider, "call_gemini_provider", fake_malformed_provider
    )
    r2 = await a.post(
        "/assistant/chat",
        json={"message": "What was my cash flow this month?", "client_message_id": "malform_1"},
    )
    assert r2.status_code == 200
    assert r2.json()["assistant_message"]["used_fallback"] is True

    # 3. Valid grounded provider output -> accepted cleanly without fallback
    async def fake_valid_provider(**kwargs):
        ctx = kwargs["context"]
        first_id = ctx.source_links[0].id
        return {
            "answer": "Your total money out this month is ₹2,000.00 from your simulator withdrawal.",
            "cited_fact_ids": [first_id],
            "mentioned_amounts_paise": [200_000],
            "clarification_question": None,
        }

    monkeypatch.setattr(
        assistant_provider, "call_gemini_provider", fake_valid_provider
    )
    r3 = await a.post(
        "/assistant/chat",
        json={"message": "Where did my money go this month?", "client_message_id": "valid_1"},
    )
    assert r3.status_code == 200
    m3 = r3.json()["assistant_message"]
    assert m3["used_fallback"] is False
    assert "₹2,000.00" in m3["content"]
    assert len(m3["source_links"]) == 1

    # Concurrent duplicate retry guard
    c1, c2 = await asyncio.gather(
        a.post(
            "/assistant/chat",
            json={"message": "What was my cash flow?", "client_message_id": "conc_1"},
        ),
        a.post(
            "/assistant/chat",
            json={"message": "What was my cash flow?", "client_message_id": "conc_1"},
        ),
    )
    assert c1.status_code == 200 and c2.status_code == 200
    assert c1.json()["assistant_message"]["id"] == c2.json()["assistant_message"]["id"]
