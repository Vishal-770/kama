import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  PieChart,
  RefreshCw,
  Send,
  Smartphone,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { MobileTopBar } from "@/components/mobile/MobileTopBar";
import { useAuth } from "@/context/AuthContext";
import { GpayActivity } from "@/features/gpay/GpayActivity";
import { apiRequest, ApiError } from "@/lib/api";
import { formatPaise, formatShortDate } from "@/lib/money";
import type {
  Cashflow,
  Dashboard,
  Spending,
  UnreadCount,
} from "@/types/api";

interface HomeScreenProps {
  onOpenAccounts: () => void;
  onOpenTransfer: () => void;
  onOpenActivity: (initialTab?: "transactions" | "notifications") => void;
  onOpenProfile: () => void;
  onOpenSmsReader: () => void;
}

/** Home Dashboard wired to Phase 2 /dashboard, /dashboard/cashflow, /dashboard/spending, and /notifications/unread-count. */
export function HomeScreen({
  onOpenAccounts,
  onOpenTransfer,
  onOpenActivity,
  onOpenProfile,
  onOpenSmsReader,
}: HomeScreenProps) {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [cashflow, setCashflow] = useState<Cashflow | null>(null);
  const [spending, setSpending] = useState<Spending | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [insightsOpen, setInsightsOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError(null);
    setIsLoading(true);
    try {
      const [dash, flow, spend, unread] = await Promise.all([
        apiRequest<Dashboard>("/dashboard"),
        apiRequest<Cashflow>("/dashboard/cashflow"),
        apiRequest<Spending>("/dashboard/spending"),
        apiRequest<UnreadCount>("/notifications/unread-count"),
      ]);
      setDashboard(dash);
      setCashflow(flow);
      setSpending(spend);
      setUnreadCount(unread.count);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load dashboard data."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const displayName = user?.full_name || user?.username || "User";
  const activeAccounts =
    dashboard?.accounts.filter((a) => a.status === "active").length ?? 0;

  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <MobileTopBar
        displayName={displayName}
        avatarUrl={user?.avatar_url}
        unreadCount={unreadCount}
        onAvatarClick={onOpenProfile}
        onNotificationClick={() => onOpenActivity("notifications")}
      />

      <main className="flex-1 space-y-5 px-4 pb-6">
        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <span>{error}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={loadDashboard}
              className="h-8 px-2 text-xs text-destructive"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Balance & Cashflow Hero Card */}
        <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-primary via-primary to-secondary text-primary-foreground shadow-md">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-primary-foreground/80">
                  Total INR Balance · {activeAccounts} active{" "}
                  {activeAccounts === 1 ? "account" : "accounts"}
                </p>
                <p className="mt-1.5 text-3xl font-bold tracking-tight">
                  {isLoading && !dashboard
                    ? "Loading..."
                    : formatPaise(dashboard?.total_balance ?? 0)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={loadDashboard}
                aria-label="Refresh dashboard"
                className="size-9 rounded-full text-primary-foreground/90 hover:bg-primary-foreground/15"
              >
                <RefreshCw
                  className={`size-4 ${isLoading ? "animate-spin" : ""}`}
                />
              </Button>
            </div>

            {cashflow && (
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-primary-foreground/12 p-3 text-xs">
                <div>
                  <p className="text-primary-foreground/75">Incoming</p>
                  <p className="mt-0.5 font-semibold">
                    {formatPaise(cashflow.incoming)}
                  </p>
                </div>
                <div>
                  <p className="text-primary-foreground/75">Outgoing</p>
                  <p className="mt-0.5 font-semibold">
                    {formatPaise(cashflow.outgoing)}
                  </p>
                </div>
                <div>
                  <p className="text-primary-foreground/75">Deposits</p>
                  <p className="mt-0.5 font-semibold">
                    {formatPaise(cashflow.simulated_deposits)}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 2x2 Quick Actions */}
        <section aria-label="Quick actions" className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onOpenTransfer}
            className="text-left transition-transform active:scale-[0.97]"
          >
            <Card className="h-full min-h-[112px] border-border bg-card">
              <CardContent className="flex h-full flex-col justify-between p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Send className="size-5" />
                </div>
                <div className="mt-3">
                  <h2 className="text-sm font-semibold">Send Money</h2>
                  <p className="text-xs text-muted-foreground">
                    Instant INR transfer
                  </p>
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={onOpenAccounts}
            className="text-left transition-transform active:scale-[0.97]"
          >
            <Card className="h-full min-h-[112px] border-border bg-card">
              <CardContent className="flex h-full flex-col justify-between p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Wallet className="size-5" />
                </div>
                <div className="mt-3">
                  <h2 className="text-sm font-semibold">Accounts & Cash</h2>
                  <p className="text-xs text-muted-foreground">
                    Deposit, withdraw, PDF
                  </p>
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => setInsightsOpen(true)}
            className="text-left transition-transform active:scale-[0.97]"
          >
            <Card className="h-full min-h-[112px] border-border bg-card">
              <CardContent className="flex h-full flex-col justify-between p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <PieChart className="size-5" />
                </div>
                <div className="mt-3">
                  <h2 className="text-sm font-semibold">Spending Insights</h2>
                  <p className="text-xs text-muted-foreground">
                    {spending ? formatPaise(spending.total) : "This month"}
                  </p>
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={onOpenSmsReader}
            className="text-left transition-transform active:scale-[0.97]"
          >
            <Card className="h-full min-h-[112px] border-border bg-card">
              <CardContent className="flex h-full flex-col justify-between p-4">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Smartphone className="size-5" />
                </div>
                <div className="mt-3">
                  <h2 className="text-sm font-semibold">SMS Reader</h2>
                  <p className="text-xs text-muted-foreground">
                    Local bank SMS PoC
                  </p>
                </div>
              </CardContent>
            </Card>
          </button>
        </section>

        {/* Recent Transactions */}
        <section aria-label="Recent transactions" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Activity</h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenActivity("transactions")}
              className="h-9 px-2 text-xs text-primary"
            >
              See all
            </Button>
          </div>

          {!isLoading && (!dashboard || dashboard.recent_transactions.length === 0) ? (
            <Card className="border-border bg-card">
              <CardContent className="p-4 text-center text-xs text-muted-foreground">
                No transactions yet. Open an INR account and add a simulated
                deposit to get started.
              </CardContent>
            </Card>
          ) : (
            dashboard?.recent_transactions.slice(0, 5).map((tx) => {
              const isCredit = tx.type === "credit";
              return (
                <Card key={tx.id} className="border-border bg-card">
                  <CardContent className="flex items-center justify-between gap-3 p-3.5">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${
                          isCredit
                            ? "bg-primary/15 text-primary"
                            : "bg-destructive/15 text-destructive"
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="size-4" />
                        ) : (
                          <ArrowUpRight className="size-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium capitalize">
                          {tx.description || tx.category}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatShortDate(tx.created_at)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p
                        className={`text-sm font-semibold ${
                          isCredit ? "text-primary" : "text-destructive"
                        }`}
                      >
                        {isCredit ? "+" : "-"}
                        {formatPaise(tx.amount)}
                      </p>
                      <Badge variant="outline" className="mt-0.5 text-[10px]">
                        {tx.category}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </section>

        <GpayActivity />
      </main>

      {/* Monthly Spending Breakdown Bottom Sheet */}
      <Sheet open={insightsOpen} onOpenChange={setInsightsOpen}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-[430px] rounded-t-3xl bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="text-left">
            <SheetTitle>Spending Breakdown</SheetTitle>
          </SheetHeader>
          <div className="mt-4 space-y-3">
            {spending ? (
              <>
                <div className="flex items-baseline justify-between rounded-xl border border-border bg-card p-4">
                  <span className="text-xs text-muted-foreground">
                    {spending.from_date} to {spending.to_date}
                  </span>
                  <span className="text-lg font-bold">
                    {formatPaise(spending.total)}
                  </span>
                </div>
                {Object.keys(spending.categories).length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No outgoing spending recorded in this period.
                  </p>
                ) : (
                  Object.entries(spending.categories).map(([cat, amount]) => (
                    <div
                      key={cat}
                      className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm"
                    >
                      <span className="font-medium capitalize">{cat}</span>
                      <span className="font-semibold">
                        {formatPaise(amount)}
                      </span>
                    </div>
                  ))
                )}
              </>
            ) : (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Spending data unavailable.
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
