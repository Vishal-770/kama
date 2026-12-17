import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CreditCard,
  FileText,
  Pencil,
  Plus,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  apiDownloadText,
  apiRequest,
  ApiError,
  newIdempotencyKey,
} from "@/lib/api";
import { formatPaise, formatShortDate, parseRupeesToPaise } from "@/lib/money";
import type { AccountInfo, StatementInfo, Transaction } from "@/types/api";

/** Phase 1 Account lifecycle + Deposit/Withdrawal + Phase 2 Statements. */
export function AccountsScreen() {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [openSheet, setOpenSheet] = useState(false);
  const [newNickname, setNewNickname] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [actionAccount, setActionAccount] = useState<AccountInfo | null>(null);
  const [actionType, setActionType] = useState<
    "deposit" | "withdraw" | "rename" | "statements" | null
  >(null);
  const [amountInput, setAmountInput] = useState("");
  const [renameInput, setRenameInput] = useState("");
  const [statements, setStatements] = useState<StatementInfo[]>([]);
  const [statementFormat, setStatementFormat] = useState<"csv" | "pdf">("csv");

  const loadAccounts = useCallback(async () => {
    setError(null);
    setIsLoading(true);
    try {
      const list = await apiRequest<AccountInfo[]>("/accounts");
      setAccounts(list);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load accounts."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  async function handleOpenAccount(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const body = newNickname.trim()
        ? { nickname: newNickname.trim() }
        : {};
      await apiRequest<AccountInfo>("/accounts", {
        method: "POST",
        body,
      });
      setNewNickname("");
      setOpenSheet(false);
      setFeedback("INR account opened.");
      await loadAccounts();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to open account."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCashSubmit(e: FormEvent) {
    e.preventDefault();
    if (!actionAccount || !actionType) return;
    setError(null);

    if (actionType === "rename") {
      if (!renameInput.trim()) {
        setError("Enter a nickname.");
        return;
      }
      setIsSubmitting(true);
      try {
        await apiRequest<AccountInfo>(`/accounts/${actionAccount.id}`, {
          method: "PATCH",
          body: { nickname: renameInput.trim() },
        });
        setActionType(null);
        setFeedback("Account nickname updated.");
        await loadAccounts();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Rename failed.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const paise = parseRupeesToPaise(amountInput);
    if (!paise) {
      setError("Enter a valid INR amount (up to 2 decimal places).");
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        actionType === "deposit" ? "/deposits" : "/withdrawals";
      await apiRequest<Transaction>(endpoint, {
        method: "POST",
        idempotencyKey: newIdempotencyKey(),
        body: { account_id: actionAccount.id, amount: paise },
      });
      setAmountInput("");
      setActionType(null);
      setFeedback(
        actionType === "deposit"
          ? `Deposited ${formatPaise(paise)}.`
          : `Withdrew ${formatPaise(paise)}.`
      );
      await loadAccounts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Transaction failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCloseAccount(acc: AccountInfo) {
    setError(null);
    try {
      await apiRequest<AccountInfo>(`/accounts/${acc.id}/close`, {
        method: "POST",
      });
      setFeedback("Account closed.");
      await loadAccounts();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not close account."
      );
    }
  }

  async function openStatements(acc: AccountInfo) {
    setActionAccount(acc);
    setActionType("statements");
    setError(null);
    try {
      const list = await apiRequest<StatementInfo[]>(
        `/accounts/${acc.id}/statements`
      );
      setStatements(list);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load statements."
      );
    }
  }

  async function handleRequestStatement() {
    if (!actionAccount) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 30 * 86400_000)
        .toISOString()
        .slice(0, 10);
      await apiRequest<StatementInfo>(
        `/accounts/${actionAccount.id}/statements`,
        {
          method: "POST",
          body: { from_date: from, to_date: today, format: statementFormat },
        }
      );
      const list = await apiRequest<StatementInfo[]>(
        `/accounts/${actionAccount.id}/statements`
      );
      setStatements(list);
      setFeedback(`Statement (${statementFormat.toUpperCase()}) generated.`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Statement generation failed."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDownloadStatement(stmt: StatementInfo) {
    setError(null);
    try {
      const res = await apiDownloadText(`/statements/${stmt.id}/download`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kama-statement-${stmt.id}.${stmt.format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Statement download failed."
      );
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-background/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <div>
          <h1 className="text-lg font-bold tracking-tight">INR Accounts</h1>
          <p className="text-xs text-muted-foreground">
            Balances, funding & statements
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setError(null);
            setOpenSheet(true);
          }}
          className="h-10 gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground active:scale-[0.97]"
        >
          <Plus className="size-4" />
          New
        </Button>
      </header>

      <main className="flex-1 space-y-4 px-4 py-4 pb-6">
        {feedback && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs font-medium text-primary">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
            {error}
          </div>
        )}

        {isLoading ? (
          <Card className="border-border bg-card py-6">
            <CardContent className="text-center text-xs text-muted-foreground">
              Loading accounts...
            </CardContent>
          </Card>
        ) : accounts.length === 0 ? (
          <Card className="border-border bg-card py-8">
            <CardContent className="space-y-3 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                <Wallet className="size-6" />
              </div>
              <p className="text-base font-semibold">No INR account yet</p>
              <p className="text-xs text-muted-foreground">
                Open a zero-balance INR account to deposit simulated funds,
                transfer money, and generate statements.
              </p>
              <Button
                type="button"
                onClick={() => setOpenSheet(true)}
                className="h-11 rounded-xl bg-primary px-6 text-primary-foreground"
              >
                Open INR Account
              </Button>
            </CardContent>
          </Card>
        ) : (
          accounts.map((acc) => {
            const isActive = acc.status === "active";
            return (
              <Card
                key={acc.id}
                className="overflow-hidden border-border bg-card py-0"
              >
                {/* Virtual Card Header */}
                <div className="bg-gradient-to-r from-secondary to-secondary/90 px-4 py-4 text-secondary-foreground">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CreditCard className="size-4 text-primary" />
                      <span className="text-xs font-semibold">
                        {acc.nickname || "Primary INR Account"}
                      </span>
                    </div>
                    <Badge
                      variant={isActive ? "default" : "secondary"}
                      className="text-[10px] uppercase"
                    >
                      {acc.status}
                    </Badge>
                  </div>
                  <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums">
                    {formatPaise(acc.balance)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-secondary-foreground/70">
                    A/C {acc.account_number.slice(0, 8)} ••••{" "}
                    {acc.account_number.slice(-4)} · INR
                  </p>
                </div>

                <CardContent className="space-y-3 py-4">
                  {isActive && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <Button
                        type="button"
                        onClick={() => {
                          setActionAccount(acc);
                          setActionType("deposit");
                          setAmountInput("");
                          setError(null);
                        }}
                        className="h-11 gap-1.5 rounded-xl bg-primary text-xs font-semibold text-primary-foreground active:scale-[0.97]"
                      >
                        <ArrowDownToLine className="size-4" />
                        Deposit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setActionAccount(acc);
                          setActionType("withdraw");
                          setAmountInput("");
                          setError(null);
                        }}
                        className="h-11 gap-1.5 rounded-xl text-xs font-semibold active:scale-[0.97]"
                      >
                        <ArrowUpFromLine className="size-4" />
                        Withdraw
                      </Button>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActionAccount(acc);
                          setRenameInput(acc.nickname || "");
                          setActionType("rename");
                          setError(null);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="size-3.5" />
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => openStatements(acc)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:text-foreground"
                      >
                        <FileText className="size-3.5" />
                        Statements
                      </button>
                    </div>
                    {isActive && acc.balance === 0 && (
                      <button
                        type="button"
                        onClick={() => handleCloseAccount(acc)}
                        className="h-9 rounded-lg px-2 font-medium text-destructive"
                      >
                        Close
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </main>

      {/* Open Account Sheet */}
      <Sheet open={openSheet} onOpenChange={setOpenSheet}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-[430px] rounded-t-3xl bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="text-left">
            <SheetTitle>Open INR Account</SheetTitle>
          </SheetHeader>
          <form onSubmit={handleOpenAccount} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="acc-nick" className="text-xs">
                Nickname (optional)
              </Label>
              <Input
                id="acc-nick"
                value={newNickname}
                onChange={(e) => setNewNickname(e.target.value)}
                placeholder="Daily Savings"
                className="h-11 bg-card"
              />
            </div>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="h-11 w-full rounded-xl bg-primary font-semibold text-primary-foreground"
            >
              {isSubmitting ? "Opening..." : "Create Account"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      {/* Deposit / Withdraw / Rename / Statements Sheet */}
      <Sheet
        open={actionType !== null}
        onOpenChange={(open) => {
          if (!open) setActionType(null);
        }}
      >
        <SheetContent
          side="bottom"
          className="mx-auto max-w-[430px] rounded-t-3xl bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="text-left">
            <SheetTitle className="capitalize">
              {actionType === "statements"
                ? "Account Statements"
                : actionType === "rename"
                  ? "Rename Account"
                  : `${actionType ?? ""} INR`}
            </SheetTitle>
          </SheetHeader>

          {actionType === "statements" ? (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2">
                {(["csv", "pdf"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setStatementFormat(fmt)}
                    className={`h-10 flex-1 rounded-xl border text-xs font-semibold uppercase ${
                      statementFormat === fmt
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
                <Button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleRequestStatement}
                  className="h-10 rounded-xl px-4 text-xs font-semibold"
                >
                  {isSubmitting ? "Generating..." : "Generate (30d)"}
                </Button>
              </div>

              <div className="max-h-60 space-y-2 overflow-y-auto">
                {statements.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No statements requested yet.
                  </p>
                ) : (
                  statements.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold uppercase">
                          {s.format} · {s.status}
                        </p>
                        <p className="text-muted-foreground">
                          {s.from_date} → {s.to_date} (
                          {formatShortDate(s.created_at)})
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownloadStatement(s)}
                        className="h-9 rounded-lg text-xs"
                      >
                        Download
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleCashSubmit} className="mt-4 space-y-4">
              {actionType === "rename" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="rename-nick" className="text-xs">
                    Account Nickname
                  </Label>
                  <Input
                    id="rename-nick"
                    value={renameInput}
                    onChange={(e) => setRenameInput(e.target.value)}
                    className="h-11 bg-card"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="cash-amount" className="text-xs">
                    Amount in INR (₹)
                  </Label>
                  <Input
                    id="cash-amount"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="500.00"
                    className="h-11 bg-card text-base font-semibold"
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={isSubmitting}
                className="h-11 w-full rounded-xl bg-primary font-semibold text-primary-foreground"
              >
                {isSubmitting ? "Processing..." : "Confirm"}
              </Button>
            </form>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
