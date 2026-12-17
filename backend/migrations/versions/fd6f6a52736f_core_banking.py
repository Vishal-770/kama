"""core banking

Revision ID: fd6f6a52736f
Revises: c7d4fe75a52a
Create Date: 2026-12-17 06:59:21.716882

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "fd6f6a52736f"
down_revision: Union[str, Sequence[str], None] = "c7d4fe75a52a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("operation", sa.String(length=32), nullable=False),
        sa.Column("resource_id", sa.BigInteger(), nullable=False),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_audit_logs_actor"), "audit_logs", ["actor"], unique=False)
    op.create_table(
        "idempotency_keys",
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("operation", sa.String(length=16), nullable=False),
        sa.Column("key", sa.String(length=128), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.Column("response", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor"],
            ["users.username"],
        ),
        sa.PrimaryKeyConstraint("actor", "operation", "key"),
    )
    op.add_column(
        "accounts",
        sa.Column(
            "account_number",
            sa.Uuid(),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
    )
    op.add_column(
        "accounts", sa.Column("nickname", sa.String(length=64), nullable=True)
    )
    op.add_column(
        "accounts",
        sa.Column(
            "status", sa.String(length=16), server_default="active", nullable=False
        ),
    )
    op.add_column(
        "accounts",
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_unique_constraint(
        "accounts_account_number_key", "accounts", ["account_number"]
    )
    op.add_column(
        "entries",
        sa.Column(
            "category", sa.String(length=16), server_default="legacy", nullable=False
        ),
    )
    op.add_column(
        "entries", sa.Column("description", sa.String(length=255), nullable=True)
    )
    op.add_column("entries", sa.Column("balance_after", sa.BigInteger(), nullable=True))
    op.add_column("entries", sa.Column("transfer_id", sa.BigInteger(), nullable=True))
    op.create_index(
        op.f("ix_entries_transfer_id"), "entries", ["transfer_id"], unique=False
    )
    op.create_foreign_key(
        "entries_transfer_id_fkey", "entries", "transfers", ["transfer_id"], ["id"]
    )
    op.add_column(
        "transfers",
        sa.Column(
            "reference_number",
            sa.Uuid(),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
    )
    op.add_column(
        "transfers", sa.Column("currency", sa.String(length=3), nullable=True)
    )
    op.add_column(
        "transfers", sa.Column("description", sa.String(length=255), nullable=True)
    )
    op.add_column(
        "transfers",
        sa.Column(
            "status", sa.String(length=16), server_default="completed", nullable=False
        ),
    )
    op.create_unique_constraint(
        "transfers_reference_number_key", "transfers", ["reference_number"]
    )

    # Preserve legacy rows without guessing currency or matching old entries.
    op.execute("""
        UPDATE transfers t SET currency = a.currency
        FROM accounts a, accounts b
        WHERE a.id=t.from_account_id AND b.id=t.to_account_id
        AND a.currency=b.currency
    """)
    for table in ("accounts", "transfers"):
        op.alter_column(table, "currency", server_default="INR")
        op.create_check_constraint(
            f"{table}_inr",
            table,
            "currency IS NOT NULL AND currency = 'INR'",
            postgresql_not_valid=True,
        )
        # Validate immediately on fresh and INR-only databases. Older foreign
        # balances stay untouched, while the constraint still covers new writes.
        op.execute(f"""
            DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM {table} WHERE currency IS DISTINCT FROM 'INR') THEN
                    ALTER TABLE {table} VALIDATE CONSTRAINT {table}_inr;
                END IF;
            END $$;
        """)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint("accounts_inr", "accounts")
    op.drop_constraint("transfers_inr", "transfers")
    op.alter_column("accounts", "currency", server_default=None)
    op.drop_constraint("transfers_reference_number_key", "transfers", type_="unique")
    op.drop_column("transfers", "status")
    op.drop_column("transfers", "description")
    op.drop_column("transfers", "currency")
    op.drop_column("transfers", "reference_number")
    op.drop_constraint("entries_transfer_id_fkey", "entries", type_="foreignkey")
    op.drop_index(op.f("ix_entries_transfer_id"), table_name="entries")
    op.drop_column("entries", "transfer_id")
    op.drop_column("entries", "balance_after")
    op.drop_column("entries", "description")
    op.drop_column("entries", "category")
    op.drop_constraint("accounts_account_number_key", "accounts", type_="unique")
    op.drop_column("accounts", "updated_at")
    op.drop_column("accounts", "status")
    op.drop_column("accounts", "nickname")
    op.drop_column("accounts", "account_number")
    op.drop_table("idempotency_keys")
    op.drop_index(op.f("ix_audit_logs_actor"), table_name="audit_logs")
    op.drop_table("audit_logs")
