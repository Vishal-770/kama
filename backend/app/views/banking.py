from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

MAX_INT = 2**63 - 1
PositiveInt64 = Annotated[int, Field(strict=True, gt=0, le=MAX_INT)]
Category = Literal["deposit", "withdrawal", "transfer", "legacy"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


Nickname = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=64, pattern=r"^[^\x00]+$"
    ),
]


class OpenAccount(Input):
    nickname: Nickname | None = None


class Rename(Input):
    nickname: Nickname


class Cash(Input):
    account_id: PositiveInt64
    amount: PositiveInt64


class Payment(Input):
    from_account_id: PositiveInt64
    to_account_id: PositiveInt64
    amount: PositiveInt64
    description: str | None = Field(default=None, max_length=255, pattern=r"^[^\x00]*$")
    challenge_id: UUID | None = None


class Balance(BaseModel):
    balance: int
    currency: Literal["INR"]


class AccountInfo(Balance):
    id: int
    account_number: UUID
    owner: str
    nickname: str | None
    status: str
    created_at: datetime
    updated_at: datetime


class Recipient(BaseModel):
    account_id: int
    username: str
    currency: Literal["INR"] = "INR"


class Preview(Recipient):
    amount: int


class TransferInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    reference_number: UUID
    from_account_id: int
    to_account_id: int
    amount: int
    currency: Literal["INR"]
    description: str | None
    status: str
    created_at: datetime


class Transaction(BaseModel):
    id: int
    account_id: int
    currency: Literal["INR"] = "INR"
    amount: int
    type: Literal["credit", "debit"]
    category: Category
    description: str | None
    balance_after: int | None
    transfer_id: int | None
    reference_number: UUID | None
    created_at: datetime


class Page[T](BaseModel):
    items: list[T]
    next_cursor: int | None
    has_more: bool
