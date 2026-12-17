from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.views.dashboard import Period


class RequestStatement(Period):
    from_date: date
    to_date: date
    format: Literal["pdf", "csv"]


class StatementInfo(BaseModel):
    id: int
    account_id: int
    currency: Literal["INR"] = "INR"
    from_date: date
    to_date: date
    format: Literal["pdf", "csv"]
    status: str
    opening_balance: int
    closing_balance: int
    created_at: datetime
