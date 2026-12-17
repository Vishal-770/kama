"""income graph pipeline

Revision ID: 8b41f7e2d901
Revises: 3c866adcaf26
Create Date: 2026-12-17 14:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "8b41f7e2d901"
down_revision: str | Sequence[str] | None = "3c866adcaf26"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "income_transactions",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column(
            "currency", sa.String(length=3), server_default="INR", nullable=False
        ),
        sa.Column("direction", sa.String(length=8), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("transaction_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("time_precision", sa.String(length=16), nullable=False),
        sa.Column("primary_source", sa.String(length=32), nullable=False),
        sa.Column("evidence_status", sa.String(length=24), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("earning_source_label", sa.String(length=80), nullable=True),
        sa.Column("rule_purpose", sa.String(length=32), nullable=False),
        sa.Column(
            "is_user_corrected",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "review_status",
            sa.String(length=24),
            server_default="none",
            nullable=False,
        ),
        sa.Column("review_reason", sa.String(length=160), nullable=True),
        sa.Column("reference_type", sa.String(length=24), nullable=True),
        sa.Column("reference_value", sa.String(length=64), nullable=True),
        sa.Column("account_id", sa.BigInteger(), nullable=True),
        sa.Column("account_hint", sa.String(length=64), nullable=True),
        sa.Column("counterparty_hint", sa.String(length=128), nullable=True),
        sa.Column("linked_transaction_id", sa.BigInteger(), nullable=True),
        sa.Column("duplicate_group_id", sa.String(length=64), nullable=True),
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
        sa.CheckConstraint(
            "currency IS NOT NULL AND currency = 'INR'", name="income_tx_inr"
        ),
        sa.CheckConstraint(
            "direction IN ('credit', 'debit')", name="income_tx_direction"
        ),
        sa.CheckConstraint("amount > 0", name="income_tx_amount_positive"),
        sa.CheckConstraint(
            "time_precision IN ('exact', 'date_only', 'observed_only')",
            name="income_tx_time_precision",
        ),
        sa.CheckConstraint(
            "review_status IN ('none', 'needs_review', 'resolved')",
            name="income_tx_review_status",
        ),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["linked_transaction_id"],
            ["income_transactions.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_income_transactions_owner"),
        "income_transactions",
        ["owner"],
        unique=False,
    )
    op.create_index(
        "ix_income_tx_owner_time",
        "income_transactions",
        ["owner", "transaction_at"],
        unique=False,
    )
    op.create_index(
        "ix_income_tx_reconcile_ref",
        "income_transactions",
        ["owner", "direction", "amount", "reference_value"],
        unique=False,
    )

    op.create_table(
        "transaction_observations",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("canonical_transaction_id", sa.BigInteger(), nullable=False),
        sa.Column("source_type", sa.String(length=32), nullable=False),
        sa.Column("source_record_id", sa.String(length=128), nullable=False),
        sa.Column("direction", sa.String(length=8), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column(
            "currency", sa.String(length=3), server_default="INR", nullable=False
        ),
        sa.Column("reference_type", sa.String(length=24), nullable=True),
        sa.Column("reference_value", sa.String(length=64), nullable=True),
        sa.Column("transaction_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("time_precision", sa.String(length=16), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("institution", sa.String(length=64), nullable=True),
        sa.Column("account_hint", sa.String(length=64), nullable=True),
        sa.Column("counterparty_hint", sa.String(length=128), nullable=True),
        sa.Column("payment_method", sa.String(length=32), nullable=True),
        sa.Column("source_classification", sa.String(length=32), nullable=True),
        sa.Column("simulator_entry_id", sa.BigInteger(), nullable=True),
        sa.Column("simulator_transfer_id", sa.BigInteger(), nullable=True),
        sa.Column("hint_purpose", sa.String(length=32), nullable=True),
        sa.Column("hint_label", sa.String(length=80), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "currency IS NOT NULL AND currency = 'INR'", name="obs_inr"
        ),
        sa.CheckConstraint("direction IN ('credit', 'debit')", name="obs_direction"),
        sa.CheckConstraint("amount > 0", name="obs_amount_positive"),
        sa.CheckConstraint(
            "source_type IN ('bank_sms', 'gpay_notification', 'bank_simulator')",
            name="obs_source_type",
        ),
        sa.CheckConstraint(
            "time_precision IN ('exact', 'date_only', 'observed_only')",
            name="obs_time_precision",
        ),
        sa.ForeignKeyConstraint(
            ["canonical_transaction_id"],
            ["income_transactions.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["simulator_entry_id"], ["entries.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["simulator_transfer_id"], ["transfers.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "owner",
            "source_type",
            "source_record_id",
            name="uq_observation_owner_source_record",
        ),
        sa.UniqueConstraint("simulator_entry_id"),
    )
    op.create_index(
        op.f("ix_transaction_observations_canonical_transaction_id"),
        "transaction_observations",
        ["canonical_transaction_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transaction_observations_owner"),
        "transaction_observations",
        ["owner"],
        unique=False,
    )
    op.create_index(
        "ix_obs_owner_canonical",
        "transaction_observations",
        ["owner", "canonical_transaction_id"],
        unique=False,
    )

    op.create_table(
        "income_import_batches",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("client_batch_id", sa.String(length=128), nullable=False),
        sa.Column("imported_count", sa.Integer(), nullable=False),
        sa.Column("reconciled_count", sa.Integer(), nullable=False),
        sa.Column("duplicate_count", sa.Integer(), nullable=False),
        sa.Column("review_count", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "owner", "client_batch_id", name="uq_income_import_owner_batch"
        ),
    )
    op.create_index(
        op.f("ix_income_import_batches_owner"),
        "income_import_batches",
        ["owner"],
        unique=False,
    )

    op.create_table(
        "transaction_corrections",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("transaction_id", sa.BigInteger(), nullable=False),
        sa.Column("changed_by", sa.String(length=255), nullable=False),
        sa.Column("previous_purpose", sa.String(length=32), nullable=False),
        sa.Column("new_purpose", sa.String(length=32), nullable=False),
        sa.Column("previous_label", sa.String(length=80), nullable=True),
        sa.Column("new_label", sa.String(length=80), nullable=True),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["transaction_id"], ["income_transactions.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_transaction_corrections_owner"),
        "transaction_corrections",
        ["owner"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transaction_corrections_transaction_id"),
        "transaction_corrections",
        ["transaction_id"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        op.f("ix_transaction_corrections_transaction_id"),
        table_name="transaction_corrections",
    )
    op.drop_index(
        op.f("ix_transaction_corrections_owner"),
        table_name="transaction_corrections",
    )
    op.drop_table("transaction_corrections")
    op.drop_index(
        op.f("ix_income_import_batches_owner"),
        table_name="income_import_batches",
    )
    op.drop_table("income_import_batches")
    op.drop_index("ix_obs_owner_canonical", table_name="transaction_observations")
    op.drop_index(
        op.f("ix_transaction_observations_owner"),
        table_name="transaction_observations",
    )
    op.drop_index(
        op.f("ix_transaction_observations_canonical_transaction_id"),
        table_name="transaction_observations",
    )
    op.drop_table("transaction_observations")
    op.drop_index("ix_income_tx_reconcile_ref", table_name="income_transactions")
    op.drop_index("ix_income_tx_owner_time", table_name="income_transactions")
    op.drop_index(
        op.f("ix_income_transactions_owner"),
        table_name="income_transactions",
    )
    op.drop_table("income_transactions")
