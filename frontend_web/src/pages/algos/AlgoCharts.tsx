import type { ReactNode } from "react";
import { Sigma } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

const CHART_PALETTE = [
  "var(--chart-1)",
  "var(--chart-4)",
  "var(--chart-3)",
  "var(--chart-5)",
  "var(--chart-2)",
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
  const chartData = slices.map((s, i) => ({
    name: s.label,
    value: Math.max(0.001, s.value),
    fill: CHART_PALETTE[i % CHART_PALETTE.length],
  }));

  const chartConfig = Object.fromEntries(
    slices.map((s, i) => [s.label, { label: s.label, color: CHART_PALETTE[i % CHART_PALETTE.length] }]),
  ) satisfies ChartConfig;

  const total = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0) || 1;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid items-center gap-4 sm:grid-cols-[190px_1fr]">
          <div className="relative mx-auto h-[180px] w-[180px]">
            <ChartContainer config={chartConfig} className="h-full w-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={76} paddingAngle={2}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
            {centerValue && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-xs font-bold text-foreground">{centerValue}</span>
                {centerLabel && <span className="text-[10px] text-muted-foreground">{centerLabel}</span>}
              </div>
            )}
          </div>

          <div className="space-y-2 text-xs">
            {slices.map((sl, i) => {
              const pct = ((Math.max(0, sl.value) / total) * 100).toFixed(1);
              return (
                <div key={sl.label} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length] }} />
                    {sl.label}
                  </span>
                  <span className="font-mono font-semibold text-foreground">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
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
  const chartData = items.map((item, i) => ({
    label: item.label.length > 26 ? `${item.label.slice(0, 24)}…` : item.label,
    value: Math.abs(item.value),
    formatted: item.formatted,
    fill: CHART_PALETTE[i % CHART_PALETTE.length],
  }));

  const chartConfig = {
    value: { label: "Value", color: "var(--chart-1)" },
  } satisfies ChartConfig;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className="h-[230px] w-full">
          <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 20 }}>
            <CartesianGrid horizontal={false} strokeDasharray="3 3" />
            <XAxis type="number" domain={maxOverride ? [0, maxOverride] : ["auto", "auto"]} hide />
            <YAxis dataKey="label" type="category" width={150} tick={{ fontSize: 11 }} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="value" radius={[0, 6, 6, 0]}>
              {chartData.map((entry, idx) => (
                <Cell key={idx} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

export function StepMathCard({
  generalFormula,
  substitutedFormula,
  steps,
}: {
  generalFormula: string;
  substitutedFormula: string;
  steps?: { label: string; value: string }[];
}) {
  return (
    <Card className="border-border bg-card text-card-foreground">
      <CardContent className="p-5">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-accent-foreground">
          <Sigma className="size-3.5" /> Mathematical Formula &amp; Live Applicant Substitution
        </div>
        <div className="mt-3 rounded-lg border border-border bg-muted/50 p-3">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">General Equation</div>
          <pre className="mt-1 overflow-x-auto font-mono text-xs text-foreground">{generalFormula}</pre>
        </div>
        <div className="mt-3 rounded-lg border border-primary/40 bg-accent/60 p-3">
          <div className="font-mono text-[10px] uppercase text-accent-foreground">Live Applicant Values Plugged In</div>
          <pre className="mt-1 overflow-x-auto font-mono text-xs font-semibold text-foreground">{substitutedFormula}</pre>
        </div>
        {steps && steps.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((st) => (
              <div key={st.label} className="rounded-md border border-border bg-muted/30 px-3 py-2">
                <div className="text-[10px] text-muted-foreground">{st.label}</div>
                <div className="font-mono text-xs font-semibold text-foreground">{st.value}</div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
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
  const toneCls =
    tone === "good"
      ? "border-primary/40 bg-accent/60 text-accent-foreground"
      : tone === "bad"
      ? "border-destructive/50 bg-destructive/10 text-destructive"
      : tone === "warn"
      ? "border-ring/50 bg-muted text-foreground"
      : "";
  return (
    <Card className={toneCls}>
      <CardContent className="p-3.5">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="mt-1 font-mono text-sm font-bold">{value}</div>
      </CardContent>
    </Card>
  );
}

export function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
