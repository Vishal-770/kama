from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Transfer(Base):
    __tablename__ = "transfers"
    __table_args__ = (Index("ix_transfers_from_to", "from_account_id", "to_account_id"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    from_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", deferrable=True, initially="IMMEDIATE"), index=True
    )

    to_account_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("accounts.id", deferrable=True, initially="IMMEDIATE"), index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
