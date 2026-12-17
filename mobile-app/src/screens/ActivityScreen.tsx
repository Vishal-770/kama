import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Bell, CheckCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest, ApiError } from "@/lib/api";
import { formatPaise, formatShortDate } from "@/lib/money";
import type { Alert, Page, Transaction } from "@/types/api";

interface ActivityScreenProps {
  initialTab?: "transactions" | "notifications";
}

/** Phase 1 paginated ledger history + Phase 2 in-app notifications. */
export function ActivityScreen({
  initialTab = "transactions",
}: ActivityScreenProps) {
  const [tab, setTab] = useState<"transactions" | "notifications">(initialTab);
  const [typeFilter, setTypeFilter] = useState<"all" | "credit" | "debit">("all");

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTransactions = useCallback(
    async (cursor?: number | null) => {
      setError(null);
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ limit: "20" });
        if (typeFilter !== "all") params.set("type", typeFilter);
        if (cursor) params.set("cursor", String(cursor));

        const res = await apiRequest<Page<Transaction>>(
          `/transactions?${params.toString()}`
        );
        setTransactions((prev) =>
          cursor ? [...prev, ...res.items] : res.items
        );
        setNextCursor(res.next_cursor);
        setHasMore(res.has_more);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Failed to load transactions."
        );
      } finally {
        setIsLoading(false);
      }
    },
    [typeFilter]
  );

  const loadAlerts = useCallback(async () => {
    setError(null);
    setIsLoading(true);
    try {
      const res = await apiRequest<Page<Alert>>("/notifications?limit=30");
      setAlerts(res.items);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load notifications."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "transactions") {
      loadTransactions(null);
    } else {
      loadAlerts();
    }
  }, [tab, loadTransactions, loadAlerts]);

  async function handleMarkRead(id: number) {
    try {
      const updated = await apiRequest<Alert>(`/notifications/${id}/read`, {
        method: "PATCH",
      });
      setAlerts((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not mark read.");
    }
  }

  async function handleMarkAllRead() {
    try {
      await apiRequest<void>("/notifications/read-all", { method: "POST" });
      const now = new Date().toISOString();
      setAlerts((prev) => prev.map((a) => ({ ...a, read_at: a.read_at ?? now })));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not mark all read."
      );
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <h1 className="text-lg font-bold tracking-tight">Activity</h1>
        <p className="text-xs text-muted-foreground">
          Ledger entries & payment alerts
        </p>
      </header>

      <main className="flex-1 space-y-4 px-4 py-4 pb-6">
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as "transactions" | "notifications")}
        >
          <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-muted p-1">
            <TabsTrigger value="transactions" className="h-9 rounded-lg text-xs">
              Transactions
            </TabsTrigger>
            <TabsTrigger value="notifications" className="h-9 rounded-lg text-xs">
              Notifications
            </TabsTrigger>
          </TabsList>

          {error && (
            <div className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
              {error}
            </div>
          )}

          <TabsContent value="transactions" className="mt-3 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {(["all", "credit", "debit"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTypeFilter(f)}
                  className={`h-9 rounded-xl border text-xs font-semibold capitalize ${
                    typeFilter === f
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {isLoading && transactions.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="p-5 text-center text-xs text-muted-foreground">
                  Loading ledger...
                </CardContent>
              </Card>
            ) : transactions.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="p-5 text-center text-xs text-muted-foreground">
                  No matching transactions found.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {transactions.map((tx) => {
                  const isCredit = tx.type === "credit";
                  return (
                    <Card key={tx.id} className="border-border bg-card">
                      <CardContent className="flex items-center justify-between gap-3 p-3.5">
                        <div className="flex min-w-0 items-center gap-3">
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
                              {tx.balance_after !== null &&
                                ` · Bal ${formatPaise(tx.balance_after)}`}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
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
                })}

                {hasMore && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLoading}
                    onClick={() => loadTransactions(nextCursor)}
                    className="h-11 w-full rounded-xl text-xs"
                  >
                    {isLoading ? "Loading..." : "Load More"}
                  </Button>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="notifications" className="mt-3 space-y-3">
            {alerts.some((a) => !a.read_at) && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleMarkAllRead}
                  className="h-9 gap-1.5 text-xs text-primary"
                >
                  <CheckCheck className="size-4" />
                  Mark all read
                </Button>
              </div>
            )}

            {isLoading && alerts.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="p-5 text-center text-xs text-muted-foreground">
                  Loading alerts...
                </CardContent>
              </Card>
            ) : alerts.length === 0 ? (
              <Card className="border-border bg-card">
                <CardContent className="p-5 text-center text-xs text-muted-foreground">
                  No alerts yet.
                </CardContent>
              </Card>
            ) : (
              alerts.map((alert) => {
                const unread = alert.read_at === null;
                return (
                  <Card
                    key={alert.id}
                    className={`border-border ${
                      unread ? "bg-accent" : "bg-card"
                    }`}
                  >
                    <CardContent className="flex items-center justify-between gap-3 p-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                          <Bell className="size-4" />
                        </div>
                        <div>
                          <p className="text-sm font-medium capitalize">
                            {alert.event.replace(/_/g, " ")}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Entry #{alert.entry_id} ·{" "}
                            {formatShortDate(alert.created_at)}
                          </p>
                        </div>
                      </div>
                      {unread && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleMarkRead(alert.id)}
                          className="h-8 text-xs text-primary"
                        >
                          Read
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
