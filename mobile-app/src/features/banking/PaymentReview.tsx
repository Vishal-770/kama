import { useEffect, useRef, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { apiRequest, ApiError, getApiBaseUrl, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatPaise } from "@/lib/money";
import { androidExport, exportOnAndroid } from "./export";
import { ErrorBanner, PinField, Screen, dateTime, errorText, notifyBankingChange } from "./controls";
import type { ChallengeCreate, ChallengeInfo, PinStatus } from "@/types/banking";

export interface Payment {
  title: string;
  path: string;
  recipient: string;
  source: string;
  amount: number;
  body: Record<string, unknown>;
  details?: string;
  challenge?: ChallengeCreate;
  receiptEntry?: boolean;
}

type Receipt = {
  id?: number;
  entry_id?: number;
  transfer_id?: number | null;
  reference_number?: string | null;
  utr?: string;
  created_at?: string;
  responded_at?: string | null;
  last_run_at?: string | null;
  status?: string;
};

interface Attempt { key: string; body: Record<string, unknown>; fingerprint: string }
const pending = new Map<string, Attempt>();

export function PaymentReview({ payment, back, done, activity }: {
  payment: Payment; back: () => void; done: () => void; activity?: (entry?: number) => void;
}) {
  const { user } = useAuth();
  const scope = `kama-pending:${getApiBaseUrl()}:${user?.username}`;
  const fingerprint = JSON.stringify([payment.path, payment.body]);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [pin, setPin] = useState(false);
  const [receipt, setReceipt] = useState<Receipt>();
  const [error, setError] = useState("");
  const [lockout, setLockout] = useState("");
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [receipt, pin]);
  const [uncertain, setUncertain] = useState(() => localStorage.getItem(scope) !== null);
  const attempt = pending.get(scope);
  const canReplay = attempt?.fingerprint === fingerprint;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || (uncertain && !canReplay)) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setLockout("");
    let sent = false;
    const form = event.currentTarget;
    const enteredPin = new FormData(form).get("pin");
    form.reset();
    try {
      const existing = pending.get(scope);
      if (existing && existing.fingerprint !== fingerprint) {
        setUncertain(true);
        throw new Error("Another transaction is still awaiting confirmation. Check your activity first.");
      }
      if (!existing && localStorage.getItem(scope) !== null) {
        setUncertain(true);
        return;
      }
      let next = canReplay ? attempt : undefined;
      if (!next) {
        let body = payment.body;
        if (payment.challenge) {
          if (!enteredPin) {
            const status = await apiRequest<PinStatus>("/auth/transaction-pin");
            if (status.has_pin) {
              if (status.locked_until && new Date(status.locked_until).getTime() > Date.now()) {
                setLockout(`Try again after ${dateTime(status.locked_until)}.`);
                return;
              }
              setPin(true);
              return;
            }
          } else {
            const challenge = await apiRequest<ChallengeInfo>("/auth/challenges", { method: "POST", body: payment.challenge });
            await apiRequest<ChallengeInfo>(`/auth/challenges/${challenge.id}/verify`, {
              method: "POST", body: { pin: enteredPin },
            });
            body = { ...body, challenge_id: challenge.id };
          }
        }
        next = { key: newIdempotencyKey(), body, fingerprint };
      }
      const concurrent = pending.get(scope);
      if (concurrent && concurrent.fingerprint !== fingerprint) {
        setUncertain(true);
        return;
      }
      if (concurrent) next = concurrent;
      const confirmed = next;
      const send = async () => {
        const outstanding = localStorage.getItem(scope);
        if (outstanding && outstanding !== confirmed.key) {
          setUncertain(true);
          return;
        }
        // Persist only the retry key. The reviewed details and verified challenge
        // stay in memory, so a restart requires checking Activity.
        localStorage.setItem(scope, confirmed.key);
        pending.set(scope, confirmed);
        sent = true;
        const result = await apiRequest<Receipt>(payment.path, {
          method: "POST", body: confirmed.body, idempotencyKey: confirmed.key,
        });
        pending.delete(scope);
        localStorage.removeItem(scope);
        setUncertain(false);
        setReceipt(result);
        notifyBankingChange();
      };
      if (navigator.locks) await navigator.locks.request(scope, send);
      else await send();
    } catch (cause) {
      if (sent && (!(cause instanceof ApiError) || cause.status === 0 || cause.status === 401 || cause.status >= 500)) {
        setUncertain(true);
        notifyBankingChange();
      } else {
        if (sent) {
          pending.delete(scope);
          localStorage.removeItem(scope);
          setUncertain(false);
        }
        if (cause instanceof ApiError && (cause.status === 403 || cause.status === 423) && payment.challenge) {
          const status = await apiRequest<PinStatus>("/auth/transaction-pin").catch(() => null);
          if (status?.locked_until && new Date(status.locked_until).getTime() > Date.now()) {
            setLockout(`Try again after ${dateTime(status.locked_until)}.`);
          }
        }
      }
      setError(errorText(cause));
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  const reference = receipt?.utr || receipt?.reference_number || receipt?.transfer_id || receipt?.entry_id || receipt?.id;
  const timestamp = receipt?.last_run_at || receipt?.responded_at || receipt?.created_at;
  const receiptEntry = receipt?.entry_id ?? (payment.receiptEntry ? receipt?.id : undefined);
  const result = receipt && { amount: formatPaise(payment.amount), recipient: payment.recipient, reference, timestamp };
  const [shareError, setShareError] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  async function shareReceipt() {
    if (!result) return;
    const text = [payment.title, result.amount, result.recipient, result.reference, result.timestamp].filter(Boolean).join("\n");
    try {
      if (androidExport) await exportOnAndroid(new Blob([text], { type: "text/plain" }), "kama-receipt.txt", true);
      else if (navigator.share) await navigator.share({ title: "Kama sandbox receipt", text });
      else {
        await navigator.clipboard.writeText(text);
        setShareError("Receipt copied.");
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setShareError(errorText(cause));
    }
  }

  const finish = () => {
    done();
    requestAnimationFrame(() => window.scrollTo(0, 0));
  };
  return (
    <div data-payment-review>
      <Screen
        title={result ? "Receipt" : pin && !uncertain ? "Authorise payment" : "Review transaction"}
        back={busy ? undefined : result ? finish : back}
      >
        {result ? (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-2 rounded-2xl bg-linear-to-br from-navy to-teal p-5 text-white">
              <CircleCheck className="size-8 text-lime" aria-hidden />
              <h2 className="text-lg font-semibold">{payment.title} confirmed</h2>
              <strong className="text-3xl font-medium tracking-tight tabular-nums">{result.amount}</strong>
            </div>
            <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Recipient</dt>
                <dd className="font-semibold">{result.recipient}</dd>
              </div>
              {result.reference && (
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">Reference</dt>
                  <dd className="font-mono font-semibold">{result.reference}</dd>
                </div>
              )}
              {result.timestamp && (
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">Time</dt>
                  <dd className="font-semibold">{dateTime(result.timestamp)}</dd>
                </div>
              )}
            </dl>
            <Button className="h-11 w-full rounded-xl active:scale-[0.98]" onClick={shareReceipt}>
              {(androidExport || typeof navigator.share === "function") ? "Share receipt" : "Copy receipt"}
            </Button>
            {shareError && <p role="status" className="text-sm text-muted-foreground">{shareError}</p>}
            {activity && (
              <Button variant="outline" className="h-11 w-full rounded-xl active:scale-[0.98]" onClick={() => activity(receiptEntry)}>
                View {receiptEntry ? "transaction" : "activity"}
              </Button>
            )}
            <Button variant="ghost" className="h-11 w-full rounded-xl" onClick={finish}>Done</Button>
          </div>
        ) : (
          <form className="flex min-w-0 flex-col gap-4" onSubmit={submit}>
            <div className="flex flex-col gap-1 rounded-2xl bg-linear-to-br from-navy to-teal p-5 text-white">
              <span className="text-sm text-white/80">{payment.title}</span>
              <strong className="text-3xl font-medium tracking-tight tabular-nums">{formatPaise(payment.amount)}</strong>
            </div>
            <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Recipient</dt>
                <dd className="font-semibold">{payment.recipient}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Account</dt>
                <dd className="font-semibold">{payment.source}</dd>
              </div>
              {payment.details && (
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">Details</dt>
                  <dd className="font-semibold">{payment.details}</dd>
                </div>
              )}
            </dl>
            {uncertain && (
              <Alert variant="destructive" className="rounded-xl border-destructive/30 bg-destructive/10">
                <CircleAlert className="size-4" />
                <AlertDescription className="space-y-1">
                  <p>The outcome is unconfirmed. Check your activity before starting another payment.</p>
                  {canReplay && <p>Retrying this submission uses its original payment key.</p>}
                </AlertDescription>
              </Alert>
            )}
            {error && <ErrorBanner message={error} />}
            {lockout && <ErrorBanner message={lockout} />}
            {pin && !uncertain && <PinField />}
            {(!uncertain || canReplay) && (
              <Button type="submit" className="h-11 w-full rounded-xl active:scale-[0.98]" disabled={busy}>
                {busy ? "Processing…" : uncertain ? "Retry same payment" : pin ? "Verify and confirm" : payment.challenge ? "Continue" : "Confirm transaction"}
              </Button>
            )}
            {uncertain && activity && (
              <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => activity()}>
                Check activity
              </Button>
            )}
            {uncertain && !attempt && (
              <Button type="button" variant="ghost" className="h-11 w-full rounded-xl" onClick={() => setConfirmClearOpen(true)}>
                I’ve checked the original transaction
              </Button>
            )}
          </form>
        )}
      </Screen>
      <ConfirmDrawer
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Clear unconfirmed warning?"
        description="Clear this warning only after checking the original transaction in your activity."
        confirmLabel="Clear warning"
        destructive
        onConfirm={() => {
          localStorage.removeItem(scope);
          setUncertain(false);
          setConfirmClearOpen(false);
        }}
      />
    </div>
  );
}
