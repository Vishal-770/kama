from datetime import UTC, date, datetime, time
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.views.banking import AccountInfo, Input, Transaction


class Period(Input):
    from_date: date = Field(
        default_factory=lambda: datetime.now(UTC).date().replace(day=1)
    )
    to_date: date = Field(default_factory=lambda: datetime.now(UTC).date())

    @model_validator(mode="after")
    def ordered(self):
        if self.from_date > self.to_date or self.to_date > datetime.now(UTC).date():
            raise ValueError("Choose an ordered date range ending no later than today")
        return self

    @property
    def start(self):
        return datetime.combine(self.from_date, time.min, UTC)

    @property
    def end(self):
        return datetime.combine(self.to_date, time.max, UTC)


class Dashboard(BaseModel):
    currency: Literal["INR"] = "INR"
    total_balance: int
    accounts: list[AccountInfo]
    recent_transactions: list[Transaction]


class Summary(BaseModel):
    currency: Literal["INR"] = "INR"
    from_date: date
    to_date: date


class Cashflow(Summary):
    incoming: int
    simulated_deposits: int
    outgoing: int
    net_change: int


class Spending(Summary):
    total: int
    categories: dict[str, int]
