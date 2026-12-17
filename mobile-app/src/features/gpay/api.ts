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

interface ClaimLegacyResponse {
  claimedCount: number;
  transactions: GpayTransaction[];
}

interface DiscardLegacyResponse {
  discardedCount: number;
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

export async function setGpayActiveAccount(owner: string | null): Promise<void> {
  if (!isTauri()) return;
  await invoke("set_gpay_active_account", { owner });
}

export async function listGpayTransactions(owner?: string | null): Promise<GpayTransaction[]> {
  if (!isTauri()) {
    return [];
  }
  const response = await invoke<ListTransactionsResponse>(
    "list_gpay_transactions",
    { owner: owner ?? null }
  );
  return response.transactions;
}

export async function listLegacyGpayTransactions(): Promise<GpayTransaction[]> {
  if (!isTauri()) {
    return [];
  }
  const response = await invoke<ListTransactionsResponse>(
    "list_legacy_gpay_transactions"
  );
  return response.transactions;
}

export async function claimLegacyGpayTransactions(owner: string): Promise<ClaimLegacyResponse> {
  if (!isTauri()) {
    return { claimedCount: 0, transactions: [] };
  }
  return invoke<ClaimLegacyResponse>("claim_legacy_gpay_transactions", { owner });
}

export async function discardLegacyGpayTransactions(): Promise<number> {
  if (!isTauri()) return 0;
  const res = await invoke<DiscardLegacyResponse>("discard_legacy_gpay_transactions");
  return res.discardedCount;
}

export async function clearGpayTransactions(owner?: string | null): Promise<GpayTransaction[]> {
  if (!isTauri()) {
    return [];
  }
  const response = await invoke<ClearTransactionsResponse>(
    "clear_gpay_transactions",
    { owner: owner ?? null }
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
