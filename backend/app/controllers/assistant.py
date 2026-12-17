from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.dependencies.auth import DB, Current
from app.services.assistant_service import (
    clear_chat_history,
    clear_preferences,
    get_chat_history,
    get_preferences,
    handle_chat_turn,
    update_preferences,
)
from app.views.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantHistoryResponse,
    AssistantPreferencesResponse,
    AssistantPreferenceUpdate,
)

router = APIRouter(prefix="/assistant", tags=["assistant"])
HistoryLimit = Annotated[int, Query(ge=1, le=60)]


@router.post("/chat", response_model=AssistantChatResponse)
async def post_assistant_chat(
    body: AssistantChatRequest, current: Current, db: DB
):
    response = await handle_chat_turn(db, current.username, body)
    await db.commit()
    return response


@router.get("/chat", response_model=AssistantHistoryResponse)
async def get_assistant_chat(
    current: Current, db: DB, limit: HistoryLimit = 30
):
    return await get_chat_history(db, current.username, limit=limit)


@router.delete("/chat", status_code=204)
async def delete_assistant_chat(current: Current, db: DB):
    await clear_chat_history(db, current.username)
    await db.commit()
    return Response(status_code=204)


@router.get("/preferences", response_model=AssistantPreferencesResponse)
async def get_assistant_preferences(current: Current, db: DB):
    return await get_preferences(db, current.username)


@router.put("/preferences", response_model=AssistantPreferencesResponse)
async def put_assistant_preferences(
    body: AssistantPreferenceUpdate, current: Current, db: DB
):
    prefs = await update_preferences(db, current.username, body)
    await db.commit()
    return prefs


@router.delete("/preferences", status_code=204)
async def delete_assistant_preferences(current: Current, db: DB):
    await clear_preferences(db, current.username)
    await db.commit()
    return Response(status_code=204)
