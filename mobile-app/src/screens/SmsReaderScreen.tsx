import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import {
  enqueueObservations,
  flushIncomeQueue,
  mapSmsToObservation,
} from "@/features/income-graph/sync";

export type SmsPermissionStatus =
  | "unknown"
  | "prompt"
  | "granted"
  | "denied"
  | "restricted"
  | "unsupported";

export interface FinancialTransaction {
  id: string;
  institutionId: string;
  institution: string;
  senderId: string;
  normalizedHeader: string;
  classification: string;
  direction: "CREDIT" | "DEBIT" | string;
  amountMinor: number;
  currency: string;
  paymentMethod: string | null;
  accountLastFour: string | null;
  reference: string | null;
  availableBalanceMinor: number | null;
  transactionDate: string | null;
  smsReceivedAt: string;
}

export interface SmsDebugEntry {
  id: string;
  senderId: string;
  normalizedHeader: string;
  institution: string;
  receivedAt: string;
  status: "parsed" | "discarded" | "unparsed" | string;
  reason: string;
  maskedBody: string;
}

export interface ScanSmsResponse {
  registryVersion: string;
  totalInboxChecked: number;
  totalMatchingMessages: number;
  unmatchedCommercialHeaders: string[];
  parsedCount: number;
  unparsedCount: number;
  discardedCount: number;
  refundCount: number;
  reversalCount: number;
  totalCreditMinor: number;
  totalDebitMinor: number;
  transactions: FinancialTransaction[];
  debugMessages: SmsDebugEntry[];
}

interface SmsReaderScreenProps {
  onBack: () => void;
}

const DATE_RANGES = [30, 90, 180] as const;

