"""upi and banking rails

Revision ID: c2e4a8f1b3d7
Revises: 9a4b7c2d1e0f
Create Date: 2026-12-17 15:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c2e4a8f1b3d7"
down_revision: str | Sequence[str] | None = "9a4b7c2d1e0f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "upi_handles",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("vpa", sa.String(length=80), nullable=False),
        sa.Column(
            "is_primary", sa.Boolean(), server_default="false", nullable=False
        ),
        sa.Column(
            "status", sa.String(length=16), server_default="active", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("vpa"),
    )
    op.create_index(
        op.f("ix_upi_handles_account_id"), "upi_handles", ["account_id"], unique=False
    )
    op.create_index(
        op.f("ix_upi_handles_owner"), "upi_handles", ["owner"], unique=False
    )
    op.create_index(op.f("ix_upi_handles_vpa"), "upi_handles", ["vpa"], unique=True)

    op.create_table(
        "payment_mandates",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("from_account_id", sa.BigInteger(), nullable=False),
        sa.Column("to_account_id", sa.BigInteger(), nullable=False),
        sa.Column("payee_label", sa.String(length=64), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column(
            "currency", sa.String(length=3), server_default="INR", nullable=False
        ),
        sa.Column("frequency", sa.String(length=16), nullable=False),
        sa.Column(
            "status", sa.String(length=16), server_default="active", nullable=False
        ),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "execution_count", sa.Integer(), server_default="0", nullable=False
        ),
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
        sa.ForeignKeyConstraint(
            ["from_account_id"], ["accounts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["to_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_payment_mandates_from_account_id"),
        "payment_mandates",
        ["from_account_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_payment_mandates_owner"), "payment_mandates", ["owner"], unique=False
    )

    op.create_table(
        "bill_payments",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("entry_id", sa.BigInteger(), nullable=False),
        sa.Column("biller_id", sa.String(length=32), nullable=False),
        sa.Column("biller_name", sa.String(length=64), nullable=False),
        sa.Column("category", sa.String(length=24), nullable=False),
        sa.Column("consumer_number", sa.String(length=64), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column(
            "currency", sa.String(length=3), server_default="INR", nullable=False
        ),
        sa.Column("reference_number", sa.String(length=32), nullable=False),
        sa.Column(
            "status", sa.String(length=16), server_default="completed", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["entry_id"], ["entries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("reference_number"),
    )
    op.create_index(
        op.f("ix_bill_payments_account_id"),
        "bill_payments",
        ["account_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_bill_payments_owner"), "bill_payments", ["owner"], unique=False
    )

    op.create_table(
        "external_transfers",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("from_account_id", sa.BigInteger(), nullable=False),
        sa.Column("entry_id", sa.BigInteger(), nullable=False),
        sa.Column("beneficiary_name", sa.String(length=64), nullable=False),
        sa.Column("account_number_last4", sa.String(length=4), nullable=False),
        sa.Column("ifsc", sa.String(length=11), nullable=False),
        sa.Column("bank_name", sa.String(length=64), nullable=False),
        sa.Column("rail", sa.String(length=8), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column(
            "currency", sa.String(length=3), server_default="INR", nullable=False
        ),
        sa.Column("utr", sa.String(length=32), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=True),
        sa.Column(
            "status", sa.String(length=16), server_default="settled", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["entry_id"], ["entries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["from_account_id"], ["accounts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("utr"),
    )
    op.create_index(
        op.f("ix_external_transfers_from_account_id"),
        "external_transfers",
        ["from_account_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_external_transfers_owner"),
        "external_transfers",
        ["owner"],
        unique=False,
    )

    op.create_table(
        "disputes",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("entry_id", sa.BigInteger(), nullable=False),
        sa.Column("refund_entry_id", sa.BigInteger(), nullable=True),
        sa.Column("reason", sa.String(length=255), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column(
            "currency", sa.String(length=3), server_default="INR", nullable=False
        ),
        sa.Column(
            "status", sa.String(length=16), server_default="open", nullable=False
        ),
        sa.Column("resolution_note", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["entry_id"], ["entries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["refund_entry_id"], ["entries.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("entry_id"),
    )
    op.create_index(
        op.f("ix_disputes_account_id"), "disputes", ["account_id"], unique=False
    )
    op.create_index(op.f("ix_disputes_owner"), "disputes", ["owner"], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_disputes_owner"), table_name="disputes")
    op.drop_index(op.f("ix_disputes_account_id"), table_name="disputes")
    op.drop_table("disputes")
    op.drop_index(
        op.f("ix_external_transfers_owner"), table_name="external_transfers"
    )
    op.drop_index(
        op.f("ix_external_transfers_from_account_id"), table_name="external_transfers"
    )
    op.drop_table("external_transfers")
    op.drop_index(op.f("ix_bill_payments_owner"), table_name="bill_payments")
    op.drop_index(op.f("ix_bill_payments_account_id"), table_name="bill_payments")
    op.drop_table("bill_payments")
    op.drop_index(op.f("ix_payment_mandates_owner"), table_name="payment_mandates")
    op.drop_index(
        op.f("ix_payment_mandates_from_account_id"), table_name="payment_mandates"
    )
    op.drop_table("payment_mandates")
    op.drop_index(op.f("ix_upi_handles_vpa"), table_name="upi_handles")
    op.drop_index(op.f("ix_upi_handles_owner"), table_name="upi_handles")
    op.drop_index(op.f("ix_upi_handles_account_id"), table_name="upi_handles")
    op.drop_table("upi_handles")
