import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Banknote, Landmark, Plus, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest, ApiError } from "@/lib/api";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import type { AccountInfo } from "@/types/api";
import { Screen } from "./controls";

interface LoanRow {
  id: string;
  loan_type: string;
  principal: number;
  outstanding: number;
  emi_amount: number;
  tenure_months: number;
  status: string;
}

interface LoanScheduleRow {
  installment_no: number;
  due_date: string;
  total_due: number;
  status: string;
}

interface DepositRow {
  id: string;
  deposit_type?: string;
  principal: number;
  tenure_months: number;
  maturity_amount: number;
  status: string;
}

interface InvestmentRow {
  id: string;
  asset_type: string;
  symbol: string;
  units_x1000: number;
  invested_paise: number;
}

export function WealthAndCreditScreen({ back }: { back: () => void }) {
  const [tab, setTab] = useState("loans");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [loanRequests, setLoanRequests] = useState<
    {
      id: string;
      loan_type: string;
      requested_amount_paise: number;
      sanctioned_amount_paise: number | null;
      tenure_months: number;
      status: string;
      manager_notes: string | null;
    }[]
  >([]);
  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [investments, setInvestments] = useState<InvestmentRow[]>([]);

  const [loanDrawer, setLoanDrawer] = useState(false);
  const [scheduleLoan, setScheduleLoan] = useState<LoanRow | null>(null);
  const [scheduleRows, setScheduleRows] = useState<LoanScheduleRow[]>([]);
  const [depositDrawer, setDepositDrawer] = useState<"fd" | "rd" | null>(null);
  const [investDrawer, setInvestDrawer] = useState<"buy" | "sell" | null>(null);
  const [breakFdId, setBreakFdId] = useState<string | null>(null);

  // Forms
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [loanType, setLoanType] = useState("personal");
  const [amountRupees, setAmountRupees] = useState("");
  const [tenureMonths, setTenureMonths] = useState("12");
  const [assetType, setAssetType] = useState("mutual_fund");
  const [symbol, setSymbol] = useState("NIFTY50");
  const [units, setUnits] = useState("1");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [accs, ls, lreqs, ds, invs] = await Promise.all([
        apiRequest<AccountInfo[]>("/accounts"),
        apiRequest<LoanRow[]>("/loans"),
        apiRequest<typeof loanRequests>("/loans/requests").catch(() => []),
        apiRequest<DepositRow[]>("/deposits/list"),
        apiRequest<InvestmentRow[]>("/investments"),
      ]);
      const active = accs.filter((a) => a.status === "active");
      setAccounts(active);
      if (active.length && !selectedAccountId) {
        setSelectedAccountId(String(active[0].id));
      }
      setLoans(ls);
      setLoanRequests(lreqs);
      setDeposits(ds);
      setInvestments(invs);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load wealth data.");
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const accountOptions = accounts.map((a) => ({
    value: String(a.id),
    label: `${a.nickname || "Kama INR"} · ${a.account_number.slice(-4)}`,
  }));

  async function handleApplyLoan(e: FormEvent) {
    e.preventDefault();
    if (busy || !selectedAccountId) return;
    const principal = parseRupeesToPaise(amountRupees);
    if (!principal || principal <= 0) {
      toast.error("Enter a valid loan amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/loans/requests", {
        method: "POST",
        body: {
          disbursal_account_id: Number(selectedAccountId),
          loan_type: loanType,
          principal,
          tenure_months: Number(tenureMonths) || 12,
        },
      });
      toast.success("Loan request sent for review.");
      setAmountRupees("");
      setLoanDrawer(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Loan application failed.");
    } finally {
      setBusy(false);
    }
  }

  async function openSchedule(loan: LoanRow) {
    setScheduleLoan(loan);
    try {
      const rows = await apiRequest<LoanScheduleRow[]>(`/loans/${loan.id}/schedule`);
      setScheduleRows(rows);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not load schedule.");
      setScheduleLoan(null);
    }
  }

  async function handlePayEmi(loanId: string) {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest(`/loans/${loanId}/emi`, { method: "POST" });
      toast.success("EMI paid.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "EMI payment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenDeposit(e: FormEvent) {
    e.preventDefault();
    if (busy || !depositDrawer || !selectedAccountId) return;
    const principal = parseRupeesToPaise(amountRupees);
    if (!principal || principal <= 0) {
      toast.error("Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/deposits/${depositDrawer}`, {
        method: "POST",
        body: {
          funding_account_id: Number(selectedAccountId),
          principal,
          tenure_months: Number(tenureMonths) || 12,
        },
      });
      toast.success(`${depositDrawer.toUpperCase()} opened.`);
      setAmountRupees("");
      setDepositDrawer(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not open deposit.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBreakFd() {
    if (!breakFdId || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/deposits/fd/${breakFdId}/break`, { method: "POST" });
      toast.success("FD closed prematurely and credited.");
      setBreakFdId(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not break FD.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTrade(e: FormEvent) {
    e.preventDefault();
    if (busy || !investDrawer || !selectedAccountId) return;
    const amount_paise = parseRupeesToPaise(amountRupees);
    const units_x1000 = Math.round(Number(units) * 1000);
    if (!amount_paise || amount_paise <= 0 || !units_x1000 || units_x1000 <= 0) {
      toast.error("Enter valid units and amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/investments/${investDrawer}`, {
        method: "POST",
        body: {
          account_id: Number(selectedAccountId),
          asset_type: assetType,
          symbol: symbol.trim().toUpperCase(),
          units_x1000,
          amount_paise,
        },
      });
      toast.success(investDrawer === "buy" ? "Investment purchased." : "Investment sold.");
      setAmountRupees("");
      setInvestDrawer(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Trade failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Loans and savings" back={back}>
      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-4">
        <TabsList className="grid h-11 w-full grid-cols-3 rounded-xl bg-muted p-1">
          <TabsTrigger value="loans" className="rounded-lg text-xs">Loans</TabsTrigger>
          <TabsTrigger value="deposits" className="rounded-lg text-xs">FD / RD</TabsTrigger>
          <TabsTrigger value="invest" className="rounded-lg text-xs">Invest</TabsTrigger>
        </TabsList>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            <TabsContent value="loans" className="mt-0 space-y-3">
              <Button
                type="button"
                className="h-11 w-full gap-2 rounded-xl active:scale-[0.98]"
                disabled={!accounts.length}
                onClick={() => setLoanDrawer(true)}
              >
                <Plus className="size-4" /> Request Loan Review
              </Button>
              {loanRequests.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Recent Loan Requests
                  </p>
                  {loanRequests.map((req) => (
                    <Card key={req.id} className="border-border bg-card">
                      <CardContent className="flex items-center justify-between gap-2 p-3.5">
                        <div>
                          <p className="text-sm font-medium capitalize text-foreground">
                            {req.loan_type.replace(/_/g, " ")} · {formatPaise(req.requested_amount_paise)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {req.tenure_months}m
                            {req.sanctioned_amount_paise
                              ? ` · Sanctioned: ${formatPaise(req.sanctioned_amount_paise)}`
                              : ""}
                            {req.manager_notes ? ` · ${req.manager_notes}` : ""}
                          </p>
                        </div>
                        <Badge variant="secondary" className="capitalize">
                          {req.status}
                        </Badge>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
              {loans.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No active or closed loans yet.
                  </CardContent>
                </Card>
              ) : (
                loans.map((l) => (
                  <Card key={l.id} className="border-border bg-card">
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Banknote className="size-4 text-primary" />
                          <div>
                            <p className="text-sm font-semibold capitalize">{l.loan_type} Loan</p>
                            <p className="text-xs text-muted-foreground">
                              EMI {formatPaise(l.emi_amount)} · {l.tenure_months}m
                            </p>
                          </div>
                        </div>
                        <Badge variant="secondary" className="capitalize">{l.status}</Badge>
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Principal: {formatPaise(l.principal)}</span>
                        <span className="font-semibold text-foreground">
                          Outstanding: {formatPaise(l.outstanding)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-10 rounded-xl"
                          onClick={() => void openSchedule(l)}
                        >
                          Schedule
                        </Button>
                        {l.status === "active" && (
                          <Button
                            size="sm"
                            className="h-10 rounded-xl"
                            disabled={busy}
                            onClick={() => void handlePayEmi(l.id)}
                          >
                            Pay EMI
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="deposits" className="mt-0 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  className="h-11 gap-1.5 rounded-xl active:scale-[0.98]"
                  disabled={!accounts.length}
                  onClick={() => setDepositDrawer("fd")}
                >
                  <Plus className="size-4" /> Open FD
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5 rounded-xl active:scale-[0.98]"
                  disabled={!accounts.length}
                  onClick={() => setDepositDrawer("rd")}
                >
                  <Plus className="size-4" /> Open RD
                </Button>
              </div>
              {deposits.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No Fixed or Recurring Deposits yet.
                  </CardContent>
                </Card>
              ) : (
                deposits.map((d) => (
                  <Card key={d.id} className="border-border bg-card">
                    <CardContent className="space-y-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Landmark className="size-4 text-primary" />
                          <span className="text-sm font-semibold uppercase">
                            {d.deposit_type || "FD"} · {d.tenure_months}m
                          </span>
                        </div>
                        <Badge variant="secondary" className="capitalize">{d.status}</Badge>
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Principal: {formatPaise(d.principal)}</span>
                        <span>Maturity: {formatPaise(d.maturity_amount)}</span>
                      </div>
                      {d.status === "active" && (
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-10 rounded-xl"
                          disabled={busy}
                          onClick={() => setBreakFdId(d.id)}
                        >
                          Break Deposit
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="invest" className="mt-0 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  className="h-11 gap-1.5 rounded-xl active:scale-[0.98]"
                  disabled={!accounts.length}
                  onClick={() => setInvestDrawer("buy")}
                >
                  <TrendingUp className="size-4" /> Buy Asset
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5 rounded-xl active:scale-[0.98]"
                  disabled={!accounts.length}
                  onClick={() => setInvestDrawer("sell")}
                >
                  Sell Asset
                </Button>
              </div>
              {investments.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No investments in your portfolio yet.
                  </CardContent>
                </Card>
              ) : (
                investments.map((inv) => (
                  <Card key={inv.id} className="border-border bg-card">
                    <CardContent className="flex items-center justify-between gap-2 p-4">
                      <div>
                        <p className="text-sm font-semibold">{inv.symbol}</p>
                        <p className="text-xs capitalize text-muted-foreground">
                          {inv.asset_type.replace(/_/g, " ")} · {(inv.units_x1000 / 1000).toFixed(3)} units
                        </p>
                      </div>
                      <strong className="text-sm tabular-nums">{formatPaise(inv.invested_paise)}</strong>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>
          </>
        )}
      </Tabs>

      {/* Loan Application Drawer */}
      <Drawer open={loanDrawer} onOpenChange={setLoanDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Request a loan review</DrawerTitle>
            <DrawerDescription>A bank manager will review your request before any funds are released.</DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleApplyLoan} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Disbursal Account</Label>
              <MobileSelect ariaLabel="Account" value={selectedAccountId} onValueChange={setSelectedAccountId} options={accountOptions} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Loan Type</Label>
              <MobileSelect
                ariaLabel="Loan Type"
                value={loanType}
                onValueChange={setLoanType}
                options={[
                  { value: "personal", label: "Personal Loan" },
                  { value: "microfinance", label: "Microfinance" },
                  { value: "jlg", label: "JLG Group Loan" },
                  { value: "kcc", label: "Kisan Credit (KCC)" },
                  { value: "gold", label: "Gold Loan" },
                  { value: "vehicle", label: "Vehicle Loan" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Principal (₹)</Label>
              <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="10000" className="h-11 bg-background" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Tenure (months)</Label>
              <Input required type="number" min={1} max={120} value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} className="h-11 bg-background" />
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "Processing…" : "Submit loan request"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Loan Schedule Drawer */}
      <Drawer open={Boolean(scheduleLoan)} onOpenChange={(o) => { if (!o) setScheduleLoan(null); }}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>EMI Schedule</DrawerTitle>
            <DrawerDescription>Installments for {scheduleLoan?.loan_type} loan</DrawerDescription>
          </DrawerHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto px-4">
            {scheduleRows.map((r) => (
              <div key={r.installment_no} className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs">
                <span>#{r.installment_no} · {r.due_date}</span>
                <div className="flex items-center gap-2">
                  <strong className="tabular-nums">{formatPaise(r.total_due)}</strong>
                  <Badge variant="outline" className="capitalize">{r.status}</Badge>
                </div>
              </div>
            ))}
          </div>
          <DrawerFooter>
            <Button className="h-11 w-full rounded-xl" onClick={() => setScheduleLoan(null)}>Close</Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Open FD/RD Drawer */}
      <Drawer open={Boolean(depositDrawer)} onOpenChange={(o) => { if (!o) setDepositDrawer(null); }}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Open {depositDrawer?.toUpperCase()}</DrawerTitle>
            <DrawerDescription>Debits your funding account and locks the deposit.</DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleOpenDeposit} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Funding Account</Label>
              <MobileSelect ariaLabel="Funding Account" value={selectedAccountId} onValueChange={setSelectedAccountId} options={accountOptions} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Amount (₹)</Label>
              <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="5000" className="h-11 bg-background" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Tenure (months)</Label>
              <Input required type="number" min={1} max={120} value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} className="h-11 bg-background" />
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "Opening…" : `Open ${depositDrawer?.toUpperCase()}`}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Invest Buy/Sell Drawer */}
      <Drawer open={Boolean(investDrawer)} onOpenChange={(o) => { if (!o) setInvestDrawer(null); }}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>{investDrawer === "buy" ? "Buy Investment" : "Sell Investment"}</DrawerTitle>
          </DrawerHeader>
          <form onSubmit={handleTrade} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Account</Label>
              <MobileSelect ariaLabel="Account" value={selectedAccountId} onValueChange={setSelectedAccountId} options={accountOptions} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Asset Type</Label>
              <MobileSelect
                ariaLabel="Asset Type"
                value={assetType}
                onValueChange={setAssetType}
                options={[
                  { value: "mutual_fund", label: "Mutual Fund" },
                  { value: "stock", label: "Stock" },
                  { value: "gold", label: "Digital Gold" },
                  { value: "crypto", label: "Crypto" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Symbol</Label>
              <Input required value={symbol} onChange={(e) => setSymbol(e.target.value)} className="h-11 bg-background uppercase" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Units</Label>
                <Input required inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} className="h-11 bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Amount (₹)</Label>
                <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} className="h-11 bg-background" />
              </div>
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "Submitting…" : investDrawer === "buy" ? "Buy" : "Sell"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      <ConfirmDrawer
        open={Boolean(breakFdId)}
        onOpenChange={(o) => { if (!o) setBreakFdId(null); }}
        title="Break deposit prematurely?"
        description="Premature closure may apply a penalty and credit the net amount to your account."
        confirmLabel="Break deposit"
        destructive
        busy={busy}
        onConfirm={confirmBreakFd}
      />
    </Screen>
  );
}
