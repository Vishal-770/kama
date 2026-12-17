import { Bar, BarChart, CartesianGrid, ReferenceArea, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatInr } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo8Page() {
  return (
    <AlgoPageShell
      algoId={8}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Romano, Patterson & Candes, NeurIPS 2019"
      title="Conformalized Quantile Regression (CQR)"
      why="Builds a monthly income interval using observed quantiles and a margin tied to the spread. With fewer than three months, it estimates the quantiles from the Empirical Bayes result."
      realLifeDanger="The interval describes observed or estimated income variability. The separate Income Stability Index reduces the scorecard lift when income varies more from month to month."
    >
      {(data) => {
        const algo = data.layer2_income.algo_8_cqr;
        const series = data.layer2_income.monthly_series;
        const maxVal = Math.max(...series.map((s) => s.purified_paise), algo.conformal_band_paise[1], 1);

        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile label="Conformal Lower" value={formatInr(algo.conformal_band_paise[0])} />
              <MetricTile label="Median (Q50)" value={formatInr(algo.q50_paise)} tone="good" />
              <MetricTile label="Conformal Upper" value={formatInr(algo.conformal_band_paise[1])} />
              <MetricTile
                label="Stability (ISI)"
                value={String(algo.isi)}
                tone={algo.isi >= 0.7 ? "good" : "warn"}
              />
            </dl>

            <AlgorithmCalculation
              id={8}
              assessment={data}
              equations={[
                {
                  label: "Margin around the estimated income quantiles",
                  math: String.raw`q = 0.15\,\max(Q_{80}-Q_{20},\ 0.12Q_{50})`,
                },
                {
                  label: "Monthly income interval",
                  math: String.raw`C=\bigl[\max(0,Q_{20}-q),\ Q_{80}+q\bigr]`,
                },
                {
                  label: "Income Stability Index",
                  math: String.raw`\mathrm{ISI}=\operatorname{clip}_{[0,1]}\!\left(1-\frac{\operatorname{sd}(Y)}{\max(1,\,\overline{Y})}\right)`,
                },
                {
                  label: "Reported monthly income interval in rupees",
                  math: String.raw`C=\bigl[${(algo.conformal_band_paise[0] / 100).toFixed(2)},\ ${(algo.conformal_band_paise[1] / 100).toFixed(2)}\bigr]`,
                },
              ]}
              applied={`The ${series.length >= 3 ? "observed monthly series" : "Empirical Bayes estimate"} supplies the quantiles. The engine returns ${formatInr(algo.conformal_band_paise[0])}–${formatInr(algo.conformal_band_paise[1])} per month and a stability index of ${algo.isi}.`}
              inputs={[
                { label: "Lower quantile (Q20)", value: formatInr(algo.q20_paise) },
                { label: "Median estimate (Q50)", value: formatInr(algo.q50_paise) },
                { label: "Upper quantile (Q80)", value: formatInr(algo.q80_paise) },
                { label: "Observed months", value: String(series.length) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <HorizontalBarChart
                title="Quantile & Conformal Band Bounds"
                maxOverride={maxVal}
                items={[
                  {
                    label: "Conformal Lower Bound",
                    value: algo.conformal_band_paise[0],
                    formatted: formatInr(algo.conformal_band_paise[0]),
                    color: "var(--chart-3)",
                  },
                  {
                    label: "Q20 Quantile",
                    value: algo.q20_paise,
                    formatted: formatInr(algo.q20_paise),
                    color: "var(--muted-foreground)",
                  },
                  {
                    label: "Q50 Median",
                    value: algo.q50_paise,
                    formatted: formatInr(algo.q50_paise),
                    color: "var(--chart-2)",
                  },
                  {
                    label: "Q80 Quantile",
                    value: algo.q80_paise,
                    formatted: formatInr(algo.q80_paise),
                    color: "var(--chart-4)",
                  },
                  {
                    label: "Conformal Upper Bound",
                    value: algo.conformal_band_paise[1],
                    formatted: formatInr(algo.conformal_band_paise[1]),
                    color: "var(--chart-1)",
                  },
                ]}
              />

              <SectionCard title="Monthly income and CQR interval">
                <ChartContainer
                  config={
                    {
                      income: { label: "Purified Income (₹)", color: "var(--chart-1)" },
                    } satisfies ChartConfig
                  }
                  className="h-[230px] w-full"
                >
                  <BarChart
                    data={series.map((m) => ({
                      month: m.month,
                      income: Math.round(m.purified_paise / 100),
                    }))}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickFormatter={(value: number) =>
                        `₹${new Intl.NumberFormat("en-IN", { notation: "compact" }).format(value)}`
                      }
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ReferenceArea
                      y1={algo.conformal_band_paise[0] / 100}
                      y2={algo.conformal_band_paise[1] / 100}
                      ifOverflow="extendDomain"
                      fill="var(--chart-4)"
                      fillOpacity={0.2}
                    />
                    <Bar dataKey="income" fill="var(--chart-1)" />
                  </BarChart>
                </ChartContainer>
                <p className="mt-2 text-xs text-muted-foreground">
                  The shaded band marks the engine’s monthly income interval.
                </p>
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
