import { formatInr } from "../../services/adminService";
import { HorizontalBarChart, MetricTile } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo9Page() {
  return (
    <AlgoPageShell
      algoId={9}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Barber, Candes, Ramdas & Tibshirani, Annals of Statistics 2023"
      title="Non-Exchangeable Adaptive Conformal"
      why="Gives recent months more weight when estimating lower-tail income. With four or more observed months, the engine uses the lower of the weighted 20th percentile and the interval’s lower bound."
      realLifeDanger="The lean-month floor sets the income base for the obligation ratio and the maximum safe monthly instalment."
    >
      {(data) => {
        const algo = data.layer2_income.algo_9_non_exchangeable_conformal;
        const series = data.layer2_income.monthly_series;
        const n = series.length;
        const weightItems = series.map((m, idx) => {
          const w = Number((algo.decay_lambda ** (n - 1 - idx)).toFixed(3));
          return {
            label: `${m.month} (${formatInr(m.purified_paise)})`,
            value: w,
            formatted: `w = ${w}`,
            color: "var(--chart-2)",
          };
        });

        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="Final Lean Floor"
                value={`${formatInr(algo.lean_month_floor_paise)}/mo`}
                tone="good"
              />
              <MetricTile label="Adaptive Q20" value={formatInr(algo.adaptive_q20_paise)} />
              <MetricTile label="Adaptive Q50" value={formatInr(algo.adaptive_q50_paise)} />
              <MetricTile label="Decay λ" value={String(algo.decay_lambda)} />
            </dl>

            <AlgorithmCalculation
              id={9}
              assessment={data}
              equations={[
                {
                  label: "Weight for month i, oldest to newest",
                  math: String.raw`w_i=\lambda^{n-1-i},\qquad \lambda=0.85`,
                },
                {
                  label: "Lean-month income floor",
                  math: String.raw`\begin{aligned}F &= \min(C_{\mathrm{low}},Q^{w}_{20})\\L &= \max(0,\begin{cases}F & n\geq4\\0.70\,\hat\mu & n<4\end{cases})\end{aligned}`,
                },
                {
                  label: "Reported lean-month floor in rupees",
                  math: String.raw`L=${(algo.lean_month_floor_paise / 100).toFixed(2)}`,
                },
              ]}
              applied={`With ${n} observed months, the engine uses ${n >= 4 ? "the lower of the interval bound and the weighted 20th percentile" : "70% of the Empirical Bayes estimate"}. The reported monthly floor is ${formatInr(algo.lean_month_floor_paise)}.`}
              inputs={[
                { label: "Observed months", value: String(n) },
                { label: "Decay factor (λ)", value: String(algo.decay_lambda) },
                {
                  label: "Income interval lower bound",
                  value: formatInr(data.layer2_income.cqr_interval_paise[0]),
                },
                { label: "Weighted lower quantile (Q20)", value: formatInr(algo.adaptive_q20_paise) },
                {
                  label: "Empirical Bayes estimate",
                  value: formatInr(data.layer2_income.algo_7_empirical_bayes.posterior_mean_paise),
                },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <HorizontalBarChart
                title="Exponential Time-Decay Weights (Recent Months Weighted Higher)"
                maxOverride={1.0}
                items={weightItems}
              />
              <HorizontalBarChart
                title="Adaptive Quantiles vs Final Lean Floor"
                items={[
                  {
                    label: "Final Lean-Month Floor",
                    value: algo.lean_month_floor_paise,
                    formatted: formatInr(algo.lean_month_floor_paise),
                    color: "var(--chart-1)",
                  },
                  {
                    label: "Adaptive Q20",
                    value: algo.adaptive_q20_paise,
                    formatted: formatInr(algo.adaptive_q20_paise),
                    color: "var(--chart-4)",
                  },
                  {
                    label: "Adaptive Q50",
                    value: algo.adaptive_q50_paise,
                    formatted: formatInr(algo.adaptive_q50_paise),
                    color: "var(--chart-2)",
                  },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
