from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.views.banking import Input, PositiveInt64


class BillerInfo(BaseModel):
    biller_id: str
    name: str
    category: Literal["electricity", "mobile", "broadband", "dth", "gas", "water"]
    sample_consumer_id: str
    min_amount: int
    max_amount: int


class BillPayCreate(Input):
    account_id: PositiveInt64
    biller_id: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=2, max_length=32, pattern=r"^[a-z0-9_-]+$"
        ),
    ]
    consumer_number: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            min_length=4,
            max_length=64,
            pattern=r"^[A-Za-z0-9._-]+$",
        ),
    ]
    amount: PositiveInt64
    challenge_id: UUID | None = None


class BillPaymentInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner: str
    account_id: int
    entry_id: int
    biller_id: str
    biller_name: str
    category: str
    consumer_number: str
    amount: int
    currency: Literal["INR"]
    reference_number: str
    status: str
    created_at: datetime
