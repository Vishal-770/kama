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

export type SmsPermissionStatus =
  | "unknown"
  | "prompt"
  | "granted"
  | "denied"
  | "restricted"
  | "unsupported";

export interface FinancialTransaction {
  id: string;
  bankName: string;
  senderId: string;
  amountPaise: number;
  direction: "CREDIT" | "DEBIT" | string;
  transactionDate: string | null;
  smsReceivedAt: string;
  referenceUtr: string | null;
  maskedAccount: string | null;
  availableBalancePaise: number | null;
  paymentMethod: string | null;
}

export interface SmsDebugEntry {
  id: string;
  senderId: string;
  bankName: string;
  receivedAt: string;
  status: "parsed" | "excluded" | "unparsed" | string;
  reason: string;
  maskedBody: string;
}

export interface ScanSmsResponse {
  days: number;
  totalMatchingMessages: number;
  parsedCount: number;
  unparsedCount: number;
  excludedCount: number;
  totalCreditPaise: number;
  totalDebitPaise: number;
  transactions: FinancialTransaction[];
  debugMessages: SmsDebugEntry[];
}

interface SmsReaderScreenProps {
  onBack: () => void;
}

const DATE_RANGES = [30, 90, 180] as const;

function formatPaise(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/** Local Android Financial SMS Reader test interface (PoC). */
export function SmsReaderScreen({ onBack }: SmsReaderScreenProps) {
  const [permission, setPermission] = useState<SmsPermissionStatus>("unknown");
  const [days, setDays] = useState<(typeof DATE_RANGES)[number]>(30);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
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
      const res = await invoke<ScanSmsResponse>("scan_financial_sms", { days });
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
    setError(null);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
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
              Local on-device PoC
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
          <CardContent className="space-y-4 p-4">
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
                access in Android Settings → Apps → mobile-app → Permissions.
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
                    Matching Messages
                  </p>
                  <p className="mt-1 text-xl font-bold">
                    {result.totalMatchingMessages}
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
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Total Credits</p>
                  <p className="mt-1 text-base font-bold text-primary">
                    {formatPaise(result.totalCreditPaise)}
                  </p>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">Total Debits</p>
                  <p className="mt-1 text-base font-bold text-destructive">
                    {formatPaise(result.totalDebitPaise)}
                  </p>
                </CardContent>
              </Card>
            </section>

            {/* Parsed Transactions List */}
            <section aria-label="Extracted transactions" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">
                  Transactions ({result.transactions.length})
                </h2>
                <span className="text-xs text-muted-foreground">
                  Excluded: {result.excludedCount}
                </span>
              </div>

              {result.transactions.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="p-4 text-center text-xs text-muted-foreground">
                    No settled financial transactions matched in the last{" "}
                    {result.days} days.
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
                                {tx.bankName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {tx.senderId}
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
                              {formatPaise(tx.amountPaise)}
                            </p>
                            <Badge variant="outline" className="mt-0.5 text-[10px]">
                              {tx.direction}
                            </Badge>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border pt-2 text-xs">
                          <div>
                            <span className="text-muted-foreground">A/C: </span>
                            <span>{tx.maskedAccount ?? "—"}</span>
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
                            <span className="text-muted-foreground">UTR/Ref: </span>
                            <span className="break-all">
                              {tx.referenceUtr ?? "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Avl Bal: </span>
                            <span>
                              {tx.availableBalancePaise !== null
                                ? formatPaise(tx.availableBalancePaise)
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
                            {msg.bankName} ({msg.senderId})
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
