import type { GpayTransaction } from "@/features/gpay/types";
import type { FinancialTransaction } from "@/screens/SmsReaderScreen";
import { importIncomeObservations } from "./api";
import type { ObservationInput } from "./types";

const QUEUE_KEY_PREFIX = "kama_income_sync_queue_v1:";

export interface SyncQueueSnapshot {
  pendingCount: number;
  failedCount: number;
  syncedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface StoredQueueState {
  owner: string;
  pending: ObservationInput[];
  failed: ObservationInput[];
  syncedKeys: string[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

const inFlightFlushes = new Map<string, Promise<SyncQueueSnapshot>>();

function obsKey(obs: Pick<ObservationInput, "source_type" | "source_record_id">): string {
  return `${obs.source_type}:${obs.source_record_id}`;
}

function storageKey(username: string): string {
  return `${QUEUE_KEY_PREFIX}${username.trim().toLowerCase()}`;
}

function emptyState(username: string): StoredQueueState {
  return {
    owner: username.trim().toLowerCase(),
    pending: [],
    failed: [],
    syncedKeys: [],
    lastSyncedAt: null,
    lastError: null,
  };
}

function readQueue(username: string): StoredQueueState {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return emptyState("");
  try {
    const raw = localStorage.getItem(storageKey(normalized));
    if (!raw) return emptyState(normalized);
    const parsed = JSON.parse(raw) as StoredQueueState;
    if (parsed.owner !== normalized) return emptyState(normalized);
    return {
      owner: normalized,
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
      failed: Array.isArray(parsed.failed) ? parsed.failed : [],
      syncedKeys: Array.isArray(parsed.syncedKeys) ? parsed.syncedKeys : [],
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      lastError: parsed.lastError ?? null,
    };
  } catch {
    return emptyState(normalized);
  }
}

function writeQueue(username: string, state: StoredQueueState): void {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return;
  const trimmedSynced = state.syncedKeys.slice(-500);
  localStorage.setItem(
    storageKey(normalized),
    JSON.stringify({ ...state, owner: normalized, syncedKeys: trimmedSynced })
  );
}

function toSnapshot(state: StoredQueueState): SyncQueueSnapshot {
  return {
    pendingCount: state.pending.length,
    failedCount: state.failed.length,
    syncedCount: state.syncedKeys.length,
    lastSyncedAt: state.lastSyncedAt,
    lastError: state.lastError,
  };
}

export function getSyncQueueSnapshot(username: string | null | undefined): SyncQueueSnapshot {
  if (!username) {
    return {
      pendingCount: 0,
      failedCount: 0,
      syncedCount: 0,
      lastSyncedAt: null,
      lastError: null,
    };
  }
  return toSnapshot(readQueue(username));
}

/** Map a persisted GPay notification record into a normalized observation (no raw text). */
export function mapGpayToObservation(tx: GpayTransaction): ObservationInput {
  const iso = new Date(tx.notificationTimestampMs).toISOString();
  return {
    source_type: "gpay_notification",
    source_record_id: tx.id,
    direction: tx.direction === "CREDIT" ? "credit" : "debit",
    amount: tx.amountMinor,
    currency: "INR",
    reference_type: tx.reference ? "upi_ref" : null,
    reference_value: tx.reference,
    transaction_at: iso,
    time_precision: "observed_only",
    observed_at: iso,
    institution: "Google Pay",
    payment_method: "UPI",
  };
}

function parseSmsTransactionDate(dateStr: string | null): {
  iso: string | null;
  precision: "exact" | "date_only" | "observed_only";
} {
  if (!dateStr) return { iso: null, precision: "observed_only" };
  const trimmed = dateStr.trim();
  if (!trimmed) return { iso: null, precision: "observed_only" };

  // ISO date only (YYYY-MM-DD) -> midnight IST
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { iso: `${trimmed}T00:00:00+05:30`, precision: "date_only" };
  }
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return {
      iso: `${year}-${dmy[2]}-${dmy[1]}T00:00:00+05:30`,
      precision: "date_only",
    };
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return { iso: parsed.toISOString(), precision: "exact" };
  }
  return { iso: null, precision: "observed_only" };
}

/** Map a parsed SMS transaction into a normalized observation (never sends maskedBody/raw SMS). */
export function mapSmsToObservation(tx: FinancialTransaction): ObservationInput {
  const { iso, precision } = parseSmsTransactionDate(tx.transactionDate);
  return {
    source_type: "bank_sms",
    source_record_id: tx.id,
    direction: tx.direction === "CREDIT" ? "credit" : "debit",
    amount: tx.amountMinor,
    currency: "INR",
    reference_type: tx.reference ? "upi_ref" : null,
    reference_value: tx.reference,
    transaction_at: iso ?? tx.smsReceivedAt,
    time_precision: iso ? precision : "observed_only",
    observed_at: tx.smsReceivedAt,
    institution: tx.institution,
    account_hint: tx.accountLastFour
      ? `${tx.institutionId}:XX${tx.accountLastFour}`
      : null,
    payment_method: tx.paymentMethod,
    source_classification: tx.classification,
  };
}

export function enqueueObservations(
  username: string,
  items: ObservationInput[]
): SyncQueueSnapshot {
  const state = readQueue(username);
  const existingKeys = new Set<string>([
    ...state.syncedKeys,
    ...state.pending.map(obsKey),
    ...state.failed.map(obsKey),
  ]);

  let added = false;
  for (const item of items) {
    const key = obsKey(item);
    if (!existingKeys.has(key)) {
      state.pending.push(item);
      existingKeys.add(key);
      added = true;
    }
  }
  if (added) {
    writeQueue(username, state);
  }
  return toSnapshot(state);
}

export async function flushIncomeQueue(
  username: string,
  options: { includeSimulator?: boolean } = {}
): Promise<SyncQueueSnapshot> {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return getSyncQueueSnapshot(null);

  const running = inFlightFlushes.get(normalized);
  if (running) return running;

  const task = (async () => {
    const state = readQueue(normalized);
    // Retry failed items alongside pending items
    const batch = [...state.pending, ...state.failed];
    if (batch.length === 0 && !options.includeSimulator) {
      return toSnapshot(state);
    }

    state.pending = batch;
    state.failed = [];
    state.lastError = null;
    writeQueue(normalized, state);

    try {
      await importIncomeObservations({
        observations: batch,
        includeSimulator: options.includeSimulator ?? true,
      });

      const after = readQueue(normalized);
      const sentSet = new Set(batch.map(obsKey));
      after.pending = after.pending.filter((o) => !sentSet.has(obsKey(o)));
      after.failed = after.failed.filter((o) => !sentSet.has(obsKey(o)));
      for (const k of sentSet) {
        if (!after.syncedKeys.includes(k)) after.syncedKeys.push(k);
      }
      after.lastSyncedAt = new Date().toISOString();
      after.lastError = null;
      writeQueue(normalized, after);
      return toSnapshot(after);
    } catch (err) {
      const after = readQueue(normalized);
      const failedKeys = new Set(batch.map(obsKey));
      const remainingPending = after.pending.filter(
        (o) => !failedKeys.has(obsKey(o))
      );
      const movedToFailed = [
        ...after.failed.filter((o) => !failedKeys.has(obsKey(o))),
        ...batch,
      ];
      after.pending = remainingPending;
      after.failed = movedToFailed;
      after.lastError =
        err instanceof Error ? err.message : "Sync failed. Will retry.";
      writeQueue(normalized, after);
      return toSnapshot(after);
    }
  })().finally(() => {
    inFlightFlushes.delete(normalized);
  });

  inFlightFlushes.set(normalized, task);
  return task;
}
