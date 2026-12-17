"""Orchestration for Ask Kama chat history, retry idempotency, and FinMemory preferences."""

from __future__ import annotations

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.assistant import (
    AssistantConversation,
    AssistantMessage,
    AssistantPreference,
)
from app.services.assistant_context import build_grounded_context
from app.services.assistant_provider import generate_grounded_answer
from app.views.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantHistoryResponse,
    AssistantMessageItem,
    AssistantPreferenceUpdate,
    AssistantPreferencesResponse,
    MemorySuggestion,
    SourceLink,
)


def _message_to_item(msg: AssistantMessage) -> AssistantMessageItem:
    links = [SourceLink.model_validate(raw) for raw in (msg.source_links_json or [])]
    mem = (
        MemorySuggestion.model_validate(msg.memory_suggestion_json)
        if msg.memory_suggestion_json
        else None
    )
    return AssistantMessageItem(
        id=msg.id,
        role=msg.role,  # type: ignore[arg-type]
        content=msg.content,
        client_message_id=msg.client_message_id,
        resolved_intent=msg.resolved_intent,
        period_month=msg.period_month,
        period_start=msg.period_start,
        period_end=msg.period_end,
        coverage_note=msg.coverage_note,
        used_fallback=msg.used_fallback,
        clarification_needed=msg.clarification_needed,
        source_links=links,
        memory_suggestion=mem,
        created_at=msg.created_at,
    )


async def _get_or_create_conversation(
    db: AsyncSession, owner: str
) -> AssistantConversation:
    conv = await db.scalar(
        select(AssistantConversation).where(AssistantConversation.owner == owner)
    )
    if conv is None:
        conv = AssistantConversation(owner=owner)
        db.add(conv)
        await db.flush()
    return conv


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
        select(AssistantConversation).where(AssistantConversation.owner == owner)
    )
    if conv is not None:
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


async def handle_chat_turn(
    db: AsyncSession, owner: str, body: AssistantChatRequest
) -> AssistantChatResponse:
    await db.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
        {"lock_key": f"assistant:{owner}"},
    )
    conv = await _get_or_create_conversation(db, owner)

    # Idempotent retry check on client_message_id
    if body.client_message_id:
        existing_pair = (
            await db.scalars(
                select(AssistantMessage)
                .where(
                    AssistantMessage.owner == owner,
                    AssistantMessage.client_message_id == body.client_message_id,
                )
                .order_by(AssistantMessage.id.asc())
            )
        ).all()
        user_msg = next((m for m in existing_pair if m.role == "user"), None)
        asst_msg = next((m for m in existing_pair if m.role == "assistant"), None)
        if user_msg is not None and asst_msg is not None:
            return AssistantChatResponse(
                user_message=_message_to_item(user_msg),
                assistant_message=_message_to_item(asst_msg),
            )

    prefs = await db.scalar(
        select(AssistantPreference).where(AssistantPreference.owner == owner)
    )

    recent_rows = (
        await db.scalars(
            select(AssistantMessage)
            .where(
                AssistantMessage.conversation_id == conv.id,
                AssistantMessage.owner == owner,
            )
            .order_by(AssistantMessage.created_at.desc(), AssistantMessage.id.desc())
            .limit(6)
        )
    ).all()
    recent_turns = [
        {"role": m.role, "content": m.content[:400]}
        for m in reversed(recent_rows)
    ]

    context = await build_grounded_context(db, owner, body.message, conv, prefs)
    answer_text, cited_ids, used_fallback = await generate_grounded_answer(
        message=body.message,
        recent_turns=recent_turns,
        context=context,
    )

    final_links = context.source_links
    if cited_ids:
        cited_set = set(cited_ids)
        filtered = [l for l in context.source_links if l.id in cited_set]
        if filtered:
            final_links = filtered

    user_row = AssistantMessage(
        conversation_id=conv.id,
        owner=owner,
        client_message_id=body.client_message_id,
        role="user",
        content=body.message,
    )
    db.add(user_row)
    await db.flush()

    asst_row = AssistantMessage(
        conversation_id=conv.id,
        owner=owner,
        client_message_id=body.client_message_id,
        role="assistant",
        content=answer_text,
        resolved_intent=context.resolved.intent,
        period_month=context.resolved.month_str,
        period_start=context.period_start,
        period_end=context.period_end,
        coverage_note=context.coverage_note,
        used_fallback=used_fallback,
        clarification_needed=context.clarification_needed,
        source_links_json=[l.model_dump(mode="json") for l in final_links],
        memory_suggestion_json=(
            context.memory_suggestion.model_dump(mode="json")
            if context.memory_suggestion
            else None
        ),
    )
    db.add(asst_row)

    if context.resolved.intent != "clarify":
        conv.last_intent = context.resolved.intent
        conv.last_month = context.resolved.month_str
        conv.last_filter = context.resolved.cost_filter
        conv.last_transaction_id = context.resolved_tx_id
        conv.last_transaction_kind = context.resolved_tx_kind

    await db.flush()
    await db.refresh(user_row)
    await db.refresh(asst_row)
    return AssistantChatResponse(
        user_message=_message_to_item(user_row),
        assistant_message=_message_to_item(asst_row),
    )
