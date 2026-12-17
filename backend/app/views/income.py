from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.views.banking import Input, PositiveInt64

SourceType = Literal["bank_sms", "gpay_notification", "bank_simulator"]
ClientImportSourceType = Literal["bank_sms", "gpay_notification"]
Direction = Literal["credit", "debit"]
TimePrecision = Literal["exact", "date_only", "observed_only"]
ReferenceType = Literal[
    "upi_ref", "utr", "transfer_ref", "imps_ref", "neft_ref", "bank_ref", "other"
]
Purpose = Literal[
    "salary",
    "sales",
    "gig_payout",
    "freelance",
    "business_cost",
    "household_spend",
    "debt_payment",
    "loan_received",
    "repayment_received",
    "gift_received",
    "own_account_transfer",
    "cash_deposit",
    "refund",
    "reversal",
    "unknown_credit",
    "unknown_debit",
    "possible_duplicate",
    "possible_return",
]


class ObservationInput(Input):
    source_type: ClientImportSourceType
    source_record_id: str = Field(min_length=1, max_length=128, pattern=r"^[^\x00]+$")
    supersedes_source_record_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[^\x00]+$"
    )
    direction: Direction
    amount: PositiveInt64
    currency: Literal["INR"] = "INR"
    reference_type: ReferenceType | None = None
    reference_value: str | None = Field(
        default=None, max_length=64, pattern=r"^[^\x00]*$"
    )
    transaction_at: datetime | None = None
    time_precision: TimePrecision = "observed_only"
    observed_at: datetime
    institution: str | None = Field(default=None, max_length=64, pattern=r"^[^\x00]*$")
    account_hint: str | None = Field(default=None, max_length=64, pattern=r"^[^\x00]*$")
    counterparty_hint: str | None = Field(
        default=None, max_length=128, pattern=r"^[^\x00]*$"
    )
    payment_method: str | None = Field(
        default=None, max_length=32, pattern=r"^[^\x00]*$"
    )
    source_classification: str | None = Field(
        default=None, max_length=32, pattern=r"^[^\x00]*$"
    )
    hint_purpose: Purpose | None = None
    hint_label: str | None = Field(default=None, max_length=80, pattern=r"^[^\x00]*$")


class IncomeImportRequest(Input):
    client_batch_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[^\x00]+$"
    )
    observations: list[ObservationInput] = Field(default_factory=list, max_length=500)
    include_simulator: bool = True


class CorrectionInput(Input):
    purpose: Purpose
    earning_source_label: str | None = Field(
        default=None, max_length=80, pattern=r"^[^\x00]*$"
    )
    resolve_review: bool = True
    note: str | None = Field(default=None, max_length=255, pattern=r"^[^\x00]*$")
    linked_transaction_id: int | None = Field(default=None, gt=0)


class IncomeImportResult(BaseModel):
    imported_count: int
    reconciled_count: int
    duplicate_count: int
    review_count: int
    simulator_synced_count: int
    transaction_ids: list[int]


class ObservationItem(BaseModel):
    id: int
    source_type: SourceType
    source_record_id: str
    direction: Direction
    amount: int
    currency: Literal["INR"] = "INR"
    reference_type: str | None
    masked_reference: str | None
    transaction_at: datetime | None
    time_precision: TimePrecision
    observed_at: datetime
    institution: str | None
    account_hint: str | None
    counterparty_hint: str | None
    payment_method: str | None
    source_classification: str | None
    simulator_entry_id: int | None
    simulator_transfer_id: int | None


class CorrectionItem(BaseModel):
    id: int
    changed_by: str
    previous_purpose: str
    new_purpose: str
    previous_label: str | None
    new_label: str | None
    note: str | None
    created_at: datetime


class IncomeTransactionItem(BaseModel):
    id: int
    currency: Literal["INR"] = "INR"
    direction: Direction
    amount: int
    transaction_at: datetime
    time_precision: TimePrecision
    primary_source: SourceType
    evidence_status: str
    is_supported: bool
    purpose: Purpose
    earning_source_label: str | None
    rule_purpose: str
    is_user_corrected: bool
    review_status: str
    review_reason: str | None
    reference_type: str | None
    masked_reference: str | None
    account_hint: str | None
    counterparty_hint: str | None
    linked_transaction_id: int | None
    duplicate_group_id: str | None
    observation_count: int


class IncomeTransactionDetail(IncomeTransactionItem):
    observations: list[ObservationItem]
    corrections: list[CorrectionItem]
    linked_transaction: IncomeTransactionItem | None = None


class IncomeSummary(BaseModel):
    month: str
    timezone: Literal["Asia/Kolkata"] = "Asia/Kolkata"
    currency: Literal["INR"] = "INR"
    period_start: datetime
    period_end: datetime
    total_bank_credits: int
    gross_earnings: int
    supported_earnings: int
    unsupported_earnings: int
    business_costs: int
    estimated_net_earnings: int
    other_movement_total: int
    review_total: int
    household_spending: int
    debt_payments: int
    transfer_pair_offset: int
    consolidated_cash_flow: int
    refund_adjustments_net: int
    exact_timestamp_count: int
    date_only_timestamp_count: int
    observed_only_timestamp_count: int
    missing_cost_coverage: bool
    partial_evidence_coverage: bool
    gross_earnings_ids: list[int]
    supported_earnings_ids: list[int]
    business_cost_ids: list[int]
    other_movement_ids: list[int]
    review_ids: list[int]


class GraphBucketNode(BaseModel):
    key: str
    label: str
    amount: int
    supported_amount: int
    transaction_count: int
    evidence_summary: str
    transaction_ids: list[int]


class CircularFlowLeg(BaseModel):
    transaction_id: int | None
    direction: Direction | None
    amount: int
    timestamp: datetime | None
    time_precision: TimePrecision | None
    source: str | None
    masked_reference: str | None
    from_label: str
    to_label: str
    reason: str
    is_missing_leg: bool


class CircularFlowCase(BaseModel):
    case_id: str
    status: Literal["possible_circular_flow", "incomplete_trail"]
    returning_transaction_id: int
    amount: int
    path_nodes: list[str]
    summary: str
    legs: list[CircularFlowLeg]


class DuplicateGroupItem(BaseModel):
    group_id: str
    amount: int
    reason: str
    transaction_ids: list[int]


class EarningsGraphView(BaseModel):
    sources: list[GraphBucketNode]
    gross_earnings: int
    supported_earnings: int
    business_costs: int
    estimated_net_earnings: int
    cost_items: list[GraphBucketNode]
    transactions: list[IncomeTransactionItem]


class OtherMovementView(BaseModel):
    buckets: list[GraphBucketNode]
    total_other_movement: int
    transfer_pair_offset: int
    consolidated_cash_flow: int
    transactions: list[IncomeTransactionItem]


class ReviewGraphView(BaseModel):
    unknown_items: list[IncomeTransactionItem]
    duplicate_groups: list[DuplicateGroupItem]
    unresolved_adjustments: list[IncomeTransactionItem]
    circular_flows: list[CircularFlowCase]
    review_total: int
    transactions: list[IncomeTransactionItem]


class IncomeGraphResponse(BaseModel):
    summary: IncomeSummary
    earnings_view: EarningsGraphView
    other_movement_view: OtherMovementView
    review_view: ReviewGraphView
