import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo9Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const floor = snap?.layer2_income.algo_9_non_exchangeable_conformal.lean_month_floor_paise ?? 0;

  return (
    <AlgoPageShell
      algoId={9}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Barber, Candes, Ramdas & Tibshirani, Annals of Statistics 2023"
      title="Non-Exchangeable Adaptive Conformal"
      scoreLabel={`${formatInr(floor)}/mo`}
      scoreTone="good"
      why="Applies exponentially decayed weights (lambda = 0.85) so recent months and seasonal shifts adapt the lean-month floor."
      realLifeDanger="If a business slowed down in the last 60 days, unweighted historical averages would over-lend and cause default."
    >
      {(data) => {
        const algo = data.layer2_income.algo_9_non_exchangeable_conformal;
        const series = data.layer2_income.monthly_series;
        const n = series.length;
        const weightItems = series.map((m, idx) => {
          const w = Number((algo.decay_lambda ** (n - 1 - idx)).toFixed(3));
          return { label: `${m.month} (${formatInr(m.purified_paise)})`, value: w, formatted: `w = ${w}`, color: "#0f2942" };
        });

        return (
          <>
            <StepMathCard
              generalFormula="w_i = lambda^(n - 1 - i)  ;  LeanFloor = min(CQR_low, WeightedQuantile_0.20(Y, w))"
              substitutedFormula={`lambda = ${algo.decay_lambda}  ;  Adaptive_Q20 = ${formatInr(algo.adaptive_q20_paise)}  ;  LeanFloor = ${formatInr(algo.lean_month_floor_paise)}/mo`}
              steps={[
                { label: "Decay Factor (λ)", value: String(algo.decay_lambda) },
                { label: "Adaptive Q20", value: formatInr(algo.adaptive_q20_paise) },
                { label: "Adaptive Q50", value: formatInr(algo.adaptive_q50_paise) },
                { label: "Final Lean Floor", value: formatInr(algo.lean_month_floor_paise) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Final Lean Floor" value={`${formatInr(algo.lean_month_floor_paise)}/mo`} tone="good" />
              <MetricTile label="Adaptive Q20" value={formatInr(algo.adaptive_q20_paise)} />
              <MetricTile label="Adaptive Q50" value={formatInr(algo.adaptive_q50_paise)} />
              <MetricTile label="Decay λ" value={String(algo.decay_lambda)} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <HorizontalBarChart title="Exponential Time-Decay Weights (Recent Months Weighted Higher)" maxOverride={1.0} items={weightItems} />
              <HorizontalBarChart
                title="Adaptive Quantiles vs Final Lean Floor"
                items={[
                  { label: "Final Lean-Month Floor", value: algo.lean_month_floor_paise, formatted: formatInr(algo.lean_month_floor_paise), color: "#10b981" },
                  { label: "Adaptive Q20", value: algo.adaptive_q20_paise, formatted: formatInr(algo.adaptive_q20_paise), color: "#3b82f6" },
                  { label: "Adaptive Q50", value: algo.adaptive_q50_paise, formatted: formatInr(algo.adaptive_q50_paise), color: "#0f2942" },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
