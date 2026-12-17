from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.views.banking import Input, Nickname, PositiveInt64


class CardCreate(Input):
    account_id: PositiveInt64
    label: Nickname
    network: Literal["VISA", "MASTERCARD", "RUPAY"] = "VISA"
    per_tx_limit: PositiveInt64 = 500_000
    daily_limit: PositiveInt64 = 2_000_000


class CardLimitsUpdate(Input):
    per_tx_limit: PositiveInt64
    daily_limit: PositiveInt64


class CardPurchase(Input):
    amount: PositiveInt64
    merchant: Nickname
    challenge_id: UUID | None = None


class CardInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    account_id: int
    owner: str
    label: str
    last4: str
    network: str
    expiry_month: int
    expiry_year: int
    status: str
    per_tx_limit: int
    daily_limit: int
    created_at: datetime
    updated_at: datetime
