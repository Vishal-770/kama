export type IncomeSourceType = "bank_sms" | "gpay_notification" | "bank_simulator";
export type IncomeDirection = "credit" | "debit";
export type TimePrecision = "exact" | "date_only" | "observed_only";

export type IncomePurpose =
  | "salary"
  | "sales"
  | "gig_payout"
  | "freelance"
  | "business_cost"
  | "household_spend"
  | "debt_payment"
  | "loan_received"
  | "repayment_received"
  | "gift_received"
  | "own_account_transfer"
  | "cash_deposit"
  | "refund"
  | "reversal"
  | "unknown_credit"
  | "unknown_debit"
  | "possible_duplicate"
  | "possible_return";

export interface ObservationInput {
  source_type: "bank_sms" | "gpay_notification";
  source_record_id: string;
  supersedes_source_record_id?: string | null;
  direction: IncomeDirection;
  amount: number;
  currency: "INR";
  reference_type?:
    | "upi_ref"
    | "utr"
    | "transfer_ref"
    | "imps_ref"
    | "neft_ref"
    | "bank_ref"
    | "other"
    | null;
  reference_value?: string | null;
  transaction_at?: string | null;
  time_precision: TimePrecision;
  observed_at: string;
  institution?: string | null;
  account_hint?: string | null;
  counterparty_hint?: string | null;
  payment_method?: string | null;
  source_classification?: string | null;
  hint_purpose?: IncomePurpose | null;
  hint_label?: string | null;
}

export interface IncomeImportResult {
  imported_count: number;
  reconciled_count: number;
  duplicate_count: number;
  review_count: number;
  simulator_synced_count: number;
  transaction_ids: number[];
}

export interface ObservationItem {
  id: number;
  source_type: IncomeSourceType;
  source_record_id: string;
  direction: IncomeDirection;
  amount: number;
  currency: "INR";
  reference_type: string | null;
  masked_reference: string | null;
  transaction_at: string | null;
  time_precision: TimePrecision;
  observed_at: string;
  institution: string | null;
  account_hint: string | null;
  counterparty_hint: string | null;
  payment_method: string | null;
  source_classification: string | null;
  simulator_entry_id: number | null;
  simulator_transfer_id: number | null;
}

export interface CorrectionItem {
  id: number;
  changed_by: string;
  previous_purpose: string;
  new_purpose: string;
  previous_label: string | null;
  new_label: string | null;
  note: string | null;
  created_at: string;
}

export interface IncomeTransactionItem {
  id: number;
  currency: "INR";
  direction: IncomeDirection;
  amount: number;
  transaction_at: string;
  time_precision: TimePrecision;
  primary_source: IncomeSourceType;
  evidence_status: string;
  is_supported: boolean;
  purpose: IncomePurpose;
  earning_source_label: string | null;
  rule_purpose: string;
  is_user_corrected: boolean;
  review_status: string;
  review_reason: string | null;
  reference_type: string | null;
  masked_reference: string | null;
  account_hint: string | null;
  counterparty_hint: string | null;
  linked_transaction_id: number | null;
  duplicate_group_id: string | null;
  observation_count: number;
}

export interface IncomeTransactionDetail extends IncomeTransactionItem {
  observations: ObservationItem[];
  corrections: CorrectionItem[];
  linked_transaction: IncomeTransactionItem | null;
}

export interface IncomeSummary {
  month: string;
  timezone: "Asia/Kolkata";
  currency: "INR";
  period_start: string;
  period_end: string;
  total_bank_credits: number;
  gross_earnings: number;
  supported_earnings: number;
  unsupported_earnings: number;
  business_costs: number;
  estimated_net_earnings: number;
  other_movement_total: number;
  review_total: number;
  household_spending: number;
  debt_payments: number;
  transfer_pair_offset: number;
  consolidated_cash_flow: number;
  refund_adjustments_net: number;
  exact_timestamp_count: number;
  date_only_timestamp_count: number;
  observed_only_timestamp_count: number;
  missing_cost_coverage: boolean;
  partial_evidence_coverage: boolean;
  gross_earnings_ids: number[];
  supported_earnings_ids: number[];
  business_cost_ids: number[];
  other_movement_ids: number[];
  review_ids: number[];
}

export interface GraphBucketNode {
  key: string;
  label: string;
  amount: number;
  supported_amount: number;
  transaction_count: number;
  evidence_summary: string;
  transaction_ids: number[];
}

export interface CircularFlowLeg {
  transaction_id: number | null;
  direction: IncomeDirection | null;
  amount: number;
  timestamp: string | null;
  time_precision: TimePrecision | null;
  source: string | null;
  masked_reference: string | null;
  from_label: string;
  to_label: string;
  reason: string;
  is_missing_leg: boolean;
}

export interface CircularFlowCase {
  case_id: string;
  status: "possible_circular_flow" | "incomplete_trail";
  returning_transaction_id: number;
  amount: number;
  path_nodes: string[];
  summary: string;
  legs: CircularFlowLeg[];
}

export interface DuplicateGroupItem {
  group_id: string;
  amount: number;
  reason: string;
  transaction_ids: number[];
}

export interface EarningsGraphView {
  sources: GraphBucketNode[];
  gross_earnings: number;
  supported_earnings: number;
  business_costs: number;
  estimated_net_earnings: number;
  cost_items: GraphBucketNode[];
  transactions: IncomeTransactionItem[];
}

export interface OtherMovementView {
  buckets: GraphBucketNode[];
  total_other_movement: number;
  transfer_pair_offset: number;
  consolidated_cash_flow: number;
  transactions: IncomeTransactionItem[];
}

export interface ReviewGraphView {
  unknown_items: IncomeTransactionItem[];
  duplicate_groups: DuplicateGroupItem[];
  unresolved_adjustments: IncomeTransactionItem[];
  circular_flows: CircularFlowCase[];
  review_total: number;
  transactions: IncomeTransactionItem[];
}

export interface IncomeGraphResponse {
  summary: IncomeSummary;
  earnings_view: EarningsGraphView;
  other_movement_view: OtherMovementView;
  review_view: ReviewGraphView;
}

export interface CorrectionPayload {
  purpose: IncomePurpose;
  earning_source_label?: string | null;
  resolve_review?: boolean;
  note?: string | null;
  linked_transaction_id?: number | null;
}
