import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  CreditCard,
  FileText,
  Pencil,
  Plus,
  QrCode,
  Snowflake,
  Wallet,
} from "lucide-react";
import { toDataURL } from "qrcode";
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
} from "@/lib/api";
import { formatPaise, formatShortDate, parseRupeesToPaise } from "@/lib/money";
import { androidExport, exportOnAndroid, saveFile } from "@/features/banking/export";
import { PaymentReview, type Payment } from "@/features/banking/PaymentReview";
import { LoadState, Screen, useBankData, dateTime } from "@/features/banking/controls";
import type { UpiHandleInfo, UpiQrPayload } from "@/types/banking";
import type { AccountInfo, Page, StatementInfo, Transaction } from "@/types/api";

const ACCOUNT_TYPE_HELP: Record<string, string> = {
  A: "Basic Savings / Jan Dhan: ₹2,00,000 balance cap, ₹0 min balance, 4 debits/mo.",
  B: "Regular Savings / Salary: Full UPI, IMPS/NEFT/RTGS, OD & min balance configurable.",
  C: "Current / Business: Unlimited receipts, GST & Business Profile linked (no minor).",
  D: "Group Account (SHG / Chit / ROSCA): Requires group holder type.",
  E: "Cooperative / Dairy Society: Society savings & ledger settlements.",
  F: "Platform Payout: Designed for gig & delivery platform settlements.",
  G: "Joint / Family / Minor: Shared household or minor account.",
  H: "Linked Household View: Read-only family view (no branch/IFSC or debits).",
  W: "Wallet: ₹10,000 min-KYC cap (no branch/IFSC or cash deposit).",
};

function allowedHoldersFor(code: string) {
  if (code === "D") return [{ value: "group", label: "Group / SHG" }];
  if (code === "G") {
    return [
      { value: "joint", label: "Joint Account" },
      { value: "minor", label: "Minor Account" },
    ];
  }
  if (code === "C") {
    return [
      { value: "single", label: "Single Holder" },
      { value: "joint", label: "Joint Account" },
      { value: "group", label: "Group / Entity" },
    ];
  }
  return [
    { value: "single", label: "Single Holder" },
    { value: "joint", label: "Joint Account" },
    { value: "minor", label: "Minor Account" },
  ];
}

