import { ArrowRight, GitBranch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow as UiTableRow,
} from "@/components/ui/table";
import type {
  AssistantBlock,
  BreakdownChartBlock,
  CalloutBlock,
  LoanScenarioBlock,
  ReviewTrailBlock,
  SummaryMetricsBlock,
  TableBlock,
  TrendChartBlock,
} from "./types";

interface AssistantBlocksProps {
  blocks: AssistantBlock[];
  onAction: (text: string) => void;
  onOpenSourceId: (sourceId: string) => void;
}

export function AssistantBlocks({
  blocks,
  onAction,
  onOpenSourceId,
}: AssistantBlocksProps) {
  if (!blocks || blocks.length === 0) return null;

  return (
    <div className="space-y-3">
      {blocks.map((block, idx) => {
        const key = `${block.type}-${idx}`;
        switch (block.type) {
          case "summary_metrics":
            return <SummaryMetricsView key={key} block={block} />;
          case "breakdown_chart":
            return (
              <BreakdownChartView key={key} block={block} onAction={onAction} />
            );
          case "trend_chart":
            return <TrendChartView key={key} block={block} />;
          case "table":
            return (
              <DataTableView
                key={key}
                block={block}
                onAction={onAction}
                onOpenSourceId={onOpenSourceId}
              />
            );
          case "loan_scenario":
            return <LoanScenarioView key={key} block={block} />;
          case "review_trail":
            return <ReviewTrailView key={key} block={block} />;
          case "callout":
            return <CalloutView key={key} block={block} />;
        }
      })}
    </div>
  );
}

