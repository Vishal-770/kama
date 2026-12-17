from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class IdentityDocument(Base):
    __tablename__ = "identity_documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    doc_type: Mapped[str] = mapped_column(String(32))
    number_last4: Mapped[str] = mapped_column(String(8))
    number_hash: Mapped[str] = mapped_column(String(64), index=True)
    issuer_state: Mapped[str | None] = mapped_column(String(64))
    issue_date: Mapped[date | None] = mapped_column(Date)
    expiry_date: Mapped[date | None] = mapped_column(Date)
    name_on_document: Mapped[str] = mapped_column(String(120))
    dob_on_document: Mapped[date | None] = mapped_column(Date)
    verification_status: Mapped[str] = mapped_column(
        String(24), server_default="unverified"
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verification_source: Mapped[str | None] = mapped_column(String(32))
    is_primary_proof: Mapped[bool] = mapped_column(Boolean, server_default="false")
    is_synthetic: Mapped[bool] = mapped_column(Boolean, server_default="true")


class BusinessProfile(Base):
    __tablename__ = "business_profiles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    legal_name: Mapped[str] = mapped_column(String(160))
    trade_name: Mapped[str | None] = mapped_column(String(160))
    constitution: Mapped[str] = mapped_column(String(32))
    entity_pan_masked: Mapped[str | None] = mapped_column(String(16))
    entity_pan_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    gstin: Mapped[str | None] = mapped_column(String(15), index=True)
    gst_registration_type: Mapped[str | None] = mapped_column(String(24))
    gst_state_code: Mapped[str | None] = mapped_column(String(4))
    gst_status: Mapped[str | None] = mapped_column(String(16))
    udyam_number: Mapped[str | None] = mapped_column(String(24))
    cin: Mapped[str | None] = mapped_column(String(24))
    llpin: Mapped[str | None] = mapped_column(String(16))
    state: Mapped[str | None] = mapped_column(String(64))
    primary_mcc: Mapped[str | None] = mapped_column(String(8))
    declared_monthly_sales_paise: Mapped[int | None] = mapped_column(BigInteger)
    started_on: Mapped[date | None] = mapped_column(Date)
    verification_status: Mapped[str] = mapped_column(
        String(24), server_default="unverified"
    )
    is_synthetic: Mapped[bool] = mapped_column(Boolean, server_default="true")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class BusinessRole(Base):
    __tablename__ = "business_roles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    business_id: Mapped[str] = mapped_column(
        ForeignKey("business_profiles.id", ondelete="CASCADE"), index=True
    )
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(32))
    share_percent: Mapped[int | None] = mapped_column(Integer)
    appointed_on: Mapped[date | None] = mapped_column(Date)
    ceased_on: Mapped[date | None] = mapped_column(Date)


class BusinessRegistration(Base):
    __tablename__ = "business_registrations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    business_id: Mapped[str] = mapped_column(
        ForeignKey("business_profiles.id", ondelete="CASCADE"), index=True
    )
    reg_type: Mapped[str] = mapped_column(String(24))
    number: Mapped[str] = mapped_column(String(64))
    state: Mapped[str | None] = mapped_column(String(64))
    issue_date: Mapped[date | None] = mapped_column(Date)
    expiry_date: Mapped[date | None] = mapped_column(Date)
    verification_status: Mapped[str] = mapped_column(
        String(24), server_default="unverified"
    )


class IdentityConflict(Base):
    __tablename__ = "identity_conflicts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    conflict_type: Mapped[str] = mapped_column(String(48), index=True)
    subject_id: Mapped[str] = mapped_column(String(64), index=True)
    related_subject_id: Mapped[str | None] = mapped_column(String(64))
    details: Mapped[dict | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    explained_by: Mapped[str | None] = mapped_column(String(64))
    detected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class SimPanRegistry(Base):
    __tablename__ = "sim_pan_registry"
    pan_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    registered_name: Mapped[str] = mapped_column(String(160))
    holder_type: Mapped[str] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(16), server_default="active")


class SimGstRegistry(Base):
    __tablename__ = "sim_gst_registry"
    gstin: Mapped[str] = mapped_column(String(15), primary_key=True)
    legal_name: Mapped[str] = mapped_column(String(160))
    state_code: Mapped[str] = mapped_column(String(4))
    constitution: Mapped[str] = mapped_column(String(32))
    registration_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), server_default="active")


class SimUdyamRegistry(Base):
    __tablename__ = "sim_udyam_registry"
    udyam_number: Mapped[str] = mapped_column(String(24), primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(16))
    state_code: Mapped[str] = mapped_column(String(4))


class SimCompanyRegistry(Base):
    __tablename__ = "sim_company_registry"
    reg_number: Mapped[str] = mapped_column(String(24), primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(16), server_default="active")


class SimIdRegistry(Base):
    __tablename__ = "sim_id_registry"
    id_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    dob: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), server_default="active")


class FlowSession(Base):
    __tablename__ = "flow_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    flow_type: Mapped[str] = mapped_column(String(32))
    step: Mapped[str] = mapped_column(String(32))
    data: Mapped[dict] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(16), server_default="in_progress")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class OtpRecord(Base):
    __tablename__ = "otp_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    mobile: Mapped[str] = mapped_column(String(24), index=True)
    code: Mapped[str] = mapped_column(String(8))
    attempts: Mapped[int] = mapped_column(Integer, server_default="0")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner: Mapped[str] = mapped_column(
        ForeignKey("users.username", ondelete="CASCADE"), index=True
    )
    subject: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(1000))
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
