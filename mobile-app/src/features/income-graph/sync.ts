import type { GpayTransaction } from "@/features/gpay/types";
import type { FinancialTransaction } from "@/screens/SmsReaderScreen";
import { importIncomeObservations, syncSimulatorIncome } from "./api";
import type { ObservationInput } from "./types";

const QUEUE_KEY_PREFIX = "kama_income_sync_queue_v2:";
const MAX_OBSERVATIONS_PER_BATCH = 400; // Safely within backend 500-item limit

export interface SourceSyncStatus {
  enabled: boolean;
  lastSyncedAt: string | null;
  availableFrom: string | null;
  availableTo: string | null;
  pendingCount: number;
  failedCount: number;
  lastError: string | null;
}

export interface SyncQueueSnapshot {
  pendingCount: number;
  failedCount: number;
  syncedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  gpayOptedIn: boolean;
  sms: SourceSyncStatus;
  gpay: SourceSyncStatus;
  simulator: SourceSyncStatus;
}

interface FailedBatchRecord {
  clientBatchId: string;
  items: ObservationInput[];
  error: string;
}

interface SourceDateBounds {
  lastSyncedAt: string | null;
  availableFrom: string | null;
  availableTo: string | null;
  lastError: string | null;
}

interface StoredQueueState {
  owner: string;
  gpayOptedIn: boolean;
  smsOptedIn: boolean;
  pending: ObservationInput[];
  failedBatches: FailedBatchRecord[];
  syncedKeys: string[];
  lastSyncedAt: string | null;
  lastError: string | null;
  sourceMeta: {
    sms: SourceDateBounds;
    gpay: SourceDateBounds;
    simulator: SourceDateBounds;
  };
}

let activeSessionOwner: string | null = null;
let activeAuthEpoch = 0;
const activeControllers = new Map<string, AbortController>();
const inFlightFlushes = new Map<string, Promise<SyncQueueSnapshot>>();

export function setActiveSyncUser(username: string | null): void {
  const normalized = username?.trim().toLowerCase() || null;
  if (normalized === activeSessionOwner) return;
  if (activeSessionOwner) {
    activeControllers.get(activeSessionOwner)?.abort();
    activeControllers.delete(activeSessionOwner);
  }
  activeAuthEpoch += 1;
  activeSessionOwner = normalized;
}

export function cancelAllIncomeSync(): void {
  activeAuthEpoch += 1;
  activeSessionOwner = null;
  for (const ctrl of activeControllers.values()) {
    ctrl.abort();
  }
  activeControllers.clear();
  inFlightFlushes.clear();
}

function isUserActive(normalizedOwner: string, expectedEpoch: number): boolean {
  return (
    Boolean(normalizedOwner) &&
    activeSessionOwner === normalizedOwner &&
    activeAuthEpoch === expectedEpoch
  );
}

function obsKey(obs: Pick<ObservationInput, "source_type" | "source_record_id">): string {
  return `${obs.source_type}:${obs.source_record_id}`;
}

function storageKey(username: string): string {
  return `${QUEUE_KEY_PREFIX}${username.trim().toLowerCase()}`;
}

function emptyBounds(): SourceDateBounds {
  return {
    lastSyncedAt: null,
    availableFrom: null,
    availableTo: null,
    lastError: null,
  };
}

function emptyState(username: string): StoredQueueState {
  return {
    owner: username.trim().toLowerCase(),
    gpayOptedIn: false,
    smsOptedIn: false,
    pending: [],
    failedBatches: [],
    syncedKeys: [],
    lastSyncedAt: null,
    lastError: null,
    sourceMeta: {
      sms: emptyBounds(),
      gpay: emptyBounds(),
      simulator: emptyBounds(),
    },
  };
}

function readQueue(username: string): StoredQueueState {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return emptyState("");
  try {
    const raw = localStorage.getItem(storageKey(normalized));
    if (!raw) return emptyState(normalized);
    const parsed = JSON.parse(raw) as Partial<StoredQueueState>;
    if (parsed.owner !== normalized) return emptyState(normalized);
    return {
      owner: normalized,
      gpayOptedIn: Boolean(parsed.gpayOptedIn),
      smsOptedIn: Boolean(parsed.smsOptedIn),
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
      failedBatches: Array.isArray(parsed.failedBatches) ? parsed.failedBatches : [],
      syncedKeys: Array.isArray(parsed.syncedKeys) ? parsed.syncedKeys : [],
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      lastError: parsed.lastError ?? null,
      sourceMeta: {
        sms: parsed.sourceMeta?.sms ?? emptyBounds(),
        gpay: parsed.sourceMeta?.gpay ?? emptyBounds(),
        simulator: parsed.sourceMeta?.simulator ?? emptyBounds(),
      },
    };
  } catch {
    return emptyState(normalized);
  }
}

function writeQueue(username: string, state: StoredQueueState): void {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return;
  const trimmedSynced = state.syncedKeys.slice(-1500);
  localStorage.setItem(
    storageKey(normalized),
    JSON.stringify({ ...state, owner: normalized, syncedKeys: trimmedSynced })
  );
}