function SummaryMetricsView({ block }: { block: SummaryMetricsBlock }) {
  return (
    <div className="space-y-1.5">
      {block.title && (
        <p className="text-[11px] font-semibold tracking-tight text-muted-foreground">
          {block.title}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {block.metrics.map((m, idx) => (
          <div
            key={`${m.label}-${idx}`}
            className="rounded-xl border border-border bg-background/70 px-3 py-2.5"
          >
            <div className="flex items-start justify-between gap-1">
              <p className="text-[11px] text-muted-foreground">{m.label}</p>
              {m.badge && (
                <Badge variant="outline" className="px-1.5 py-0 text-[9px]">
                  {m.badge}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-sm font-bold tracking-tight text-foreground tabular-nums">
              {m.value}
            </p>
            {m.sublabel && (
              <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                {m.sublabel}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function BreakdownChartView({
  block,
  onAction,
}: {
  block: BreakdownChartBlock;
  onAction: (text: string) => void;
}) {
  const maxVal = Math.max(1, ...block.items.map((it) => it.value_paise));
  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-background/70 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">
            {block.title}
          </p>
          {block.subtitle && (
            <p className="text-[10px] text-muted-foreground">{block.subtitle}</p>
          )}
        </div>
        <span className="shrink-0 text-xs font-bold text-foreground tabular-nums">
          {block.formatted_total}
        </span>
      </div>

      <div className="space-y-2">
        {block.items.map((item) => {
          const widthPct = Math.max(4, Math.round((item.value_paise / maxVal) * 100));
          return (
            <button
              key={item.key}
              type="button"
              disabled={!item.filter_action}
              onClick={() => {
                if (item.filter_action) onAction(item.filter_action);
              }}
              className="block w-full space-y-1 rounded-lg py-0.5 text-left transition-opacity active:opacity-75 disabled:opacity-100"
              aria-label={`${item.label}: ${item.formatted_value} (${item.share_percent})`}
            >
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-foreground">
                  {item.label}
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-foreground tabular-nums">
                  {item.formatted_value}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({item.share_percent})
                  </span>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TrendChartView({ block }: { block: TrendChartBlock }) {
  const values = block.series.flatMap((pt) => [
    Math.abs(pt.primary_paise ?? 0),
    Math.abs(pt.secondary_paise ?? 0),
  ]);
  const maxVal = Math.max(1, ...values);
  const w = 280;
  const h = 88;
  const padX = 16;
  const padY = 12;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const count = Math.max(1, block.series.length);

  const linePoints = block.series
    .map((pt, idx) => {
      const x = count === 1 ? w / 2 : padX + (idx / (count - 1)) * innerW;
      const v = pt.primary_paise ?? 0;
      const y = padY + innerH - (Math.max(0, v) / maxVal) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-background/70 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-foreground">{block.title}</p>
          {block.subtitle && (
            <p className="text-[10px] text-muted-foreground">{block.subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-primary" />
            {block.primary_label}
          </span>
          {block.secondary_label && (
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-secondary" />
              {block.secondary_label}
            </span>
          )}
        </div>
      </div>

      {/* Responsive SVG chart driven strictly by serialized server values */}
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-24 w-full overflow-visible"
        role="img"
        aria-label={`${block.title} chart`}
      >
        {block.chart_type === "line" ? (
          <>
            <polyline
              fill="none"
              stroke="var(--chart-1)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={linePoints}
            />
            {block.series.map((pt, idx) => {
              const x = count === 1 ? w / 2 : padX + (idx / (count - 1)) * innerW;
              const y =
                padY +
                innerH -
                (Math.max(0, pt.primary_paise ?? 0) / maxVal) * innerH;
              return (
                <circle
                  key={pt.period_key}
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill="var(--chart-1)"
                />
              );
            })}
          </>
        ) : (
          block.series.map((pt, idx) => {
            const slotW = innerW / count;
            const barW = Math.min(18, Math.max(8, slotW * 0.28));
            const groupX = padX + idx * slotW + slotW / 2;
            const h1 = ((Math.max(0, pt.primary_paise ?? 0)) / maxVal) * innerH;
            const h2 = ((Math.max(0, pt.secondary_paise ?? 0)) / maxVal) * innerH;
            return (
              <g key={pt.period_key}>
                <rect
                  x={pt.secondary_paise !== null && pt.secondary_paise !== undefined ? groupX - barW - 2 : groupX - barW / 2}
                  y={padY + innerH - h1}
                  width={barW}
                  height={Math.max(2, h1)}
                  rx="3"
                  fill="var(--chart-1)"
                />
                {pt.secondary_paise !== null && pt.secondary_paise !== undefined && (
                  <rect
                    x={groupX + 2}
                    y={padY + innerH - h2}
                    width={barW}
                    height={Math.max(2, h2)}
                    rx="3"
                    fill="var(--chart-2)"
                  />
                )}
              </g>
            );
          })
        )}
      </svg>

      {/* Accessible matching data table */}
      <Table className="text-[11px]">
        <TableHeader>
          <TableRowHeader cols={["Period", block.primary_label, ...(block.secondary_label ? [block.secondary_label] : [])]} />
        </TableHeader>
        <TableBody>
          {block.series.map((pt) => (
            <UiTableRow key={pt.period_key}>
              <TableCell className="py-1.5 font-medium text-foreground">
                {pt.label}
                {pt.is_partial && (
                  <span className="ml-1 text-[9px] text-muted-foreground">
                    (partial)
                  </span>
                )}
              </TableCell>
              <TableCell className="py-1.5 text-right font-semibold tabular-nums">
                {pt.is_missing ? "Missing" : pt.formatted_primary}
              </TableCell>
              {block.secondary_label && (
                <TableCell className="py-1.5 text-right text-muted-foreground tabular-nums">
                  {pt.formatted_secondary ?? "—"}
                </TableCell>
              )}
            </UiTableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function TableRowHeader({ cols }: { cols: string[] }) {
  return (
    <UiTableRow>
      {cols.map((col, idx) => (
        <TableHead
          key={col}
          className={`h-7 text-[10px] font-semibold text-muted-foreground ${
            idx > 0 ? "text-right" : ""
          }`}
        >
          {col}
        </TableHead>
      ))}
    </UiTableRow>
  );
}

function DataTableView({
  block,
  onAction,
  onOpenSourceId,
}: {
  block: TableBlock;
  onAction: (text: string) => void;
  onOpenSourceId: (sourceId: string) => void;
}) {
  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-background/70 p-3">
      <p className="text-xs font-semibold text-foreground">{block.title}</p>
      <Table className="text-[11px]">
        <TableHeader>
          <TableRowHeader cols={block.columns} />
        </TableHeader>
        <TableBody>
          {block.rows.map((row, idx) => {
            const clickable = Boolean(row.source_link_id || row.action_text);
            return (
              <UiTableRow
                key={idx}
                onClick={() => {
                  if (row.source_link_id) onOpenSourceId(row.source_link_id);
                  else if (row.action_text) onAction(row.action_text);
                }}
                className={
                  clickable
                    ? "cursor-pointer active:bg-muted/60"
                    : row.highlight
                      ? "bg-primary/5"
                      : ""
                }
              >
                {row.cells.map((cell, ci) => (
                  <TableCell
                    key={ci}
                    className={`py-2 ${
                      ci === row.cells.length - 1
                        ? "text-right font-semibold tabular-nums"
                        : "max-w-[140px] truncate"
                    }`}
                  >
                    {cell}
                  </TableCell>
                ))}
              </UiTableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function LoanScenarioView({ block }: { block: LoanScenarioBlock }) {
  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-background/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          {block.formatted_principal} · {block.annual_rate_percent} ·{" "}
          {Math.round(block.tenure_months / 12)} yrs
        </span>
        <Badge variant="outline" className="text-[10px]">
          {block.existing_emi_source === "assumed_zero"
            ? "Assumed ₹0 existing EMI"
            : block.existing_emi_source === "recorded_debt"
              ? "Recorded debt EMI"
              : "User-declared EMI"}
        </Badge>
      </div>

      {block.tenure_comparisons.length > 0 && (
        <Table className="text-[11px]">
          <TableHeader>
            <TableRowHeader cols={["Tenure", "EMI/mo", "Interest", "Income target"]} />
          </TableHeader>
          <TableBody>
            {block.tenure_comparisons.map((row) => (
              <UiTableRow
                key={row.tenure_months}
                className={row.is_selected ? "bg-primary/10 font-semibold" : ""}
              >
                <TableCell className="py-1.5">{row.tenure_years} yrs</TableCell>
                <TableCell className="py-1.5 text-right tabular-nums">
                  {row.formatted_monthly_emi}
                </TableCell>
                <TableCell className="py-1.5 text-right text-muted-foreground tabular-nums">
                  {row.formatted_total_interest}
                </TableCell>
                <TableCell className="py-1.5 text-right text-primary tabular-nums">
                  {row.formatted_target_monthly_income}
                </TableCell>
              </UiTableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {block.baseline_period_label && (
        <p className="rounded-lg bg-muted/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
          {block.baseline_period_label}
          {block.formatted_baseline_monthly_income
            ? `: ${block.formatted_baseline_monthly_income}/mo`
            : ""}
          {block.formatted_shortfall
            ? ` (shortfall ${block.formatted_shortfall}/mo)`
            : ""}
        </p>
      )}

      {block.disclosures.length > 0 && (
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          {block.disclosures.join(" ")}
        </p>
      )}
    </div>
  );
}

function ReviewTrailView({ block }: { block: ReviewTrailBlock }) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-background/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <GitBranch className="size-3.5 text-primary" />
          {block.title}
        </span>
        <Badge
          variant={block.status === "incomplete_trail" ? "outline" : "destructive"}
          className="text-[10px]"
        >
          {block.status.replace(/_/g, " ")}
        </Badge>
      </div>
      <p className="text-[11px] font-medium text-foreground">
        {block.path_nodes.join(" → ")}
      </p>
      <div className="space-y-1.5">
        {block.legs.map((leg, i) => (
          <div
            key={i}
            className="rounded-lg border border-border bg-card px-2.5 py-2 text-[11px]"
          >
            <div className="flex items-center justify-between gap-2 font-medium">
              <span className="flex items-center gap-1 truncate">
                {leg.from_party} <ArrowRight className="size-3 shrink-0" /> {leg.to_party}
              </span>
              <span className="shrink-0 tabular-nums">{leg.formatted_amount}</span>
            </div>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {leg.is_missing_leg
                ? "Missing intermediary leg"
                : `${leg.source}${leg.masked_reference ? ` · ${leg.masked_reference}` : ""}`}{" "}
              · {leg.reason}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function CalloutView({ block }: { block: CalloutBlock }) {
  const toneClass =
    block.tone === "warning"
      ? "border-destructive/30 bg-destructive/10 text-destructive"
      : block.tone === "assumption"
        ? "border-primary/30 bg-primary/10 text-foreground"
        : "border-border bg-muted/60 text-foreground";
  return (
    <div className={`rounded-xl border px-3 py-2.5 text-xs ${toneClass}`}>
      <p className="font-semibold">{block.title}</p>
      <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">{block.body}</p>
    </div>
  );
}
