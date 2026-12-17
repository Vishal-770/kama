import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo6Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const t1 = snap?.layer2_income.algo_6_verifiability_tiers.tier1_verified_paise ?? 0;

  return (
    <AlgoPageShell
      algoId={6}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Multi-Rail Evidence Tiering"
      title="Verifiability-Weighted Income Aggregation"
      scoreLabel={formatInr(t1)}
      scoreTone="good"
      why="Separates bank/POS/platform-verified credits (Tier 1) from peer confirmations (Tier 2) and caps unverified cash (Tier 3) at 35% of Tier 1."
      realLifeDanger="Self-declared cash income cannot be trusted blindly; capping Tier 3 prevents fabricated cash claims from inflating loan eligibility."
    >
      {(data) => {
        const algo = data.layer2_income.algo_6_verifiability_tiers;
        const total = algo.tier1_verified_paise + algo.tier2_corroborated_paise + algo.tier3_capped_paise;
        return (
          <>
            <StepMathCard
              generalFormula="Y_purified = Tier1 + Tier2_weighted + min(Tier3_raw, 0.35 * Tier1)  ;  HHI = Sum(share_channel^2)"
              substitutedFormula={`Y_purified = ${formatInr(algo.tier1_verified_paise)} + ${formatInr(algo.tier2_corroborated_paise)} + ${formatInr(algo.tier3_capped_paise)} = ${formatInr(total)}  ;  HHI = ${algo.hhi}`}
              steps={[
                { label: "Tier 1 Verified", value: formatInr(algo.tier1_verified_paise) },
                { label: "Tier 2 Peer", value: formatInr(algo.tier2_corroborated_paise) },
                { label: "Tier 3 Capped", value: formatInr(algo.tier3_capped_paise) },
                { label: "Channel HHI", value: String(algo.hhi) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Tier 1 Verified" value={formatInr(algo.tier1_verified_paise)} tone="good" />
              <MetricTile label="Tier 2 Corroborated" value={formatInr(algo.tier2_corroborated_paise)} />
              <MetricTile label="Tier 3 Capped Cash" value={formatInr(algo.tier3_capped_paise)} tone={algo.tier3_self_declared_raw_paise > algo.tier3_capped_paise ? "warn" : "neutral"} />
              <MetricTile label="Source HHI" value={String(algo.hhi)} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <DonutChart
                title="Income Evidence Tier Share"
                centerValue={formatInr(total)}
                centerLabel="Total 6m"
                slices={[
                  { label: "Tier 1 (Bank/POS/Gig)", value: algo.tier1_verified_paise, color: "#10b981" },
                  { label: "Tier 2 (Peer Confirmed)", value: algo.tier2_corroborated_paise, color: "#3b82f6" },
                  { label: "Tier 3 (Capped Cash)", value: algo.tier3_capped_paise, color: "#f59e0b" },
                ]}
              />

              <HorizontalBarChart
                title="Tier Comparison & Cash Cap"
                items={[
                  { label: "Tier 1 Verified Credits", value: algo.tier1_verified_paise, formatted: formatInr(algo.tier1_verified_paise), color: "#10b981" },
                  { label: "Tier 2 Peer Confirmations", value: algo.tier2_corroborated_paise, formatted: formatInr(algo.tier2_corroborated_paise), color: "#3b82f6" },
                  { label: "Tier 3 Raw Self-Declared", value: algo.tier3_self_declared_raw_paise, formatted: formatInr(algo.tier3_self_declared_raw_paise), color: "#94a3b8" },
                  { label: "Tier 3 Capped (<=35% Tier 1)", value: algo.tier3_capped_paise, formatted: formatInr(algo.tier3_capped_paise), color: "#f59e0b" },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
