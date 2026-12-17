from datetime import date, datetime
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
    account_code: Literal[
        "A", "B", "C", "D", "E", "F", "G", "H", "W", "S", "L1", "L2", "L3"
    ] = "B"
    product_type: str = "regular_savings"
    holder_type: Literal["single", "joint", "group", "minor"] = "single"
    business_id: str | None = None


class Rename(Input):
    nickname: Nickname | None = None
    min_balance_rule: int | None = Field(default=None, ge=0, le=MAX_INT)
    overdraft_limit: int | None = Field(default=None, ge=0, le=MAX_INT)
    business_id: str | None = Field(default=None, min_length=1, max_length=64)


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
    account_code: str = "B"
    product_type: str = "regular_savings"
    holder_type: str = "single"
    kyc_level: str = "none"
    bank_name: str | None = None
    branch: str | None = None
    ifsc: str | None = None
    min_balance_rule: int | None = None
    overdraft_limit: int | None = None
    business_id: str | None = None
    opened_on: date | None = None
    status: str = "active"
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
