from datetime import datetime

from pydantic import BaseModel


class Alert(BaseModel):
    id: int
    event: str
    entry_id: int
    created_at: datetime
    read_at: datetime | None


class Unread(BaseModel):
    count: int
