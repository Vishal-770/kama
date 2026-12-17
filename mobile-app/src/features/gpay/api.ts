import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  GpayAccessStatus,
  GpayAccessStatusEvent,
  GpayActivityUpdatedEvent,
  GpayTransaction,
} from "./types";

const GPAY_ACTIVITY_UPDATED_EVENT = "gpay://activity-updated";
const GPAY_ACCESS_STATUS_EVENT = "gpay://access-status-changed";

interface AccessStatusResponse {
  status: GpayAccessStatus;
}

interface OpenSettingsResponse {
  opened: boolean;
}

interface ListTransactionsResponse {
  transactions: GpayTransaction[];
}

interface ClearTransactionsResponse {
  cleared: boolean;
  transactions: GpayTransaction[];
}

export async function getGpayAccessStatus(): Promise<GpayAccessStatus> {
  if (!isTauri()) {
    return "unsupported";
  }
  const response = await invoke<AccessStatusResponse>("get_gpay_access_status");
  return response.status;
}

export async function openGpayNotificationAccessSettings(): Promise<boolean> {
  if (!isTauri()) {
    throw new Error(
      "Google Pay notification access is only supported on Android devices."
    );
  }
  const response = await invoke<OpenSettingsResponse>(
    "open_gpay_notification_access_settings"
  );
  return response.opened;
}

export async function listGpayTransactions(): Promise<GpayTransaction[]> {
  if (!isTauri()) {
    return [];
  }
  const response = await invoke<ListTransactionsResponse>(
    "list_gpay_transactions"
  );
  return response.transactions;
}

export async function clearGpayTransactions(): Promise<GpayTransaction[]> {
  if (!isTauri()) {
    return [];
  }
  const response = await invoke<ClearTransactionsResponse>(
    "clear_gpay_transactions"
  );
  return response.transactions;
}

export async function subscribeGpayUpdates(handlers: {
  onActivityUpdated: (payload: GpayActivityUpdatedEvent) => void;
  onAccessStatusChanged: (payload: GpayAccessStatusEvent) => void;
}): Promise<UnlistenFn> {
  if (!isTauri()) {
    return () => {};
  }

  const unlistenActivity = await listen<GpayActivityUpdatedEvent>(
    GPAY_ACTIVITY_UPDATED_EVENT,
    (event) => handlers.onActivityUpdated(event.payload)
  );
  const unlistenStatus = await listen<GpayAccessStatusEvent>(
    GPAY_ACCESS_STATUS_EVENT,
    (event) => handlers.onAccessStatusChanged(event.payload)
  );

  return () => {
    unlistenActivity();
    unlistenStatus();
  };
}
