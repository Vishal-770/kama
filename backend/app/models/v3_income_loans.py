from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class CoopLedger(Base):
    __tablename__ = "coop_ledger"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    society_id: Mapped[str] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    member_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    recorded_date: Mapped[date] = mapped_column(Date)
    quantity_units: Mapped[int] = mapped_column(Integer)
    rate_paise: Mapped[int] = mapped_column(BigInteger)
    deduction_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    settled: Mapped[bool] = mapped_column(Boolean, server_default="false")


class ShgGroup(Base):
    __tablename__ = "shg_groups"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    group_type: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(120))
    group_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    contribution_amount: Mapped[int] = mapped_column(BigInteger)
    frequency: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    cycle_index: Mapped[int] = mapped_column(Integer, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ShgMember(Base):
    __tablename__ = "shg_members"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    group_id: Mapped[str] = mapped_column(
        ForeignKey("shg_groups.id", ondelete="CASCADE"), index=True
    )
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    role: Mapped[str] = mapped_column(String(16), server_default="member")
    rotation_order: Mapped[int] = mapped_column(Integer, server_default="0")
    status: Mapped[str] = mapped_column(String(16), server_default="active")


class PlatformEarning(Base):
    __tablename__ = "platform_earnings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    platform_id: Mapped[str] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    earning_date: Mapped[date] = mapped_column(Date)
    order_count: Mapped[int] = mapped_column(Integer)
    gross_paise: Mapped[int] = mapped_column(BigInteger)
    incentive_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    tip_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    penalty_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    tds_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    settled: Mapped[bool] = mapped_column(Boolean, server_default="false")


class Loan(Base):
    __tablename__ = "loans"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    loan_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    disbursal_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    lender_id: Mapped[str] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE")
    )
    loan_type: Mapped[str] = mapped_column(String(24))
    lender_type: Mapped[str] = mapped_column(String(16), server_default="bank")
    principal: Mapped[int] = mapped_column(BigInteger)
    rate_bps: Mapped[int] = mapped_column(Integer)
    tenure_months: Mapped[int] = mapped_column(Integer)
    emi_amount: Mapped[int] = mapped_column(BigInteger)
    outstanding: Mapped[int] = mapped_column(BigInteger)
    dpd: Mapped[int] = mapped_column(Integer, server_default="0")
    dpd_bucket: Mapped[str] = mapped_column(String(16), server_default="0")
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    disbursed_on: Mapped[date] = mapped_column(Date)


class LoanSchedule(Base):
    __tablename__ = "loan_schedules"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    loan_id: Mapped[str] = mapped_column(
        ForeignKey("loans.id", ondelete="CASCADE"), index=True
    )
    installment_no: Mapped[int] = mapped_column(Integer)
    due_date: Mapped[date] = mapped_column(Date)
    principal_part: Mapped[int] = mapped_column(BigInteger)
    interest_part: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16), server_default="due")


class Investment(Base):
    __tablename__ = "investments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    asset_type: Mapped[str] = mapped_column(String(24))
    symbol: Mapped[str] = mapped_column(String(32))
    units_x1000: Mapped[int] = mapped_column(BigInteger)
    invested_paise: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class InsurancePolicy(Base):
    __tablename__ = "insurance_policies"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    policy_type: Mapped[str] = mapped_column(String(24))
    premium_paise: Mapped[int] = mapped_column(BigInteger)
    sum_assured_paise: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    next_premium_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class FixedDeposit(Base):
    __tablename__ = "fixed_deposits"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    deposit_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )
    funding_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    deposit_type: Mapped[str] = mapped_column(String(8))
    principal: Mapped[int] = mapped_column(BigInteger)
    rate_bps: Mapped[int] = mapped_column(Integer)
    tenure_months: Mapped[int] = mapped_column(Integer)
    premature_break: Mapped[bool] = mapped_column(Boolean, server_default="false")
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    maturity_date: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class LoanApplication(Base):
    __tablename__ = "loan_applications"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    person_id: Mapped[str] = mapped_column(
        ForeignKey("persons.id", ondelete="CASCADE"), index=True
    )
    username: Mapped[str] = mapped_column(String(64), index=True)
    disbursal_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", ondelete="CASCADE")
    )
    loan_type: Mapped[str] = mapped_column(String(32))
    requested_amount_paise: Mapped[int] = mapped_column(BigInteger)
    tenure_months: Mapped[int] = mapped_column(Integer)
    purpose: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(16), server_default="pending", index=True)
    sanctioned_amount_paise: Mapped[int | None] = mapped_column(BigInteger)
    loan_id: Mapped[str | None] = mapped_column(String(64))
    manager_notes: Mapped[str | None] = mapped_column(String(500))
    reviewed_by: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