function updateDateBounds(bounds: SourceDateBounds, isoDate: string): void {
  if (!isoDate) return;
  if (!bounds.availableFrom || isoDate < bounds.availableFrom) {
    bounds.availableFrom = isoDate;
  }
  if (!bounds.availableTo || isoDate > bounds.availableTo) {
    bounds.availableTo = isoDate;
  }
}

function countBySource(items: ObservationInput[], src: "bank_sms" | "gpay_notification"): number {
  return items.filter((item) => item.source_type === src).length;
}

function toSnapshot(state: StoredQueueState): SyncQueueSnapshot {
  const failedItems = state.failedBatches.flatMap((b) => b.items);
  return {
    pendingCount: state.pending.length,
    failedCount: failedItems.length,
    syncedCount: state.syncedKeys.length,
    lastSyncedAt: state.lastSyncedAt,
    lastError: state.lastError,
    gpayOptedIn: state.gpayOptedIn,
    sms: {
      enabled: state.smsOptedIn || Boolean(state.sourceMeta.sms.lastSyncedAt),
      ...state.sourceMeta.sms,
      pendingCount: countBySource(state.pending, "bank_sms"),
      failedCount: countBySource(failedItems, "bank_sms"),
    },
    gpay: {
      enabled: state.gpayOptedIn,
      ...state.sourceMeta.gpay,
      pendingCount: countBySource(state.pending, "gpay_notification"),
      failedCount: countBySource(failedItems, "gpay_notification"),
    },
    simulator: {
      enabled: true,
      ...state.sourceMeta.simulator,
      pendingCount: 0,
      failedCount: 0,
    },
  };
}

export function getSyncQueueSnapshot(username: string | null | undefined): SyncQueueSnapshot {
  if (!username) {
    return toSnapshot(emptyState(""));
  }
  return toSnapshot(readQueue(username));
}

export function setSourceOptIn(
  username: string,
  source: "gpay" | "sms",
  enabled: boolean
): SyncQueueSnapshot {
  const state = readQueue(username);
  if (source === "gpay") state.gpayOptedIn = enabled;
  else state.smsOptedIn = enabled;
  writeQueue(username, state);
  return toSnapshot(state);
}

