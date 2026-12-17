from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr

Client = Literal["web", "mobile"]
Password = Annotated[SecretStr, Field(min_length=15, max_length=256)]


class Register(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,255}$")
    email: EmailStr = Field(max_length=255)
    password: Password


class Login(BaseModel):
    identifier: str = Field(min_length=1, max_length=255)
    password: SecretStr = Field(max_length=256)


class Refresh(BaseModel):
    refresh_token: SecretStr = Field(max_length=128)


class PasswordChange(BaseModel):
    current_password: SecretStr = Field(max_length=256)
    new_password: Password


class Tokens(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_token: str | None = None


class Profile(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    username: str
    email: str
    created_at: datetime | None


class SessionInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    client: Client
    user_agent: str
    client_ip: str | None
    created_at: datetime
    expires_at: datetime