/** Phase 1 Account lifecycle + Deposit/Withdrawal + Phase 2 Statements. */
export function AccountsScreen({ initialAction, onBack, onDetails }: {
  initialAction?: "deposit" | "withdraw"; onBack: () => void; onDetails: (id: number) => void;
}) {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const openedShortcut = useRef(false);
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
  const [payment, setPayment] = useState<Payment>();
  const [cashCursor, setCashCursor] = useState<number>();
  const cashHistory = useBankData<Page<Transaction>>(actionType === "deposit" || actionType === "withdraw"
    ? `/${actionType === "deposit" ? "deposits" : "withdrawals"}?limit=10${cashCursor ? `&cursor=${cashCursor}` : ""}` : null);
  const [fromDate, setFromDate] = useState(() => new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [downloading, setDownloading] = useState<number>();
  const [statementCursor, setStatementCursor] = useState<number | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [editMinBalRupees, setEditMinBalRupees] = useState("");
  const [editOdRupees, setEditOdRupees] = useState("");
  const [editBusinessId, setEditBusinessId] = useState("");
  const [statements, setStatements] = useState<StatementInfo[]>([]);
  const [statementFormat, setStatementFormat] = useState<"csv" | "pdf">("csv");
  const [newAccountCode, setNewAccountCode] = useState<"A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "W">("B");
  const [newProductType, setNewProductType] = useState("regular_savings");
  const [newHolderType, setNewHolderType] = useState<"single" | "joint" | "group" | "minor">("single");
  const [newBusinessId, setNewBusinessId] = useState("");
  const [businesses, setBusinesses] = useState<{ id: string; legal_name: string }[]>([]);
  const [pendingCloseAcc, setPendingCloseAcc] = useState<AccountInfo | null>(null);
  const [pendingFreezeAcc, setPendingFreezeAcc] = useState<AccountInfo | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrImage, setQrImage] = useState("");
  const [qrVpa, setQrVpa] = useState("");
  const [qrBusy, setQrBusy] = useState(false);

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

  useEffect(() => { loadAccounts(); }, [loadAccounts]);
  useEffect(() => {
    if (!openSheet && actionType !== "rename") return;
    apiRequest<{ id: string; legal_name: string }[]>("/business/profiles")
      .then(setBusinesses)
      .catch(() => undefined);
  }, [openSheet, actionType]);
  useEffect(() => {
    const account = accounts.find(item => item.status === "active");
    if (initialAction && account && !openedShortcut.current) {
      openedShortcut.current = true;
      setActionAccount(account);
      setActionType(initialAction);
    }
  }, [initialAction, accounts]);

  async function handleOpenAccount(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        account_code: newAccountCode,
        product_type: newProductType,
        holder_type: newHolderType,
      };
      if (newNickname.trim()) body.nickname = newNickname.trim();
      if (newAccountCode === "C" && newBusinessId) body.business_id = newBusinessId;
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
      const code = actionAccount.account_code || "B";
      const patchBody: Record<string, unknown> = { nickname: renameInput.trim() };
      if (["B", "C"].includes(code) && editMinBalRupees.trim() !== "") {
        const minBal = parseRupeesToPaise(editMinBalRupees);
        if (minBal === null && !/^0(?:\.0{1,2})?$/.test(editMinBalRupees.trim())) {
          setError("Enter a valid min balance rule.");
          return;
        }
        patchBody.min_balance_rule = minBal ?? 0;
      }
      if (["A", "B", "C", "L2"].includes(code) && actionAccount.holder_type !== "minor" && editOdRupees.trim() !== "") {
        const od = parseRupeesToPaise(editOdRupees);
        if (od === null && !/^0(?:\.0{1,2})?$/.test(editOdRupees.trim())) {
          setError("Enter a valid overdraft limit.");
          return;
        }
        patchBody.overdraft_limit = od ?? 0;
      }
      if (["C", "L2"].includes(code) && editBusinessId) {
        patchBody.business_id = editBusinessId;
      }
      setIsSubmitting(true);
      try {
        await apiRequest<AccountInfo>(`/accounts/${actionAccount.id}`, {
          method: "PATCH",
          body: patchBody,
        });
        setActionType(null);
        setFeedback("Account settings updated.");
        await loadAccounts();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Update failed.");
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

    if (actionType === "withdraw" && paise > actionAccount.balance) {
      setError("The withdrawal exceeds your available balance.");
      return;
    }
    setPayment({
      title: actionType === "deposit" ? "Simulated deposit" : "Simulated withdrawal",
      path: actionType === "deposit" ? "/deposits" : "/withdrawals",
      recipient: actionAccount.nickname || "Kama INR", source: `•••• ${actionAccount.account_number.slice(-4)}`,
      amount: paise, body: { account_id: actionAccount.id, amount: paise }, receiptEntry: true,
    });
  }

  function handleCloseAccount(acc: AccountInfo) {
    if (acc.balance !== 0) {
      setError("An account can only be closed when its balance is zero.");
      return;
    }
    setPendingCloseAcc(acc);
  }

  async function confirmCloseAccount() {
    if (!pendingCloseAcc) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await apiRequest<AccountInfo>(`/accounts/${pendingCloseAcc.id}/close`, {
        method: "POST",
      });
      setPendingCloseAcc(null);
      setFeedback("Account closed.");
      await loadAccounts();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not close account."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function openStatements(acc: AccountInfo, cursor?: number) {
    setActionAccount(acc);
    setActionType("statements");
    setError(null);
    try {
      const list = await apiRequest<Page<StatementInfo>>(
        `/accounts/${acc.id}/statements?limit=15${cursor ? `&cursor=${cursor}` : ""}`
      );
      setStatements(cursor ? previous => [...previous, ...list.items] : list.items);
      setStatementCursor(list.next_cursor);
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
      await apiRequest<StatementInfo>(
        `/accounts/${actionAccount.id}/statements`,
        {
          method: "POST",
          body: { from_date: fromDate, to_date: toDate, format: statementFormat },
        }
      );
      await openStatements(actionAccount);
      setFeedback(`Statement (${statementFormat.toUpperCase()}) generated.`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Statement generation failed."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function openAccountQr(acc: AccountInfo) {
    setQrOpen(true);
    setQrBusy(true);
    setQrImage("");
    setQrVpa("");
    try {
      const handles = await apiRequest<UpiHandleInfo[]>("/upi/handles");
      const active = handles.filter((h) => h.status === "active");
      const chosen =
        active.find((h) => h.account_id === acc.id && h.is_primary) ??
        active.find((h) => h.account_id === acc.id) ??
        active.find((h) => h.is_primary) ??
        active[0];
      if (!chosen) {
        setQrVpa("");
        return;
      }
      const payload = await apiRequest<UpiQrPayload>("/upi/qr", {
        method: "POST",
        body: { vpa: chosen.vpa, amount: null },
      });
      setQrVpa(chosen.vpa);
      setQrImage(await toDataURL(payload.uri, { width: 480, margin: 3 }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not generate QR.");
      setQrOpen(false);
    } finally {
      setQrBusy(false);
    }
  }

  async function confirmFreezeToggle() {
    if (!pendingFreezeAcc) return;
    setError(null);
    setIsSubmitting(true);
    const action = pendingFreezeAcc.status === "frozen" ? "unfreeze" : "freeze";
    try {
      await apiRequest(`/accounts/${pendingFreezeAcc.id}/${action}`, { method: "POST" });
      toast.success(action === "freeze" ? "Account frozen." : "Account unfrozen.");
      setPendingFreezeAcc(null);
      await loadAccounts();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not ${action} account.`);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDownloadStatement(stmt: StatementInfo, share = false) {
    if (downloading) return;
    setError(null);
    setDownloading(stmt.id);
    try {
      const result = await apiDownloadText(`/statements/${stmt.id}/download`);
      const blob = await result.blob();
      const name = `kama-statement-${stmt.id}.${stmt.format}`;
      if (share && androidExport) await exportOnAndroid(blob, name, true);
      else await saveFile(blob, name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Statement download failed.");
    } finally {
      setDownloading(undefined);
    }
  }

  if (payment) return <PaymentReview payment={payment}
    back={() => setPayment(undefined)} done={() => {
      setPayment(undefined);
      setActionType(null);
      setAmountInput("");
      void loadAccounts();
    }} />;
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-background/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" type="button" aria-label="Back" onClick={onBack}><ArrowLeft /></Button>
          <div>
          <h1 className="text-lg font-bold tracking-tight">INR Accounts</h1>
          <p className="text-xs text-muted-foreground">
            Balances, funding & statements
          </p>
          </div>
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
                    <div className="flex min-w-0 items-center gap-2">
                      <CreditCard className="size-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-semibold">
                          {acc.nickname || "Primary INR Account"}
                        </span>
                        <span className="text-[10px] text-secondary-foreground/75 uppercase">
                          Code {acc.account_code || "B"} · {(acc.product_type || "regular_savings").replace(/_/g, " ")}
                        </span>
                      </div>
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
                          setCashCursor(undefined);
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
                          setCashCursor(undefined);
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

                  <div className="flex flex-wrap items-center justify-between gap-1 border-t border-border pt-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => void openAccountQr(acc)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-primary hover:bg-muted"
                        >
                          <QrCode className="size-3.5" />
                          QR
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActionAccount(acc);
                          setRenameInput(acc.nickname || "");
                          setEditMinBalRupees(acc.min_balance_rule ? String(acc.min_balance_rule / 100) : "0");
                          setEditOdRupees(acc.overdraft_limit ? String(acc.overdraft_limit / 100) : "0");
                          setEditBusinessId(acc.business_id || "");
                          setActionType("rename");
                          setError(null);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="size-3.5" />
                        Edit
                      </button>
                      <button type="button" onClick={() => onDetails(acc.id)} className="min-h-9 px-2 text-primary">
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => openStatements(acc)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:text-foreground"
                      >
                        <FileText className="size-3.5" />
                        Statements
                      </button>
                      {acc.status !== "closed" && (
                        <button
                          type="button"
                          onClick={() => setPendingFreezeAcc(acc)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted-foreground hover:text-foreground"
                        >
                          <Snowflake className="size-3.5" />
                          {acc.status === "frozen" ? "Unfreeze" : "Freeze"}
                        </button>
                      )}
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
      <Sheet open={openSheet} onOpenChange={open => { setError(null); setOpenSheet(open); }}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-[430px] rounded-t-3xl bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="text-left">
            <SheetTitle>Open INR Account</SheetTitle>
          </SheetHeader>
          {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <form onSubmit={handleOpenAccount} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="acc-type" className="text-xs">
                Account Type
              </Label>
              <MobileSelect
                id="acc-type"
                ariaLabel="Account Type"
                value={`${newAccountCode}:${newProductType}`}
                onValueChange={(val) => {
                  const [code, prod] = val.split(":");
                  const nextCode = code as "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "W";
                  setNewAccountCode(nextCode);
                  setNewProductType(prod);
                  const allowed = allowedHoldersFor(nextCode);
                  if (!allowed.some((h) => h.value === newHolderType)) {
                    setNewHolderType(allowed[0].value as "single" | "joint" | "group" | "minor");
                  }
                }}
                options={[
                  { value: "B:regular_savings", label: "Regular Savings (Code B)" },
                  { value: "B:salary", label: "Salary Account (Code B)" },
                  { value: "A:jan_dhan", label: "Jan Dhan / PMJDY (Code A)" },
                  { value: "A:bsbda", label: "BSBDA Basic Savings (Code A)" },
                  { value: "C:current", label: "Current Account (Code C)" },
                  { value: "C:business_current", label: "Business Current (Code C)" },
                  { value: "D:shg", label: "SHG Group Account (Code D)" },
                  { value: "E:coop_savings", label: "Coop / Dairy Savings (Code E)" },
                  { value: "F:platform_payout", label: "Gig Platform Payout (Code F)" },
                  { value: "G:joint", label: "Joint / Family (Code G)" },
                  { value: "G:minor", label: "Minor Account (Code G)" },
                  { value: "H:linked_household", label: "Household View (Code H)" },
                  { value: "W:wallet_min_kyc", label: "Wallet Min-KYC (Code W)" },
                ]}
              />
              <p className="rounded-xl bg-muted px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                {ACCOUNT_TYPE_HELP[newAccountCode]}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-holder" className="text-xs">
                Holder Type
              </Label>
              <MobileSelect
                id="acc-holder"
                ariaLabel="Holder Type"
                value={newHolderType}
                onValueChange={(val) => setNewHolderType(val as "single" | "joint" | "group" | "minor")}
                options={allowedHoldersFor(newAccountCode)}
              />
            </div>
            {newAccountCode === "C" && businesses.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="acc-biz" className="text-xs">
                  Link Business Profile (optional)
                </Label>
                <MobileSelect
                  id="acc-biz"
                  ariaLabel="Business Profile"
                  value={newBusinessId}
                  onValueChange={setNewBusinessId}
                  placeholder="No business linked"
                  options={[
                    { value: "", label: "None" },
                    ...businesses.map((b) => ({ value: b.id, label: b.legal_name })),
                  ]}
                />
              </div>
            )}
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

          {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          {actionType === "statements" ? (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2">
                {(["csv", "pdf"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={statementFormat === fmt}
                    onClick={() => setStatementFormat(fmt)}
                    className={`min-h-11 flex-1 rounded-xl border text-xs font-semibold ${
                      statementFormat === fmt
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-medium">From date<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-base" /></label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">To date<input type="date" value={toDate} min={fromDate} onChange={e => setToDate(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-base" /></label>
              </div>
              <Button
                type="button"
                disabled={isSubmitting || !fromDate || !toDate || fromDate > toDate}
                onClick={handleRequestStatement}
                className="w-full rounded-xl"
              >
                {isSubmitting ? "Generating…" : "Generate statement"}
              </Button>
              <div className="space-y-2">
                {statements.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No statements requested yet.
                  </p>
                ) : (
                  statements.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-xs"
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
                      <div className="bank-actions">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(downloading)}
                        onClick={() => handleDownloadStatement(s)}
                        className="h-9 rounded-lg text-xs"
                      >
                        {downloading === s.id ? "Preparing…" : "Download"}
                      </Button>
                      {androidExport && <Button type="button" variant="outline" disabled={Boolean(downloading)}
                        onClick={() => handleDownloadStatement(s, true)}>Share</Button>}
                      </div>
                    </div>
                  ))
                )}
              </div>
              {statementCursor != null && actionAccount && <Button onClick={() => openStatements(actionAccount, statementCursor)}>Load older statements</Button>}
            </div>
          ) : (
            <>
            <form onSubmit={handleCashSubmit} className="mt-4 space-y-4">
              {actionType === "rename" ? (
                <div className="space-y-3">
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
                  {["B", "C"].includes(actionAccount?.account_code || "B") && (
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-minbal" className="text-xs">
                        Minimum Balance Rule (₹)
                      </Label>
                      <Input
                        id="edit-minbal"
                        inputMode="decimal"
                        value={editMinBalRupees}
                        onChange={(e) => setEditMinBalRupees(e.target.value)}
                        className="h-11 bg-card"
                      />
                    </div>
                  )}
                  {["A", "B", "C", "L2"].includes(actionAccount?.account_code || "B") &&
                    actionAccount?.holder_type !== "minor" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="edit-od" className="text-xs">
                          Overdraft Limit (₹)
                        </Label>
                        <Input
                          id="edit-od"
                          inputMode="decimal"
                          value={editOdRupees}
                          onChange={(e) => setEditOdRupees(e.target.value)}
                          className="h-11 bg-card"
                        />
                      </div>
                    )}
                  {["C", "L2"].includes(actionAccount?.account_code || "B") && businesses.length > 0 && (
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-biz" className="text-xs">
                        Linked Business Profile
                      </Label>
                      <MobileSelect
                        id="edit-biz"
                        ariaLabel="Linked Business Profile"
                        value={editBusinessId}
                        onValueChange={setEditBusinessId}
                        placeholder="Select business"
                        options={businesses.map((b) => ({ value: b.id, label: b.legal_name }))}
                      />
                    </div>
                  )}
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
            {(actionType === "deposit" || actionType === "withdraw") && <section className="mt-4 flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Simulated cash history</h3>
              {!cashHistory.data ? <LoadState error={cashHistory.error} reload={cashHistory.reload} /> :
                <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">{cashHistory.data.items.map(row =>
                  <li key={row.id} className="flex items-center justify-between py-2.5">{dateTime(row.created_at)} <strong className="tabular-nums">{formatPaise(row.amount)}</strong></li>
                )}{cashHistory.data.items.length === 0 && <li className="py-2.5 text-muted-foreground">No cash movements yet.</li>}</ul>}
              {cashHistory.data?.next_cursor != null && <Button variant="outline" className="h-11 rounded-xl" onClick={() => setCashCursor(cashHistory.data?.next_cursor ?? undefined)}>Older movements</Button>}
              {cashCursor && <Button variant="ghost" className="h-11 rounded-xl" onClick={() => setCashCursor(undefined)}>Latest movements</Button>}
            </section>}
            </>
          )}
        </SheetContent>
      </Sheet>
      <ConfirmDrawer
        open={Boolean(pendingCloseAcc)}
        onOpenChange={(open) => { if (!open) setPendingCloseAcc(null); }}
        title="Close account permanently?"
        description="This will permanently close your zero-balance INR account."
        confirmLabel="Close account"
        destructive
        busy={isSubmitting}
        onConfirm={confirmCloseAccount}
      />
      <ConfirmDrawer
        open={Boolean(pendingFreezeAcc)}
        onOpenChange={(open) => { if (!open) setPendingFreezeAcc(null); }}
        title={pendingFreezeAcc?.status === "frozen" ? "Unfreeze account?" : "Freeze account?"}
        description={
          pendingFreezeAcc?.status === "frozen"
            ? "Debits and transfers will be re-enabled on this account."
            : "This will temporarily block outgoing debits on this account."
        }
        confirmLabel={pendingFreezeAcc?.status === "frozen" ? "Unfreeze" : "Freeze account"}
        destructive={pendingFreezeAcc?.status !== "frozen"}
        busy={isSubmitting}
        onConfirm={confirmFreezeToggle}
      />
      <Drawer open={qrOpen} onOpenChange={setQrOpen}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Account Receive QR</DrawerTitle>
            <DrawerDescription>
              {qrVpa ? `Scan to pay ${qrVpa}` : "Create a @kama UPI ID in Scan & Pay to receive QR payments."}
            </DrawerDescription>
          </DrawerHeader>
          <div className="flex flex-col items-center gap-3 px-4 py-2">
            {qrBusy ? (
              <div className="size-56 animate-pulse rounded-2xl bg-muted" />
            ) : qrImage ? (
              <img
                src={qrImage}
                alt="Account payment QR"
                className="aspect-square w-56 rounded-2xl border border-border bg-card p-2"
              />
            ) : null}
          </div>
          <DrawerFooter className="gap-2 pt-2">
            {qrVpa && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl"
                onClick={async () => {
                  await navigator.clipboard.writeText(qrVpa);
                  toast.success("UPI ID copied.");
                }}
              >
                Copy {qrVpa}
              </Button>
            )}
            <Button
              type="button"
              className="h-11 w-full rounded-xl"
              onClick={() => setQrOpen(false)}
            >
              Done
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}


