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
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base

EARNING_PURPOSES = frozenset({"salary", "sales", "gig_payout", "freelance"})
BUSINESS_COST_PURPOSES = frozenset({"business_cost"})
HOUSEHOLD_DEBT_PURPOSES = frozenset({"household_spend", "debt_payment"})
OTHER_MOVEMENT_PURPOSES = frozenset(
    {
        "loan_received",
        "repayment_received",
        "gift_received",
        "own_account_transfer",
        "cash_deposit",
    }
)
ADJUSTMENT_PURPOSES = frozenset({"refund", "reversal"})
REVIEW_PURPOSES = frozenset(
    {"unknown_credit", "unknown_debit", "possible_duplicate", "possible_return"}
)

ALL_PURPOSES = (
    EARNING_PURPOSES
    | BUSINESS_COST_PURPOSES
    | HOUSEHOLD_DEBT_PURPOSES
    | OTHER_MOVEMENT_PURPOSES
    | ADJUSTMENT_PURPOSES
    | REVIEW_PURPOSES
)

SUPPORTED_EVIDENCE_STATUSES = frozenset(
    {"corroborated", "bank_sms_only", "bank_simulator"}
)

SOURCE_PRIORITY = {
    "bank_simulator": 3,
    "bank_sms": 2,
    "gpay_notification": 1,
}

PRECISION_PRIORITY = {
    "exact": 3,
    "date_only": 2,
    "observed_only": 1,
}

COMPATIBLE_BANK_REFS = frozenset(
    {"upi_ref", "utr", "imps_ref", "neft_ref", "bank_ref", "other"}
)


class IncomeTransaction(Base):
    """Canonical owner-scoped transaction reconciled from one or more source observations."""

    __tablename__ = "income_transactions"
    __table_args__ = (
        CheckConstraint(
            "currency IS NOT NULL AND currency = 'INR'", name="income_tx_inr"
        ),
        CheckConstraint(
            "direction IN ('credit', 'debit')", name="income_tx_direction"
        ),
        CheckConstraint("amount > 0", name="income_tx_amount_positive"),
        CheckConstraint(
            "time_precision IN ('exact', 'date_only', 'observed_only')",
            name="income_tx_time_precision",
        ),
        CheckConstraint(
            "review_status IN ('none', 'needs_review', 'resolved')",
            name="income_tx_review_status",
        ),
        Index("ix_income_tx_owner_time", "owner", "transaction_at"),
        Index(
            "ix_income_tx_reconcile_ref",
            "owner",
            "direction",
            "amount",
            "reference_value",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str] = mapped_column(
        String(255), ForeignKey("users.username", ondelete="CASCADE"), index=True
    )
    currency: Mapped[str] = mapped_column(String(3), server_default="INR")
    direction: Mapped[str] = mapped_column(String(8))
    amount: Mapped[int] = mapped_column(BigInteger)
    transaction_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    time_precision: Mapped[str] = mapped_column(String(16))
    primary_source: Mapped[str] = mapped_column(String(32))
    evidence_status: Mapped[str] = mapped_column(String(24))
    purpose: Mapped[str] = mapped_column(String(32))
    earning_source_label: Mapped[str | None] = mapped_column(String(80))
    rule_purpose: Mapped[str] = mapped_column(String(32))
    is_user_corrected: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false")
    )
    review_status: Mapped[str] = mapped_column(String(24), server_default="none")
    review_reason: Mapped[str | None] = mapped_column(String(160))
    reference_type: Mapped[str | None] = mapped_column(String(24))
    reference_value: Mapped[str | None] = mapped_column(String(64))
    account_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="SET NULL")
    )
    account_hint: Mapped[str | None] = mapped_column(String(64))
    counterparty_hint: Mapped[str | None] = mapped_column(String(128))
    linked_transaction_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("income_transactions.id", ondelete="SET NULL")
    )
    duplicate_group_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )


class TransactionObservation(Base):
    """Normalized source observation (GPay notification, bank SMS, or simulator ledger entry)."""

    __tablename__ = "transaction_observations"
    __table_args__ = (
        CheckConstraint(
            "currency IS NOT NULL AND currency = 'INR'", name="obs_inr"
        ),
        CheckConstraint(
            "direction IN ('credit', 'debit')", name="obs_direction"
        ),
        CheckConstraint("amount > 0", name="obs_amount_positive"),
        CheckConstraint(
            "source_type IN ('bank_sms', 'gpay_notification', 'bank_simulator')",
            name="obs_source_type",
        ),
        CheckConstraint(
            "time_precision IN ('exact', 'date_only', 'observed_only')",
            name="obs_time_precision",
        ),
        UniqueConstraint(
            "owner",
            "source_type",
            "source_record_id",
            name="uq_observation_owner_source_record",
        ),
        Index(
            "ix_obs_owner_canonical",
            "owner",
            "canonical_transaction_id",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str] = mapped_column(
        String(255), ForeignKey("users.username", ondelete="CASCADE"), index=True
    )
    canonical_transaction_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("income_transactions.id", ondelete="CASCADE"),
        index=True,
    )
    source_type: Mapped[str] = mapped_column(String(32))
    source_record_id: Mapped[str] = mapped_column(String(128))
    direction: Mapped[str] = mapped_column(String(8))
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), server_default="INR")
    reference_type: Mapped[str | None] = mapped_column(String(24))
    reference_value: Mapped[str | None] = mapped_column(String(64))
    transaction_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    time_precision: Mapped[str] = mapped_column(String(16))
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    institution: Mapped[str | None] = mapped_column(String(64))
    account_hint: Mapped[str | None] = mapped_column(String(64))
    counterparty_hint: Mapped[str | None] = mapped_column(String(128))
    payment_method: Mapped[str | None] = mapped_column(String(32))
    source_classification: Mapped[str | None] = mapped_column(String(32))
    simulator_entry_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("entries.id", ondelete="SET NULL"), unique=True
    )
    simulator_transfer_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("transfers.id", ondelete="SET NULL")
    )
    hint_purpose: Mapped[str | None] = mapped_column(String(32))
    hint_label: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class IncomeImportBatch(Base):
    """Idempotency record for client-submitted observation import batches."""

    __tablename__ = "income_import_batches"
    __table_args__ = (
        UniqueConstraint(
            "owner", "client_batch_id", name="uq_income_import_owner_batch"
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str] = mapped_column(
        String(255), ForeignKey("users.username", ondelete="CASCADE"), index=True
    )
    client_batch_id: Mapped[str] = mapped_column(String(128))
    imported_count: Mapped[int] = mapped_column(Integer)
    reconciled_count: Mapped[int] = mapped_column(Integer)
    duplicate_count: Mapped[int] = mapped_column(Integer)
    review_count: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class TransactionCorrection(Base):
    """Audit trail for user category and earning-source label corrections."""

    __tablename__ = "transaction_corrections"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str] = mapped_column(
        String(255), ForeignKey("users.username", ondelete="CASCADE"), index=True
    )
    transaction_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("income_transactions.id", ondelete="CASCADE"),
        index=True,
    )
    changed_by: Mapped[str] = mapped_column(String(255))
    previous_purpose: Mapped[str] = mapped_column(String(32))
    new_purpose: Mapped[str] = mapped_column(String(32))
    previous_label: Mapped[str | None] = mapped_column(String(80))
    new_label: Mapped[str | None] = mapped_column(String(80))
    note: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
