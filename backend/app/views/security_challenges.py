from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.views.banking import Input, PositiveInt64

PinCode = Annotated[str, StringConstraints(pattern=r"^\d{4,6}$")]


class PinSet(Input):
    pin: PinCode
    current_pin: PinCode | None = None


class PinStatus(BaseModel):
    has_pin: bool
    locked_until: datetime | None = None
    updated_at: datetime | None = None


class ChallengeCreate(Input):
    operation: Literal[
        "transfer",
        "payment_request_pay",
        "card_purchase",
        "upi_pay",
        "bill_pay",
        "external_transfer",
        "mandate_execute",
    ]
    from_account_id: PositiveInt64 | None = None
    to_account_id: PositiveInt64 | None = None
    request_id: PositiveInt64 | None = None
    card_id: PositiveInt64 | None = None
    mandate_id: PositiveInt64 | None = None
    vpa: str | None = None
    biller_id: str | None = None
    ifsc: str | None = None
    amount: PositiveInt64
    currency: Literal["INR"] = "INR"


class ChallengeVerify(Input):
    pin: PinCode


class ChallengeInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    operation: str
    status: str
    expires_at: datetime
    verified_at: datetime | None
    consumed_at: datetime | None
    created_at: datetime
