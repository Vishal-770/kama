"""ask kama assistant

Revision ID: a3c9e1d4b208
Revises: 8b41f7e2d901
Create Date: 2026-12-17 19:15:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "a3c9e1d4b208"
down_revision: str | Sequence[str] | None = "8b41f7e2d901"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "assistant_preferences",
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("occupation", sa.String(length=120), nullable=True),
        sa.Column("financial_goal", sa.String(length=240), nullable=True),
        sa.Column("preferred_language", sa.String(length=32), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("owner"),
    )

    op.create_table(
        "assistant_conversations",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("last_intent", sa.String(length=64), nullable=True),
        sa.Column("last_month", sa.String(length=7), nullable=True),
        sa.Column("last_filter", sa.String(length=64), nullable=True),
        sa.Column("last_transaction_id", sa.BigInteger(), nullable=True),
        sa.Column("last_transaction_kind", sa.String(length=24), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_assistant_conversations_owner"),
        "assistant_conversations",
        ["owner"],
        unique=True,
    )

    op.create_table(
        "assistant_messages",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("conversation_id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("client_message_id", sa.String(length=128), nullable=True),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("resolved_intent", sa.String(length=64), nullable=True),
        sa.Column("period_month", sa.String(length=7), nullable=True),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("coverage_note", sa.String(length=320), nullable=True),
        sa.Column(
            "used_fallback",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "clarification_needed",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "source_links_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "memory_suggestion_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "role IN ('user', 'assistant')", name="assistant_msg_role"
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["assistant_conversations.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_assistant_msg_conv_created",
        "assistant_messages",
        ["conversation_id", "created_at", "id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_assistant_messages_conversation_id"),
        "assistant_messages",
        ["conversation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_assistant_messages_owner"),
        "assistant_messages",
        ["owner"],
        unique=False,
    )
    op.create_index(
        "uq_assistant_msg_owner_client_role",
        "assistant_messages",
        ["owner", "client_message_id", "role"],
        unique=True,
        postgresql_where=sa.text("client_message_id IS NOT NULL"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "uq_assistant_msg_owner_client_role", table_name="assistant_messages"
    )
    op.drop_index(
        op.f("ix_assistant_messages_owner"), table_name="assistant_messages"
    )
    op.drop_index(
        op.f("ix_assistant_messages_conversation_id"),
        table_name="assistant_messages",
    )
    op.drop_index(
        "ix_assistant_msg_conv_created", table_name="assistant_messages"
    )
    op.drop_table("assistant_messages")
    op.drop_index(
        op.f("ix_assistant_conversations_owner"),
        table_name="assistant_conversations",
    )
    op.drop_table("assistant_conversations")
    op.drop_table("assistant_preferences")
