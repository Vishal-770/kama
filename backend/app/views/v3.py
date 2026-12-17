from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.views.banking import Input, PositiveInt64


class PersonUpdate(Input):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    dob: date | None = None
    state: str | None = Field(default=None, max_length=64)
    district: str | None = Field(default=None, max_length=64)
    pin_code: str | None = Field(default=None, max_length=12)
    language: str | None = Field(default=None, max_length=16)
    occupation_tag: str | None = Field(default=None, max_length=48)
    income_pattern: Literal[
        "steady", "seasonal", "per_task", "group", "benefit_based", "mixed"
    ] | None = None
    dependants_count: int | None = Field(default=None, ge=0, le=50)
    household_size: int | None = Field(default=None, ge=1, le=50)
    address_line: str | None = Field(default=None, max_length=255)


class PersonInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str | None
    household_id: str | None
    full_name: str
    dob: date | None
    state: str | None
    district: str | None
    pin_code: str | None
    language: str
    occupation_tag: str | None
    income_pattern: str
    dependants_count: int
    household_size: int
    kyc_level: str
    address_line: str | None


class HouseholdCreate(Input):
    name: str | None = Field(default=None, max_length=120)


class PersonLinkCreate(Input):
    target_person_id: str = Field(min_length=4, max_length=64)
    relation: Literal["spouse", "parent", "child", "sibling", "employer", "co_partner"]
    scope: str = Field(default="income_view", max_length=32)


class UpiLiteAmount(Input):
    account_id: PositiveInt64
    amount: PositiveInt64


class UpiLitePay(Input):
    account_id: PositiveInt64
    vpa: str = Field(min_length=5, max_length=80)
    amount: PositiveInt64


class UpiLiteAccount(Input):
    account_id: PositiveInt64


class CircleCreate(Input):
    account_id: PositiveInt64
    secondary_username: str = Field(min_length=3, max_length=255)
    per_tx_limit: PositiveInt64
    total_limit: PositiveInt64
    expires_hours: int = Field(default=168, ge=1, le=720)


class CirclePay(Input):
    vpa: str = Field(min_length=5, max_length=80)
    amount: PositiveInt64


class CashOpCreate(Input):
    account_id: PositiveInt64
    amount: PositiveInt64
    channel_app: Literal["branch", "cdm", "agent", "atm"] = "branch"
    point_code: str | None = Field(default=None, max_length=32)


class ChequeIssue(Input):
    issuer_account_id: PositiveInt64
    cheque_no: str = Field(min_length=4, max_length=24)
    amount: PositiveInt64


class ChequeDeposit(Input):
    payee_account_id: PositiveInt64
    cheque_no: str = Field(min_length=4, max_length=24)


class WalletCreate(Input):
    account_id: PositiveInt64
    provider: str = Field(default="KamaPay", max_length=32)


class WalletMove(Input):
    amount: PositiveInt64
    source_tag: Literal["own_money", "customer_money"] = "own_money"


class LoanApply(Input):
    disbursal_account_id: PositiveInt64
    lender_code: str = Field(default="KAMA_MFI", max_length=32)
    loan_type: Literal["personal", "vehicle", "gold", "microfinance", "jlg", "kcc"] = "personal"
    principal: PositiveInt64
    tenure_months: int = Field(ge=1, le=120)
    rate_bps: int = Field(default=1400, ge=0, le=5000)


class DepositOpen(Input):
    funding_account_id: PositiveInt64
    principal: PositiveInt64
    tenure_months: int = Field(ge=1, le=120)


class InvestmentTrade(Input):
    account_id: PositiveInt64
    asset_type: Literal["mutual_fund", "stock", "gold", "crypto"]
    symbol: str = Field(min_length=1, max_length=32)
    units_x1000: PositiveInt64
    amount_paise: PositiveInt64


class ShgGroupCreate(Input):
    group_type: Literal["shg", "chit", "rosca"]
    name: str = Field(min_length=2, max_length=120)
    contribution_amount: PositiveInt64
    frequency: Literal["weekly", "monthly"] = "monthly"


class AaConsentCreate(Input):
    purpose: str = Field(min_length=3, max_length=64)
    fi_types: list[str] = Field(default_factory=lambda: ["DEPOSIT"])
    fip_ids: list[str] = Field(default_factory=lambda: ["KAMA"])
    date_from: datetime
    date_to: datetime
    expires_hours: int = Field(default=24, ge=1, le=720)


class ConfirmationCreate(Input):
    payee_person_id: str = Field(min_length=4, max_length=64)
    amount: PositiveInt64
    paid_date: date


class SelfDeclaredCashCreate(Input):
    amount: PositiveInt64
    received_date: date
    note: str | None = Field(default=None, max_length=255)


class IdentityDocCreate(Input):
    doc_type: Literal[
        "aadhaar_type_id",
        "pan",
        "voter_id",
        "driving_licence",
        "passport",
        "birth_certificate",
        "other",
    ]
    number: str = Field(min_length=4, max_length=32)
    name_on_document: str = Field(min_length=1, max_length=120)
    dob_on_document: date | None = None
    issuer_state: str | None = Field(default=None, max_length=64)
    is_primary_proof: bool = False


class BusinessProfileCreate(Input):
    legal_name: str = Field(min_length=2, max_length=160)
    trade_name: str | None = Field(default=None, max_length=160)
    constitution: Literal[
        "individual",
        "proprietorship",
        "partnership",
        "llp",
        "private_limited",
        "public_limited",
        "huf",
        "trust",
        "society",
        "cooperative_society",
        "shg",
        "other",
    ]
    entity_pan: str | None = Field(default=None, max_length=16)
    gstin: str | None = Field(default=None, max_length=15)
    udyam_number: str | None = Field(default=None, max_length=24)
    cin: str | None = Field(default=None, max_length=24)
    state: str | None = Field(default=None, max_length=64)
    primary_mcc: str | None = Field(default=None, max_length=8)
    declared_monthly_sales_paise: int | None = Field(default=None, ge=0)


# Simulator inputs
class ClockAdvance(Input):
    days: int = Field(default=0, ge=0, le=3650)
    hours: int = Field(default=0, ge=0, le=87600)
    minutes: int = Field(default=0, ge=0, le=5256000)


class PersonaGenRequest(Input):
    persona_name: str = Field(min_length=2, max_length=48)
    seed: int = Field(default=42, ge=1)
    months: int = Field(default=12, ge=1, le=36)


class PopulationGenRequest(Input):
    persona_mix: dict[str, float]
    count: int = Field(ge=1, le=10000)
    seed: int = Field(default=42, ge=1)
    dataset_role: Literal["train", "holdout", "demo"] = "train"
    months: int = Field(default=12, ge=1, le=36)


class FraudInjectRequest(Input):
    pattern: str = Field(min_length=2, max_length=48)
    account_id: PositiveInt64
    seed: int = Field(default=101, ge=1)
    intensity: int = Field(default=3, ge=1, le=20)
