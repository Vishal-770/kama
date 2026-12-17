import { useEffect, useState, type FormEvent } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatPaise, formatShortDate } from "@/lib/money";
import type {
  CorrectionPayload,
  IncomePurpose,
  IncomeTransactionDetail,
} from "./types";

interface TransactionDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: IncomeTransactionDetail | null;
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  onSaveCorrection: (
    transactionId: number,
    payload: CorrectionPayload
  ) => Promise<void>;
}

const CREDIT_PURPOSE_OPTIONS: { value: IncomePurpose; label: string }[] = [
  { value: "gig_payout", label: "Delivery / Gig Payout" },
  { value: "sales", label: "Sales / Tailoring" },
  { value: "salary", label: "Salary" },
  { value: "freelance", label: "Freelance" },
  { value: "loan_received", label: "Loan Received" },
  { value: "repayment_received", label: "Repayment Received" },
  { value: "own_account_transfer", label: "Own-Account Transfer" },
  { value: "cash_deposit", label: "Cash Deposit" },
  { value: "gift_received", label: "Gift Received" },
  { value: "unknown_credit", label: "Keep Under Review" },
];

const DEBIT_PURPOSE_OPTIONS: { value: IncomePurpose; label: string }[] = [
  { value: "business_cost", label: "Business Cost" },
  { value: "household_spend", label: "Household Spend" },
  { value: "debt_payment", label: "Debt / EMI Payment" },
  { value: "own_account_transfer", label: "Own-Account Transfer" },
  { value: "unknown_debit", label: "Unknown Debit" },
];

export function evidenceLabel(status: string): string {
  switch (status) {
    case "corroborated":
      return "Corroborated (2+ sources)";
    case "bank_sms_only":
      return "Bank SMS only";
    case "gpay_only":
      return "GPay notification only";
    case "bank_simulator":
      return "Bank simulator record";
    default:
      return status.replace(/_/g, " ");
  }
}

export function TransactionDetailSheet({
  open,
  onOpenChange,
  detail,
  isLoading,
  error,
  isSaving,
  onSaveCorrection,
}: TransactionDetailSheetProps) {
  const [purpose, setPurpose] = useState<IncomePurpose>("unknown_credit");
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (detail) {
      setPurpose(detail.purpose);
      setLabel(detail.earning_source_label ?? "");
      setNote("");
      setSavedNotice(false);
    }
  }, [detail]);

  const options =
    detail?.direction === "debit"
      ? DEBIT_PURPOSE_OPTIONS
      : CREDIT_PURPOSE_OPTIONS;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSavedNotice(false);
    await onSaveCorrection(detail.id, {
      purpose,
      earning_source_label: label.trim() || null,
      resolve_review: true,
      note: note.trim() || null,
    });
    setNote("");
    setSavedNotice(true);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[88dvh] max-w-[430px] overflow-y-auto rounded-t-3xl bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader className="px-0 text-left">
          <SheetTitle>Transaction Evidence & Category</SheetTitle>
        </SheetHeader>

        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading record details...</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        {detail && !isLoading && (
          <div className="space-y-4 pb-2">
            {/* Canonical Summary */}
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {detail.direction === "credit" ? "Credit" : "Debit"} ·{" "}
                    {formatShortDate(detail.transaction_at)}
                  </p>
                  <p className="mt-0.5 text-2xl font-bold tracking-tight text-foreground">
                    {detail.direction === "credit" ? "+" : "-"}
                    {formatPaise(detail.amount)}
                  </p>
                </div>
                <Badge
                  variant={detail.is_supported ? "default" : "secondary"}
                  className="text-[11px]"
                >
                  {evidenceLabel(detail.evidence_status)}
                </Badge>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs">
                <div>
                  <span className="text-muted-foreground">Timestamp: </span>
                  <span className="font-medium capitalize">
                    {detail.time_precision.replace("_", " ")}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Ref: </span>
                  <span className="font-mono">
                    {detail.masked_reference ?? "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Account: </span>
                  <span>{detail.account_hint ?? "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Counterparty: </span>
                  <span>{detail.counterparty_hint ?? "—"}</span>
                </div>
              </div>
            </div>

            {/* Observations Provenance */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ShieldCheck className="size-4 text-primary" />
                <span>Source Observations ({detail.observations.length})</span>
              </div>
              {detail.observations.map((obs) => (
                <div
                  key={obs.id}
                  className="rounded-xl border border-border bg-card p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold capitalize">
                      {obs.source_type.replace(/_/g, " ")}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {obs.institution || obs.payment_method || "Recorded"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Observed: {formatShortDate(obs.observed_at)} · Ref:{" "}
                    {obs.masked_reference ?? "None"} · Precision:{" "}
                    {obs.time_precision.replace("_", " ")}
                  </p>
                </div>
              ))}
            </div>

            {/* Category Correction Form */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-3 rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">
                  Correct Category or Source Label
                </p>
                {detail.is_user_corrected && (
                  <Badge variant="secondary" className="text-[10px]">
                    User corrected
                  </Badge>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="income-purpose-select" className="text-xs">
                  Category
                </Label>
                <select
                  id="income-purpose-select"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value as IncomePurpose)}
                  className="h-11 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground"
                >
                  {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="income-source-label" className="text-xs">
                  Earning / Cost Label (optional)
                </Label>
                <Input
                  id="income-source-label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Delivery, Tailoring, Raw Material"
                  className="h-11 rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="income-correction-note" className="text-xs">
                  Reason / Note (optional)
                </Label>
                <Input
                  id="income-correction-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Why you changed this category"
                  className="h-11 rounded-xl text-xs"
                />
              </div>

              {savedNotice && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                  <Check className="size-4" />
                  Saved! Underlying evidence status preserved.
                </p>
              )}

              <Button
                type="submit"
                disabled={isSaving}
                className="h-11 w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground active:scale-[0.98]"
              >
                {isSaving ? "Saving..." : "Save Correction"}
              </Button>
            </form>

            {/* Audit History */}
            {detail.corrections.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-foreground">
                  Correction History
                </p>
                {detail.corrections.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-border bg-muted/40 p-2.5 text-[11px] text-muted-foreground"
                  >
                    <p className="font-medium text-foreground">
                      @{c.changed_by}: {c.previous_purpose} → {c.new_purpose}
                    </p>
                    <p>
                      {formatShortDate(c.created_at)}
                      {c.note ? ` · ${c.note}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
