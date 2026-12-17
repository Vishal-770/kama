from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.views.banking import Input

CleanMessage = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=1, max_length=1000, pattern=r"^[^\x00]+$"
    ),
]


class ActionContext(Input):
    source_message_id: int = Field(gt=0)
    chip_id: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_\-:]+$")


class AssistantChatRequest(Input):
    message: CleanMessage
    client_message_id: str | None = Field(
        default=None, min_length=1, max_length=128, pattern=r"^[!-~]+$"
    )
    action_context: ActionContext | None = None


class AssistantPreferenceUpdate(Input):
    occupation: str | None = Field(
        default=None, max_length=120, pattern=r"^[^\x00]*$"
    )
    financial_goal: str | None = Field(
        default=None, max_length=240, pattern=r"^[^\x00]*$"
    )
    preferred_language: str | None = Field(
        default=None, max_length=32, pattern=r"^[^\x00]*$"
    )


class SourceLink(BaseModel):
    id: str
    kind: Literal["bank_entry", "income_tx"]
    target_id: int
    label: str
    amount: int
    direction: Literal["credit", "debit"]
    created_at: datetime


class MemorySuggestion(BaseModel):
    field: Literal["occupation", "financial_goal", "preferred_language"]
    value: str
    prompt: str


class MetricItem(BaseModel):
    label: str
    value: str
    raw_paise: int | None = None
    sublabel: str | None = None
    badge: str | None = None
    provenance: Literal[
        "recorded", "simulated", "user_declared", "assumed", "calculated", "provisional"
    ] = "recorded"
    fact_id: str | None = None


class SummaryMetricsBlock(BaseModel):
    type: Literal["summary_metrics"] = "summary_metrics"
    title: str | None = None
    metrics: list[MetricItem] = Field(default_factory=list)


class BreakdownItem(BaseModel):
    key: str
    label: str
    value_paise: int
    formatted_value: str
    share_percent: str
    share_bps: int
    filter_action: str | None = None
    fact_id: str | None = None


class BreakdownChartBlock(BaseModel):
    type: Literal["breakdown_chart"] = "breakdown_chart"
    title: str
    subtitle: str | None = None
    total_paise: int
    formatted_total: str
    items: list[BreakdownItem] = Field(default_factory=list)


class TrendPoint(BaseModel):
    label: str
    period_key: str
    primary_paise: int | None = None
    secondary_paise: int | None = None
    formatted_primary: str
    formatted_secondary: str | None = None
    change_paise: int | None = None
    change_percent: str | None = None
    is_partial: bool = False
    is_missing: bool = False


class TrendChartBlock(BaseModel):
    type: Literal["trend_chart"] = "trend_chart"
    title: str
    subtitle: str | None = None
    chart_type: Literal["line", "paired_bar"] = "paired_bar"
    primary_label: str
    secondary_label: str | None = None
    series: list[TrendPoint] = Field(default_factory=list)


class TableRow(BaseModel):
    cells: list[str]
    action_text: str | None = None
    source_link_id: str | None = None
    highlight: bool = False


class TableBlock(BaseModel):
    type: Literal["table"] = "table"
    title: str
    columns: list[str]
    rows: list[TableRow] = Field(default_factory=list)


class TenureComparisonRow(BaseModel):
    tenure_years: int
    tenure_months: int
    monthly_emi_paise: int
    formatted_monthly_emi: str
    total_interest_paise: int
    formatted_total_interest: str
    target_monthly_income_paise: int
    formatted_target_monthly_income: str
    is_selected: bool = False


class LoanScenarioBlock(BaseModel):
    type: Literal["loan_scenario"] = "loan_scenario"
    principal_paise: int
    formatted_principal: str
    annual_rate_percent: str
    tenure_months: int
    budget_share_percent: str
    existing_monthly_emis_paise: int
    existing_emi_known: bool
    existing_emi_source: Literal["assumed_zero", "user_declared", "recorded_debt"]
    monthly_emi_paise: int
    formatted_monthly_emi: str
    formatted_monthly_emi_approx: str
    total_interest_paise: int
    formatted_total_interest: str
    total_repayment_paise: int
    formatted_total_repayment: str
    target_monthly_income_paise: int
    formatted_target_monthly_income: str
    formatted_target_monthly_income_approx: str
    baseline_monthly_income_paise: int | None = None
    formatted_baseline_monthly_income: str | None = None
    baseline_period_label: str | None = None
    baseline_complete_months: int = 0
    shortfall_paise: int | None = None
    formatted_shortfall: str | None = None
    tenure_comparisons: list[TenureComparisonRow] = Field(default_factory=list)
    sensitivity_notes: list[str] = Field(default_factory=list)
    disclosures: list[str] = Field(default_factory=list)


