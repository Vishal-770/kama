from datetime import datetime

from pydantic import BaseModel, Field

from app.views.banking import PositiveInt64, Rename


class SaveRecipient(Rename):
    recipient_account_id: PositiveInt64
    username: str = Field(min_length=1, max_length=255, pattern=r"^[a-zA-Z0-9_]+$")


class SavedRecipient(BaseModel):
    id: int
    recipient_account_id: int
    username: str
    masked_account_number: str
    nickname: str
    status: str
    created_at: datetime
