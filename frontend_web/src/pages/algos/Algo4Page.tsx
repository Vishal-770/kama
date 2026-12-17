import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo4Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const score = snap?.layer1_fraud.algo_4_mad_cash_stuffing.score ?? 0;

  return (
    <AlgoPageShell
      algoId={4}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Robust Median Absolute Deviation (MAD)"
      title="MAD Cash-Stuffing & Sub-50k Smurfing"
      scoreLabel={`Risk ${score}`}
      scoreTone={score >= 0.4 ? "bad" : score > 0 ? "warn" : "good"}
      why="Uses Median Absolute Deviation (robust to extreme spikes) to catch sudden CDM cash deposits and round-amount smurfing below ₹50,000 PAN thresholds."
      realLifeDanger="Pre-loan cash stuffing: depositing borrowed cash via ATM/CDM for 2 weeks to artificially inflate bank balance before applying for credit."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_4_mad_cash_stuffing;
        return (
          <>
            <StepMathCard
              generalFormula="Z_MAD = 0.6745 * (x_max - median(X)) / MAD(X)  ;  Score = min(1, 0.10*CDM + 0.06*Round + 0.25*I(Z_MAD > 3.5))"
              substitutedFormula={`Z_MAD = ${algo.mad_z_score}  ;  Score = min(1.0, 0.10*${algo.cdm_spike_count} + 0.06*${algo.round_cash_count} + ${algo.mad_z_score > 3.5 ? "0.25" : "0.00"}) = ${algo.score}`}
              steps={[
                { label: "MAD Z-Score", value: String(algo.mad_z_score) },
                { label: "CDM Spikes (>=₹10k)", value: String(algo.cdm_spike_count) },
                { label: "Round / Sub-50k", value: String(algo.round_cash_count) },
                { label: "Stuffing Score", value: String(algo.score) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Cash-Stuffing Score" value={String(algo.score)} tone={algo.score >= 0.4 ? "bad" : "good"} />
              <MetricTile label="MAD Z-Score" value={String(algo.mad_z_score)} tone={algo.mad_z_score > 3.5 ? "bad" : "good"} />
              <MetricTile label="CDM Spikes" value={String(algo.cdm_spike_count)} tone={algo.cdm_spike_count > 0 ? "warn" : "good"} />
              <MetricTile label="Round Cash Deposits" value={String(algo.round_cash_count)} />
            </div>

            <HorizontalBarChart
              title="Cash-Stuffing Signal Breakdown"
              maxOverride={1.0}
              items={[
                { label: "CDM Spike Contribution (0.10 * count)", value: Math.min(1, algo.cdm_spike_count * 0.1), formatted: `${algo.cdm_spike_count} spikes`, color: "#e11d48" },
                { label: "Round / Sub-50k Smurfing (0.06 * count)", value: Math.min(1, algo.round_cash_count * 0.06), formatted: `${algo.round_cash_count} deposits`, color: "#f59e0b" },
                { label: "MAD Z-Score Anomaly (>3.5)", value: algo.mad_z_score > 3.5 ? 0.25 : 0.0, formatted: `Z = ${algo.mad_z_score}`, color: "#8b5cf6" },
              ]}
            />
          </>
        );
      }}
    </AlgoPageShell>
  );
}
