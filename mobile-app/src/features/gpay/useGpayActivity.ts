import { useCallback, useEffect, useState } from "react";
import {
  clearGpayTransactions,
  getGpayAccessStatus,
  listGpayTransactions,
  openGpayNotificationAccessSettings,
  subscribeGpayUpdates,
} from "./api";
import type {
  GpayAccessStatus,
  GpayTransaction,
  GpayUiState,
} from "./types";

export interface UseGpayActivityResult {
  accessStatus: GpayAccessStatus;
  uiState: GpayUiState;
  transactions: GpayTransaction[];
  isLoading: boolean;
  isClearing: boolean;
  isOpeningSettings: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  openSettings: () => Promise<void>;
  clearActivity: () => Promise<void>;
}

function deriveUiState(
  accessStatus: GpayAccessStatus,
  transactions: GpayTransaction[],
  error: string | null
): GpayUiState {
  if (error) return "error";
  if (accessStatus === "unsupported") return "unsupported";
  if (accessStatus === "disabled") return "disabled";
  if (accessStatus === "connecting") return "connecting";
  return transactions.length === 0 ? "empty" : "active";
}

export function useGpayActivity(): UseGpayActivityResult {
  const [accessStatus, setAccessStatus] =
    useState<GpayAccessStatus>("disabled");
  const [transactions, setTransactions] = useState<GpayTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isClearing, setIsClearing] = useState(false);
  const [isOpeningSettings, setIsOpeningSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [status, saved] = await Promise.all([
        getGpayAccessStatus(),
        listGpayTransactions(),
      ]);
      setAccessStatus(status);
      setTransactions(saved);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Google Pay notification activity."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let cleanupListener: (() => void) | null = null;

    void refresh();

    void subscribeGpayUpdates({
      onActivityUpdated: () => {
        if (!disposed) {
          void refresh();
        }
      },
      onAccessStatusChanged: (payload) => {
        if (!disposed) {
          setAccessStatus(payload.status);
          void refresh();
        }
      },
    })
      .then((unlisten) => {
        if (disposed) {
          unlisten();
        } else {
          cleanupListener = unlisten;
        }
      })
      .catch((err) => {
        if (!disposed) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to subscribe to live Google Pay updates."
          );
        }
      });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      disposed = true;
      cleanupListener?.();
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [refresh]);

  const openSettings = useCallback(async () => {
    setIsOpeningSettings(true);
    setError(null);
    try {
      await openGpayNotificationAccessSettings();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open Android Notification Access settings."
      );
    } finally {
      setIsOpeningSettings(false);
    }
  }, []);

  const clearActivity = useCallback(async () => {
    setIsClearing(true);
    setError(null);
    try {
      const updated = await clearGpayTransactions();
      setTransactions(updated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to clear saved Google Pay activity."
      );
    } finally {
      setIsClearing(false);
    }
  }, []);

  const uiState = deriveUiState(accessStatus, transactions, error);

  return {
    accessStatus,
    uiState,
    transactions,
    isLoading,
    isClearing,
    isOpeningSettings,
    error,
    refresh,
    openSettings,
    clearActivity,
  };
}
