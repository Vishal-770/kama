import type { ReactNode } from "react";
import { Cell, Pie, PieChart } from "recharts";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

interface DonutSlice {
  label: string;
  value: number;
  color?: string;
}

const chartPalette = [
  "var(--chart-1)",
  "var(--chart-4)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-5)",
];

export function DonutChart({
  title,
  slices,
  centerLabel,
  centerValue,
}: {
  title: string;
  slices: DonutSlice[];
  centerLabel?: string;
  centerValue?: string;
}) {
  const chartData = slices.map((slice, index) => ({
    name: slice.label,
    value: Math.max(0, slice.value),
    fill: slice.color ?? chartPalette[index % chartPalette.length],
  }));
  const chartConfig = Object.fromEntries(
    chartData.map(({ name, fill }, index) => [`slice-${index}`, { label: name, color: fill }]),
  ) satisfies ChartConfig;
  const total = chartData.reduce((sum, slice) => sum + slice.value, 0);

  return (
    <SectionCard title={title}>
      <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <div className="relative mx-auto size-40">
          {total > 0 && (
            <ChartContainer config={chartConfig} className="size-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={51}
                  outerRadius={72}
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
          )}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="max-w-28 break-words text-sm font-semibold tabular-nums">
              {centerValue ?? (total === 0 ? "No data" : "")}
            </span>
            {centerLabel && <span className="text-xs text-muted-foreground">{centerLabel}</span>}
          </div>
        </div>
        <dl className="divide-y text-sm">
          {chartData.map((entry) => (
            <div key={entry.name} className="flex items-baseline justify-between gap-3 py-2">
              <dt className="flex items-baseline gap-2 text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0"
                  style={{ backgroundColor: entry.fill }}
                />
                {entry.name}
              </dt>
              <dd className="shrink-0 font-medium tabular-nums">
                {(total ? (entry.value / total) * 100 : 0).toFixed(1)}%
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </SectionCard>
  );
}

export function HorizontalBarChart({
  title,
  items,
  maxOverride,
}: {
  title: string;
  items: { label: string; value: number; formatted: string; color?: string }[];
  maxOverride?: number;
}) {
  const max = maxOverride ?? Math.max(1, ...items.map((item) => Math.abs(item.value)));

  return (
    <SectionCard title={title}>
      {items.length === 0 && (
        <p className="text-sm text-muted-foreground">No values available for this assessment.</p>
      )}
      <dl className="space-y-3">
        {items.map((item, index) => (
          <div key={`${item.label}-${index}`}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <dt className="min-w-0 break-words text-muted-foreground">{item.label}</dt>
              <dd className="shrink-0 text-right font-medium tabular-nums">{item.formatted}</dd>
            </div>
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${max > 0 ? Math.min(100, (Math.abs(item.value) / max) * 100) : 0}%`,
                  backgroundColor: item.color ?? "var(--chart-1)",
                }}
              />
            </div>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}

export function MetricTile({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "good" | "warn" | "bad";
}) {
  return (
    <div className="admin-metric">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`mt-1 break-words text-xl font-semibold tracking-tight tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}

export function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card variant="flat" className="gap-4">
      <Separator aria-hidden="true" />
      <CardHeader>
        <h2 className="admin-section-title">{title}</h2>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
