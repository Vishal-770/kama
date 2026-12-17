"""Orchestration for Ask Kama chat history, retry idempotency, and FinMemory preferences."""

from __future__ import annotations

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.assistant import (
    AssistantConversation,
    AssistantMessage,
    AssistantPreference,
    AssistantTurnReservation,
)
from app.services.assistant.orchestrator import (
    handle_chat_turn,  # noqa: F401
    message_to_item as _message_to_item,
)
from app.views.assistant import (
    AssistantHistoryResponse,
    AssistantPreferenceUpdate,
    AssistantPreferencesResponse,
)


async def get_preferences(
    db: AsyncSession, owner: str
) -> AssistantPreferencesResponse:
    pref = await db.scalar(
        select(AssistantPreference).where(AssistantPreference.owner == owner)
    )
    if pref is None:
        return AssistantPreferencesResponse()
    return AssistantPreferencesResponse(
        occupation=pref.occupation,
        financial_goal=pref.financial_goal,
        preferred_language=pref.preferred_language,
        updated_at=pref.updated_at,
    )


async def update_preferences(
    db: AsyncSession, owner: str, body: AssistantPreferenceUpdate
) -> AssistantPreferencesResponse:
    pref = await db.scalar(
        select(AssistantPreference)
        .where(AssistantPreference.owner == owner)
        .with_for_update()
    )
    if pref is None:
        pref = AssistantPreference(owner=owner)
        db.add(pref)

    updates = body.model_dump(exclude_unset=True)
    for field_name in ("occupation", "financial_goal", "preferred_language"):
        if field_name in updates:
            raw = updates[field_name]
            cleaned = raw.strip() if isinstance(raw, str) else None
            setattr(pref, field_name, cleaned or None)

    await db.flush()
    await db.refresh(pref)
    return AssistantPreferencesResponse(
        occupation=pref.occupation,
        financial_goal=pref.financial_goal,
        preferred_language=pref.preferred_language,
        updated_at=pref.updated_at,
    )


async def clear_preferences(db: AsyncSession, owner: str) -> None:
    await db.execute(
        delete(AssistantPreference).where(AssistantPreference.owner == owner)
    )


async def get_chat_history(
    db: AsyncSession, owner: str, *, limit: int = 30
) -> AssistantHistoryResponse:
    conv = await db.scalar(
        select(AssistantConversation).where(AssistantConversation.owner == owner)
    )
    if conv is None:
        return AssistantHistoryResponse(messages=[])

    rows = (
        await db.scalars(
            select(AssistantMessage)
            .where(
                AssistantMessage.conversation_id == conv.id,
                AssistantMessage.owner == owner,
            )
            .order_by(AssistantMessage.created_at.desc(), AssistantMessage.id.desc())
            .limit(limit)
        )
    ).all()
    rows_asc = list(reversed(rows))
    return AssistantHistoryResponse(
        messages=[_message_to_item(r) for r in rows_asc]
    )


async def clear_chat_history(db: AsyncSession, owner: str) -> None:
    conv = await db.scalar(
        select(AssistantConversation)
        .where(AssistantConversation.owner == owner)
        .with_for_update()
    )
    if conv is not None:
        await db.execute(
            delete(AssistantTurnReservation).where(
                AssistantTurnReservation.owner == owner
            )
        )
        await db.execute(
            delete(AssistantMessage).where(
                AssistantMessage.conversation_id == conv.id,
                AssistantMessage.owner == owner,
            )
        )
        conv.last_intent = None
        conv.last_month = None
        conv.last_filter = None
        conv.last_transaction_id = None
        conv.last_transaction_kind = None
        conv.state_json = None
        conv.clear_generation += 1
        conv.state_version += 1
