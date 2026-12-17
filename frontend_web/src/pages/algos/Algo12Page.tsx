import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ReferenceDot, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo12Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const pts = snap?.layer3_underwriting.scorecard_points ?? 0;
  const grade = snap?.layer3_underwriting.risk_grade ?? "-";

  return (
    <AlgoPageShell
      algoId={12}
      layerLabel="Layer 3 · Underwriting"
      paper="FinRegLab (2019–2023) + Isotonic Calibration"
      title="FinRegLab Cash-Flow Scorecard & Isotonic PD"
      scoreLabel={`${pts} pts (${grade})`}
      scoreTone={grade === "A" ? "good" : grade === "B" ? "warn" : "bad"}
      why="Combines FOIR_lean, ADB cushion, NACH bounces, DPD, open identity conflicts, and Layer-1 fraud risk into calibrated PD and Max Safe EMI."
      realLifeDanger="Prevents over-leveraging by sizing EMI strictly to 45% of the Conformal Lean-Month Floor minus existing obligations."
    >
      {(data) => {
        const algo = data.layer3_underwriting.algo_12_finreglab_scorecard;
        const l2 = data.layer2_income;
        const l1 = data.layer1_fraud;
        const pdPct = (algo.calibrated_pd * 100).toFixed(2);

        return (
          <>
            <StepMathCard
              generalFormula="FOIR_lean = Obligations / LeanFloor  ;  MaxSafeEMI = max(0, 0.45 * LeanFloor - Obligations)  ;  PD = Isotonic(Score)"
              substitutedFormula={`FOIR = ${formatInr(algo.existing_obligations_paise)} / ${formatInr(l2.lean_month_floor_paise)} = ${(algo.foir_lean * 100).toFixed(1)}%  ;  Score = ${algo.scorecard_points}/100  ;  PD = ${pdPct}%  ;  MaxSafeEMI = ${formatInr(data.layer3_underwriting.max_safe_emi_paise)}/mo`}
              steps={[
                { label: "Scorecard Points", value: `${algo.scorecard_points} / 100` },
                { label: "Calibrated PD", value: `${pdPct}%` },
                { label: "FOIR (vs Lean)", value: `${(algo.foir_lean * 100).toFixed(1)}%` },
                { label: "Max Safe EMI", value: `${formatInr(data.layer3_underwriting.max_safe_emi_paise)}/mo` },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Scorecard / Grade" value={`${algo.scorecard_points} (${data.layer3_underwriting.risk_grade})`} tone={grade === "A" ? "good" : grade === "B" ? "warn" : "bad"} />
              <MetricTile label="Calibrated PD" value={`${pdPct}%`} tone={algo.calibrated_pd < 0.08 ? "good" : "bad"} />
              <MetricTile label="ADB Cushion Ratio" value={`${algo.adb_cushion_ratio}x`} />
              <MetricTile label="Max Safe EMI" value={`${formatInr(data.layer3_underwriting.max_safe_emi_paise)}/mo`} tone="good" />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <HorizontalBarChart
                title="Scorecard Risk & Penalty Drivers"
                maxOverride={50}
                items={[
                  { label: "Income Stability Lift (ISI)", value: l2.isi * 18, formatted: `+${(l2.isi * 18).toFixed(1)} pts`, color: "#10b981" },
                  { label: "ADB Liquidity Cushion", value: Math.min(12, algo.adb_cushion_ratio * 2.5), formatted: `+${Math.min(12, algo.adb_cushion_ratio * 2.5).toFixed(1)} pts`, color: "#3b82f6" },
                  { label: "Layer-1 Fraud Risk Penalty", value: l1.composite_fraud_risk * 45, formatted: `-${(l1.composite_fraud_risk * 45).toFixed(1)} pts`, color: "#e11d48" },
                  { label: "Open Identity Conflicts", value: algo.open_identity_conflicts * 22, formatted: `-${algo.open_identity_conflicts * 22} pts`, color: "#f43f5e" },
                  { label: "DPD & NACH Bounce Penalty", value: Math.min(28, algo.max_dpd * 0.55) + algo.failed_nach_count * 7.5, formatted: `-${(Math.min(28, algo.max_dpd * 0.55) + algo.failed_nach_count * 7.5).toFixed(1)} pts`, color: "#f59e0b" },
                ]}
              />

              <SectionCard title="Isotonic PD Calibration Curve (Score → Default Probability %)">
                <ChartContainer
                  config={{ pd: { label: "Calibrated PD (%)", color: "var(--chart-4)" } } satisfies ChartConfig}
                  className="h-[230px] w-full"
                >
                  <AreaChart
                    data={[
                      { score: 0, pd: 85.0 },
                      { score: 25, pd: 62.0 },
                      { score: 45, pd: 34.0 },
                      { score: 60, pd: 16.0 },
                      { score: 75, pd: 6.5 },
                      { score: 88, pd: 2.2 },
                      { score: 100, pd: 0.8 },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="score" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} unit="%" />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Area type="monotone" dataKey="pd" stroke="var(--chart-4)" fill="var(--chart-4)" fillOpacity={0.25} strokeWidth={2.5} />
                    <ReferenceDot x={algo.scorecard_points} y={Number(pdPct)} r={6} fill="var(--primary)" stroke="var(--foreground)" />
                  </AreaChart>
                </ChartContainer>
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
