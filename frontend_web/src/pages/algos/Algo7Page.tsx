import { formatInr } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo7Page() {
  return (
    <AlgoPageShell
      algoId={7}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Yu & Moyeed, JRSS-A"
      title="Empirical Bayes Hierarchical Shrinkage"
      why="Blends the applicant’s average reconstructed income with a prior for their occupation and income pattern. Each additional observed month increases the applicant’s share of the estimate."
      realLifeDanger="When transaction history is short, a single unusual month has less influence on the income estimate used to size a loan."
    >
      {(data) => {
        const algo = data.layer2_income.algo_7_empirical_bayes;
        const w = algo.eb_weight;
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="EB Posterior Mean"
                value={`${formatInr(algo.posterior_mean_paise)}/mo`}
                tone="good"
              />
              <MetricTile label="Observed Raw Mean" value={`${formatInr(algo.raw_mean_paise)}/mo`} />
              <MetricTile label="Cohort Prior" value={`${formatInr(algo.cohort_prior_paise)}/mo`} />
              <MetricTile label="Data Weight (w)" value={`${(w * 100).toFixed(1)}%`} />
            </dl>

            <AlgorithmCalculation
              id={7}
              assessment={data}
              equations={[
                { label: "Weight for the applicant’s history", math: String.raw`w=\frac{n}{n+3}` },
                {
                  label: "Monthly income estimate",
                  math: String.raw`\hat\mu=w\,\bar Y+(1-w)\,\mu_{\mathrm{cohort}}`,
                },
                {
                  label: "Applicant history weight",
                  math: String.raw`w=\frac{${data.layer2_income.months_observed}}{${data.layer2_income.months_observed}+3}\approx${w}`,
                },
              ]}
              applied={`The ${data.layer2_income.months_observed} observed months give the applicant an approximate weight of ${(w * 100).toFixed(1)}%. The remaining weight goes to the cohort prior. The reported estimate is ${formatInr(algo.posterior_mean_paise)} per month.`}
              inputs={[
                { label: "Applicant monthly mean", value: formatInr(algo.raw_mean_paise) },
                { label: "Cohort monthly prior", value: formatInr(algo.cohort_prior_paise) },
                { label: "Applicant data weight", value: `${(w * 100).toFixed(1)}%` },
                { label: "Estimated monthly income", value: formatInr(algo.posterior_mean_paise) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <DonutChart
                title="Empirical Bayes Weight Split (Applicant Data vs Cohort Prior)"
                centerValue={`${(w * 100).toFixed(0)}%`}
                centerLabel="Applicant w"
                slices={[
                  { label: "Applicant Observed Months", value: w, color: "var(--chart-2)" },
                  { label: "Cohort Prior Shrinkage", value: Math.max(0, 1 - w), color: "var(--chart-5)" },
                ]}
              />

              <HorizontalBarChart
                title="Prior vs Observed vs Posterior Mean"
                items={[
                  {
                    label: "Cohort Prior (mu_cohort)",
                    value: algo.cohort_prior_paise,
                    formatted: formatInr(algo.cohort_prior_paise),
                    color: "var(--chart-5)",
                  },
                  {
                    label: "Observed Raw Mean",
                    value: algo.raw_mean_paise,
                    formatted: formatInr(algo.raw_mean_paise),
                    color: "var(--chart-4)",
                  },
                  {
                    label: "EB Posterior Mean (mu_EB)",
                    value: algo.posterior_mean_paise,
                    formatted: formatInr(algo.posterior_mean_paise),
                    color: "var(--chart-1)",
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
