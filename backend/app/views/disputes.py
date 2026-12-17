from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.views.banking import Input, PositiveInt64

ReasonText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=4, max_length=255, pattern=r"^[^\x00]+$"
    ),
]


class DisputeCreate(Input):
    entry_id: PositiveInt64
    reason: ReasonText


class DisputeResolve(Input):
    resolution: Literal["refund", "reject"]
    note: ReasonText | None = None


class DisputeInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner: str
    account_id: int
    entry_id: int
    refund_entry_id: int | None
    reason: str
    amount: int
    currency: Literal["INR"]
    status: str
    resolution_note: str | None
    created_at: datetime
    resolved_at: datetime | None