class ReviewTrailLeg(BaseModel):
    from_party: str
    to_party: str
    amount_paise: int
    formatted_amount: str
    timestamp: str | None = None
    source: str
    masked_reference: str | None = None
    reason: str
    is_missing_leg: bool = False


class ReviewTrailBlock(BaseModel):
    type: Literal["review_trail"] = "review_trail"
    title: str
    status: Literal["possible_circular_flow", "incomplete_trail", "review_item"]
    path_nodes: list[str] = Field(default_factory=list)
    legs: list[ReviewTrailLeg] = Field(default_factory=list)


class CalloutBlock(BaseModel):
    type: Literal["callout"] = "callout"
    tone: Literal["info", "warning", "assumption"] = "info"
    title: str
    body: str


AssistantBlock = Annotated[
    SummaryMetricsBlock
    | BreakdownChartBlock
    | TrendChartBlock
    | TableBlock
    | LoanScenarioBlock
    | ReviewTrailBlock
    | CalloutBlock,
    Field(discriminator="type"),
]


class FollowUpChip(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=80)
    action_text: str = Field(min_length=1, max_length=240)
    source_message_id: int | None = None
    kind: Literal["action", "compare", "chart", "drilldown", "assumption"] = "action"


class CoverageInfo(BaseModel):
    sources_connected: list[str] = Field(default_factory=list)
    missing_sources: list[str] = Field(default_factory=list)
    partial_evidence_paise: int = 0
    missing_cost_coverage: bool = False
    has_simulator_data: bool = False
    has_incomplete_trail: bool = False
    period_label: str | None = None
    is_partial_period: bool = False
    summary: str


class ConversationState(BaseModel):
    version: int = 2
    task: str | None = None
    scope: Literal["kama_account", "combined", "auto"] = "auto"
    period_month: str | None = None
    period_start: str | None = None
    period_end: str | None = None
    period_label: str | None = None
    compare_month: str | None = None
    compare_start: str | None = None
    compare_end: str | None = None
    compare_label: str | None = None
    filters: dict[str, Any] = Field(default_factory=dict)
    displayed_sources: list[SourceLink] = Field(default_factory=list)
    displayed_categories: list[dict[str, Any]] = Field(default_factory=list)
    loan_params: dict[str, Any] | None = None
    missing_inputs: list[str] = Field(default_factory=list)
    pending_offer: dict[str, Any] | None = None
    last_result_snapshot: dict[str, Any] | None = None
    clarification_message_id: int | None = None


class AssistantMessageItem(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    client_message_id: str | None = None
    resolved_intent: str | None = None
    period_month: str | None = None
    period_start: datetime | None = None
    period_end: datetime | None = None
    coverage_note: str | None = None
    used_fallback: bool = False
    clarification_needed: bool = False
    source_links: list[SourceLink] = Field(default_factory=list)
    memory_suggestion: MemorySuggestion | None = None
    structured_payload_version: int | None = None
    blocks: list[AssistantBlock] = Field(default_factory=list)
    follow_ups: list[FollowUpChip] = Field(default_factory=list)
    spoken_summary: str | None = None
    coverage: CoverageInfo | None = None
    as_of: datetime | None = None
    result_ref: str | None = None
    created_at: datetime


class AssistantChatResponse(BaseModel):
    user_message: AssistantMessageItem
    assistant_message: AssistantMessageItem


class AssistantHistoryResponse(BaseModel):
    messages: list[AssistantMessageItem]


class AssistantPreferencesResponse(BaseModel):
    occupation: str | None = None
    financial_goal: str | None = None
    preferred_language: str | None = None
    updated_at: datetime | None = None
