"""kama sandbox v3

Revision ID: d3f9a1c4b2e8
Revises: aac38c6551cc
Create Date: 2026-12-17 18:35:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d3f9a1c4b2e8"
down_revision: str | Sequence[str] | None = "aac38c6551cc"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema to Kama Sandbox v3."""
    op.execute("CREATE SCHEMA IF NOT EXISTS truth")

    # Foundations
    op.create_table(
        "households",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=True),
        sa.Column("head_person_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "persons",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.String(length=255), nullable=True),
        sa.Column("household_id", sa.String(length=64), nullable=True),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("dob", sa.Date(), nullable=True),
        sa.Column("gender", sa.String(length=24), nullable=True),
        sa.Column("state", sa.String(length=64), nullable=True),
        sa.Column("district", sa.String(length=64), nullable=True),
        sa.Column("pin_code", sa.String(length=12), nullable=True),
        sa.Column("urban_rural", sa.String(length=16), nullable=True),
        sa.Column(
            "language", sa.String(length=16), server_default="en", nullable=False
        ),
        sa.Column("occupation_tag", sa.String(length=48), nullable=True),
        sa.Column("occupation_start_date", sa.Date(), nullable=True),
        sa.Column(
            "income_pattern", sa.String(length=24), server_default="mixed", nullable=False
        ),
        sa.Column(
            "dependants_count", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column("household_size", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "literacy_level", sa.String(length=16), server_default="medium", nullable=False
        ),
        sa.Column(
            "kyc_level", sa.String(length=16), server_default="min", nullable=False
        ),
        sa.Column("kyc_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("first_account_opened_on", sa.Date(), nullable=True),
        sa.Column("address_line", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["household_id"], ["households.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.username"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_index(op.f("ix_persons_household_id"), "persons", ["household_id"], unique=False)
    op.create_index(op.f("ix_persons_user_id"), "persons", ["user_id"], unique=True)

    op.create_table(
        "kyc_records",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("level", sa.String(length=16), nullable=False),
        sa.Column("pan_masked", sa.String(length=16), nullable=True),
        sa.Column("aadhaar_masked", sa.String(length=16), nullable=True),
        sa.Column("mobile_masked", sa.String(length=16), nullable=True),
        sa.Column(
            "status", sa.String(length=24), server_default="not_started", nullable=False
        ),
        sa.Column("rejection_reason", sa.String(length=255), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kyc_records_person_id"), "kyc_records", ["person_id"], unique=False)

    op.create_table(
        "person_links",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_a_id", sa.String(length=64), nullable=False),
        sa.Column("person_b_id", sa.String(length=64), nullable=False),
        sa.Column("relation", sa.String(length=24), nullable=False),
        sa.Column(
            "scope", sa.String(length=32), server_default="income_view", nullable=False
        ),
        sa.Column("consent_id", sa.String(length=64), nullable=True),
        sa.Column(
            "status", sa.String(length=16), server_default="pending", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["person_a_id"], ["persons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_b_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_person_links_person_a_id"), "person_links", ["person_a_id"], unique=False)
    op.create_index(op.f("ix_person_links_person_b_id"), "person_links", ["person_b_id"], unique=False)

    op.create_table(
        "institutions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("type", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("payout_cycle", sa.String(length=24), nullable=True),
        sa.Column(
            "trust_level", sa.String(length=16), server_default="high", nullable=False
        ),
        sa.Column("narration_style_id", sa.String(length=32), nullable=True),
        sa.Column("city", sa.String(length=64), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index(op.f("ix_institutions_code"), "institutions", ["code"], unique=True)

    op.create_table(
        "counterparties",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("counterparty_type", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("vpa", sa.String(length=80), nullable=True),
        sa.Column("account_masked", sa.String(length=32), nullable=True),
        sa.Column("ifsc", sa.String(length=11), nullable=True),
        sa.Column("mcc", sa.String(length=8), nullable=True),
        sa.Column("city", sa.String(length=64), nullable=True),
        sa.Column(
            "is_institution", sa.Boolean(), server_default="false", nullable=False
        ),
        sa.Column("institution_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("vpa"),
    )
    op.create_index(op.f("ix_counterparties_counterparty_type"), "counterparties", ["counterparty_type"], unique=False)
    op.create_index(op.f("ix_counterparties_vpa"), "counterparties", ["vpa"], unique=True)

    op.create_table(
        "devices",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=True),
        sa.Column("fingerprint_hash", sa.String(length=64), nullable=False),
        sa.Column("os", sa.String(length=24), server_default="android", nullable=False),
        sa.Column("is_trusted", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "registered_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_devices_person_id"), "devices", ["person_id"], unique=False)

    op.create_table(
        "merchants",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("mcc", sa.String(length=8), nullable=False),
        sa.Column(
            "category", sa.String(length=32), server_default="business_cost", nullable=False
        ),
        sa.Column("city", sa.String(length=64), nullable=True),
        sa.Column("gateway", sa.String(length=32), nullable=True),
        sa.Column(
            "settlement_cycle_days", sa.Integer(), server_default="1", nullable=False
        ),
        sa.Column("mdr_bps", sa.Integer(), server_default="150", nullable=False),
        sa.Column("settlement_account_id", sa.BigInteger(), nullable=True),
        sa.ForeignKeyConstraint(
            ["settlement_account_id"], ["accounts.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "physical_points",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("point_type", sa.String(length=16), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("city", sa.String(length=64), nullable=True),
        sa.Column("geo_lat", sa.Float(), nullable=True),
        sa.Column("geo_lon", sa.Float(), nullable=True),
        sa.Column("operator", sa.String(length=64), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index(op.f("ix_physical_points_point_type"), "physical_points", ["point_type"], unique=False)

    op.create_table(
        "jobs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("job_type", sa.String(length=48), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_error", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_jobs_due_at"), "jobs", ["due_at"], unique=False)
    op.create_index(op.f("ix_jobs_job_type"), "jobs", ["job_type"], unique=False)
    op.create_index(op.f("ix_jobs_status"), "jobs", ["status"], unique=False)

    # Extend accounts & entries additively
    op.drop_constraint("OWNER_CURRENCY_KEY", "accounts", type_="unique")
    op.alter_column("accounts", "owner", existing_type=sa.String(length=255), nullable=True)
    op.add_column("accounts", sa.Column("person_id", sa.String(length=64), nullable=True))
    op.add_column("accounts", sa.Column("account_code", sa.String(length=4), server_default="B", nullable=False))
    op.add_column("accounts", sa.Column("product_type", sa.String(length=32), server_default="regular_savings", nullable=False))
    op.add_column("accounts", sa.Column("holder_type", sa.String(length=16), server_default="single", nullable=False))
    op.add_column("accounts", sa.Column("kyc_level", sa.String(length=16), server_default="min", nullable=False))
    op.add_column("accounts", sa.Column("opened_on", sa.Date(), nullable=True))
    op.add_column("accounts", sa.Column("bank_name", sa.String(length=64), server_default="Kama Bank", nullable=False))
    op.add_column("accounts", sa.Column("branch", sa.String(length=64), nullable=True))
    op.add_column("accounts", sa.Column("ifsc", sa.String(length=11), server_default="KAMA0000001", nullable=False))
    op.add_column("accounts", sa.Column("min_balance_rule", sa.BigInteger(), nullable=True))
    op.add_column("accounts", sa.Column("overdraft_limit", sa.BigInteger(), server_default="0", nullable=False))
    op.add_column("accounts", sa.Column("linked_mobile_hash", sa.String(length=64), nullable=True))
    op.add_column("accounts", sa.Column("business_id", sa.String(length=64), nullable=True))
    op.add_column("accounts", sa.Column("status_changed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("accounts", sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key("fk_accounts_person", "accounts", "persons", ["person_id"], ["id"], ondelete="SET NULL")
    op.create_index(op.f("ix_accounts_person_id"), "accounts", ["person_id"], unique=False)
    op.create_unique_constraint(
        "OWNER_CURRENCY_CODE_PRODUCT_KEY",
        "accounts",
        ["owner", "currency", "account_code", "product_type"],
    )

    for col_name, col_type in [
        ("person_id", sa.String(length=64)),
        ("initiated_at", sa.DateTime(timezone=True)),
        ("value_date", sa.Date()),
        ("settled_at", sa.DateTime(timezone=True)),
        ("channel", sa.String(length=32)),
        ("sub_channel", sa.String(length=32)),
        ("rail_reference", sa.String(length=64)),
        ("counterparty_id", sa.String(length=64)),
        ("counterparty_type", sa.String(length=24)),
        ("counterparty_vpa", sa.String(length=80)),
        ("counterparty_account_masked", sa.String(length=32)),
        ("counterparty_ifsc", sa.String(length=11)),
        ("narration_raw", sa.String(length=255)),
        ("narration_clean", sa.String(length=255)),
        ("mcc", sa.String(length=8)),
        ("merchant_id", sa.String(length=64)),
        ("merchant_name", sa.String(length=120)),
        ("device_id", sa.String(length=64)),
        ("ip_hash", sa.String(length=64)),
        ("geo_lat", sa.Float()),
        ("geo_lon", sa.Float()),
        ("city", sa.String(length=64)),
        ("channel_app", sa.String(length=16)),
        ("status", sa.String(length=16)),
        ("failure_reason_code", sa.String(length=48)),
        ("reversal_of", sa.BigInteger()),
        ("linked_txn_id", sa.BigInteger()),
        ("mandate_id", sa.String(length=64)),
        ("instrument_id", sa.String(length=64)),
        ("loan_id", sa.String(length=64)),
        ("group_id", sa.String(length=64)),
        ("wallet_id", sa.String(length=64)),
        ("card_id", sa.BigInteger()),
        ("dispute_id", sa.BigInteger()),
        ("batch_id", sa.String(length=64)),
        ("fee_paise", sa.BigInteger()),
        ("tax_paise", sa.BigInteger()),
        ("source_tag", sa.String(length=24)),
        ("proof_flag", sa.Boolean()),
        ("notify", sa.Boolean()),
        ("fip_id", sa.String(length=32)),
    ]:
        kwargs = {"nullable": True}
        if col_name == "channel":
            kwargs = {"nullable": False, "server_default": "OTHER"}
        elif col_name == "status":
            kwargs = {"nullable": False, "server_default": "success"}
        elif col_name in ("fee_paise", "tax_paise"):
            kwargs = {"nullable": False, "server_default": "0"}
        elif col_name == "notify":
            kwargs = {"nullable": False, "server_default": "true"}
        op.add_column("entries", sa.Column(col_name, col_type, **kwargs))

    op.create_index("ix_entries_account_created", "entries", ["account_id", "created_at"], unique=False)
    op.create_index(op.f("ix_entries_channel"), "entries", ["channel"], unique=False)
    op.create_index(op.f("ix_entries_counterparty_id"), "entries", ["counterparty_id"], unique=False)
    op.create_index(op.f("ix_entries_device_id"), "entries", ["device_id"], unique=False)
    op.create_index(op.f("ix_entries_linked_txn_id"), "entries", ["linked_txn_id"], unique=False)
    op.create_index(op.f("ix_entries_person_id"), "entries", ["person_id"], unique=False)
    op.create_index(op.f("ix_entries_status"), "entries", ["status"], unique=False)

    # Backfill existing entries channel from category
    op.execute(
        """
        UPDATE entries
        SET channel = CASE category
            WHEN 'deposit' THEN 'CASH_DEP_BRANCH'
            WHEN 'withdrawal' THEN 'BRANCH_WD'
            WHEN 'transfer' THEN 'UPI_P2P'
            ELSE 'OTHER'
        END
        """
    )

    # Rails, income/loans, AA/evidence, identity, and truth tables
    op.create_table(
        "lite_balances",
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("balance", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("account_id"),
    )
    op.create_table(
        "circle_delegations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("primary_account_id", sa.BigInteger(), nullable=False),
        sa.Column("primary_owner", sa.String(length=255), nullable=False),
        sa.Column("secondary_username", sa.String(length=255), nullable=False),
        sa.Column("per_tx_limit", sa.BigInteger(), nullable=False),
        sa.Column("total_limit", sa.BigInteger(), nullable=False),
        sa.Column("spent_total", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["primary_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["primary_owner"], ["users.username"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["secondary_username"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "ivr_sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=True),
        sa.Column("mobile_hash", sa.String(length=64), nullable=False),
        sa.Column("step", sa.String(length=32), server_default="menu", nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "instruments",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("instrument_type", sa.String(length=16), server_default="cheque", nullable=False),
        sa.Column("cheque_no", sa.String(length=24), nullable=False),
        sa.Column("issuer_account_id", sa.BigInteger(), nullable=False),
        sa.Column("payee_account_id", sa.BigInteger(), nullable=True),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="issued", nullable=False),
        sa.Column("bounce_reason", sa.String(length=64), nullable=True),
        sa.Column("issued_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deposited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["issuer_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["payee_account_id"], ["accounts.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cheque_no"),
    )
    op.create_table(
        "nach_mandates",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("institution_id", sa.String(length=64), nullable=False),
        sa.Column("mandate_type", sa.String(length=24), server_default="nach", nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("amount_cap", sa.BigInteger(), nullable=False),
        sa.Column("frequency", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("failure_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "wallets",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=True),
        sa.Column("linked_bank_account_id", sa.BigInteger(), nullable=False),
        sa.Column("provider", sa.String(length=32), server_default="KamaPay", nullable=False),
        sa.Column("kyc_tier", sa.String(length=16), server_default="min", nullable=False),
        sa.Column("balance", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("monthly_loaded", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["linked_bank_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "card_statements",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("card_id", sa.BigInteger(), nullable=False),
        sa.Column("cycle_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("total_due", sa.BigInteger(), nullable=False),
        sa.Column("min_due", sa.BigInteger(), nullable=False),
        sa.Column("paid_amount", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="open", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["card_id"], ["cards.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "merchant_settlements",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("merchant_id", sa.String(length=64), nullable=False),
        sa.Column("settlement_account_id", sa.BigInteger(), nullable=False),
        sa.Column("gross_amount", sa.BigInteger(), nullable=False),
        sa.Column("mdr_fee", sa.BigInteger(), nullable=False),
        sa.Column("refunds_deducted", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("net_amount", sa.BigInteger(), nullable=False),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["merchant_id"], ["merchants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["settlement_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "coop_ledger",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("society_id", sa.String(length=64), nullable=False),
        sa.Column("member_account_id", sa.BigInteger(), nullable=False),
        sa.Column("recorded_date", sa.Date(), nullable=False),
        sa.Column("quantity_units", sa.Integer(), nullable=False),
        sa.Column("rate_paise", sa.BigInteger(), nullable=False),
        sa.Column("deduction_paise", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("settled", sa.Boolean(), server_default="false", nullable=False),
        sa.ForeignKeyConstraint(["member_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["society_id"], ["institutions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "shg_groups",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("group_type", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("group_account_id", sa.BigInteger(), nullable=False),
        sa.Column("contribution_amount", sa.BigInteger(), nullable=False),
        sa.Column("frequency", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("cycle_index", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["group_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "shg_members",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("group_id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("role", sa.String(length=16), server_default="member", nullable=False),
        sa.Column("rotation_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["group_id"], ["shg_groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "platform_earnings",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("platform_id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("earning_date", sa.Date(), nullable=False),
        sa.Column("order_count", sa.Integer(), nullable=False),
        sa.Column("gross_paise", sa.BigInteger(), nullable=False),
        sa.Column("incentive_paise", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("tip_paise", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("penalty_paise", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("tds_paise", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("settled", sa.Boolean(), server_default="false", nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["platform_id"], ["institutions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "loans",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("loan_account_id", sa.BigInteger(), nullable=False),
        sa.Column("disbursal_account_id", sa.BigInteger(), nullable=False),
        sa.Column("lender_id", sa.String(length=64), nullable=False),
        sa.Column("loan_type", sa.String(length=24), nullable=False),
        sa.Column("lender_type", sa.String(length=16), server_default="bank", nullable=False),
        sa.Column("principal", sa.BigInteger(), nullable=False),
        sa.Column("rate_bps", sa.Integer(), nullable=False),
        sa.Column("tenure_months", sa.Integer(), nullable=False),
        sa.Column("emi_amount", sa.BigInteger(), nullable=False),
        sa.Column("outstanding", sa.BigInteger(), nullable=False),
        sa.Column("dpd", sa.Integer(), server_default="0", nullable=False),
        sa.Column("dpd_bucket", sa.String(length=16), server_default="0", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.Column("disbursed_on", sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(["disbursal_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["lender_id"], ["institutions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["loan_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "loan_schedules",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("loan_id", sa.String(length=64), nullable=False),
        sa.Column("installment_no", sa.Integer(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("principal_part", sa.BigInteger(), nullable=False),
        sa.Column("interest_part", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="due", nullable=False),
        sa.ForeignKeyConstraint(["loan_id"], ["loans.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "investments",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("asset_type", sa.String(length=24), nullable=False),
        sa.Column("symbol", sa.String(length=32), nullable=False),
        sa.Column("units_x1000", sa.BigInteger(), nullable=False),
        sa.Column("invested_paise", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "insurance_policies",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("policy_type", sa.String(length=24), nullable=False),
        sa.Column("premium_paise", sa.BigInteger(), nullable=False),
        sa.Column("sum_assured_paise", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.Column("next_premium_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "fixed_deposits",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("deposit_account_id", sa.BigInteger(), nullable=False),
        sa.Column("funding_account_id", sa.BigInteger(), nullable=False),
        sa.Column("deposit_type", sa.String(length=8), nullable=False),
        sa.Column("principal", sa.BigInteger(), nullable=False),
        sa.Column("rate_bps", sa.Integer(), nullable=False),
        sa.Column("tenure_months", sa.Integer(), nullable=False),
        sa.Column("premature_break", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.Column("maturity_date", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["deposit_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["funding_account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "aa_consents",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=64), nullable=False),
        sa.Column("fi_types", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("fip_ids", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("date_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("date_to", sa.DateTime(timezone=True), nullable=False),
        sa.Column("frequency", sa.String(length=24), server_default="on_demand", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "aa_access_logs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("consent_id", sa.String(length=64), nullable=False),
        sa.Column("export_mode", sa.String(length=16), nullable=False),
        sa.Column("rows_returned", sa.Integer(), nullable=False),
        sa.Column("accessed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["consent_id"], ["aa_consents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "aa_sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("consent_id", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="ready", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["consent_id"], ["aa_consents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "customer_confirmations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("payer_person_id", sa.String(length=64), nullable=False),
        sa.Column("payee_person_id", sa.String(length=64), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("paid_date", sa.Date(), nullable=False),
        sa.Column("matched_txn_id", sa.BigInteger(), nullable=True),
        sa.Column("source_type", sa.String(length=32), server_default="customer_confirmation", nullable=False),
        sa.Column("verifiability", sa.String(length=16), server_default="medium", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["matched_txn_id"], ["entries.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["payee_person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["payer_person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "self_declared_cash",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("received_date", sa.Date(), nullable=False),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("source_type", sa.String(length=32), server_default="self_declared", nullable=False),
        sa.Column("verifiability", sa.String(length=16), server_default="low", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "generated_documents",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("account_id", sa.BigInteger(), nullable=False),
        sa.Column("source_type", sa.String(length=32), server_default="statement_pdf", nullable=False),
        sa.Column("period_start", sa.Date(), nullable=False),
        sa.Column("period_end", sa.Date(), nullable=False),
        sa.Column("noise_settings", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "external_accounts",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("institution_id", sa.String(length=64), nullable=False),
        sa.Column("fip_id", sa.String(length=32), nullable=False),
        sa.Column("account_code", sa.String(length=4), server_default="B", nullable=False),
        sa.Column("opened_on", sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "bureau_tradelines",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("loan_id", sa.String(length=64), nullable=True),
        sa.Column("card_id", sa.BigInteger(), nullable=True),
        sa.Column("sanctioned_limit", sa.BigInteger(), nullable=False),
        sa.Column("current_balance", sa.BigInteger(), nullable=False),
        sa.Column("dpd_bucket", sa.String(length=16), server_default="0", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "bureau_enquiries",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("lender_id", sa.String(length=64), nullable=True),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("amount_requested", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "dataset_runs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("seed", sa.Integer(), nullable=False),
        sa.Column("generator_version", sa.String(length=16), server_default="3.0.0", nullable=False),
        sa.Column("schema_version", sa.String(length=32), nullable=False),
        sa.Column("config_version_hash", sa.String(length=32), nullable=False),
        sa.Column("dataset_role", sa.String(length=16), server_default="train", nullable=False),
        sa.Column("persona_mix", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("population_size", sa.Integer(), nullable=False),
        sa.Column("history_months", sa.Integer(), nullable=False),
        sa.Column("clock_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("clock_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("noise_config", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("export_mode", sa.String(length=16), server_default="clean", nullable=False),
        sa.Column("fraud_plants_summary", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("reconciliation_passed", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("data_only_lint_passed", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("generation_report_ref", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "noise_logs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("export_run_id", sa.String(length=64), nullable=False),
        sa.Column("txn_id", sa.BigInteger(), nullable=False),
        sa.Column("noise_type", sa.String(length=32), nullable=False),
        sa.Column("original_value", sa.String(length=255), nullable=True),
        sa.Column("noisy_value", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    # Identity & Business tables
    op.create_table(
        "identity_documents",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("doc_type", sa.String(length=32), nullable=False),
        sa.Column("number_last4", sa.String(length=8), nullable=False),
        sa.Column("number_hash", sa.String(length=64), nullable=False),
        sa.Column("issuer_state", sa.String(length=64), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=True),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("name_on_document", sa.String(length=120), nullable=False),
        sa.Column("dob_on_document", sa.Date(), nullable=True),
        sa.Column("verification_status", sa.String(length=24), server_default="unverified", nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verification_source", sa.String(length=32), nullable=True),
        sa.Column("is_primary_proof", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("is_synthetic", sa.Boolean(), server_default="true", nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "business_profiles",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("owner_person_id", sa.String(length=64), nullable=False),
        sa.Column("legal_name", sa.String(length=160), nullable=False),
        sa.Column("trade_name", sa.String(length=160), nullable=True),
        sa.Column("constitution", sa.String(length=32), nullable=False),
        sa.Column("entity_pan_masked", sa.String(length=16), nullable=True),
        sa.Column("entity_pan_hash", sa.String(length=64), nullable=True),
        sa.Column("gstin", sa.String(length=15), nullable=True),
        sa.Column("gst_registration_type", sa.String(length=24), nullable=True),
        sa.Column("gst_state_code", sa.String(length=4), nullable=True),
        sa.Column("gst_status", sa.String(length=16), nullable=True),
        sa.Column("udyam_number", sa.String(length=24), nullable=True),
        sa.Column("cin", sa.String(length=24), nullable=True),
        sa.Column("llpin", sa.String(length=16), nullable=True),
        sa.Column("state", sa.String(length=64), nullable=True),
        sa.Column("primary_mcc", sa.String(length=8), nullable=True),
        sa.Column("declared_monthly_sales_paise", sa.BigInteger(), nullable=True),
        sa.Column("started_on", sa.Date(), nullable=True),
        sa.Column("verification_status", sa.String(length=24), server_default="unverified", nullable=False),
        sa.Column("is_synthetic", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["owner_person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "business_roles",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("business_id", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("share_percent", sa.Integer(), nullable=True),
        sa.Column("appointed_on", sa.Date(), nullable=True),
        sa.Column("ceased_on", sa.Date(), nullable=True),
        sa.ForeignKeyConstraint(["business_id"], ["business_profiles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "business_registrations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("business_id", sa.String(length=64), nullable=False),
        sa.Column("reg_type", sa.String(length=24), nullable=False),
        sa.Column("number", sa.String(length=64), nullable=False),
        sa.Column("state", sa.String(length=64), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=True),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("verification_status", sa.String(length=24), server_default="unverified", nullable=False),
        sa.ForeignKeyConstraint(["business_id"], ["business_profiles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "identity_conflicts",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("conflict_type", sa.String(length=48), nullable=False),
        sa.Column("subject_id", sa.String(length=64), nullable=False),
        sa.Column("related_subject_id", sa.String(length=64), nullable=True),
        sa.Column("details", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="open", nullable=False),
        sa.Column("explained_by", sa.String(length=64), nullable=True),
        sa.Column("detected_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "sim_pan_registry",
        sa.Column("pan_hash", sa.String(length=64), nullable=False),
        sa.Column("registered_name", sa.String(length=160), nullable=False),
        sa.Column("holder_type", sa.String(length=8), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.PrimaryKeyConstraint("pan_hash"),
    )
    op.create_table(
        "sim_gst_registry",
        sa.Column("gstin", sa.String(length=15), nullable=False),
        sa.Column("legal_name", sa.String(length=160), nullable=False),
        sa.Column("state_code", sa.String(length=4), nullable=False),
        sa.Column("constitution", sa.String(length=32), nullable=False),
        sa.Column("registration_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.PrimaryKeyConstraint("gstin"),
    )
    op.create_table(
        "sim_udyam_registry",
        sa.Column("udyam_number", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("category", sa.String(length=16), nullable=False),
        sa.Column("state_code", sa.String(length=4), nullable=False),
        sa.PrimaryKeyConstraint("udyam_number"),
    )
    op.create_table(
        "sim_company_registry",
        sa.Column("reg_number", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.PrimaryKeyConstraint("reg_number"),
    )
    op.create_table(
        "sim_id_registry",
        sa.Column("id_hash", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("dob", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="active", nullable=False),
        sa.PrimaryKeyConstraint("id_hash"),
    )
    op.create_table(
        "flow_sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("flow_type", sa.String(length=32), nullable=False),
        sa.Column("step", sa.String(length=32), nullable=False),
        sa.Column("data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="in_progress", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "otp_records",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("mobile", sa.String(length=24), nullable=False),
        sa.Column("code", sa.String(length=8), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "support_tickets",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=False),
        sa.Column("subject", sa.String(length=120), nullable=False),
        sa.Column("body", sa.String(length=1000), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="open", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["owner"], ["users.username"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )

    # Truth schema tables
    op.create_table(
        "txn_labels",
        sa.Column("txn_id", sa.BigInteger(), nullable=False),
        sa.Column("run_id", sa.String(length=64), nullable=True),
        sa.Column("true_class", sa.String(length=8), nullable=False),
        sa.Column("true_subtype", sa.String(length=32), nullable=True),
        sa.Column("true_income_source_id", sa.String(length=64), nullable=True),
        sa.Column("is_fraud", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("fraud_pattern", sa.String(length=48), nullable=True),
        sa.Column("fraud_group_id", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("txn_id"),
        schema="truth",
    )
    op.create_table(
        "person_truth",
        sa.Column("person_id", sa.String(length=64), nullable=False),
        sa.Column("run_id", sa.String(length=64), nullable=True),
        sa.Column("persona", sa.String(length=48), nullable=False),
        sa.Column("true_monthly_income_series", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("true_lean_month_floor_paise", sa.BigInteger(), nullable=False),
        sa.Column("true_obligations_paise", sa.BigInteger(), nullable=False),
        sa.Column("will_default", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("months_simulated", sa.Integer(), server_default="12", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("person_id"),
        schema="truth",
    )

    # Data migration: create one Person for every existing User
    op.execute(
        """
        INSERT INTO persons (id, user_id, full_name, language, income_pattern, kyc_level)
        SELECT 'per_' || substr(md5(username), 1, 16), username, COALESCE(full_name, username), 'en', 'mixed', 'min'
        FROM users
        ON CONFLICT (user_id) DO NOTHING
        """
    )
    op.execute(
        """
        UPDATE accounts a
        SET person_id = p.id
        FROM persons p
        WHERE a.owner = p.user_id AND a.person_id IS NULL
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("person_truth", schema="truth")
    op.drop_table("txn_labels", schema="truth")
    for tbl in [
        "support_tickets",
        "otp_records",
        "flow_sessions",
        "sim_id_registry",
        "sim_company_registry",
        "sim_udyam_registry",
        "sim_gst_registry",
        "sim_pan_registry",
        "identity_conflicts",
        "business_registrations",
        "business_roles",
        "business_profiles",
        "identity_documents",
        "noise_logs",
        "dataset_runs",
        "bureau_enquiries",
        "bureau_tradelines",
        "external_accounts",
        "generated_documents",
        "self_declared_cash",
        "customer_confirmations",
        "aa_sessions",
        "aa_access_logs",
        "aa_consents",
        "fixed_deposits",
        "insurance_policies",
        "investments",
        "loan_schedules",
        "loans",
        "platform_earnings",
        "shg_members",
        "shg_groups",
        "coop_ledger",
        "merchant_settlements",
        "card_statements",
        "wallets",
        "nach_mandates",
        "instruments",
        "ivr_sessions",
        "circle_delegations",
        "lite_balances",
    ]:
        op.drop_table(tbl)

    for col in [
        "fip_id", "notify", "proof_flag", "source_tag", "tax_paise", "fee_paise",
        "batch_id", "dispute_id", "card_id", "wallet_id", "group_id", "loan_id",
        "instrument_id", "mandate_id", "linked_txn_id", "reversal_of",
        "failure_reason_code", "status", "channel_app", "city", "geo_lon",
        "geo_lat", "ip_hash", "device_id", "merchant_name", "merchant_id", "mcc",
        "narration_clean", "narration_raw", "counterparty_ifsc",
        "counterparty_account_masked", "counterparty_vpa", "counterparty_type",
        "counterparty_id", "rail_reference", "sub_channel", "channel",
        "settled_at", "value_date", "initiated_at", "person_id",
    ]:
        op.drop_column("entries", col)

    op.drop_constraint("OWNER_CURRENCY_CODE_PRODUCT_KEY", "accounts", type_="unique")
    op.drop_constraint("fk_accounts_person", "accounts", type_="foreignkey")
    for col in [
        "last_activity_at", "status_changed_at", "business_id",
        "linked_mobile_hash", "overdraft_limit", "min_balance_rule", "ifsc",
        "branch", "bank_name", "opened_on", "kyc_level", "holder_type",
        "product_type", "account_code", "person_id",
    ]:
        op.drop_column("accounts", col)
    op.create_unique_constraint("OWNER_CURRENCY_KEY", "accounts", ["owner", "currency"])

    for tbl in ["jobs", "physical_points", "merchants", "devices", "counterparties", "institutions", "person_links", "kyc_records", "persons", "households"]:
        op.drop_table(tbl)
