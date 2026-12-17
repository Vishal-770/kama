from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, DateTime, Float, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Entry(Base):
    __tablename__ = "entries"
    __table_args__ = (
        Index("ix_entries_account_created", "account_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    account_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("accounts.id", deferrable=True, initially="IMMEDIATE"),
        index=True,
    )
    person_id: Mapped[str | None] = mapped_column(String(64), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    initiated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    value_date: Mapped[date | None] = mapped_column(Date)
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    category: Mapped[str] = mapped_column(String(16), server_default="legacy")
    channel: Mapped[str] = mapped_column(
        String(32), server_default="OTHER", index=True
    )
    sub_channel: Mapped[str | None] = mapped_column(String(32))
    rail_reference: Mapped[str | None] = mapped_column(String(64))
    counterparty_id: Mapped[str | None] = mapped_column(String(64), index=True)
    counterparty_type: Mapped[str | None] = mapped_column(String(24))
    counterparty_vpa: Mapped[str | None] = mapped_column(String(80))
    counterparty_account_masked: Mapped[str | None] = mapped_column(String(32))
    counterparty_ifsc: Mapped[str | None] = mapped_column(String(11))
    description: Mapped[str | None] = mapped_column(String(255))
    narration_raw: Mapped[str | None] = mapped_column(String(255))
    narration_clean: Mapped[str | None] = mapped_column(String(255))
    mcc: Mapped[str | None] = mapped_column(String(8))
    merchant_id: Mapped[str | None] = mapped_column(String(64))
    merchant_name: Mapped[str | None] = mapped_column(String(120))
    balance_after: Mapped[int | None] = mapped_column(BigInteger)
    transfer_id: Mapped[int | None] = mapped_column(
        ForeignKey("transfers.id"), index=True
    )
    device_id: Mapped[str | None] = mapped_column(String(64), index=True)
    ip_hash: Mapped[str | None] = mapped_column(String(64))
    geo_lat: Mapped[float | None] = mapped_column(Float)
    geo_lon: Mapped[float | None] = mapped_column(Float)
    city: Mapped[str | None] = mapped_column(String(64))
    channel_app: Mapped[str | None] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(
        String(16), server_default="success", index=True
    )
    failure_reason_code: Mapped[str | None] = mapped_column(String(48))
    reversal_of: Mapped[int | None] = mapped_column(BigInteger)
    linked_txn_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    mandate_id: Mapped[str | None] = mapped_column(String(64))
    instrument_id: Mapped[str | None] = mapped_column(String(64))
    loan_id: Mapped[str | None] = mapped_column(String(64))
    group_id: Mapped[str | None] = mapped_column(String(64))
    wallet_id: Mapped[str | None] = mapped_column(String(64))
    card_id: Mapped[int | None] = mapped_column(BigInteger)
    dispute_id: Mapped[int | None] = mapped_column(BigInteger)
    batch_id: Mapped[str | None] = mapped_column(String(64))
    fee_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    tax_paise: Mapped[int] = mapped_column(BigInteger, server_default="0")
    source_tag: Mapped[str | None] = mapped_column(String(24))
    proof_flag: Mapped[bool | None] = mapped_column(Boolean)
    notify: Mapped[bool] = mapped_column(Boolean, server_default="true")
    fip_id: Mapped[str | None] = mapped_column(String(32))
