from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.views.banking import Input, Nickname, PositiveInt64

IfscCode = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_upper=True,
        min_length=11,
        max_length=11,
        pattern=r"^[A-Z]{4}0[A-Z0-9]{6}$",
    ),
]

ExternalAccountNumber = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=9,
        max_length=18,
        pattern=r"^\d{9,18}$",
    ),
]


class IfscDetails(BaseModel):
    ifsc: str
    bank_code: str
    bank_name: str
    branch: str
    city: str
    imps_supported: bool = True
    neft_supported: bool = True
    rtgs_supported: bool = True


class ExternalTransferCreate(Input):
    from_account_id: PositiveInt64
    beneficiary_name: Nickname
    account_number: ExternalAccountNumber
    ifsc: IfscCode
    rail: Literal["IMPS", "NEFT", "RTGS"] = "IMPS"
    amount: PositiveInt64
    description: str | None = Field(default=None, max_length=255, pattern=r"^[^\x00]*$")
    challenge_id: UUID | None = None


class ExternalTransferInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner: str
    from_account_id: int
    entry_id: int
    beneficiary_name: str
    account_number_last4: str
    ifsc: str
    bank_name: str
    rail: str
    amount: int
    currency: Literal["INR"]
    utr: str
    description: str | None
    status: str
    created_at: datetime
