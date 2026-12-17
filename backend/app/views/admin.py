from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class AdminLoginRequest(BaseModel):
    email: str
    password: str
    role: Literal["PLATFORM_ADMIN", "INSTITUTIONAL_REVIEWER"] | None = None


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    email: str
    full_name: str
    role: Literal["PLATFORM_ADMIN", "INSTITUTIONAL_REVIEWER"]


class CustomerSummaryItem(BaseModel):
    person_id: str
    username: str | None
    full_name: str
    occupation_tag: str | None
    income_pattern: str
    kyc_level: str
    state: str | None
    district: str | None
    account_count: int
    total_liquid_paise: int
    active_loan_count: int
    max_dpd: int
    open_conflict_count: int
    business_names: list[str]
    tx_count: int
    quick_risk_tier: str


class LoanDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "HOLD", "REJECT"]
    loan_type: str = "working_capital"
    principal_paise: int = Field(default=0, ge=0)
    tenure_months: int = Field(default=12, ge=1, le=120)
    rate_bps: int = Field(default=1250, ge=100, le=3600)
    notes: str = Field(default="", max_length=500)
    application_id: str | None = None


class LoanRequestNotificationItem(BaseModel):
    id: str
    person_id: str
    username: str
    full_name: str
    kyc_level: str
    disbursal_account_id: int
    loan_type: str
    requested_amount_paise: int
    sanctioned_amount_paise: int | None = None
    tenure_months: int
    purpose: str | None = None
    status: str
    manager_notes: str | None = None
    created_at: datetime


class LoanDecisionResponse(BaseModel):
    person_id: str
    decision: str
    loan_id: str | None = None
    loan_account_id: int | None = None
    emi_paise: int | None = None
    disbursed_to_account_id: int | None = None
    message: str


class AssessmentResponse(BaseModel):
    person: dict[str, Any]
    accounts: list[dict[str, Any]]
    businesses: list[dict[str, Any]]
    identity_conflicts: list[dict[str, Any]]
    loans: list[dict[str, Any]]
    transaction_count: int
    graph_data: dict[str, Any]
    layer1_fraud: dict[str, Any]
    layer2_income: dict[str, Any]
    layer3_underwriting: dict[str, Any]
