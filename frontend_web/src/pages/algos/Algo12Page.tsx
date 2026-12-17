import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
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

              <SectionCard title="Isotonic PD Calibration Curve (Score → Default Probability)">
                <svg viewBox="0 0 420 200" className="h-48 w-full rounded-lg bg-slate-950 p-2">
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.5"
                    points="30,25 120,62 195,112 250,145 305,165 355,176 395,180"
                  />
                  {/* Current applicant marker */}
                  <circle
                    cx={30 + (algo.scorecard_points / 100) * 365}
                    cy={182 - algo.calibrated_pd * 185}
                    r="6"
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text x="30" y="194" className="fill-slate-400 font-mono text-[9px]">Score 0 (PD 85%)</text>
                  <text x="315" y="194" className="fill-slate-400 font-mono text-[9px]">Score 100 (PD 0.8%)</text>
                  <text
                    x={Math.min(310, Math.max(45, 30 + (algo.scorecard_points / 100) * 365))}
                    y={Math.max(25, 168 - algo.calibrated_pd * 185)}
                    className="fill-emerald-300 font-mono text-[10px] font-bold"
                  >
                    You: {algo.scorecard_points}pts → {pdPct}%
                  </text>
                </svg>
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
