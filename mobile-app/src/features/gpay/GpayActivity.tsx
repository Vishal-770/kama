import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  Loader2,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { GpayTransaction } from "./types";
import { useGpayActivity } from "./useGpayActivity";

function formatInrMinor(minor: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

function formatTimestamp(ms: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));
}

function statusBadgeLabel(
  uiState: ReturnType<typeof useGpayActivity>["uiState"]
): string {
  switch (uiState) {
    case "active":
    case "empty":
      return "Active";
    case "connecting":
      return "Connecting";
    case "disabled":
      return "Off";
    case "unsupported":
      return "Android only";
    case "error":
      return "Error";
  }
}

function TransactionRow({ transaction }: { transaction: GpayTransaction }) {
  const isCredit = transaction.direction === "CREDIT";
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
            isCredit
              ? "bg-primary/12 text-primary"
              : "bg-destructive/12 text-destructive"
          }`}
        >
          {isCredit ? (
            <ArrowDownLeft className="size-4.5" />
          ) : (
            <ArrowUpRight className="size-4.5" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {isCredit ? "Payment received" : "Payment sent"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            From Google Pay notification
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {formatTimestamp(transaction.notificationTimestampMs)}
            {transaction.reference ? ` · Ref ${transaction.reference}` : ""}
          </p>
        </div>
      </div>

      <span
        className={`shrink-0 text-sm font-bold tabular-nums ${
          isCredit ? "text-primary" : "text-foreground"
        }`}
      >
        {isCredit ? "+" : "-"}
        {formatInrMinor(transaction.amountMinor)}
      </span>
    </div>
  );
}

/** Home dashboard section for opt-in Google Pay Notification Access and live captured activity. */
export function GpayActivity() {
  const {
    accessStatus,
    uiState,
    transactions,
    legacyTransactions,
    isLoading,
    isClearing,
    isOpeningSettings,
    error,
    refresh,
    openSettings,
    clearActivity,
    claimLegacy,
    discardLegacy,
  } = useGpayActivity();

  return (
    <section aria-label="Recent GPay activity" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Recent GPay activity
          </h2>
          <Badge
            variant={
              uiState === "active" || uiState === "empty"
                ? "default"
                : uiState === "error"
                  ? "destructive"
                  : "secondary"
            }
            className="text-[11px]"
          >
            {statusBadgeLabel(uiState)}
          </Badge>
        </div>

        {transactions.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isClearing}
            onClick={() => void clearActivity()}
            className="h-11 gap-1.5 px-2.5 text-xs text-destructive active:scale-[0.97]"
          >
            <Trash2 className="size-3.5" />
            {isClearing ? "Clearing..." : "Clear"}
          </Button>
        )}
      </div>

      <Card className="border-border bg-card">
        <CardContent className="space-y-3">
          {uiState === "error" && error && (
            <div className="space-y-2.5 rounded-xl bg-destructive/10 p-3 text-xs text-destructive">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <p className="leading-relaxed">{error}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => void refresh()}
                className="h-11 w-full rounded-xl border-destructive/30 text-xs font-semibold text-destructive active:scale-[0.98]"
              >
                Retry
              </Button>
            </div>
          )}

          {accessStatus === "unsupported" && (
            <div className="flex items-start gap-3 rounded-xl bg-muted p-3 text-xs text-muted-foreground">
              <Smartphone className="mt-0.5 size-4 shrink-0 text-foreground" />
              <div className="space-y-1">
                <p className="font-semibold text-foreground">
                  Android device required
                </p>
                <p className="leading-relaxed">
                  Live Google Pay notification capture uses Android Notification
                  Access and is unavailable in desktop preview.
                </p>
              </div>
            </div>
          )}

          {legacyTransactions.length > 0 && (
            <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs">
              <p className="font-semibold text-foreground">
                {legacyTransactions.length} earlier device GPay record(s) found
              </p>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                These notifications were captured before account scoping. Import them into your signed-in account or discard them.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void claimLegacy()}
                  className="h-9 flex-1 rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
                >
                  Import to account
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void discardLegacy()}
                  className="h-9 rounded-lg text-xs"
                >
                  Discard
                </Button>
              </div>
            </div>
          )}

          {accessStatus === "disabled" && (
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <BellRing className="size-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-card-foreground">
                    Capture Google Pay payments automatically
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    When enabled, Kama reads only Google Pay India payment
                    notifications to save the INR amount, credit or debit
                    direction, timestamp, and payment reference on your device.
                    Raw notification text and other apps are ignored.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                onClick={() => void openSettings()}
                disabled={isOpeningSettings}
                className="h-11 w-full gap-2 rounded-xl bg-primary font-semibold text-primary-foreground active:scale-[0.98]"
              >
                <Settings className="size-4" />
                {isOpeningSettings
                  ? "Opening Settings..."
                  : "Enable Notification Access"}
              </Button>
            </div>
          )}

          {accessStatus === "connecting" && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted p-3">
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
                <span>
                  Notification Access is enabled. Connecting listener...
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void refresh()}
                className="h-11 px-3 text-xs font-medium active:scale-[0.97]"
              >
                Refresh
              </Button>
            </div>
          )}

          {accessStatus === "active" && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-accent px-3 py-2 text-xs">
              <div className="flex items-center gap-2 text-accent-foreground">
                <ShieldCheck className="size-4 shrink-0" />
                <span className="font-medium">
                  Listening for Google Pay INR notifications on-device
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void openSettings()}
                className="h-11 px-2 text-xs text-muted-foreground active:scale-[0.97]"
              >
                Settings
              </Button>
            </div>
          )}

          {isLoading && transactions.length === 0 ? (
            <div className="flex min-h-16 items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              <span>Loading saved activity...</span>
            </div>
          ) : transactions.length > 0 ? (
            <div className="space-y-2">
              {transactions.map((tx) => (
                <TransactionRow key={tx.id} transaction={tx} />
              ))}
            </div>
          ) : (
            accessStatus !== "disabled" &&
            accessStatus !== "unsupported" && (
              <div className="rounded-xl border border-dashed border-border bg-background/60 px-3.5 py-4 text-center">
                <p className="text-xs font-medium text-foreground">
                  No Google Pay payments captured yet
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Completed INR payments you send or receive in Google Pay will
                  appear here automatically.
                </p>
              </div>
            )
          )}
        </CardContent>
      </Card>
    </section>
  );
}
