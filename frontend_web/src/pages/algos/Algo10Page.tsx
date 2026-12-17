import { formatInr } from "../../services/adminService";
import { DonutChart, MetricTile, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo10Page() {
  return (
    <AlgoPageShell
      algoId={10}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Lee, Yang & Anderson, Management Science"
      title="Household Consumption Regularity"
      why="Measures how consistent essential spending is across months. It uses successful debits in the configured essential categories and excludes own-money transfers."
      realLifeDanger="A high share of essential spending and a high regularity score describe different things. Only the regularity score contributes points."
    >
      {(data) => {
        const algo = data.layer2_income.algo_10_consumption_regularity;
        const essPct = Number((algo.essential_ratio * 100).toFixed(1));
        const otherPct = Number((100 - essPct).toFixed(1));

        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics [--metrics:3]">
              <MetricTile
                label="Regularity Score"
                value={String(algo.regularity_score)}
                tone={algo.regularity_score >= 0.65 ? "good" : "warn"}
              />
              <MetricTile label="Essential Spend" value={formatInr(algo.essential_spend_paise)} />
              <MetricTile label="Essential Ratio" value={`${essPct}%`} />
            </dl>

            <AlgorithmCalculation
              id={10}
              assessment={data}
              equations={[
                {
                  label: "Essential spending share",
                  math: String.raw`r=\frac{\text{essential debits}}{\max(1,\,\text{eligible debits})}`,
                },
                {
                  label: "Regularity when at least two months have essential spending",
                  math: String.raw`S=\operatorname{clip}_{[0,1]}\!\left(1-\frac{\operatorname{sd}(E)}{\overline E}\right)`,
                },
                {
                  label: "Short-history fallback by total essential spending",
                  math: String.raw`S=\begin{cases}0.50 & E_{\mathrm{total}}>0\\0.20 & E_{\mathrm{total}}=0\end{cases}`,
                },
                {
                  label: "Applicant scorecard contribution",
                  math: String.raw`${algo.regularity_score}\times 10=${(algo.regularity_score * 10).toFixed(2)}\ \text{points}`,
                },
              ]}
              applied={`Essential debits total ${formatInr(algo.essential_spend_paise)}, or ${essPct}% of eligible outflow. The engine reports a regularity score of ${algo.regularity_score}. Monthly essential-spend totals are not included in this assessment response.`}
              inputs={[
                { label: "Essential spending", value: formatInr(algo.essential_spend_paise) },
                { label: "Share of eligible debits", value: `${essPct}%` },
                { label: "Regularity score", value: String(algo.regularity_score) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              {algo.essential_ratio > 0 ? (
                <DonutChart
                  title="Share of eligible spending"
                  centerValue={`${essPct}%`}
                  centerLabel="Essential"
                  slices={[
                    {
                      label: "Essential Household / Fuel / Utilities",
                      value: essPct,
                      color: "var(--chart-1)",
                    },
                    {
                      label: "Business / Discretionary / Other",
                      value: otherPct,
                      color: "var(--muted-foreground)",
                    },
                  ]}
                />
              ) : (
                <SectionCard title="Share of eligible spending">
                  <p className="text-sm text-muted-foreground">
                    The assessment reports a 0% essential spending share. Total eligible spending is
                    unavailable.
                  </p>
                </SectionCard>
              )}

              <SectionCard title="What counts as essential spending">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  The engine matches merchant category codes 5411, 4900, 5912, 5541, 4814, and 9311. The share
                  chart uses the reported ratio, rounded by the engine.
                </p>
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
