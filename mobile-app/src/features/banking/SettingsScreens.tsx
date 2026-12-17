import { useEffect, useState } from "react";
import { ShieldAlert, Users } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { EmptyStateCard } from "@/components/mobile/EmptyStateCard";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { formatPaise } from "@/lib/money";
import type { AccountInfo, Cashflow, Recipient, SavedRecipient, Spending, Transaction } from "@/types/api";
import type { DisputeInfo, PinStatus } from "@/types/banking";
import {
  ActionForm,
  LoadState,
  PinField,
  Screen,
  dateTime,
  errorText,
  fieldClassName,
  notifyBankingChange,
  textField,
  useBankData,
} from "./controls";

export function PinSettings({ back, complete, initial = false }: { back?: () => void; complete?: () => void; initial?: boolean }) {
  const pin = useBankData<PinStatus>("/auth/transaction-pin");
  return (
    <Screen title={initial ? "Set your transaction PIN" : "Transaction PIN"} back={back}>
      {!pin.data ? (
        <LoadState error={pin.error} reload={pin.reload} />
      ) : (
        <div className="flex flex-col gap-4">
          {pin.data.locked_until && Date.parse(pin.data.locked_until) > Date.now() ? (
            <Alert variant="destructive" className="rounded-xl border-destructive/30 bg-destructive/10">
              <AlertDescription>Your PIN is locked until {dateTime(pin.data.locked_until)}.</AlertDescription>
            </Alert>
          ) : (
            <ActionForm
              label={pin.data.has_pin ? "Change PIN" : "Set PIN"}
              submit={async form => {
                const value = textField(form, "pin");
                if (value !== textField(form, "confirm")) throw new Error("The two PINs must match.");
                await apiRequest("/auth/transaction-pin", {
                  method: "PUT",
                  body: { pin: value, current_pin: textField(form, "current") || null },
                });
                notifyBankingChange();
                toast.success("Transaction PIN saved.");
                complete?.();
              }}
            >
              {pin.data.has_pin && <PinField name="current" label="Current PIN" />}
              <PinField label="New PIN" />
              <PinField name="confirm" label="Confirm new PIN" />
            </ActionForm>
          )}
        </div>
      )}
    </Screen>
  );
}

