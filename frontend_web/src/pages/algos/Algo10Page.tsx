import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo10Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const reg = snap?.layer2_income.algo_10_consumption_regularity.regularity_score ?? 0;

  return (
    <AlgoPageShell
      algoId={10}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Lee, Yang & Anderson, Management Science"
      title="Household Consumption Regularity"
      scoreLabel={`Score ${reg}`}
      scoreTone={reg >= 0.65 ? "good" : reg >= 0.35 ? "warn" : "bad"}
      why="Measures household resilience via regularity of essential spending (groceries MCC 5411, utilities 4900, pharmacy 5912, fuel 5541)."
      realLifeDanger="Sudden collapse or erratic variance in essential household bills signals cash-flow distress before loan EMI bounces."
    >
      {(data) => {
        const algo = data.layer2_income.algo_10_consumption_regularity;
        const essPct = Number((algo.essential_ratio * 100).toFixed(1));
        const otherPct = Number((100 - essPct).toFixed(1));
        const totalSpend = algo.essential_ratio > 0 ? Math.round(algo.essential_spend_paise / algo.essential_ratio) : algo.essential_spend_paise;
        const otherSpend = Math.max(0, totalSpend - algo.essential_spend_paise);

        return (
          <>
            <StepMathCard
              generalFormula="Regularity = max(0, 1 - std(Essential_monthly) / mean(Essential_monthly))"
              substitutedFormula={`Essential_Spend = ${formatInr(algo.essential_spend_paise)} (${essPct}% of outflows)  ;  Regularity = ${algo.regularity_score}`}
              steps={[
                { label: "Essential Spend", value: formatInr(algo.essential_spend_paise) },
                { label: "Discretionary / Other", value: formatInr(otherSpend) },
                { label: "Essential Share", value: `${essPct}%` },
                { label: "Regularity Score", value: String(algo.regularity_score) },
              ]}
            />

            <div className="grid grid-cols-3 gap-3">
              <MetricTile label="Regularity Score" value={String(algo.regularity_score)} tone={algo.regularity_score >= 0.65 ? "good" : "warn"} />
              <MetricTile label="Essential Spend" value={formatInr(algo.essential_spend_paise)} />
              <MetricTile label="Essential Ratio" value={`${essPct}%`} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <DonutChart
                title="Essential vs Other Outflows (MCC 5411, 4900, 5912, 5541)"
                centerValue={`${essPct}%`}
                centerLabel="Essential"
                slices={[
                  { label: "Essential Household / Fuel / Utilities", value: essPct, color: "#10b981" },
                  { label: "Business / Discretionary / Other", value: otherPct, color: "#64748b" },
                ]}
              />

              <HorizontalBarChart
                title="Spend Volume Breakdown"
                items={[
                  { label: "Essential Consumption", value: algo.essential_spend_paise, formatted: formatInr(algo.essential_spend_paise), color: "#10b981" },
                  { label: "Other Outflows", value: otherSpend, formatted: formatInr(otherSpend), color: "#0f2942" },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
