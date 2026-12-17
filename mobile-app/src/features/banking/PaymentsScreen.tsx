import { useState } from "react";
import { Droplet, Flame, Globe, Lightbulb, Phone, Receipt, Tv } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { EmptyStateCard } from "@/components/mobile/EmptyStateCard";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { formatPaise } from "@/lib/money";
import type { AccountInfo, Page, Recipient, TransferInfo } from "@/types/api";
import type { BillPaymentInfo, BillerInfo, ExternalTransferInfo, IfscDetails, MandateInfo, PaymentRequestInfo } from "@/types/banking";
import { AccountSelect, ActionForm, AmountField, LoadState, Screen, accountLabel, amountFrom, dateTime, errorText, fieldClassName, notifyBankingChange, textField, useBankData } from "./controls";
import { PaymentReview, type Payment } from "./PaymentReview";

// These sandbox limits come from backend/app/services/external_transfers.py.
const IMPS_MAX = 50_000_000;
const RTGS_MIN = 20_000_000;

export type PaymentPage = "bills" | "bank" | "requests" | "mandates" | "transfers";
interface WorkspaceProps {
  accounts: AccountInfo[];
  review: (payment: Payment) => void;
}

export function PaymentsScreen({ page, back, activity }: {
  page: PaymentPage; back: () => void; activity: (entry?: number) => void;
}) {
  const accountData = useBankData<AccountInfo[]>("/accounts");
  const [payment, setPayment] = useState<Payment>();
  const accounts = (accountData.data ?? []).filter(a => a.status === "active");
  const titles = { bills: "Pay bills", bank: "Bank transfer", requests: "Payment requests", mandates: "Autopay", transfers: "Transfer history" };
  const pages = { bills: Bills, bank: External, requests: Requests, mandates: Mandates, transfers: Transfers };
  const Content = pages[page];

  return <>
    {payment && <PaymentReview payment={payment} back={() => setPayment(undefined)} done={() => setPayment(undefined)} activity={activity} />}
    <div hidden={Boolean(payment)}>
      <Screen title={titles[page]} back={back}>
        {accountData.data
          ? <Content accounts={accounts} review={setPayment} />
          : <LoadState error={accountData.error} reload={accountData.reload} />}
      </Screen>
    </div>
  </>;
}

const categories = [
  { value: "electricity", label: "Electricity", icon: Lightbulb },
  { value: "mobile", label: "Mobile", icon: Phone },
  { value: "broadband", label: "Broadband", icon: Globe },
  { value: "dth", label: "DTH", icon: Tv },
  { value: "gas", label: "Gas", icon: Flame },
  { value: "water", label: "Water", icon: Droplet },
] as const;

function Bills({ accounts, review }: WorkspaceProps) {
  const [category, setCategory] = useState<string>();
  const [id, setId] = useState("");
  const billers = useBankData<BillerInfo[]>(category ? `/bills/billers?category=${category}` : null);
  const payments = useBankData<BillPaymentInfo[]>("/bills/payments");
  const biller = billers.data?.find(item => item.biller_id === id);
  return <div className="flex flex-col gap-4">
    <p className="text-sm text-muted-foreground">Utility payments are simulated in Kama.</p>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{categories.map(({ value, label, icon: Icon }) =>
      <Button className="h-11 justify-start gap-2 rounded-xl bg-card px-3" variant={category === value ? "default" : "ghost"} aria-pressed={category === value}
        key={value} onClick={() => { setCategory(value); setId(""); }}><Icon className="size-4" /> {label}</Button>
    )}</div>
    {category && (!billers.data ? <LoadState error={billers.error} reload={billers.reload} /> : billers.data.length === 0 ? <p className="text-sm text-muted-foreground">No billers in this category.</p> :
      <label className="flex flex-col gap-1.5 text-sm font-medium">Biller<MobileSelect
        ariaLabel="Biller"
        value={id}
        onValueChange={setId}
        placeholder="Choose a biller"
        options={billers.data.map(item => ({ value: item.biller_id, label: item.name }))}
      /></label>)}
    {biller && <ActionForm key={id} label="Review bill payment" submit={form => {
      const amount = amountFrom(form);
      if (amount < biller.min_amount || amount > biller.max_amount) throw new Error("Enter an amount within the biller’s limits.");
      const account_id = Number(form.get("account"));
      const consumer_number = textField(form, "consumer");
      review({
        title: "Simulated bill payment", path: "/bills/pay", recipient: biller.name,
        source: accountLabel(accounts, account_id), amount, details: consumer_number,
        body: { account_id, biller_id: id, amount, consumer_number },
        challenge: { operation: "bill_pay", from_account_id: account_id, biller_id: id, amount },
      });
    }}>
      <AccountSelect accounts={accounts} label="Pay from" />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Customer identifier<input required name="consumer" minLength={4} maxLength={64} placeholder={biller.sample_consumer_id} className={fieldClassName} /></label>
      <AmountField />
      <p className="text-xs text-muted-foreground">Accepted amounts {formatPaise(biller.min_amount)} to {formatPaise(biller.max_amount)}.</p>
    </ActionForm>}
    <h2 className="pt-2 text-lg font-semibold">Bill payments</h2>
    {!payments.data ? <LoadState error={payments.error} reload={payments.reload} /> : payments.data.length === 0 ? (
      <EmptyStateCard icon={Receipt} title="No bill payments yet" description="Choose a category above to pay electricity, mobile, gas, or water bills." />
    ) : (
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">{payments.data.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div><strong>{row.biller_name}</strong><p className="text-xs text-muted-foreground">{dateTime(row.created_at)}</p><p className="font-mono text-xs text-muted-foreground">BBPS {row.reference_number}</p></div>
        <div className="text-right"><strong className="tabular-nums">{formatPaise(row.amount)}</strong><p className="text-xs capitalize text-muted-foreground">{row.status}</p></div>
      </li>)}</ul>
    )}
  </div>;
}

function External({ accounts, review }: WorkspaceProps) {
  const [code, setCode] = useState("");
  const [bank, setBank] = useState<IfscDetails>();
  const history = useBankData<ExternalTransferInfo[]>("/external-transfers");
  return <div className="flex flex-col gap-4">
    <p className="text-sm text-muted-foreground">Bank transfers move sandbox funds.</p>
    <ActionForm label="Look up branch" submit={async form => {
      const ifsc = textField(form, "code").toUpperCase();
      setBank(await apiRequest<IfscDetails>(`/external-banks/ifsc/${encodeURIComponent(ifsc)}`));
    }}>
      <label className="flex flex-col gap-1.5 text-sm font-medium">IFSC<input name="code" value={code} onChange={event => { setCode(event.target.value.toUpperCase()); setBank(undefined); }}
        pattern="[A-Z]{4}0[A-Z0-9]{6}" autoCapitalize="characters" required maxLength={11} className={fieldClassName} /></label>
    </ActionForm>
    {bank && <Alert className="rounded-xl border-border bg-card"><AlertDescription><strong>{bank.bank_name}</strong><br />{bank.branch}, {bank.city}</AlertDescription></Alert>}
    <ActionForm label="Review bank transfer" submit={form => {
      if (!bank) throw new Error("Look up the beneficiary’s IFSC to continue.");
      const from_account_id = Number(form.get("account"));
      const beneficiary_name = textField(form, "beneficiary");
      const account_number = textField(form, "number");
      const rail = textField(form, "rail");
      const amount = amountFrom(form);
      if (rail === "RTGS" && amount < RTGS_MIN) throw new Error(`RTGS requires at least ${formatPaise(RTGS_MIN)}.`);
      if (rail === "IMPS" && amount > IMPS_MAX) throw new Error(`IMPS supports up to ${formatPaise(IMPS_MAX)}.`);
      const description = textField(form, "description") || null;
      review({
        title: `Simulated ${rail} transfer`, path: "/external-transfers", amount,
        recipient: `${beneficiary_name} · •••• ${account_number.slice(-4)}`,
        source: accountLabel(accounts, from_account_id),
        details: [bank.bank_name, bank.branch, bank.ifsc, description].filter(Boolean).join(" · "),
        body: { from_account_id, beneficiary_name, account_number, ifsc: bank.ifsc, rail, amount, description },
        challenge: { operation: "external_transfer", from_account_id, ifsc: bank.ifsc, amount },
      });
    }}>
      <AccountSelect accounts={accounts} label="Pay from" />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Beneficiary name<input name="beneficiary" required maxLength={64} className={fieldClassName} /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">Beneficiary account number<input name="number" required inputMode="numeric" pattern="[0-9]{9,18}" className={fieldClassName} /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">Transfer method<MobileSelect
        ariaLabel="Transfer method"
        name="rail"
        defaultValue={(!bank || bank.imps_supported) ? "IMPS" : bank.neft_supported ? "NEFT" : "RTGS"}
        options={[
          ...(!bank || bank.imps_supported ? [{ value: "IMPS", label: "IMPS" }] : []),
          ...(!bank || bank.neft_supported ? [{ value: "NEFT", label: "NEFT" }] : []),
          ...(!bank || bank.rtgs_supported ? [{ value: "RTGS", label: "RTGS" }] : []),
        ]}
      /></label>
      <p className="text-xs text-muted-foreground">IMPS maximum {formatPaise(IMPS_MAX)} · RTGS minimum {formatPaise(RTGS_MIN)}</p>
      <AmountField />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Description<input name="description" maxLength={255} className={fieldClassName} /></label>
    </ActionForm>
    <h2 className="pt-2 text-lg font-semibold">Bank transfer history</h2>
    {!history.data ? <LoadState error={history.error} reload={history.reload} /> : history.data.length === 0 ? (
      <EmptyStateCard icon={Globe} title="No external transfers yet" description="Send via IMPS, NEFT, or RTGS using a beneficiary IFSC above." />
    ) : (
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">{history.data.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div><strong>{row.beneficiary_name}</strong><p className="text-xs text-muted-foreground">{row.bank_name} · {row.rail} · {row.status}</p><p className="font-mono text-xs text-muted-foreground">UTR {row.utr}</p></div>
        <div className="text-right"><strong className="tabular-nums">{formatPaise(row.amount)}</strong><p className="text-xs text-muted-foreground">{dateTime(row.created_at)}</p></div>
      </li>)}</ul>
    )}
  </div>;
}

function Requests({ accounts, review }: WorkspaceProps) {
  const [tab, setTab] = useState("payer");
  const [create, setCreate] = useState(false);
  const [pay, setPay] = useState<PaymentRequestInfo>();
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ id: number; action: "decline" | "cancel" } | null>(null);
  const requests = useBankData<PaymentRequestInfo[]>(`/payment-requests?role=${tab}`);
  async function confirmRespond() {
    if (busy || !pendingAction) return;
    const { id, action } = pendingAction;
    setBusy(true);
    try {
      await apiRequest(`/payment-requests/${id}/${action}`, { method: "POST" });
      toast.success(action === "decline" ? "Request declined." : "Request cancelled.");
      setPendingAction(null);
      notifyBankingChange();
    } catch (cause) { toast.error(errorText(cause)); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-col gap-4">
    <div className="kama-segments grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
      <Button className="h-11 rounded-xl" aria-pressed={tab === "payer"} variant={tab === "payer" ? "default" : "outline"} onClick={() => { setTab("payer"); setPay(undefined); }}>Incoming</Button>
      <Button className="h-11 rounded-xl" aria-pressed={tab === "requester"} variant={tab === "requester" ? "default" : "outline"} onClick={() => { setTab("requester"); setPay(undefined); }}>Outgoing</Button>
    </div>
    <div className="grid">
      <Button className="h-11 rounded-xl" variant={create ? "outline" : "default"} onClick={() => setCreate(!create)}>{create ? "Dismiss form" : "Request money"}</Button>
    </div>
    {create && <ActionForm label="Send payment request" submit={async form => {
      await apiRequest("/payment-requests", { method: "POST", body: {
        requester_account_id: Number(form.get("account")), payer_username: textField(form, "payer"),
        amount: amountFrom(form), description: textField(form, "description") || null,
        expires_in_hours: Number(form.get("expires")),
      } });
      setCreate(false);
      setTab("requester");
      notifyBankingChange();
    }}>
      <AccountSelect accounts={accounts} label="Receive into" />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Payer username<input name="payer" required minLength={3} maxLength={255} autoCapitalize="none" className={fieldClassName} /></label>
      <AmountField />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Description<input name="description" maxLength={255} className={fieldClassName} /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">Expires after (hours)<input type="number" name="expires" required defaultValue="24" min={1} max={168} className={fieldClassName} /></label>
    </ActionForm>}
    {pay && <ActionForm key={pay.id} label="Review request payment" submit={form => {
      const from_account_id = Number(form.get("account"));
      review({
        title: "Payment request", path: `/payment-requests/${pay.id}/pay`, recipient: pay.requester_username,
        source: accountLabel(accounts, from_account_id), amount: pay.amount, details: pay.description ?? undefined,
        body: { from_account_id }, challenge: { operation: "payment_request_pay", from_account_id, request_id: pay.id, amount: pay.amount },
      });
      setPay(undefined);
    }}>
      <p className="text-sm font-medium">{formatPaise(pay.amount)} requested by @{pay.requester_username}</p>
      <AccountSelect accounts={accounts} label="Pay from" />
    </ActionForm>}
    {!requests.data ? <LoadState error={requests.error} reload={requests.reload} /> :
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">{requests.data.map(row => <li key={row.id} className="flex flex-col gap-2 py-3">
        <div className="flex items-start justify-between gap-2">
          <div><strong>@{tab === "payer" ? row.requester_username : row.payer_username}</strong>
            {row.description && <p className="text-muted-foreground">{row.description}</p>}
            <p className="text-xs text-muted-foreground">{dateTime(row.created_at)}</p>
            {row.status === "pending" && <p className="text-xs text-muted-foreground">Expires {dateTime(row.expires_at)}</p>}
          </div>
          <div className="text-right"><strong className="tabular-nums">{formatPaise(row.amount)}</strong><p className="text-xs capitalize text-muted-foreground">{row.status}</p></div>
        </div>
        {row.status === "pending" && Date.parse(row.expires_at) > Date.now() && <div className="flex flex-wrap gap-2">
          {tab === "payer" && <Button className="h-11 rounded-xl" onClick={() => setPay(row)}>Pay request</Button>}
          <Button variant="destructive" className="h-11 rounded-xl" disabled={busy} onClick={() => setPendingAction({ id: row.id, action: tab === "payer" ? "decline" : "cancel" })}>{tab === "payer" ? "Decline" : "Cancel request"}</Button>
        </div>}
      </li>)}{!requests.data.length && <li className="py-3 text-muted-foreground">No {tab === "payer" ? "incoming" : "outgoing"} requests.</li>}</ul>}
    <ConfirmDrawer
      open={Boolean(pendingAction)}
      onOpenChange={(open) => { if (!open) setPendingAction(null); }}
      title={pendingAction?.action === "decline" ? "Decline request?" : "Cancel request?"}
      description={pendingAction?.action === "decline" ? "This will decline the incoming payment request." : "This will cancel your outgoing payment request."}
      confirmLabel={pendingAction?.action === "decline" ? "Decline" : "Cancel request"}
      destructive
      busy={busy}
      onConfirm={confirmRespond}
    />
  </div>;
}

function Mandates({ accounts, review }: WorkspaceProps) {
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "revoke"; id: number }
    | { kind: "create"; body: Record<string, unknown>; label: string }
    | null
  >(null);
  const mandates = useBankData<MandateInfo[]>(`/mandates${filter ? `?status=${filter}` : ""}`);
  async function manage(id: number, action: "pause" | "resume" | "revoke") {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await apiRequest<MandateInfo>(`/mandates/${id}/${action}`, { method: "POST" });
      toast.success(`Mandate status: ${updated.status}.`);
      notifyBankingChange();
    } catch (cause) { toast.error(errorText(cause)); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-col gap-4">
    <p className="text-sm text-muted-foreground">Run a payment cycle manually when it becomes due in the sandbox.</p>
    <div className="flex flex-wrap gap-2"><Button variant="outline" className="h-11 rounded-xl" onClick={() => setCreate(!create)}>{create ? "Dismiss form" : "Create mandate"}</Button></div>
    {create && <ActionForm label="Create mandate" submit={async form => {
      const name = textField(form, "recipient");
      const recipient = await apiRequest<Recipient>(`/users/${encodeURIComponent(name)}/recipient`);
      const amount = amountFrom(form);
      const start = textField(form, "start");
      setPendingConfirm({
        kind: "create",
        label: `Schedule ${formatPaise(amount)} to @${recipient.username}?`,
        body: {
          from_account_id: Number(form.get("account")), to_account_id: recipient.account_id,
          payee_label: recipient.username, amount, frequency: textField(form, "frequency"),
          start_at: start ? new Date(start).toISOString() : undefined,
        },
      });
    }}>
      <AccountSelect accounts={accounts} label="Pay from" />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Recipient username<input name="recipient" required minLength={3} className={fieldClassName} /></label>
      <AmountField />
      <label className="flex flex-col gap-1.5 text-sm font-medium">Frequency<MobileSelect
        ariaLabel="Frequency"
        name="frequency"
        defaultValue="monthly"
        options={[
          { value: "daily", label: "Daily" },
          { value: "weekly", label: "Weekly" },
          { value: "monthly", label: "Monthly" },
          { value: "one_time", label: "One time" },
        ]}
      /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">First cycle (optional)<input name="start" type="datetime-local" className={fieldClassName} /></label>
    </ActionForm>}
    <label className="flex flex-col gap-1.5 text-sm font-medium">Status<MobileSelect
      ariaLabel="Mandate status"
      value={filter}
      onValueChange={setFilter}
      placeholder="All mandates"
      options={[
        { value: "", label: "All mandates" },
        { value: "active", label: "Active" },
        { value: "paused", label: "Paused" },
        { value: "revoked", label: "Revoked" },
        { value: "completed", label: "Completed" },
      ]}
    /></label>
    {!mandates.data ? <LoadState error={mandates.error} reload={mandates.reload} /> : mandates.data.length === 0 ? (
      <EmptyStateCard icon={Flame} title="No autopay mandates" description="Create a recurring mandate to automate scheduled payments." />
    ) : (
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">{mandates.data.map(row => <li key={row.id} className="flex flex-col gap-2 py-3">
        <div className="flex items-start justify-between gap-2">
          <div><strong>@{row.payee_label}</strong><p className="text-xs capitalize text-muted-foreground">{row.frequency.replace("_", " ")} · {row.status}</p>
            {row.status === "active" && <p className="text-xs text-muted-foreground">Next cycle {dateTime(row.next_run_at)}</p>}
            <p className="text-xs text-muted-foreground">{row.execution_count} completed{row.last_run_at && ` · Last ${dateTime(row.last_run_at)}`}</p>
          </div>
          <strong className="tabular-nums">{formatPaise(row.amount)}</strong>
        </div>
        {["active", "paused"].includes(row.status) && <div className="flex flex-wrap gap-2">
          {row.status === "active" && <Button className="h-11 rounded-xl" disabled={Date.parse(row.next_run_at) > Date.now()} onClick={() => review({
            title: "Autopay cycle", path: `/mandates/${row.id}/execute`, recipient: row.payee_label,
            source: accountLabel(accounts, row.from_account_id), amount: row.amount, body: {},
            challenge: { operation: "mandate_execute", mandate_id: row.id, amount: row.amount },
          })}>Run cycle</Button>}
          <Button variant="outline" className="h-11 rounded-xl" disabled={busy} onClick={() => manage(row.id, row.status === "active" ? "pause" : "resume")}>{row.status === "active" ? "Pause" : "Resume"}</Button>
          <Button variant="destructive" className="h-11 rounded-xl" disabled={busy} onClick={() => setPendingConfirm({ kind: "revoke", id: row.id })}>Revoke</Button>
        </div>}
      </li>)}</ul>
    )}
    <ConfirmDrawer
      open={Boolean(pendingConfirm)}
      onOpenChange={open => { if (!open) setPendingConfirm(null); }}
      title={pendingConfirm?.kind === "revoke" ? "Revoke mandate?" : "Create mandate?"}
      description={pendingConfirm?.kind === "revoke" ? "This mandate will be permanently revoked and cannot be resumed." : pendingConfirm?.label ?? ""}
      confirmLabel={pendingConfirm?.kind === "revoke" ? "Revoke mandate" : "Create mandate"}
      destructive={pendingConfirm?.kind === "revoke"}
      busy={busy}
      onConfirm={async () => {
        if (!pendingConfirm) return;
        if (pendingConfirm.kind === "revoke") {
          await manage(pendingConfirm.id, "revoke");
        } else {
          setBusy(true);
          try {
            await apiRequest("/mandates", { method: "POST", body: pendingConfirm.body });
            setCreate(false);
            notifyBankingChange();
            toast.success("Mandate created.");
          } catch (cause) { toast.error(errorText(cause)); }
          finally { setBusy(false); }
        }
        setPendingConfirm(null);
      }}
    />
  </div>;
}