export function BankingSetup({ stage, next }: { stage: "account" | "pin"; next: () => void }) {
  if (stage === "pin") return <PinSettings initial complete={next} />;
  return (
    <Screen title="Open an INR account">
      <p className="mb-4 text-sm text-muted-foreground">Your Kama account holds simulated Indian rupees.</p>
      <ActionForm
        label="Confirm and open account"
        submit={async form => {
          await apiRequest<AccountInfo>("/accounts", {
            method: "POST",
            body: { nickname: textField(form, "name") || null },
          });
          next();
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Account nickname (optional)
          <input name="name" maxLength={64} className={fieldClassName} />
        </label>
      </ActionForm>
    </Screen>
  );
}

export function Beneficiaries({ back }: { back: () => void }) {
  const list = useBankData<SavedRecipient[]>("/beneficiaries");
  const [filter, setFilter] = useState("");
  const [mode, setMode] = useState<"create" | number>();
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "save"; username: string; nickname: string; accountId: number }
    | { kind: "remove"; id: number; username: string }
    | null
  >(null);
  const [busy, setBusy] = useState(false);
  const detail = useBankData<SavedRecipient>(typeof mode === "number" ? `/beneficiaries/${mode}` : null);
  const results = list.data?.filter(row =>
    [row.nickname, row.username].some(name => name.toLowerCase().includes(filter.toLowerCase())),
  );

  return (
    <Screen title="Saved recipients" back={mode ? () => setMode(undefined) : back}>
      <div className="flex flex-col gap-4">
        {mode === "create" ? (
          <ActionForm
            label="Save recipient"
            submit={async form => {
              const username = textField(form, "username");
              const recipient = await apiRequest<Recipient>(`/users/${encodeURIComponent(username)}/recipient`);
              setPendingConfirm({
                kind: "save",
                username: recipient.username,
                nickname: textField(form, "nickname"),
                accountId: recipient.account_id,
              });
            }}
          >
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Kama username
              <input name="username" required autoCapitalize="none" className={fieldClassName} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Nickname
              <input name="nickname" required maxLength={64} className={fieldClassName} />
            </label>
          </ActionForm>
        ) : typeof mode === "number" ? (
          !detail.data ? (
            <LoadState error={detail.error} reload={detail.reload} />
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                @{detail.data.username} · {detail.data.masked_account_number} · {detail.data.status}
              </p>
              <ActionForm
                label="Save nickname"
                submit={async form => {
                  await apiRequest(`/beneficiaries/${mode}`, {
                    method: "PATCH",
                    body: { nickname: textField(form, "nickname") },
                  });
                  setMode(undefined);
                  list.reload();
                }}
              >
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Nickname
                  <input name="nickname" defaultValue={detail.data.nickname} required maxLength={64} className={fieldClassName} />
                </label>
              </ActionForm>
              <Button
                variant="destructive"
                className="h-11 rounded-xl"
                onClick={() =>
                  setPendingConfirm({
                    kind: "remove",
                    id: mode,
                    username: detail.data?.username ?? "",
                  })
                }
              >
                Remove recipient
              </Button>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-4">
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => setMode("create")}>
              Add recipient
            </Button>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Search recipients
              <input type="search" value={filter} onChange={e => setFilter(e.target.value)} className={fieldClassName} />
            </label>
            {!results ? (
              <LoadState error={list.error} reload={list.reload} />
            ) : results.length === 0 ? (
              <EmptyStateCard icon={Users} title="No saved recipients" description="Add a Kama username above for instant 1-tap transfers." />
            ) : (
              <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
                {results.map(row => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <strong>{row.nickname}</strong>
                      <p className="text-xs text-muted-foreground">
                        @{row.username} · {row.masked_account_number}
                      </p>
                    </div>
                    <Button variant="outline" className="h-11 rounded-xl" onClick={() => setMode(row.id)}>
                      View recipient
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <ConfirmDrawer
        open={Boolean(pendingConfirm)}
        onOpenChange={open => { if (!open) setPendingConfirm(null); }}
        title={pendingConfirm?.kind === "save" ? "Save recipient?" : "Remove recipient?"}
        description={
          pendingConfirm?.kind === "save"
            ? `Save @${pendingConfirm.username} as a recipient?`
            : `Remove @${pendingConfirm?.username ?? ""} from saved recipients?`
        }
        confirmLabel={pendingConfirm?.kind === "save" ? "Save recipient" : "Remove recipient"}
        destructive={pendingConfirm?.kind === "remove"}
        busy={busy}
        onConfirm={async () => {
          if (!pendingConfirm || busy) return;
          setBusy(true);
          try {
            if (pendingConfirm.kind === "save") {
              await apiRequest("/beneficiaries", {
                method: "POST",
                body: {
                  nickname: pendingConfirm.nickname,
                  username: pendingConfirm.username,
                  recipient_account_id: pendingConfirm.accountId,
                },
              });
              setMode(undefined);
              list.reload();
            } else {
              await apiRequest(`/beneficiaries/${pendingConfirm.id}`, { method: "DELETE" });
              setMode(undefined);
              list.reload();
              toast.success("Recipient removed.");
            }
            setPendingConfirm(null);
          } catch (cause) {
            toast.error(errorText(cause));
            setPendingConfirm(null);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}

export function Disputes({ back, entry, detail }: { back: () => void; entry?: Transaction; detail: (id: number) => void }) {
  const disputes = useBankData<DisputeInfo[]>("/disputes");
  const [controls, setControls] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "create"; entryId: number; amount: number; reason: string }
    | { kind: "resolve"; id: number; resolution: string; note: string | null }
    | null
  >(null);

  return (
    <Screen title={entry ? "Dispute a transaction" : "Disputes"} back={back}>
      <div className="flex flex-col gap-4">
        {entry && !disputes.data?.some(row => row.entry_id === entry.id) && (
          <ActionForm
            label="Review and submit dispute"
            submit={form => {
              setPendingConfirm({
                kind: "create",
                entryId: entry.id,
                amount: entry.amount,
                reason: textField(form, "reason"),
              });
            }}
          >
            <p className="text-sm font-medium">
              <strong>{formatPaise(Math.abs(entry.amount))}</strong> · {entry.description || entry.category}
            </p>
            <p className="text-xs text-muted-foreground">{dateTime(entry.created_at)}</p>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Why are you disputing this transaction?
              <textarea
                name="reason"
                minLength={3}
                maxLength={255}
                required
                rows={4}
                className="w-full rounded-xl border border-input bg-background p-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          </ActionForm>
        )}
        <h2 className="text-lg font-semibold">Dispute history</h2>
        {!disputes.data ? (
          <LoadState error={disputes.error} reload={disputes.reload} />
        ) : disputes.data.length === 0 ? (
              <EmptyStateCard icon={ShieldAlert} title="No disputes filed" description="Select a transaction from Activity to raise a dispute if needed." />
            ) : (
              <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
                {disputes.data.map(row => (
                  <li key={row.id} className="flex flex-col gap-2 py-3">
                    <div>
                      <strong>{row.reason}</strong>
                      <p className="text-xs capitalize text-muted-foreground">
                        {formatPaise(row.amount)} · {row.status}
                      </p>
                      <p className="text-xs text-muted-foreground">{dateTime(row.created_at)}</p>
                      {row.resolution_note && <p className="mt-1 text-xs">{row.resolution_note}</p>}
                      {row.resolved_at && <p className="text-xs text-muted-foreground">Resolved {dateTime(row.resolved_at)}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className="h-11 rounded-xl" onClick={() => detail(row.entry_id)}>
                        View original debit
                      </Button>
                      {row.refund_entry_id && (
                        <Button variant="outline" className="h-11 rounded-xl" onClick={() => detail(row.refund_entry_id!)}>
                          View refund
                        </Button>
                      )}
                    </div>
                    {controls && row.status === "open" && (
                      <ActionForm
                        label="Confirm sandbox resolution"
                        submit={form => {
                          setPendingConfirm({
                            kind: "resolve",
                            id: row.id,
                            resolution: textField(form, "resolution"),
                            note: textField(form, "note") || null,
                          });
                        }}
                      >
                        <label className="flex flex-col gap-1.5 text-sm font-medium">
                          Sandbox resolution
                          <MobileSelect
                            ariaLabel="Sandbox resolution"
                            name="resolution"
                            defaultValue="refund"
                            options={[
                              { value: "refund", label: "Simulate refund" },
                              { value: "reject", label: "Simulate rejection" },
                            ]}
                          />
                        </label>
                        <label className="flex flex-col gap-1.5 text-sm font-medium">
                          Resolution note
                          <input name="note" maxLength={255} className={fieldClassName} />
                        </label>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
        {!entry && (
          <Button aria-pressed={controls} variant="outline" className="h-11 rounded-xl" onClick={() => setControls(!controls)}>
            {controls ? "Hide sandbox controls" : "Show sandbox controls"}
          </Button>
        )}
      </div>

      <ConfirmDrawer
        open={Boolean(pendingConfirm)}
        onOpenChange={open => { if (!open) setPendingConfirm(null); }}
        title={pendingConfirm?.kind === "create" ? "Submit dispute?" : "Apply sandbox resolution?"}
        description={
          pendingConfirm?.kind === "create"
            ? `Submit a dispute for ${formatPaise(Math.abs(pendingConfirm.amount))}?`
            : pendingConfirm?.kind === "resolve"
              ? `Apply the simulated ${pendingConfirm.resolution} to this dispute?`
              : ""
        }
        confirmLabel={pendingConfirm?.kind === "create" ? "Submit dispute" : "Apply resolution"}
        busy={busy}
        onConfirm={async () => {
          if (!pendingConfirm || busy) return;
          setBusy(true);
          try {
            if (pendingConfirm.kind === "create") {
              await apiRequest("/disputes", {
                method: "POST",
                body: { entry_id: pendingConfirm.entryId, reason: pendingConfirm.reason },
              });
              toast.success("Dispute opened.");
              notifyBankingChange();
            } else {
              await apiRequest(`/disputes/${pendingConfirm.id}/resolve`, {
                method: "POST",
                body: { resolution: pendingConfirm.resolution, note: pendingConfirm.note },
              });
              notifyBankingChange();
              toast.success("Sandbox resolution recorded.");
            }
            setPendingConfirm(null);
          } catch (cause) {
            toast.error(errorText(cause));
            setPendingConfirm(null);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}

export function Analytics({ back }: { back: () => void }) {
  const [period, setPeriod] = useState("");
  const cash = useBankData<Cashflow>(`/dashboard/cashflow${period}`);
  const spend = useBankData<Spending>(`/dashboard/spending${period}`);
  if (!cash.data || !spend.data) {
    return (
      <Screen title="Insights" back={back}>
        <LoadState error={cash.error ?? spend.error} reload={() => { cash.reload(); spend.reload(); }} />
      </Screen>
    );
  }
  return (
    <Screen title="Insights" back={back}>
      <div className="flex flex-col gap-4">
        <ActionForm
          label="Apply date range"
          submit={form => {
            const from_date = textField(form, "from");
            const to_date = textField(form, "to");
            if (from_date > to_date) throw new Error("The start date must be before the end date.");
            setPeriod(`?${new URLSearchParams({ from_date, to_date })}`);
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            From date
            <input type="date" name="from" defaultValue={cash.data.from_date} required className={fieldClassName} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            To date
            <input type="date" name="to" defaultValue={cash.data.to_date} required className={fieldClassName} />
          </label>
        </ActionForm>
        <h2 className="text-lg font-medium tracking-tight">Cash flow</h2>
        <BankBars values={{ "Money in": cash.data.incoming, "Money out": cash.data.outgoing, "Simulated deposits": cash.data.simulated_deposits }} />
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-linear-to-r from-navy to-teal p-4 text-sm text-white">Net change <strong className="text-lg font-medium text-lime tabular-nums">{formatPaise(cash.data.net_change)}</strong></p>
        <MonthlyCashflow />
        <h2 className="text-lg font-semibold">Spending by category</h2>
        {spend.data.total > 0 ? <BankBars values={spend.data.categories} /> : <p className="text-sm text-muted-foreground">No spending for this period.</p>}
      </div>
    </Screen>
  );
}

function MonthlyCashflow() {
  const [trend, setTrend] = useState<Array<{ month: string; cash: Cashflow }>>();
  const [error, setError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    const today = new Date();
    const y = today.getFullYear();
    const m = today.getMonth();
    const date = (value: Date) => value.toLocaleDateString("sv-SE");
    const months = [2, 1, 0].map(offset => {
      const start = new Date(y, m - offset, 1);
      const end = offset ? new Date(y, m - offset + 1, 0) : today;
      const month = start.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
      const query = new URLSearchParams({ from_date: date(start), to_date: date(end) });
      return apiRequest<Cashflow>(`/dashboard/cashflow?${query}`).then(cash => ({ month, cash }));
    });
    Promise.all(months).then(
      values => { if (active) { setError(undefined); setTrend(values); } },
      cause => { if (active) setError(errorText(cause)); },
    );
    return () => { active = false; };
  }, [refresh]);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Monthly cash flow</h2>
      {!trend ? (
        <LoadState error={error} reload={() => setRefresh(value => value + 1)} />
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4 text-sm">
          {trend.map(({ month, cash }) => (
            <li key={month} className="flex flex-col gap-2 py-3">
              <div>
                <strong>{month}</strong>
                <p className="text-xs text-muted-foreground">Net change {formatPaise(cash.net_change)}</p>
              </div>
              <BankBars values={{ Incoming: cash.incoming, Outgoing: cash.outgoing }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BankBars({ values }: { values: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(values));
  return (
    <ul className="flex flex-col gap-2.5 text-sm">
      {Object.entries(values).map(([label, amount]) => (
        <li className="flex flex-col gap-1" key={label}>
          <span className="flex justify-between capitalize">
            <span>{label}</span>
            <strong className="tabular-nums">{formatPaise(amount)}</strong>
          </span>
          <span aria-hidden="true" className="block h-2 rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.abs(amount) / max * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
