from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class TxnLabel(Base):
    __tablename__ = "txn_labels"
    __table_args__ = {"schema": "truth"}

    txn_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    run_id: Mapped[str | None] = mapped_column(String(64), index=True)
    true_class: Mapped[str] = mapped_column(String(8))
    true_subtype: Mapped[str | None] = mapped_column(String(32))
    true_income_source_id: Mapped[str | None] = mapped_column(String(64))
    is_fraud: Mapped[bool] = mapped_column(Boolean, server_default="false")
    fraud_pattern: Mapped[str | None] = mapped_column(String(48))
    fraud_group_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class PersonTruth(Base):
    __tablename__ = "person_truth"
    __table_args__ = {"schema": "truth"}

    person_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    run_id: Mapped[str | None] = mapped_column(String(64), index=True)
    persona: Mapped[str] = mapped_column(String(48))
    true_monthly_income_series: Mapped[dict] = mapped_column(JSONB)
    true_lean_month_floor_paise: Mapped[int] = mapped_column(BigInteger)
    true_obligations_paise: Mapped[int] = mapped_column(BigInteger)
    will_default: Mapped[bool] = mapped_column(Boolean, server_default="false")
    months_simulated: Mapped[int] = mapped_column(Integer, server_default="12")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
