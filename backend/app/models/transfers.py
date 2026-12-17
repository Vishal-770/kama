from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Transfer(Base):
    __tablename__ = "transfers"
    __table_args__ = (
        CheckConstraint(
            "currency IS NOT NULL AND currency = 'INR'", name="transfers_inr"
        ),
        Index("ix_transfers_from_to", "from_account_id", "to_account_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    from_account_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("accounts.id", deferrable=True, initially="IMMEDIATE"),
        index=True,
    )

    to_account_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("accounts.id", deferrable=True, initially="IMMEDIATE"),
        index=True,
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    reference_number: Mapped[UUID] = mapped_column(
        unique=True, server_default=func.gen_random_uuid()
    )
    currency: Mapped[str | None] = mapped_column(String(3), server_default="INR")
    description: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(16), server_default="completed")
