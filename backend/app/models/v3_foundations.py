from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Household(Base):
    __tablename__ = "households"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str | None] = mapped_column(String(120))
    head_person_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Person(Base):
    __tablename__ = "persons"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.username", ondelete="SET NULL"), unique=True, index=True
    )
    household_id: Mapped[str | None] = mapped_column(
        ForeignKey("households.id", ondelete="SET NULL"), index=True
    )
    full_name: Mapped[str] = mapped_column(String(120))
    dob: Mapped[date | None] = mapped_column(Date)
    gender: Mapped[str | None] = mapped_column(String(24))  # fairness_audit_only
    state: Mapped[str | None] = mapped_column(String(64))
    district: Mapped[str | None] = mapped_column(String(64))
    pin_code: Mapped[str | None] = mapped_column(String(12))
    urban_rural: Mapped[str | None] = mapped_column(String(16))
    language: Mapped[str] = mapped_column(String(16), server_default="en")
    occupation_tag: Mapped[str | None] = mapped_column(String(48))
    occupation_start_date: Mapped[date | None] = mapped_column(Date)
    income_pattern: Mapped[str] = mapped_column(String(24), server_default="mixed")
    dependants_count: Mapped[int] = mapped_column(Integer, server_default="0")
    household_size: Mapped[int] = mapped_column(Integer, server_default="1")
    literacy_level: Mapped[str] = mapped_column(String(16), server_default="medium")
    kyc_level: Mapped[str] = mapped_column(String(16), server_default="min")
    kyc_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    first_account_opened_on: Mapped[date | None] = mapped_column(Date)
    address_line: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class KycRecord(Base):
    __tablename__ = "kyc_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    level: Mapped[str] = mapped_column(String(16))
    pan_masked: Mapped[str | None] = mapped_column(String(16))
    aadhaar_masked: Mapped[str | None] = mapped_column(String(16))
    mobile_masked: Mapped[str | None] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(24), server_default="not_started")
    rejection_reason: Mapped[str | None] = mapped_column(String(255))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class PersonLink(Base):
    __tablename__ = "person_links"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_a_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    person_b_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    relation: Mapped[str] = mapped_column(String(24))
    scope: Mapped[str] = mapped_column(String(32), server_default="income_view")
    consent_id: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Institution(Base):
    __tablename__ = "institutions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    type: Mapped[str] = mapped_column(String(24))
    name: Mapped[str] = mapped_column(String(120))
    payout_cycle: Mapped[str | None] = mapped_column(String(24))
    trust_level: Mapped[str] = mapped_column(String(16), server_default="high")
    narration_style_id: Mapped[str | None] = mapped_column(String(32))
    city: Mapped[str | None] = mapped_column(String(64))


class Counterparty(Base):
    __tablename__ = "counterparties"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    counterparty_type: Mapped[str] = mapped_column(String(24), index=True)
    name: Mapped[str] = mapped_column(String(120))
    vpa: Mapped[str | None] = mapped_column(String(80), unique=True, index=True)
    account_masked: Mapped[str | None] = mapped_column(String(32))
    ifsc: Mapped[str | None] = mapped_column(String(11))
    mcc: Mapped[str | None] = mapped_column(String(8))
    city: Mapped[str | None] = mapped_column(String(64))
    is_institution: Mapped[bool] = mapped_column(Boolean, server_default="false")
    institution_id: Mapped[str | None] = mapped_column(
        ForeignKey("institutions.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str | None] = mapped_column(
        ForeignKey("persons.id", ondelete="SET NULL"), index=True
    )
    fingerprint_hash: Mapped[str] = mapped_column(String(64))
    os: Mapped[str] = mapped_column(String(24), server_default="android")
    is_trusted: Mapped[bool] = mapped_column(Boolean, server_default="true")
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Merchant(Base):
    __tablename__ = "merchants"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    mcc: Mapped[str] = mapped_column(String(8))
    category: Mapped[str] = mapped_column(String(32), server_default="business_cost")
    city: Mapped[str | None] = mapped_column(String(64))
    gateway: Mapped[str | None] = mapped_column(String(32))
    settlement_cycle_days: Mapped[int] = mapped_column(Integer, server_default="1")
    mdr_bps: Mapped[int] = mapped_column(Integer, server_default="150")
    settlement_account_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="SET NULL")
    )


class PhysicalPoint(Base):
    __tablename__ = "physical_points"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    point_type: Mapped[str] = mapped_column(String(16), index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str | None] = mapped_column(String(64))
    geo_lat: Mapped[float | None] = mapped_column(Float)
    geo_lon: Mapped[float | None] = mapped_column(Float)
    operator: Mapped[str | None] = mapped_column(String(64))


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    job_type: Mapped[str] = mapped_column(String(48), index=True)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    payload: Mapped[dict] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(16), server_default="pending", index=True)
    attempts: Mapped[int] = mapped_column(Integer, server_default="0")
    last_error: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
