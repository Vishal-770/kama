from datetime import datetime

from pydantic import Field, model_validator

from app.views.auth import Profile
from app.views.banking import Input


class ProfileUpdate(Input):
    full_name: str | None = Field(None, max_length=120, pattern=r"^[^\x00]+$")
    phone_number: str | None = Field(None, pattern=r"^\+[1-9][0-9]{6,14}$")

    @model_validator(mode="after")
    def validate_fields(self):
        if not self.model_fields_set:
            raise ValueError("Provide a name or phone number")
        if self.full_name is not None:
            self.full_name = self.full_name.strip()
            if not self.full_name:
                raise ValueError("Name cannot be blank")
        return self


class UserProfile(Profile):
    full_name: str | None
    phone_number: str | None
    updated_at: datetime
    avatar_url: str | None
