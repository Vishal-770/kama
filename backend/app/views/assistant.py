from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.views.banking import Input

CleanMessage = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=1000, pattern=r"^[^\x00]+$"
    ),
]


class AssistantChatRequest(Input):
    message: CleanMessage
    client_message_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[!-~]+$"
    )


class AssistantPreferenceUpdate(Input):
    occupation: str | None = Field(
        default=None, max_length=120, pattern=r"^[^\x00]*$"
    )
    financial_goal: str | None = Field(
        default=None, max_length=240, pattern=r"^[^\x00]*$"
    )
    preferred_language: str | None = Field(
        default=None, max_length=32, pattern=r"^[^\x00]*$"
    )


class SourceLink(BaseModel):
    id: str
    kind: Literal["bank_entry", "income_tx"]
    target_id: int
    label: str
    amount: int
    direction: Literal["credit", "debit"]
    created_at: datetime


class MemorySuggestion(BaseModel):
    field: Literal["occupation", "financial_goal", "preferred_language"]
    value: str
    prompt: str


class AssistantMessageItem(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    client_message_id: str | None = None
    resolved_intent: str | None = None
    period_month: str | None = None
    period_start: datetime | None = None
    period_end: datetime | None = None
    coverage_note: str | None = None
    used_fallback: bool = False
    clarification_needed: bool = False
    source_links: list[SourceLink] = Field(default_factory=list)
    memory_suggestion: MemorySuggestion | None = None
    created_at: datetime


class AssistantChatResponse(BaseModel):
    user_message: AssistantMessageItem
    assistant_message: AssistantMessageItem


class AssistantHistoryResponse(BaseModel):
    messages: list[AssistantMessageItem]


class AssistantPreferencesResponse(BaseModel):
    occupation: str | None = None
    financial_goal: str | None = None
    preferred_language: str | None = None
    updated_at: datetime | None = None