interface AccountSummaryResponse {
  total_credits: number;
  total_debits: number;
  transaction_count: number;
  account_code: string;
  product_type: string;
  kyc_level: string;
  common: {
    account_number: string;
    bank_name: string;
    branch: string;
    ifsc: string;
    holder_type: string;
    kyc_level: string;
    status: string;
    opened_on: string | null;
    min_balance_rule: number;
    overdraft_limit: number;
    kyc_documents: {
      id: string;
      doc_type: string;
      number_last4: string;
      verification_status: string;
      is_primary_proof: boolean;
    }[];
  };
  type_specific: {
    account_code: string;
    product_type: string;
    type_name: string | null;
    rules: {
      balance_cap_paise: number | null;
      monthly_debit_limit: number | null;
      cash_deposit_cap_paise: number | null;
      freeze_mode: string | null;
      interest_rate_bps: number | null;
    };
    business_profile: {
      id: string;
      legal_name: string;
      trade_name: string | null;
      constitution: string;
      gstin: string | null;
      cin: string | null;
      udyam_number: string | null;
      entity_pan_masked: string | null;
      primary_mcc: string | null;
      declared_monthly_sales_paise: number | null;
    } | null;
  };
}

export function AccountDetails({ id, back, history }: { id: number; back: () => void; history: () => void }) {
  const account = useBankData<AccountInfo>(`/accounts/${id}`);
  const balance = useBankData<{ balance: number; currency: string }>(`/accounts/${id}/balance`);
  const summary = useBankData<AccountSummaryResponse>(`/accounts/${id}/summary`);
  return <Screen title="Account details" back={back}>
    {!account.data || !balance.data ? <LoadState error={account.error ?? balance.error} reload={() => { account.reload(); balance.reload(); summary.reload(); }} /> :
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1 py-2">
          <span className="text-sm text-muted-foreground">{account.data.nickname ?? "Kama INR"}</span>
          <strong className="text-3xl font-bold tabular-nums">{formatPaise(balance.data.balance)}</strong>
        </div>

        {summary.data && (
          <div className="grid grid-cols-3 gap-2">
            <Card className="border-border bg-card"><CardContent className="p-3 text-center"><p className="text-[11px] text-muted-foreground">Credits</p><strong className="text-xs tabular-nums">{formatPaise(summary.data.total_credits)}</strong></CardContent></Card>
            <Card className="border-border bg-card"><CardContent className="p-3 text-center"><p className="text-[11px] text-muted-foreground">Debits</p><strong className="text-xs tabular-nums">{formatPaise(summary.data.total_debits)}</strong></CardContent></Card>
            <Card className="border-border bg-card"><CardContent className="p-3 text-center"><p className="text-[11px] text-muted-foreground">Txns</p><strong className="text-xs tabular-nums">{summary.data.transaction_count}</strong></CardContent></Card>
          </div>
        )}

        {/* Common Account Metadata */}
        <section className="space-y-1.5">
          <h2 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Common Account Details</h2>
          <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Account number</dt><dd className="font-mono font-semibold">{account.data.account_number}</dd></div>
            {summary.data && (
              <>
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">{summary.data.common.branch ? "Bank & Branch" : "Provider"}</dt><dd className="font-semibold">{summary.data.common.branch ? `${summary.data.common.bank_name} · ${summary.data.common.branch}` : summary.data.common.bank_name}</dd></div>
                {summary.data.common.ifsc !== "N/A" && (
                  <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">IFSC</dt><dd className="font-mono font-semibold">{summary.data.common.ifsc}</dd></div>
                )}
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Holder Type</dt><dd className="font-semibold capitalize">{summary.data.common.holder_type}</dd></div>
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">KYC Level</dt><dd className="font-semibold capitalize">{summary.data.common.kyc_level}</dd></div>
              </>
            )}
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Status</dt><dd className="font-semibold capitalize">{account.data.status}</dd></div>
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Opened</dt><dd className="font-semibold">{dateTime(account.data.created_at)}</dd></div>
          </dl>
        </section>

        {/* Shared Person KYC Documents */}
        {summary.data && summary.data.common.kyc_documents.length > 0 && (
          <section className="space-y-1.5">
            <h2 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Owner KYC Documents</h2>
            <Card className="border-border bg-card">
              <CardContent className="flex flex-wrap gap-2 p-3.5">
                {summary.data.common.kyc_documents.map((d) => (
                  <Badge key={d.id} variant="secondary" className="gap-1.5 text-xs uppercase">
                    {d.doc_type.replace(/_/g, " ")} · ••••{d.number_last4} ({d.verification_status.replace(/_/g, " ")})
                  </Badge>
                ))}
              </CardContent>
            </Card>
          </section>
        )}

        {/* Account-Type Specific Rules */}
        {summary.data && (
          <section className="space-y-1.5">
            <h2 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Type-Specific Rules (Code {summary.data.type_specific.account_code})
            </h2>
            <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Product</dt><dd className="font-semibold capitalize">{(summary.data.type_specific.product_type || "").replace(/_/g, " ")}</dd></div>
              {summary.data.type_specific.type_name && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Category</dt><dd className="font-semibold">{summary.data.type_specific.type_name}</dd></div>
              )}
              {summary.data.type_specific.rules.interest_rate_bps != null && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Interest Rate</dt><dd className="font-semibold">{(summary.data.type_specific.rules.interest_rate_bps / 100).toFixed(2)}% p.a.</dd></div>
              )}
              <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Balance Cap</dt><dd className="font-semibold">{summary.data.type_specific.rules.balance_cap_paise != null ? formatPaise(summary.data.type_specific.rules.balance_cap_paise) : "No cap"}</dd></div>
              <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Monthly Debit Limit</dt><dd className="font-semibold">{summary.data.type_specific.rules.monthly_debit_limit ?? "Unlimited"}</dd></div>
              {summary.data.type_specific.rules.cash_deposit_cap_paise != null && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Cash Deposit Cap</dt><dd className="font-semibold">{formatPaise(summary.data.type_specific.rules.cash_deposit_cap_paise)}</dd></div>
              )}
            </dl>
          </section>
        )}

        {/* Linked Business Profile (GSTIN / CIN / Udyam) */}
        {summary.data?.type_specific.business_profile && (
          <section className="space-y-1.5">
            <h2 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Linked Business & GST</h2>
            <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
              <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Legal Name</dt><dd className="font-semibold">{summary.data.type_specific.business_profile.legal_name}</dd></div>
              <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Constitution</dt><dd className="font-semibold capitalize">{summary.data.type_specific.business_profile.constitution.replace(/_/g, " ")}</dd></div>
              {summary.data.type_specific.business_profile.gstin && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">GSTIN</dt><dd className="font-mono font-semibold">{summary.data.type_specific.business_profile.gstin}</dd></div>
              )}
              {summary.data.type_specific.business_profile.cin && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">CIN</dt><dd className="font-mono font-semibold">{summary.data.type_specific.business_profile.cin}</dd></div>
              )}
              {summary.data.type_specific.business_profile.udyam_number && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Udyam</dt><dd className="font-mono font-semibold">{summary.data.type_specific.business_profile.udyam_number}</dd></div>
              )}
              {summary.data.type_specific.business_profile.entity_pan_masked && (
                <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Entity PAN</dt><dd className="font-mono font-semibold">{summary.data.type_specific.business_profile.entity_pan_masked}</dd></div>
              )}
            </dl>
          </section>
        )}

        <Button variant="outline" className="h-11 rounded-xl" onClick={history}>Account activity</Button>
      </div>}
  </Screen>;
}
