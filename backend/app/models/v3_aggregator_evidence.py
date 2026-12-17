from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class AaConsent(Base):
    __tablename__ = "aa_consents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    purpose: Mapped[str] = mapped_column(String(64))
    fi_types: Mapped[list] = mapped_column(JSONB)
    fip_ids: Mapped[list] = mapped_column(JSONB)
    date_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    date_to: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    frequency: Mapped[str] = mapped_column(String(24), server_default="on_demand")
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AaAccessLog(Base):
    __tablename__ = "aa_access_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    consent_id: Mapped[str] = mapped_column(
        ForeignKey("aa_consents.id", ondelete="CASCADE"), index=True
    )
    export_mode: Mapped[str] = mapped_column(String(16))
    rows_returned: Mapped[int] = mapped_column(Integer)
    accessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AaSession(Base):
    __tablename__ = "aa_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    consent_id: Mapped[str] = mapped_column(
        ForeignKey("aa_consents.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[str] = mapped_column(String(16), server_default="ready")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class CustomerConfirmation(Base):
    __tablename__ = "customer_confirmations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    payer_person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    payee_person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    paid_date: Mapped[date] = mapped_column(Date)
    matched_txn_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("entries.id", ondelete="SET NULL")
    )
    source_type: Mapped[str] = mapped_column(
        String(32), server_default="customer_confirmation"
    )
    verifiability: Mapped[str] = mapped_column(String(16), server_default="medium")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class SelfDeclaredCash(Base):
    __tablename__ = "self_declared_cash"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    received_date: Mapped[date] = mapped_column(Date)
    note: Mapped[str | None] = mapped_column(String(255))
    source_type: Mapped[str] = mapped_column(
        String(32), server_default="self_declared"
    )
    verifiability: Mapped[str] = mapped_column(String(16), server_default="low")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class GeneratedDocument(Base):
    __tablename__ = "generated_documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    source_type: Mapped[str] = mapped_column(String(32), server_default="statement_pdf")
    period_start: Mapped[date] = mapped_column(Date)
    period_end: Mapped[date] = mapped_column(Date)
    noise_settings: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ExternalAccount(Base):
    __tablename__ = "external_accounts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    institution_id: Mapped[str] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE")
    )
    fip_id: Mapped[str] = mapped_column(String(32), index=True)
    account_code: Mapped[str] = mapped_column(String(4), server_default="B")
    opened_on: Mapped[date] = mapped_column(Date)


class BureauTradeline(Base):
    __tablename__ = "bureau_tradelines"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    loan_id: Mapped[str | None] = mapped_column(String(64))
    card_id: Mapped[int | None] = mapped_column(BigInteger)
    sanctioned_limit: Mapped[int] = mapped_column(BigInteger)
    current_balance: Mapped[int] = mapped_column(BigInteger)
    dpd_bucket: Mapped[str] = mapped_column(String(16), server_default="0")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class BureauEnquiry(Base):
    __tablename__ = "bureau_enquiries"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    lender_id: Mapped[str | None] = mapped_column(String(64))
    purpose: Mapped[str] = mapped_column(String(32))
    amount_requested: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class DatasetRun(Base):
    __tablename__ = "dataset_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    seed: Mapped[int] = mapped_column(Integer)
    generator_version: Mapped[str] = mapped_column(String(16), server_default="3.0.0")
    schema_version: Mapped[str] = mapped_column(String(32))
    config_version_hash: Mapped[str] = mapped_column(String(32))
    dataset_role: Mapped[str] = mapped_column(String(16), server_default="train")
    persona_mix: Mapped[dict] = mapped_column(JSONB)
    population_size: Mapped[int] = mapped_column(Integer)
    history_months: Mapped[int] = mapped_column(Integer)
    clock_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    clock_end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    noise_config: Mapped[dict | None] = mapped_column(JSONB)
    export_mode: Mapped[str] = mapped_column(String(16), server_default="clean")
    fraud_plants_summary: Mapped[dict | None] = mapped_column(JSONB)
    reconciliation_passed: Mapped[bool] = mapped_column(Boolean, server_default="true")
    data_only_lint_passed: Mapped[bool] = mapped_column(Boolean, server_default="true")
    generation_report_ref: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class NoiseLog(Base):
    __tablename__ = "noise_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    export_run_id: Mapped[str] = mapped_column(String(64), index=True)
    txn_id: Mapped[int] = mapped_column(BigInteger, index=True)
    noise_type: Mapped[str] = mapped_column(String(32))
    original_value: Mapped[str | None] = mapped_column(String(255))
    noisy_value: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
