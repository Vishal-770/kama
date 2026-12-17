from datetime import date, datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (
        CheckConstraint(
            "currency IS NOT NULL AND currency = 'INR'", name="accounts_inr"
        ),
        UniqueConstraint(
            "owner",
            "currency",
            "account_code",
            "product_type",
            name="OWNER_CURRENCY_CODE_PRODUCT_KEY",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner: Mapped[str | None] = mapped_column(
        String(255), ForeignKey("users.username"), index=True
    )
    person_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("persons.id", ondelete="SET NULL"), index=True
    )
    account_code: Mapped[str] = mapped_column(String(4), server_default="B")
    product_type: Mapped[str] = mapped_column(
        String(32), server_default="regular_savings"
    )
    holder_type: Mapped[str] = mapped_column(String(16), server_default="single")
    kyc_level: Mapped[str] = mapped_column(String(16), server_default="min")
    opened_on: Mapped[date | None] = mapped_column(Date)
    bank_name: Mapped[str] = mapped_column(String(64), server_default="Kama Bank")
    branch: Mapped[str | None] = mapped_column(String(64))
    ifsc: Mapped[str] = mapped_column(String(11), server_default="KAMA0000001")
    min_balance_rule: Mapped[int | None] = mapped_column(BigInteger)
    overdraft_limit: Mapped[int] = mapped_column(BigInteger, server_default="0")
    linked_mobile_hash: Mapped[str | None] = mapped_column(String(64))
    business_id: Mapped[str | None] = mapped_column(String(64))
    balance: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    currency: Mapped[str] = mapped_column(String(3), server_default="INR")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    account_number: Mapped[UUID] = mapped_column(
        unique=True, server_default=func.gen_random_uuid()
    )
    nickname: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    status_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_activity_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )
