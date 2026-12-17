import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Bell, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { apiRequest } from "@/lib/api";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import type { AccountInfo, Alert, Page, Transaction, TransferInfo } from "@/types/api";
import {
  ActionForm,
  ErrorBanner,
  LoadState,
  Screen,
  dateTime,
  errorText,
  fieldClassName,
  notifyBankingChange,
  textField,
  useBankData,
} from "@/features/banking/controls";

type ActivityTab = "transactions" | "notifications";
interface ActivityScreenProps {
  initialTab?: ActivityTab;
  account?: number;
  entry?: number;
  back?: () => void;
  onTransaction: (id: number) => void;
}

export function ActivityScreen({ initialTab = "transactions", account, entry, back, onTransaction }: ActivityScreenProps) {
  const [tab, setTab] = useState(initialTab);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sheet, setSheet] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const accountData = useBankData<AccountInfo[]>(account ? null : "/accounts");
  const params = new URLSearchParams({ limit: "20", ...filters });
  const path = tab === "notifications" ? "/notifications?limit=20"
    : `${account ? `/accounts/${account}/transactions` : "/transactions"}?${params}`;

  useEffect(() => { setTab(initialTab); }, [initialTab]);
  const [page, setPage] = useState<{ path: string; items: (Transaction | Alert)[]; cursor: number | null }>();
  const generation = useRef(0);
  const [loadError, setLoadError] = useState<string>();
  async function load(cursor?: number) {
    const ticket = ++generation.current;
    setBusy(true);
    setLoadError(undefined);
    try {
      const next = await apiRequest<Page<Transaction | Alert>>(path + (cursor ? `&cursor=${cursor}` : ""));
      if (generation.current !== ticket) return;
      setPage(previous => {
        const rows = cursor && previous?.path === path ? previous.items : [];
        const ids = new Set(rows.map(row => row.id));
        return { path, items: [...rows, ...next.items.filter(item => !ids.has(item.id))], cursor: next.next_cursor };
      });
    } catch (cause) {
      if (generation.current === ticket) setLoadError(errorText(cause));
    } finally { if (generation.current === ticket) setBusy(false); }
  }

  useEffect(() => {
    if (!entry) void load();
    const update = () => { if (!entry) void load(); };
    window.addEventListener("kama:banking-changed", update);
    return () => { generation.current++; window.removeEventListener("kama:banking-changed", update); };
  }, [path, entry]);

  async function markRead(id?: number, linkedEntry?: number) {
    setMessage("");
    try {
      if (id) {
        const updated = await apiRequest<Alert>(`/notifications/${id}/read`, { method: "PATCH" });
        setPage(previous => previous && { ...previous, items: previous.items.map(row => row.id === id ? updated : row) });
      } else {
        await apiRequest("/notifications/read-all", { method: "POST" });
        notifyBankingChange();
      }
      if (linkedEntry) onTransaction(linkedEntry);
    } catch (cause) { setMessage(errorText(cause)); }
  }

  const items = page?.path === path ? page.items : undefined;
  const groups = new Map<string, Transaction[]>();
  if (tab === "transactions") for (const row of (items ?? []) as Transaction[]) {
    const day = new Date(row.created_at).toLocaleDateString("en-IN", { dateStyle: "full" });
    const list = groups.get(day) ?? [];
    list.push(row);
    groups.set(day, list);
  }

  return <Screen title={account ? "Account activity" : "Activity"} back={back}>
    <div className="flex flex-col gap-4">
      {!account && <div className="kama-segments grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        <Button className="h-11 rounded-xl" aria-pressed={tab === "transactions"} variant={tab === "transactions" ? "default" : "outline"} onClick={() => setTab("transactions")}>Transactions</Button>
        <Button className="h-11 rounded-xl" aria-pressed={tab === "notifications"} variant={tab === "notifications" ? "default" : "outline"} onClick={() => setTab("notifications")}><Bell className="size-4" /> Notifications</Button>
      </div>}
      {message && <ErrorBanner message={message} />}
      {tab === "transactions" ? <div className="kama-filters flex flex-wrap gap-1">
        {["", "credit", "debit"].map((type, index) => <Button key={type} className="h-11 rounded-xl" variant={(filters.type ?? "") === type ? "default" : "outline"}
          aria-pressed={(filters.type ?? "") === type} onClick={() => setFilters(old => {
            const next = { ...old };
            if (type) next.type = type; else delete next.type;
            return next;
          })}>{["All", "Incoming", "Outgoing"][index]}</Button>)}
        <Button variant="ghost" className="h-11 rounded-xl" onClick={() => setSheet(true)}><SlidersHorizontal className="size-4" /> Filters</Button>
      </div> : <Button variant="outline" className="h-11 rounded-xl" onClick={() => markRead()}>Mark all as read</Button>}
      {!items && <LoadState error={loadError} reload={() => load()} />}
      {items && loadError && <ErrorBanner message={loadError} />}
      {items?.length === 0 && <p className="text-sm text-muted-foreground">{tab === "transactions" ? "No transactions match." : "You’re all caught up."}</p>}
      {tab === "transactions" ? [...groups].map(([day, rows]) => <section key={day} className="space-y-1.5">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{day}</h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-3">{rows.map(item => <li key={item.id}>
          <button type="button" className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3 text-left active:opacity-80" onClick={() => onTransaction(item.id)}>
            <span className="grid size-9 place-items-center rounded-xl bg-muted text-primary">{item.type === "credit" ? <ArrowDownLeft className="size-4" aria-hidden /> : <ArrowUpRight className="size-4" aria-hidden />}</span>
            <span className="min-w-0"><strong className="block truncate text-sm font-medium">{item.description || item.category}</strong><small className="block text-xs text-muted-foreground">{item.type === "credit" ? "Incoming" : "Outgoing"} · Account #{item.account_id}</small></span>
            <strong className="text-right text-sm font-semibold tabular-nums">{item.type === "credit" ? "+" : "−"}{formatPaise(Math.abs(item.amount))}</strong>
          </button>
        </li>)}</ul>
      </section>) : <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4">{(items as Alert[] | undefined)?.map(alert => <li key={alert.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
        <div><strong className="capitalize">{alert.event.replace(/_/g, " ")}</strong>
          <p className="text-xs text-muted-foreground">{dateTime(alert.created_at)}</p>{!alert.read_at && <Badge className="mt-1">Unread</Badge>}</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 rounded-xl" onClick={() => markRead(alert.id, alert.entry_id)}>View activity</Button>
          {!alert.read_at && <Button variant="ghost" className="h-11 rounded-xl" onClick={() => markRead(alert.id)}>Mark read</Button>}
        </div>
      </li>)}</ul>}
      {items && page?.cursor != null && <Button disabled={busy} variant="outline" className="h-11 rounded-xl" onClick={() => load(page.cursor ?? undefined)}>{busy ? "Loading…" : "Load more"}</Button>}
    </div>
    <Sheet open={sheet} onOpenChange={setSheet}>
      <SheetContent side="bottom" className="rounded-t-2xl pb-6">
        <SheetHeader><SheetTitle>Filter transactions</SheetTitle></SheetHeader>
        <ActionForm label="Apply filters" submit={form => {
          const next: Record<string, string> = filters.type ? { type: filters.type } : {};
          for (const key of ["category", "channel", "status", "q", "from_date", "to_date", "account_id"]) {
            const val = textField(form, key);
            if (val) next[key] = val;
          }
          for (const key of ["min_amount", "max_amount"]) {
            const value = textField(form, key);
            if (!value) continue;
            const amount = parseRupeesToPaise(value);
            if (amount == null && !/^0(?:\.0{1,2})?$/.test(value)) throw new Error("Enter valid minimum and maximum amounts.");
            next[key] = String(amount ?? 0);
          }
          if (next.from_date && next.to_date && next.from_date > next.to_date) throw new Error("Choose an end date after the start date.");
          if (next.min_amount && next.max_amount && Number(next.min_amount) > Number(next.max_amount)) throw new Error("Minimum amount exceeds maximum amount.");
          setFilters(next);
          setSheet(false);
        }}>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Search<input name="q" type="search" defaultValue={filters.q} className={fieldClassName} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Category<MobileSelect
            ariaLabel="Category"
            name="category"
            defaultValue={filters.category ?? ""}
            placeholder="All categories"
            options={[
              { value: "", label: "All categories" },
              { value: "deposit", label: "Deposit" },
              { value: "withdrawal", label: "Withdrawal" },
              { value: "transfer", label: "Transfer" },
              { value: "legacy", label: "Legacy" },
            ]}
          /></label>
          {!account && <label className="flex flex-col gap-1.5 text-sm font-medium">Account<MobileSelect
            ariaLabel="Account"
            name="account_id"
            defaultValue={filters.account_id ? String(filters.account_id) : ""}
            placeholder="All accounts"
            options={[
              { value: "", label: "All accounts" },
              ...(accountData.data ?? []).map(a => ({
                value: String(a.id),
                label: `${a.nickname || "Kama INR"} · ${a.account_number.slice(-4)}`,
              })),
            ]}
          /></label>}
          <label className="flex flex-col gap-1.5 text-sm font-medium">Channel<MobileSelect
            ariaLabel="Channel"
            name="channel"
            defaultValue={filters.channel ?? ""}
            placeholder="All channels"
            options={[
              { value: "", label: "All channels" },
              { value: "UPI", label: "UPI" },
              { value: "UPI_LITE", label: "UPI Lite" },
              { value: "UPI_CIRCLE", label: "UPI Circle" },
              { value: "IMPS", label: "IMPS" },
              { value: "NEFT", label: "NEFT" },
              { value: "RTGS", label: "RTGS" },
              { value: "CASH_DEP_BRANCH", label: "Cash Branch" },
              { value: "ATM_WD", label: "ATM Withdrawal" },
              { value: "CARD", label: "Virtual Card" },
            ]}
          /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Status<MobileSelect
            ariaLabel="Status"
            name="status"
            defaultValue={filters.status ?? ""}
            placeholder="All statuses"
            options={[
              { value: "", label: "All statuses" },
              { value: "success", label: "Success" },
              { value: "pending", label: "Pending" },
              { value: "failed", label: "Failed" },
              { value: "reversed", label: "Reversed" },
            ]}
          /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">From date<input type="date" name="from_date" defaultValue={filters.from_date} className={fieldClassName} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">To date<input type="date" name="to_date" defaultValue={filters.to_date} className={fieldClassName} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Minimum amount (₹)<input name="min_amount" inputMode="decimal" defaultValue={filters.min_amount === undefined ? "" : (Number(filters.min_amount) / 100).toFixed(2)} className={fieldClassName} /></label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Maximum amount (₹)<input name="max_amount" inputMode="decimal" defaultValue={filters.max_amount === undefined ? "" : (Number(filters.max_amount) / 100).toFixed(2)} className={fieldClassName} /></label>
        </ActionForm>
        <Button variant="ghost" className="mt-2 h-11 w-full rounded-xl" onClick={() => { setFilters({}); setSheet(false); }}>Clear filters</Button>
      </SheetContent>
    </Sheet>
  </Screen>;
}

export function TransactionDetail({ id, back, dispute }: { id: number; back: () => void; dispute: (entry: Transaction) => void }) {
  const item = useBankData<Transaction>(`/transactions/${id}`);
  const related = useBankData<TransferInfo>(item.data?.transfer_id ? `/transfers/${item.data.transfer_id}` : null);
  const row = item.data;
  return <Screen title="Transaction details" back={back}>
    {!row ? <LoadState error={item.error} reload={item.reload} /> : <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 py-2"><span className="text-sm text-muted-foreground">{row.type === "credit" ? "Money in" : "Money out"}</span><strong className="text-3xl font-bold tabular-nums">{formatPaise(Math.abs(row.amount))}</strong></div>
      <dl className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Category</dt><dd className="font-semibold capitalize">{row.category}</dd></div>
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Time</dt><dd className="font-semibold">{dateTime(row.created_at)}</dd></div>
        <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Account</dt><dd className="font-semibold">#{row.account_id}</dd></div>
        {row.description && <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Description</dt><dd className="font-semibold">{row.description}</dd></div>}
        {row.balance_after != null && <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Balance after transaction</dt><dd className="font-semibold tabular-nums">{formatPaise(row.balance_after)}</dd></div>}
        {row.reference_number && <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Reference</dt><dd className="font-mono font-semibold">{row.reference_number}</dd></div>}
        {row.transfer_id && <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Related transfer</dt><dd className="font-semibold">#{row.transfer_id}</dd></div>}
        {related.data && <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-muted-foreground">Transfer status</dt><dd className="font-semibold capitalize">{related.data.status}</dd></div>}
      </dl>
      {related.error && <p role="status">{related.error}</p>}
      {row.type === "debit" && <Button variant="outline" onClick={() => dispute(row)}>Dispute this debit</Button>}
    </div>}
  </Screen>;
}
