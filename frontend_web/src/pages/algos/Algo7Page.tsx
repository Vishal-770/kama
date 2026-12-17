import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo7Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const post = snap?.layer2_income.algo_7_empirical_bayes.posterior_mean_paise ?? 0;

  return (
    <AlgoPageShell
      algoId={7}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Yu & Moyeed, JRSS-A"
      title="Empirical Bayes Hierarchical Shrinkage"
      scoreLabel={`${formatInr(post)}/mo`}
      scoreTone="good"
      why="Borrows strength from occupation/income-pattern cohort priors when an applicant has a thin file (few observed months)."
      realLifeDanger="A gig worker with only 1 lucky festival month shouldn't be underwritten as if that single spike is permanent."
    >
      {(data) => {
        const algo = data.layer2_income.algo_7_empirical_bayes;
        const w = algo.eb_weight;
        return (
          <>
            <StepMathCard
              generalFormula="mu_EB = w * mean(Y) + (1 - w) * mu_cohort ,  where w = n_months / (n_months + 3)"
              substitutedFormula={`mu_EB = ${w} * ${formatInr(algo.raw_mean_paise)} + ${(1 - w).toFixed(3)} * ${formatInr(algo.cohort_prior_paise)} = ${formatInr(algo.posterior_mean_paise)}/mo`}
              steps={[
                { label: "Cohort Group", value: algo.cohort },
                { label: "Cohort Prior", value: formatInr(algo.cohort_prior_paise) },
                { label: "Observed Raw Mean", value: formatInr(algo.raw_mean_paise) },
                { label: "Shrinkage Weight (w)", value: String(w) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="EB Posterior Mean" value={`${formatInr(algo.posterior_mean_paise)}/mo`} tone="good" />
              <MetricTile label="Observed Raw Mean" value={`${formatInr(algo.raw_mean_paise)}/mo`} />
              <MetricTile label="Cohort Prior" value={`${formatInr(algo.cohort_prior_paise)}/mo`} />
              <MetricTile label="Data Weight (w)" value={`${(w * 100).toFixed(1)}%`} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <DonutChart
                title="Empirical Bayes Weight Split (Applicant Data vs Cohort Prior)"
                centerValue={`${(w * 100).toFixed(0)}%`}
                centerLabel="Applicant w"
                slices={[
                  { label: "Applicant Observed Months", value: w, color: "#0f2942" },
                  { label: "Cohort Prior Shrinkage", value: Math.max(0, 1 - w), color: "#94a3b8" },
                ]}
              />

              <HorizontalBarChart
                title="Prior vs Observed vs Posterior Mean"
                items={[
                  { label: "Cohort Prior (mu_cohort)", value: algo.cohort_prior_paise, formatted: formatInr(algo.cohort_prior_paise), color: "#94a3b8" },
                  { label: "Observed Raw Mean", value: algo.raw_mean_paise, formatted: formatInr(algo.raw_mean_paise), color: "#3b82f6" },
                  { label: "EB Posterior Mean (mu_EB)", value: algo.posterior_mean_paise, formatted: formatInr(algo.posterior_mean_paise), color: "#10b981" },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
