from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.views.banking import Input, PositiveInt64

UsernameInput = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=255, pattern=r"^[^\x00]+$"
    ),
]


class PaymentRequestCreate(Input):
    payer_username: UsernameInput
    requester_account_id: PositiveInt64
    amount: PositiveInt64
    description: str | None = Field(default=None, max_length=255, pattern=r"^[^\x00]*$")
    expires_in_hours: int = Field(default=24, ge=1, le=168)


class PaymentRequestPay(Input):
    from_account_id: PositiveInt64
    challenge_id: UUID | None = None


class PaymentRequestInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    requester_username: str
    requester_account_id: int
    payer_username: str
    amount: int
    currency: Literal["INR"]
    description: str | None
    status: str
    transfer_id: int | None
    expires_at: datetime
    created_at: datetime
    responded_at: datetime | None
