from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class AssistantPreference(Base):
    """Owner-scoped FinMemory preferences confirmed explicitly by the user."""

    __tablename__ = "assistant_preferences"

    owner: Mapped[str] = mapped_column(
        String(255),
        ForeignKey("users.username", ondelete="CASCADE"),
        primary_key=True,
    )
    occupation: Mapped[str | None] = mapped_column(String(120))
    financial_goal: Mapped[str | None] = mapped_column(String(240))
    preferred_language: Mapped[str | None] = mapped_column(String(32))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )


class AssistantConversation(Base):
    """Single active Ask Kama conversation state per authenticated user."""

    __tablename__ = "assistant_conversations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str] = mapped_column(
        String(255),
        ForeignKey("users.username", ondelete="CASCADE"),
        unique=True,
        index=True,
    )
    last_intent: Mapped[str | None] = mapped_column(String(64))
    last_month: Mapped[str | None] = mapped_column(String(7))
    last_filter: Mapped[str | None] = mapped_column(String(64))
    last_transaction_id: Mapped[int | None] = mapped_column(BigInteger)
    last_transaction_kind: Mapped[str | None] = mapped_column(String(24))
    state_version: Mapped[int] = mapped_column(Integer, server_default="1")
    clear_generation: Mapped[int] = mapped_column(Integer, server_default="0")
    state_json: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )


class AssistantMessage(Base):
    """Persisted user and assistant turns with grounded metadata and idempotent retry key."""

    __tablename__ = "assistant_messages"
    __table_args__ = (
        CheckConstraint("role IN ('user', 'assistant')", name="assistant_msg_role"),
        Index(
            "uq_assistant_msg_owner_client_role",
            "owner",
            "client_message_id",
            "role",
            unique=True,
            postgresql_where=text("client_message_id IS NOT NULL"),
        ),
        Index("ix_assistant_msg_conv_created", "conversation_id", "created_at", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("assistant_conversations.id", ondelete="CASCADE"),
        index=True,
    )
    owner: Mapped[str] = mapped_column(
        String(255),
        ForeignKey("users.username", ondelete="CASCADE"),
        index=True,
    )
    client_message_id: Mapped[str | None] = mapped_column(String(128))
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    resolved_intent: Mapped[str | None] = mapped_column(String(64))
    period_month: Mapped[str | None] = mapped_column(String(7))
    period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    coverage_note: Mapped[str | None] = mapped_column(String(320))
    used_fallback: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false")
    )
    clarification_needed: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false")
    )
    source_links_json: Mapped[list] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    memory_suggestion_json: Mapped[dict | None] = mapped_column(JSONB)
    structured_payload_version: Mapped[int | None] = mapped_column(Integer)
    blocks_json: Mapped[list | None] = mapped_column(JSONB)
    follow_ups_json: Mapped[list | None] = mapped_column(JSONB)
    spoken_summary: Mapped[str | None] = mapped_column(Text)
    coverage_json: Mapped[dict | None] = mapped_column(JSONB)
    as_of: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    result_ref: Mapped[str | None] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AssistantTurnReservation(Base):
    """Short-lived turn reservation preventing duplicate/stale parallel writes without holding locks across LLM calls."""

    __tablename__ = "assistant_turn_reservations"
    __table_args__ = (
        UniqueConstraint(
            "owner",
            "client_message_id",
            name="uq_assistant_turn_res_owner_cid",
        ),
        CheckConstraint(
            "status IN ('pending', 'completed', 'failed')",
            name="assistant_turn_res_status",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str] = mapped_column(
        String(255),
        ForeignKey("users.username", ondelete="CASCADE"),
        index=True,
    )
    client_message_id: Mapped[str] = mapped_column(String(128))
    conversation_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("assistant_conversations.id", ondelete="CASCADE"),
    )
    clear_generation: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(24), server_default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