function formatMinor(minor: number): string {
  const rupees = minor / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/** Local Android Financial SMS Reader test interface (two-stage TRAI registry PoC). */
export function SmsReaderScreen({ onBack }: SmsReaderScreenProps) {
  const { user } = useAuth();
  const [permission, setPermission] = useState<SmsPermissionStatus>("unknown");
  const [days, setDays] = useState<(typeof DATE_RANGES)[number]>(90);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanSmsResponse | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  useEffect(() => {
    invoke<{ status: SmsPermissionStatus }>("check_sms_permission")
      .then((res) => setPermission(res.status))
      .catch(() => setPermission("unsupported"));
  }, []);

  async function handleGrantPermission() {
    setError(null);
    setIsRequesting(true);
    try {
      const res = await invoke<{ status: SmsPermissionStatus }>(
        "request_sms_permission"
      );
      setPermission(res.status);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to request SMS permission."
      );
    } finally {
      setIsRequesting(false);
    }
  }

  async function handleScanSms() {
    setError(null);
    setIsScanning(true);
    try {
      const endDate = Date.now();
      const startDate = endDate - days * 24 * 60 * 60 * 1000;
      const res = await invoke<ScanSmsResponse>("scan_financial_sms", {
        startDate,
        endDate,
      });
      setResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to scan financial SMS."
      );
    } finally {
      setIsScanning(false);
    }
  }

  function handleClearResults() {
    setResult(null);
    setShowDebug(false);
    setImportStatus(null);
    setError(null);
  }

  async function handleImportToKama() {
    if (!user?.username || !result || result.transactions.length === 0) return;
    setIsImporting(true);
    setError(null);
    setImportStatus(null);
    try {
      const normalized = result.transactions.map(mapSmsToObservation);
      enqueueObservations(user.username, normalized);
      const snap = await flushIncomeQueue(user.username, { includeSimulator: true });
      if (snap.failedCount > 0) {
        setImportStatus(snap.lastError || `${snap.failedCount} queued items pending retry.`);
      } else {
        setImportStatus(
          `Synced ${normalized.length} normalized SMS record(s) to Kama. Raw message text remained on device.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync SMS records.");
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background text-foreground">
      {/* Sticky mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-background/95 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label="Back to Home"
            className="size-11 rounded-full active:scale-[0.96]"
          >
            <ArrowLeft className="size-5" />
          </Button>
          <div>
            <h1 className="text-base font-semibold tracking-tight">
              Financial SMS Reader
            </h1>
            <p className="text-xs text-muted-foreground">
              Two-stage TRAI registry PoC
            </p>
          </div>
        </div>

        {result && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClearResults}
            className="h-11 gap-1.5 px-3 text-xs text-destructive active:scale-[0.97]"
          >
            <Trash2 className="size-4" />
            Clear
          </Button>
        )}
      </header>

      <main className="flex-1 space-y-4 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Permission & Controls Card */}
        <Card className="border-border bg-card">
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-primary" />
                <span className="text-sm font-semibold">READ_SMS Access</span>
              </div>
              <Badge
                variant={permission === "granted" ? "default" : "secondary"}
                className="uppercase"
              >
                {permission}
              </Badge>
            </div>

            {permission === "denied" && (
              <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
                SMS permission was denied. Tap Grant SMS Permission to allow
                local inbox reading.
              </p>
            )}
            {permission === "restricted" && (
              <p className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">
                SMS permission is restricted/permanently denied. Enable SMS
                access in Android Settings → Apps → mobile-app → Allow
                restricted settings → Permissions.
              </p>
            )}
            {permission === "unsupported" && (
              <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
                SMS reading requires an Android device. Desktop preview cannot
                query Telephony.Sms.Inbox.
              </p>
            )}

            <Button
              type="button"
              variant="secondary"
              onClick={handleGrantPermission}
              disabled={isRequesting || permission === "granted"}
              className="h-11 w-full rounded-xl font-medium active:scale-[0.98]"
            >
              {permission === "granted"
                ? "SMS Permission Granted"
                : isRequesting
                  ? "Requesting Permission..."
                  : "Grant SMS Permission"}
            </Button>

            {/* Date range selector */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Scan Window
              </p>
              <div className="grid grid-cols-3 gap-2">
                {DATE_RANGES.map((option) => {
                  const active = days === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setDays(option)}
                      className={`h-11 rounded-xl border text-xs font-semibold transition-all active:scale-[0.97] ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground"
                      }`}
                    >
                      {option} Days
                    </button>
                  );
                })}
              </div>
            </div>

            <Button
              type="button"
              onClick={handleScanSms}
              disabled={isScanning || permission !== "granted"}
              className="h-11 w-full rounded-xl bg-primary font-semibold text-primary-foreground active:scale-[0.98]"
            >
              {isScanning ? "Scanning Inbox..." : "Scan Financial SMS"}
            </Button>

            {error && (
              <p className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">
                {error}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Summary Metrics */}
        {result && (
          <>
            <section
              aria-label="Scan summary"
              className="grid grid-cols-2 gap-2.5"
            >
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">
                    Approved Messages
                  </p>
                  <p className="mt-1 text-xl font-bold">
                    {result.totalMatchingMessages}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Inbox checked: {result.totalInboxChecked} · Registry v
                    {result.registryVersion}
                  </p>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">
                    Parsed / Unparsed
                  </p>
                  <p className="mt-1 text-xl font-bold">
                    {result.parsedCount}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      / {result.unparsedCount}
                    </span>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Discarded: {result.discardedCount}
                  </p>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Total Credits</p>
                  <p className="mt-1 text-base font-bold text-primary">
                    {formatMinor(result.totalCreditMinor)}
                  </p>
                  {(result.refundCount > 0 || result.reversalCount > 0) && (
                    <p className="text-[11px] text-muted-foreground">
                      Refunds: {result.refundCount} · Reversals:{" "}
                      {result.reversalCount}
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Total Debits</p>
                  <p className="mt-1 text-base font-bold text-destructive">
                    {formatMinor(result.totalDebitMinor)}
                  </p>
                </CardContent>
              </Card>
            </section>

            {user?.username && result.transactions.length > 0 && (
              <Card className="border-primary/30 bg-primary/5">
                <CardContent className="space-y-2.5 p-3.5">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-foreground">
                      Sync normalized records to Ask Kama & Income Graph
                    </p>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Uploads amounts, dates, and payment references only for{" "}
                      <span className="font-medium text-foreground">{user.username}</span>. Raw SMS bodies stay strictly on your phone.
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={isImporting}
                    onClick={() => void handleImportToKama()}
                    className="h-11 w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground active:scale-[0.98]"
                  >
                    {isImporting
                      ? "Syncing normalized records..."
                      : `Import ${result.transactions.length} normalized record(s)`}
                  </Button>
                  {importStatus && (
                    <p className="text-[11px] font-medium text-primary">{importStatus}</p>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Parsed Transactions List */}
            <section aria-label="Extracted transactions" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">
                  Transactions ({result.transactions.length})
                </h2>
                <span className="text-xs text-muted-foreground">
                  Last {days} days
                </span>
              </div>

              {result.unmatchedCommercialHeaders.length > 0 && (
                <Card className="border-border bg-card">
                  <CardContent className="space-y-1 p-3 text-xs">
                    <p className="font-semibold">
                      Unmatched Commercial Headers (body not read)
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {result.unmatchedCommercialHeaders.join(", ")}
                    </p>
                  </CardContent>
                </Card>
              )}

              {result.transactions.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="p-4 text-center text-xs text-muted-foreground">
                    No settled financial transactions matched in the last {days}{" "}
                    days.
                  </CardContent>
                </Card>
              ) : (
                result.transactions.map((tx) => {
                  const isCredit = tx.direction === "CREDIT";
                  return (
                    <Card key={tx.id} className="border-border bg-card">
                      <CardContent className="space-y-2 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div
                              className={`flex size-9 items-center justify-center rounded-lg ${
                                isCredit
                                  ? "bg-primary/15 text-primary"
                                  : "bg-destructive/15 text-destructive"
                              }`}
                            >
                              {isCredit ? (
                                <ArrowDownLeft className="size-4.5" />
                              ) : (
                                <ArrowUpRight className="size-4.5" />
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-semibold leading-tight">
                                {tx.institution}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {tx.senderId} ({tx.normalizedHeader})
                              </p>
                            </div>
                          </div>

                          <div className="text-right">
                            <p
                              className={`text-sm font-bold ${
                                isCredit ? "text-primary" : "text-destructive"
                              }`}
                            >
                              {isCredit ? "+" : "-"}
                              {formatMinor(tx.amountMinor)}
                            </p>
                            <Badge variant="outline" className="mt-0.5 text-[10px]">
                              {tx.classification}
                            </Badge>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border pt-2 text-xs">
                          <div>
                            <span className="text-muted-foreground">A/C: </span>
                            <span>
                              {tx.accountLastFour
                                ? `XX${tx.accountLastFour}`
                                : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Method: </span>
                            <span>{tx.paymentMethod ?? "—"}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Txn Date: </span>
                            <span>{tx.transactionDate ?? "—"}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Ref: </span>
                            <span className="break-all">
                              {tx.reference ?? "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Avl Bal: </span>
                            <span>
                              {tx.availableBalanceMinor !== null
                                ? formatMinor(tx.availableBalanceMinor)
                                : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">SMS Date: </span>
                            <span>
                              {new Date(tx.smsReceivedAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </section>

            {/* Expandable Local Debug View */}
            <section aria-label="Masked SMS debug view" className="space-y-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowDebug((v) => !v)}
                className="h-11 w-full justify-between rounded-xl text-xs font-medium"
              >
                <span>
                  Local Debug Messages ({result.debugMessages.length})
                </span>
                {showDebug ? (
                  <ChevronUp className="size-4" />
                ) : (
                  <ChevronDown className="size-4" />
                )}
              </Button>

              {showDebug && (
                <div className="space-y-2">
                  {result.debugMessages.map((msg) => (
                    <Card key={msg.id} className="border-border bg-card">
                      <CardContent className="space-y-1.5 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">
                            {msg.institution} ({msg.senderId})
                          </span>
                          <Badge variant="secondary" className="text-[10px]">
                            {msg.status}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground">{msg.reason}</p>
                        <p className="rounded-md bg-muted p-2 font-mono text-[11px] leading-relaxed text-foreground">
                          {msg.maskedBody}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
