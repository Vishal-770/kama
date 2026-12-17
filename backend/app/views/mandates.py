from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.views.banking import Input, Nickname, PositiveInt64


class MandateCreate(Input):
    from_account_id: PositiveInt64
    to_account_id: PositiveInt64
    payee_label: Nickname
    amount: PositiveInt64
    frequency: Literal["daily", "weekly", "monthly", "one_time"]
    start_at: datetime | None = None


class MandateExecute(Input):
    challenge_id: UUID | None = None


class MandateInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner: str
    from_account_id: int
    to_account_id: int
    payee_label: str
    amount: int
    currency: Literal["INR"]
    frequency: str
    status: str
    next_run_at: datetime
    last_run_at: datetime | None
    execution_count: int
    created_at: datetime
    updated_at: datetime