/** Stable deterministic batch ID derived from sorted member keys so retries remain idempotent. */
export function buildDeterministicBatchId(owner: string, items: ObservationInput[]): string {
  const keys = items.map(obsKey).sort().join("|");
  let hash = 2166136261;
  const input = `${owner}:${keys}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = (hash >>> 0).toString(16).padStart(8, "0");
  return `batch_${unsigned}_${items.length}`;
}

/** Map a persisted GPay notification record into a normalized observation (no raw text). */
export function mapGpayToObservation(tx: GpayTransaction): ObservationInput {
  const iso = new Date(tx.notificationTimestampMs).toISOString();
  return {
    source_type: "gpay_notification",
    source_record_id: tx.id,
    supersedes_source_record_id: tx.supersedesId ?? null,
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

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { iso: `${trimmed}T00:00:00+05:30`, precision: "date_only" };
  }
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
  const normalized = username.trim().toLowerCase();
  const state = readQueue(normalized);
  const failedKeys = new Set(state.failedBatches.flatMap((b) => b.items.map(obsKey)));
  const existingKeys = new Set<string>([
    ...state.syncedKeys,
    ...state.pending.map(obsKey),
    ...failedKeys,
  ]);

  let added = false;
  for (const item of items) {
    const key = obsKey(item);
    // Allow upgraded GPay records (with reference + supersedesId) even if old unreferenced key was synced!
    const isRefUpgrade = Boolean(item.supersedes_source_record_id && !existingKeys.has(key));
    if (!existingKeys.has(key) || isRefUpgrade) {
      state.pending.push(item);
      existingKeys.add(key);
      if (item.source_type === "bank_sms") {
        state.smsOptedIn = true;
        updateDateBounds(state.sourceMeta.sms, item.transaction_at || item.observed_at);
      } else {
        updateDateBounds(state.sourceMeta.gpay, item.transaction_at || item.observed_at);
      }
      added = true;
    }
  }
  if (added) {
    writeQueue(normalized, state);
  }
  return toSnapshot(state);
}

export async function flushIncomeQueue(
  username: string,
  options: { includeSimulator?: boolean; forceSimulatorSync?: boolean } = {}
): Promise<SyncQueueSnapshot> {
  const normalized = username.trim().toLowerCase();
  if (!normalized || (activeSessionOwner && activeSessionOwner !== normalized)) {
    return getSyncQueueSnapshot(null);
  }
  if (!activeSessionOwner) {
    activeSessionOwner = normalized;
  }
  const runEpoch = activeAuthEpoch;

  const running = inFlightFlushes.get(normalized);
  if (running) return running;

  const ctrl = new AbortController();
  activeControllers.set(normalized, ctrl);

  const task = (async (): Promise<SyncQueueSnapshot> => {
    try {
      let didUploadAny = false;
      const includeSim = options.includeSimulator ?? true;

      // 1. Retry any previously failed batches using their preserved stable clientBatchId
      while (isUserActive(normalized, runEpoch)) {
        const curState = readQueue(normalized);
        if (curState.failedBatches.length === 0) break;
        const batchRec = curState.failedBatches[0];
        try {
          await importIncomeObservations({
            observations: batchRec.items,
            clientBatchId: batchRec.clientBatchId,
            includeSimulator: includeSim && !didUploadAny,
            signal: ctrl.signal,
          });
          if (!isUserActive(normalized, runEpoch)) return getSyncQueueSnapshot(null);

          const after = readQueue(normalized);
          after.failedBatches = after.failedBatches.filter(
            (b) => b.clientBatchId !== batchRec.clientBatchId
          );
          const sentKeys = new Set(batchRec.items.map(obsKey));
          after.pending = after.pending.filter((o) => !sentKeys.has(obsKey(o)));
          for (const item of batchRec.items) {
            const k = obsKey(item);
            if (!after.syncedKeys.includes(k)) after.syncedKeys.push(k);
            const meta = item.source_type === "bank_sms" ? after.sourceMeta.sms : after.sourceMeta.gpay;
            meta.lastSyncedAt = new Date().toISOString();
            meta.lastError = null;
          }
          after.lastSyncedAt = new Date().toISOString();
          after.lastError = null;
          if (includeSim && !didUploadAny) {
            after.sourceMeta.simulator.lastSyncedAt = after.lastSyncedAt;
          }
          writeQueue(normalized, after);
          didUploadAny = true;
        } catch (err) {
          if (!isUserActive(normalized, runEpoch) || ctrl.signal.aborted) {
            return getSyncQueueSnapshot(null);
          }
          const msg = err instanceof Error ? err.message : "Retry failed.";
          const after = readQueue(normalized);
          if (after.failedBatches.length > 0) {
            after.failedBatches[0].error = msg;
          }
          after.lastError = msg;
          writeQueue(normalized, after);
          return toSnapshot(after);
        }
      }

      // 2. Drain pending items in <= 400-row chunks; loops cleanly if new captures arrive mid-flush!
      while (isUserActive(normalized, runEpoch)) {
        const curState = readQueue(normalized);
        if (curState.pending.length === 0) break;

        const chunk = curState.pending.slice(0, MAX_OBSERVATIONS_PER_BATCH);
        const clientBatchId = buildDeterministicBatchId(normalized, chunk);

        try {
          await importIncomeObservations({
            observations: chunk,
            clientBatchId,
            includeSimulator: includeSim && !didUploadAny,
            signal: ctrl.signal,
          });
          if (!isUserActive(normalized, runEpoch)) return getSyncQueueSnapshot(null);

          const after = readQueue(normalized);
          const sentKeys = new Set(chunk.map(obsKey));
          after.pending = after.pending.filter((o) => !sentKeys.has(obsKey(o)));
          for (const item of chunk) {
            const k = obsKey(item);
            if (!after.syncedKeys.includes(k)) after.syncedKeys.push(k);
            const meta = item.source_type === "bank_sms" ? after.sourceMeta.sms : after.sourceMeta.gpay;
            meta.lastSyncedAt = new Date().toISOString();
            meta.lastError = null;
          }
          after.lastSyncedAt = new Date().toISOString();
          after.lastError = null;
          if (includeSim && !didUploadAny) {
            after.sourceMeta.simulator.lastSyncedAt = after.lastSyncedAt;
          }
          writeQueue(normalized, after);
          didUploadAny = true;
        } catch (err) {
          if (!isUserActive(normalized, runEpoch) || ctrl.signal.aborted) {
            return getSyncQueueSnapshot(null);
          }
          const msg = err instanceof Error ? err.message : "Sync failed. Will retry.";
          const after = readQueue(normalized);
          const failedSet = new Set(chunk.map(obsKey));
          after.pending = after.pending.filter((o) => !failedSet.has(obsKey(o)));
          if (!after.failedBatches.some((b) => b.clientBatchId === clientBatchId)) {
            after.failedBatches.push({ clientBatchId, items: chunk, error: msg });
          }
          after.lastError = msg;
          for (const item of chunk) {
            const meta = item.source_type === "bank_sms" ? after.sourceMeta.sms : after.sourceMeta.gpay;
            meta.lastError = msg;
          }
          writeQueue(normalized, after);
          return toSnapshot(after);
        }
      }

      if (options.forceSimulatorSync && !didUploadAny && isUserActive(normalized, runEpoch)) {
        await syncSimulatorIncome(ctrl.signal);
        if (!isUserActive(normalized, runEpoch)) return getSyncQueueSnapshot(null);
        const after = readQueue(normalized);
        after.sourceMeta.simulator.lastSyncedAt = new Date().toISOString();
        after.lastSyncedAt = after.sourceMeta.simulator.lastSyncedAt;
        writeQueue(normalized, after);
        didUploadAny = true;
      }

      if (didUploadAny && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("kama:income-synced"));
      }
      return toSnapshot(readQueue(normalized));
    } finally {
      inFlightFlushes.delete(normalized);
      if (activeControllers.get(normalized) === ctrl) {
        activeControllers.delete(normalized);
      }
    }
  })();

  inFlightFlushes.set(normalized, task);
  return task;
}
