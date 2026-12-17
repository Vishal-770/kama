export type GpayAccessStatus =
  | "disabled"
  | "connecting"
  | "active"
  | "unsupported";

export type GpayDirection = "CREDIT" | "DEBIT";

export interface GpayTransaction {
  id: string;
  source: "gpay_notification" | string;
  direction: GpayDirection | string;
  amountMinor: number;
  currency: string;
  notificationTimestampMs: number;
  reference: string | null;
  owner?: string | null;
  supersedesId?: string | null;
}

export interface GpayActivityUpdatedEvent {
  reason: "transaction_captured" | "cleared" | string;
  transaction?: GpayTransaction;
}

export interface GpayAccessStatusEvent {
  status: GpayAccessStatus;
}

export type GpayUiState =
  | "disabled"
  | "connecting"
  | "active"
  | "empty"
  | "error"
  | "unsupported";
