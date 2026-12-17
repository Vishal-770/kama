import { useState } from "react";
import { CreditCard, Snowflake, Wallet } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { EmptyStateCard } from "@/components/mobile/EmptyStateCard";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { formatPaise } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { AccountInfo } from "@/types/api";
import type { CardInfo } from "@/types/banking";
import {
  AccountSelect,
  ActionForm,
  AmountField,
  LoadState,
  Screen,
  accountLabel,
  amountFrom,
  errorText,
  fieldClassName,
  notifyBankingChange,
  textField,
  useBankData,
} from "./controls";
import { PaymentReview, type Payment } from "./PaymentReview";

type PendingConfirm =
  | { kind: "action"; item: CardInfo; action: "freeze" | "unfreeze" | "close" }
  | { kind: "limits"; cardId: number; per_tx_limit: number; daily_limit: number };

export function CardsScreen({ activity }: { activity: (entry?: number) => void }) {
  const cards = useBankData<CardInfo[]>("/cards");
  const accounts = useBankData<AccountInfo[]>("/accounts");
  const [mode, setMode] = useState<"issue" | "limits" | "purchase">();
  const [selected, setSelected] = useState<number>();
  const [payment, setPayment] = useState<Payment>();
  const [working, setWorking] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const card = cards.data?.find(item => item.id === selected);
  const active = (accounts.data ?? []).filter(a => a.status === "active");

  async function executeConfirm() {
    if (!pendingConfirm || working) return;
    setWorking(true);
    try {
      if (pendingConfirm.kind === "action") {
        const updated = await apiRequest<CardInfo>(
          `/cards/${pendingConfirm.item.id}/${pendingConfirm.action}`,
          { method: "POST" },
        );
        notifyBankingChange();
        toast.success(`${updated.label} is ${updated.status}.`);
      } else {
        await apiRequest(`/cards/${pendingConfirm.cardId}/limits`, {
          method: "PATCH",
          body: {
            per_tx_limit: pendingConfirm.per_tx_limit,
            daily_limit: pendingConfirm.daily_limit,
          },
        });
        setMode(undefined);
        notifyBankingChange();
        toast.success("Card limits updated.");
      }
      setPendingConfirm(null);
    } catch (error) {
      toast.error(errorText(error));
      setPendingConfirm(null);
    } finally {
      setWorking(false);
    }
  }

  if (payment) {
    return (
      <PaymentReview
        payment={payment}
        back={() => setPayment(undefined)}
        done={() => { setPayment(undefined); setMode(undefined); }}
        activity={activity}
      />
    );
  }

  const confirmTitle = pendingConfirm
    ? pendingConfirm.kind === "action"
      ? `${pendingConfirm.action[0].toUpperCase() + pendingConfirm.action.slice(1)} ${pendingConfirm.item.label}?`
      : "Update card limits?"
    : "";
  const confirmDescription = pendingConfirm
    ? pendingConfirm.kind === "action"
      ? pendingConfirm.action === "close"
        ? "Closing a virtual card is permanent and cannot be undone."
        : `Your card will be ${pendingConfirm.action === "freeze" ? "frozen immediately" : "reactivated for purchases"}.`
      : `Set per-purchase limit to ${formatPaise(pendingConfirm.per_tx_limit)} and daily limit to ${formatPaise(pendingConfirm.daily_limit)}?`
    : "";

  return (
    <Screen title="Virtual cards" back={mode ? () => setMode(undefined) : undefined}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Kama cards work for simulated purchases inside the sandbox.
        </p>
        {!cards.data || !accounts.data ? (
          <LoadState
            error={cards.error ?? accounts.error}
            reload={() => { cards.reload(); accounts.reload(); }}
          />
        ) : mode === "issue" ? (
          <ActionForm
            label="Issue virtual card"
            submit={async form => {
              await apiRequest<CardInfo>("/cards", {
                method: "POST",
                body: {
                  account_id: Number(form.get("account")),
                  label: textField(form, "label"),
                  network: textField(form, "network"),
                },
              });
              setMode(undefined);
              notifyBankingChange();
            }}
          >
            <AccountSelect accounts={active} />
            <div className="flex flex-col gap-1.5">
              <Label className="text-sm font-medium">Card name</Label>
              <input name="label" required maxLength={64} className={fieldClassName} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-sm font-medium">Network</Label>
              <MobileSelect
                name="network"
                ariaLabel="Network"
                defaultValue="VISA"
                options={[
                  { value: "VISA", label: "VISA" },
                  { value: "MASTERCARD", label: "Mastercard" },
                  { value: "RUPAY", label: "RuPay" },
                ]}
              />
            </div>
          </ActionForm>
        ) : mode === "limits" && card ? (
          <ActionForm
            label="Review and save limits"
            submit={form => {
              const per_tx_limit = amountFrom(form, "per");
              const daily_limit = amountFrom(form, "daily");
              if (daily_limit < per_tx_limit) {
                throw new Error("Daily limit must be at least the per-purchase limit.");
              }
              setPendingConfirm({ kind: "limits", cardId: card.id, per_tx_limit, daily_limit });
            }}
          >
            <AmountField name="per" label="Per-purchase limit (₹)" value={card.per_tx_limit} />
            <AmountField name="daily" label="Daily limit (₹)" value={card.daily_limit} />
          </ActionForm>
        ) : mode === "purchase" && card ? (
          <ActionForm
            label="Review purchase"
            submit={form => {
              const amount = amountFrom(form);
              const merchant = textField(form, "merchant");
              if (amount > card.per_tx_limit) {
                throw new Error("Amount exceeds the per-purchase card limit.");
              }
              setPayment({
                path: `/cards/${card.id}/purchases`,
                title: "Simulated card purchase",
                recipient: merchant,
                source: accountLabel(active, card.account_id),
                details: `${card.network} •••• ${card.last4}`,
                amount,
                body: { merchant, amount },
                receiptEntry: true,
                challenge: { operation: "card_purchase", card_id: card.id, amount },
              });
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label className="text-sm font-medium">Merchant</Label>
              <input required name="merchant" maxLength={120} className={fieldClassName} />
            </div>
            <AmountField />
          </ActionForm>
        ) : (
          <div className="flex flex-col gap-4">
            {cards.data.length === 0 ? (
              <EmptyStateCard
                icon={CreditCard}
                title="No virtual cards yet"
                description="Issue a virtual VISA, Mastercard, or RuPay card with custom spend limits."
                actionLabel="Issue virtual card"
                onAction={() => setMode("issue")}
              />
            ) : cards.data.map(item => (
              <Card key={item.id} className="overflow-hidden border-border bg-card">
                <CardContent className="flex flex-col gap-4 p-4">
                  <div
                    className={cn(
                      "flex flex-col gap-3 rounded-2xl p-5 shadow-sm",
                      item.status === "active"
                        ? "bg-linear-to-br from-navy to-teal text-white"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold tracking-wider uppercase opacity-90">
                      <span>Kama</span>
                      <span>{item.network}</span>
                    </div>
                    <CreditCard className="size-6 opacity-85" aria-hidden />
                    <strong className="font-mono text-xl font-semibold tracking-widest">
                      •••• {item.last4}
                    </strong>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{item.label}</span>
                      <span className="font-mono">
                        {String(item.expiry_month).padStart(2, "0")}/{String(item.expiry_year).slice(-2)}
                      </span>
                    </div>
                    <Badge
                      variant={item.status === "active" ? "secondary" : "outline"}
                      className="w-fit gap-1 capitalize"
                    >
                      {item.status === "frozen" && <Snowflake className="size-3.5" aria-hidden />}
                      {item.status}
                    </Badge>
                  </div>

                  <dl className="divide-y divide-border text-sm">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-muted-foreground">Per purchase</dt>
                      <dd className="font-semibold tabular-nums">{formatPaise(item.per_tx_limit)}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-muted-foreground">Daily limit</dt>
                      <dd className="font-semibold tabular-nums">{formatPaise(item.daily_limit)}</dd>
                    </div>
                  </dl>

                  {item.status !== "closed" && (
                    <div className="flex flex-wrap gap-2">
                      {item.status === "active" && (
                        <Button
                          className="h-11 flex-1 rounded-xl active:scale-[0.98]"
                          onClick={() => { setSelected(item.id); setMode("purchase"); }}
                        >
                          Simulate purchase
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="h-11 rounded-xl active:scale-[0.98]"
                        disabled={working}
                        onClick={() =>
                          setPendingConfirm({
                            kind: "action",
                            item,
                            action: item.status === "frozen" ? "unfreeze" : "freeze",
                          })
                        }
                      >
                        {item.status === "frozen" ? "Unfreeze" : "Freeze"}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-11 rounded-xl active:scale-[0.98]"
                        onClick={() => { setSelected(item.id); setMode("limits"); }}
                      >
                        Edit limits
                      </Button>
                      <Button
                        variant="destructive"
                        className="h-11 rounded-xl active:scale-[0.98]"
                        disabled={working}
                        onClick={() => setPendingConfirm({ kind: "action", item, action: "close" })}
                      >
                        Close card
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
            {cards.data.length > 0 && (
              <Button
                variant="outline"
                className="h-11 w-full rounded-xl active:scale-[0.98]"
                onClick={() => setMode("issue")}
                disabled={!active.length}
              >
                <Wallet className="size-4" /> Issue virtual card
              </Button>
            )}
          </div>
        )}
      </div>

      <ConfirmDrawer
        open={Boolean(pendingConfirm)}
        onOpenChange={open => { if (!open) setPendingConfirm(null); }}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          pendingConfirm?.kind === "action" && pendingConfirm.action === "close"
            ? "Close card permanently"
            : "Confirm"
        }
        destructive={pendingConfirm?.kind === "action" && pendingConfirm.action === "close"}
        busy={working}
        onConfirm={executeConfirm}
      />
    </Screen>
  );
}
