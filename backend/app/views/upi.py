from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.views.banking import Input, PositiveInt64

VpaString = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        min_length=7,
        max_length=80,
        pattern=r"^[a-z0-9][a-z0-9._-]{1,48}@kama$",
    ),
]


class UpiHandleCreate(Input):
    account_id: PositiveInt64
    vpa: VpaString
    is_primary: bool = False


class UpiHandleInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner: str
    account_id: int
    vpa: str
    is_primary: bool
    status: str
    created_at: datetime


class UpiResolution(BaseModel):
    vpa: str
    account_id: int
    username: str
    full_name: str | None = None
    currency: Literal["INR"] = "INR"


class UpiQrCreate(Input):
    vpa: VpaString
    amount: PositiveInt64 | None = None
    note: str | None = Field(default=None, max_length=120, pattern=r"^[^\x00]*$")
    reference: str | None = Field(
        default=None, max_length=40, pattern=r"^[A-Za-z0-9_-]+$"
    )


class UpiQrPayload(BaseModel):
    uri: str
    vpa: str
    payee_name: str
    amount: int | None = None
    currency: Literal["INR"] = "INR"
    note: str | None = None
    reference: str | None = None


class UpiQrParseRequest(Input):
    uri: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=10, max_length=512),
    ]


class UpiQrParsed(BaseModel):
    vpa: str
    payee_name: str | None = None
    amount: int | None = None
    currency: Literal["INR"] = "INR"
    note: str | None = None
    reference: str | None = None
    resolved_account_id: int | None = None
    resolved_username: str | None = None


class UpiPay(Input):
    from_account_id: PositiveInt64
    vpa: VpaString
    amount: PositiveInt64
    description: str | None = Field(default=None, max_length=255, pattern=r"^[^\x00]*$")
    challenge_id: UUID | None = None
