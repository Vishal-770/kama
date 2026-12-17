import { useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatPaise, formatShortDate } from "@/lib/money";
import { TransactionDetailSheet, evidenceLabel } from "./TransactionDetailSheet";
import type {
  CircularFlowCase,
  GraphBucketNode,
  IncomeTransactionItem,
} from "./types";
import {
  formatMonthLabel,
  shiftMonth,
  useIncomeGraph,
} from "./useIncomeGraph";

interface IncomeGraphScreenProps {
  onBack: () => void;
  onDataChanged?: () => void;
}

function TransactionListRow({
  tx,
  onSelect,
}: {
  tx: IncomeTransactionItem;
  onSelect: (id: number) => void;
}) {
  const isCredit = tx.direction === "credit";
  return (
    <button
      type="button"
      onClick={() => onSelect(tx.id)}
      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left transition-transform active:scale-[0.98]"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
            isCredit
              ? "bg-primary/12 text-primary"
              : "bg-destructive/12 text-destructive"
          }`}
        >
          {isCredit ? (
            <ArrowDownLeft className="size-4.5" />
          ) : (
            <ArrowUpRight className="size-4.5" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {tx.earning_source_label || tx.purpose.replace(/_/g, " ")}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {formatShortDate(tx.transaction_at)} ·{" "}
            {evidenceLabel(tx.evidence_status)}
            {tx.masked_reference ? ` · ${tx.masked_reference}` : ""}
          </p>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p
          className={`text-sm font-bold tabular-nums ${
            isCredit ? "text-primary" : "text-foreground"
          }`}
        >
          {isCredit ? "+" : "-"}
          {formatPaise(tx.amount)}
        </p>
        <Badge variant="outline" className="mt-0.5 text-[10px]">
          {tx.observation_count} obs
        </Badge>
      </div>
    </button>
  );
}

function BucketNodeButton({
  node,
  selected,
  onClick,
}: {
  node: GraphBucketNode;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl border p-3 text-left transition-colors active:scale-[0.98] ${
        selected
          ? "border-primary bg-accent"
          : "border-border bg-background"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          {node.label}
        </span>
        <span className="text-xs font-bold tabular-nums text-foreground">
          {formatPaise(node.amount)}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {node.transaction_count} txn · Supported{" "}
        {formatPaise(node.supported_amount)} ·{" "}
        {node.evidence_summary.replace(/_/g, " ")}
      </p>
    </button>
  );
}

export function IncomeGraphScreen({
  onBack,
  onDataChanged,
}: IncomeGraphScreenProps) {
  const {
    month,
    setMonth,
    graph,
    isLoading,
    error,
    refresh,
    selectedId,
    detail,
    isDetailLoading,
    detailError,
    isSavingCorrection,
    selectTransaction,
    closeDetail,
    submitCorrection,
  } = useIncomeGraph();

  const [tab, setTab] = useState<"earnings" | "other" | "review">("earnings");
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(
    null
  );
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  const activeCase: CircularFlowCase | null =
    graph?.review_view.circular_flows.find((c) => c.case_id === selectedCaseId) ??
    graph?.review_view.circular_flows[0] ??
    null;

  const summary = graph?.summary;

  const filteredEarningsTxs = (() => {
    if (!graph) return [];
    if (!selectedBucketKey) return graph.earnings_view.transactions;
    const allNodes = [
      ...graph.earnings_view.sources,
      ...graph.earnings_view.cost_items,
    ];
    const match = allNodes.find((n) => n.key === selectedBucketKey);
    if (!match) return graph.earnings_view.transactions;
    const idSet = new Set(match.transaction_ids);
    return graph.earnings_view.transactions.filter((t) => idSet.has(t.id));
  })();

  const filteredOtherTxs = (() => {
    if (!graph) return [];
    if (!selectedBucketKey) return graph.other_movement_view.transactions;
    const match = graph.other_movement_view.buckets.find(
      (b) => b.key === selectedBucketKey
    );
    if (!match) return graph.other_movement_view.transactions;
    const idSet = new Set(match.transaction_ids);
    return graph.other_movement_view.transactions.filter((t) => idSet.has(t.id));
  })();

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* Sticky Header + Month Picker */}
      <header className="sticky top-0 z-20 space-y-2.5 border-b border-border bg-background/95 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onBack}
              aria-label="Back to Home"
              className="size-11 rounded-full active:scale-[0.96]"
            >
              <ArrowLeft className="size-5" />
            </Button>
            <div>
              <h1 className="text-base font-bold tracking-tight">
                Income Graph
              </h1>
              <p className="text-[11px] text-muted-foreground">
                Asia/Kolkata · Reconciled INR flow
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void refresh()}
            aria-label="Refresh Income Graph"
            className="size-11 rounded-full"
          >
            <RefreshCw
              className={`size-4 ${isLoading ? "animate-spin" : ""}`}
            />
          </Button>
        </div>

        {/* Month Picker */}
        <div className="flex items-center justify-between rounded-xl border border-border bg-card px-2 py-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous month"
            onClick={() => {
              setSelectedBucketKey(null);
              setMonth((m) => shiftMonth(m, -1));
            }}
            className="size-9 rounded-lg"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-xs font-semibold">{formatMonthLabel(month)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next month"
            onClick={() => {
              setSelectedBucketKey(null);
              setMonth((m) => shiftMonth(m, 1));
            }}
            className="size-9 rounded-lg"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </header>

      <main className="flex-1 space-y-4 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {error && (
          <Card className="border-destructive/30 bg-destructive/10">
            <CardContent className="space-y-2 p-4 text-xs text-destructive">
              <p>{error}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void refresh()}
                className="h-11 w-full rounded-xl border-destructive/30 text-xs text-destructive"
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {summary && (
          <>
            {/* Headline Totals Strip */}
            <section aria-label="Monthly summary totals" className="grid grid-cols-2 gap-2.5">
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-[11px] text-muted-foreground">
                    Estimated Net Earnings
                  </p>
                  <p
                    className={`mt-1 text-lg font-bold tabular-nums ${
                      summary.estimated_net_earnings < 0
                        ? "text-destructive"
                        : "text-primary"
                    }`}
                  >
                    {formatPaise(summary.estimated_net_earnings)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Gross {formatPaise(summary.gross_earnings)} − Costs{" "}
                    {formatPaise(summary.business_costs)}
                  </p>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-3.5">
                  <p className="text-[11px] text-muted-foreground">
                    Supported Earnings
                  </p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                    {formatPaise(summary.supported_earnings)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Bank credits {formatPaise(summary.total_bank_credits)}
                  </p>
                </CardContent>
              </Card>
            </section>

            {/* Coverage & Timestamp Disclosures */}
            {(summary.partial_evidence_coverage ||
              summary.missing_cost_coverage ||
              summary.observed_only_timestamp_count > 0) && (
              <div className="flex flex-wrap gap-1.5">
                {summary.partial_evidence_coverage && (
                  <Badge variant="secondary" className="text-[10px]">
                    Partial evidence coverage ({formatPaise(summary.unsupported_earnings)} uncorroborated)
                  </Badge>
                )}
                {summary.missing_cost_coverage && (
                  <Badge variant="secondary" className="text-[10px]">
                    No business costs recorded
                  </Badge>
                )}
                {summary.observed_only_timestamp_count > 0 && (
                  <Badge variant="outline" className="text-[10px]">
                    {summary.observed_only_timestamp_count} using notification/SMS time
                  </Badge>
                )}
              </div>
            )}

            <Tabs
              value={tab}
              onValueChange={(v) => {
                setSelectedBucketKey(null);
                setTab(v as "earnings" | "other" | "review");
              }}
            >
              <TabsList className="grid h-11 w-full grid-cols-3 rounded-xl bg-muted p-1">
                <TabsTrigger value="earnings" className="h-9 rounded-lg text-xs">
                  Earnings
                </TabsTrigger>
                <TabsTrigger value="other" className="h-9 rounded-lg text-xs">
                  Other
                </TabsTrigger>
                <TabsTrigger value="review" className="h-9 rounded-lg text-xs">
                  Review ({graph.review_view.transactions.length})
                </TabsTrigger>
              </TabsList>

              {/* EARNINGS VIEW */}
              <TabsContent value="earnings" className="mt-3 space-y-3">
                <Card className="border-border bg-card">
                  <CardContent className="space-y-2.5 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold">
                        Sources → Gross → Costs → Net
                      </p>
                      {selectedBucketKey && (
                        <button
                          type="button"
                          onClick={() => setSelectedBucketKey(null)}
                          className="text-xs font-medium text-primary"
                        >
                          Show all
                        </button>
                      )}
                    </div>

                    {graph.earnings_view.sources.length === 0 ? (
                      <p className="py-2 text-xs text-muted-foreground">
                        No earned income recorded for this month yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {graph.earnings_view.sources.map((src) => (
                          <BucketNodeButton
                            key={src.key}
                            node={src}
                            selected={selectedBucketKey === src.key}
                            onClick={() =>
                              setSelectedBucketKey((k) =>
                                k === src.key ? null : src.key
                              )
                            }
                          />
                        ))}
                      </div>
                    )}

                    <div className="flex justify-center py-0.5 text-muted-foreground">
                      <ArrowDown className="size-4" />
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
                      <span className="font-semibold">Gross Earnings</span>
                      <span className="font-bold text-primary">
                        {formatPaise(graph.earnings_view.gross_earnings)}
                      </span>
                    </div>

                    {graph.earnings_view.cost_items.map((cost) => (
                      <BucketNodeButton
                        key={cost.key}
                        node={cost}
                        selected={selectedBucketKey === cost.key}
                        onClick={() =>
                          setSelectedBucketKey((k) =>
                            k === cost.key ? null : cost.key
                          )
                        }
                      />
                    ))}

                    <div className="flex items-center justify-between rounded-xl bg-primary/12 px-3.5 py-3 text-xs">
                      <span className="font-semibold text-foreground">
                        Estimated Net Earnings
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {formatPaise(graph.earnings_view.estimated_net_earnings)}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <div className="space-y-2">
                  <p className="text-xs font-semibold">
                    Contributing Transactions ({filteredEarningsTxs.length})
                  </p>
                  {filteredEarningsTxs.map((tx) => (
                    <TransactionListRow
                      key={tx.id}
                      tx={tx}
                      onSelect={(id) => void selectTransaction(id)}
                    />
                  ))}
                </div>
              </TabsContent>

              {/* OTHER MOVEMENT VIEW */}
              <TabsContent value="other" className="mt-3 space-y-3">
                <Card className="border-border bg-card">
                  <CardContent className="space-y-2.5 p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        Other Money Movement (Excluded from Earnings)
                      </span>
                      <span className="font-bold">
                        {formatPaise(graph.other_movement_view.total_other_movement)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-background p-2.5 text-[11px]">
                      <div>
                        <p className="text-muted-foreground">Transfer Offset</p>
                        <p className="font-semibold">
                          {formatPaise(graph.other_movement_view.transfer_pair_offset)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">
                          Consolidated Cash Flow
                        </p>
                        <p className="font-semibold">
                          {formatPaise(
                            graph.other_movement_view.consolidated_cash_flow
                          )}
                        </p>
                      </div>
                    </div>

                    {graph.other_movement_view.buckets.length === 0 ? (
                      <p className="py-2 text-xs text-muted-foreground">
                        No non-earning movements in this month.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {graph.other_movement_view.buckets.map((b) => (
                          <BucketNodeButton
                            key={b.key}
                            node={b}
                            selected={selectedBucketKey === b.key}
                            onClick={() =>
                              setSelectedBucketKey((k) =>
                                k === b.key ? null : b.key
                              )
                            }
                          />
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <div className="space-y-2">
                  <p className="text-xs font-semibold">
                    Movement Records ({filteredOtherTxs.length})
                  </p>
                  {filteredOtherTxs.map((tx) => (
                    <TransactionListRow
                      key={tx.id}
                      tx={tx}
                      onSelect={(id) => void selectTransaction(id)}
                    />
                  ))}
                </div>
              </TabsContent>

              {/* REVIEW VIEW */}
              <TabsContent value="review" className="mt-3 space-y-3">
                {/* Circular Flows */}
                {graph.review_view.circular_flows.length > 0 && (
                  <Card className="border-border bg-card">
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-center gap-2">
                        <GitBranch className="size-4 text-primary" />
                        <p className="text-xs font-semibold">
                          Possible Circular Flows & Trails (
                          {graph.review_view.circular_flows.length})
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        {graph.review_view.circular_flows.map((cf) => (
                          <button
                            key={cf.case_id}
                            type="button"
                            onClick={() => setSelectedCaseId(cf.case_id)}
                            className={`w-full rounded-xl border p-2.5 text-left text-xs ${
                              activeCase?.case_id === cf.case_id
                                ? "border-primary bg-accent"
                                : "border-border bg-background"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Badge
                                variant={
                                  cf.status === "incomplete_trail"
                                    ? "secondary"
                                    : "destructive"
                                }
                                className="text-[10px]"
                              >
                                {cf.status === "incomplete_trail"
                                  ? "Incomplete trail"
                                  : "Possible circular flow"}
                              </Badge>
                              <span className="font-bold">
                                {formatPaise(cf.amount)}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {cf.summary}
                            </p>
                          </button>
                        ))}
                      </div>

                      {activeCase && (
                        <div className="space-y-2 border-t border-border pt-3">
                          <div className="flex flex-wrap items-center gap-1 text-[11px] font-medium">
                            {activeCase.path_nodes.map((node, idx) => (
                              <span
                                key={`${node}-${idx}`}
                                className="inline-flex items-center gap-1"
                              >
                                <span className="rounded-md bg-muted px-2 py-0.5">
                                  {node}
                                </span>
                                {idx < activeCase.path_nodes.length - 1 && (
                                  <ArrowRight className="size-3 text-muted-foreground" />
                                )}
                              </span>
                            ))}
                          </div>

                          <div className="space-y-2">
                            {activeCase.legs.map((leg, i) => (
                              <button
                                key={`${activeCase.case_id}-leg-${i}`}
                                type="button"
                                disabled={!leg.transaction_id}
                                onClick={() => {
                                  if (leg.transaction_id) {
                                    void selectTransaction(leg.transaction_id);
                                  }
                                }}
                                className={`w-full rounded-xl border p-3 text-left text-xs ${
                                  leg.is_missing_leg
                                    ? "border-dashed border-border bg-muted/40"
                                    : "border-border bg-background active:scale-[0.98]"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold">
                                    {leg.from_label} → {leg.to_label}
                                  </span>
                                  <span className="font-bold tabular-nums">
                                    {formatPaise(leg.amount)}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  {leg.timestamp
                                    ? formatShortDate(leg.timestamp)
                                    : "Unobserved"}{" "}
                                  · {leg.source ?? "Missing leg"}
                                  {leg.masked_reference
                                    ? ` · ${leg.masked_reference}`
                                    : ""}
                                </p>
                                <p className="mt-1 text-[11px] text-foreground">
                                  {leg.reason}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Duplicate Groups */}
                {graph.review_view.duplicate_groups.length > 0 && (
                  <Card className="border-border bg-card">
                    <CardContent className="space-y-2 p-4">
                      <p className="text-xs font-semibold">
                        Possible Duplicate / Ambiguous Groups
                      </p>
                      {graph.review_view.duplicate_groups.map((grp) => (
                        <div
                          key={grp.group_id}
                          className="rounded-xl border border-border bg-background p-2.5 text-xs"
                        >
                          <div className="flex justify-between">
                            <span className="font-medium">
                              {grp.reason.replace(/_/g, " ")}
                            </span>
                            <span className="font-bold">
                              {formatPaise(grp.amount)}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            Transactions: {grp.transaction_ids.join(", ")}
                          </p>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="size-4 text-destructive" />
                      Items Requiring Review (
                      {graph.review_view.transactions.length})
                    </span>
                    <span>{formatPaise(graph.review_view.review_total)}</span>
                  </div>
                  {graph.review_view.transactions.length === 0 ? (
                    <Card className="border-border bg-card">
                      <CardContent className="p-4 text-center text-xs text-muted-foreground">
                        No items under review for this month.
                      </CardContent>
                    </Card>
                  ) : (
                    graph.review_view.transactions.map((tx) => (
                      <TransactionListRow
                        key={tx.id}
                        tx={tx}
                        onSelect={(id) => void selectTransaction(id)}
                      />
                    ))
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </>
        )}
      </main>

      <TransactionDetailSheet
        open={selectedId !== null}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
        detail={detail}
        isLoading={isDetailLoading}
        error={detailError}
        isSaving={isSavingCorrection}
        onSaveCorrection={async (id, payload) => {
          await submitCorrection(id, payload);
          onDataChanged?.();
        }}
      />
    </div>
  );
}
