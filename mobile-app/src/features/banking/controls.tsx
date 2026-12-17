import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import type { AccountInfo } from "@/types/api";

export const fieldClassName =
  "h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <Alert variant="destructive" className="rounded-xl border-destructive/30 bg-destructive/10">
      <AlertCircle className="size-4" />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export function useBankData<T>(path: string | null) {
  const [state, setState] = useState<{ path: string; value?: T; error?: string }>();
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(n => n + 1), []);
  useEffect(() => {
    if (!path) return;
    let active = true;
    apiRequest<T>(path).then(
      value => { if (active) setState({ path, value }); },
      error => { if (active) setState({ path, error: errorText(error) }); },
    );
    return () => { active = false; };
  }, [path, version]);
  useEffect(() => {
    function onVisible() { if (document.visibilityState === "visible") reload(); }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("kama:banking-changed", reload);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("kama:banking-changed", reload);
    };
  }, [reload]);
  const current = state?.path === path ? state : undefined;
  return { data: current?.value, error: current?.error, reload };
}

export function notifyBankingChange() {
  window.dispatchEvent(new Event("kama:banking-changed"));
}

export function Screen({ title, children, back }: { title: string; children: ReactNode; back?: () => void }) {
  return (
    <section className="flex min-w-0 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2.5 border-b border-border bg-background/95 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 backdrop-blur">
        {back && (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 rounded-full active:scale-[0.98]"
            onClick={back}
            aria-label="Back"
          >
            <ArrowLeft className="size-5" />
          </Button>
        )}
        <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
      </header>
      <div className="px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
    </section>
  );
}

export function LoadState({ error, reload }: { error?: string; reload: () => void }) {
  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorBanner message={error} />
        <Button variant="outline" className="h-11 w-fit rounded-xl" onClick={reload}>
          Retry
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5" role="status" aria-label="Loading">
      <Skeleton className="h-10 w-full rounded-xl" />
      <Skeleton className="h-10 w-full rounded-xl" />
      <Skeleton className="h-10 w-3/4 rounded-xl" />
    </div>
  );
}

export function AccountSelect({ accounts, name = "account", label = "Account" }: {
  accounts: AccountInfo[]; name?: string; label?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      <MobileSelect
        name={name}
        ariaLabel={label}
        defaultValue={accounts[0]?.id ? String(accounts[0].id) : ""}
        placeholder="No active accounts"
        disabled={!accounts.length}
        options={accounts.map(a => ({
          value: String(a.id),
          label: `${a.nickname || "Kama INR"} · ${a.account_number.slice(-4)}`,
        }))}
      />
    </div>
  );
}

export function AmountField({ label = "Amount (₹)", name = "amount", value }: {
  label?: string; name?: string; value?: number | null;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      <input
        name={name}
        inputMode="decimal"
        placeholder="0.00"
        required
        className={fieldClassName}
        defaultValue={value == null ? undefined : formatPaise(value).replace(/[₹,]/g, "")}
      />
    </div>
  );
}

export function PinField({ label = "Transaction PIN", name = "pin" }: { label?: string; name?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      <input
        type="password"
        name={name}
        inputMode="numeric"
        autoComplete="off"
        placeholder="4–6 digits"
        pattern="[0-9]{4,6}"
        maxLength={6}
        required
        className={fieldClassName}
      />
    </div>
  );
}

export function amountFrom(form: FormData, name = "amount") {
  const amount = parseRupeesToPaise(String(form.get(name) ?? ""));
  if (amount === null) throw new Error("Enter a positive amount with up to two decimal places.");
  return amount;
}

export function dateTime(value: string) {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function ActionForm({ children, submit, label }: {
  children: ReactNode; submit: (form: FormData) => Promise<void> | void; label: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  return (
    <form
      className="flex min-w-0 flex-col gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-xs"
      onSubmit={async event => {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError("");
        const form = event.currentTarget;
        const data = new FormData(form);
        form.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach(input => { input.value = ""; });
        try { await submit(data); }
        catch (cause) { setError(errorText(cause)); }
        finally { submitting.current = false; setBusy(false); }
      }}
    >
      {children}
      {error && <ErrorBanner message={error} />}
      <Button type="submit" className="h-11 w-full rounded-xl font-medium active:scale-[0.98]" disabled={busy}>
        {busy ? "Please wait…" : label}
      </Button>
    </form>
  );
}

export function textField(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

export function accountLabel(accounts: AccountInfo[], id: number) {
  const item = accounts.find(a => a.id === id);
  return item ? `${item.nickname || "Kama INR"} · ${item.account_number.slice(-4)}` : `Account #${id}`;
}