function Transfers() {
  const [cursor, setCursor] = useState<number>();
  const [id, setId] = useState<number>();
  const history = useBankData<Page<TransferInfo>>(`/transfers?limit=15${cursor ? `&cursor=${cursor}` : ""}`);
  const detail = useBankData<TransferInfo>(id ? `/transfers/${id}` : null);
  if (id) return <div className="flex flex-col gap-4">
    <Button variant="ghost" className="h-11 w-fit rounded-xl" onClick={() => setId(undefined)}>Back to transfers</Button>
    {!detail.data ? <LoadState error={detail.error} reload={detail.reload} /> : <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Amount</dt><dd className="font-semibold tabular-nums">{formatPaise(detail.data.amount)}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Status</dt><dd className="font-semibold capitalize">{detail.data.status}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">From account</dt><dd className="font-semibold">#{detail.data.from_account_id}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">To account</dt><dd className="font-semibold">#{detail.data.to_account_id}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Reference</dt><dd className="font-mono font-semibold">{detail.data.reference_number}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Date</dt><dd className="font-semibold">{dateTime(detail.data.created_at)}</dd></div>
      {detail.data.description && <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Description</dt><dd className="font-semibold">{detail.data.description}</dd></div>}
    </dl>}
  </div>;
  return <div className="flex flex-col gap-4">{!history.data ? <LoadState error={history.error} reload={history.reload} /> : <>
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">{history.data.items.map(row => <li key={row.id} className="flex items-center justify-between gap-2 py-3">
      <Button variant="ghost" className="h-auto px-0 text-left font-medium" onClick={() => setId(row.id)}>{row.description ?? "Kama transfer"}</Button>
      <div className="text-right"><strong className="tabular-nums">{formatPaise(row.amount)}</strong><p className="text-xs text-muted-foreground">{dateTime(row.created_at)}</p></div>
    </li>)}{!history.data.items.length && <li className="py-3 text-muted-foreground">No transfers to show.</li>}</ul>
    {history.data.next_cursor && <Button variant="outline" className="h-11 rounded-xl" onClick={() => setCursor(history.data?.next_cursor ?? undefined)}>Older transfers</Button>}
    {cursor && <Button variant="ghost" className="h-11 rounded-xl" onClick={() => setCursor(undefined)}>Latest transfers</Button>}
  </>}</div>;
}
