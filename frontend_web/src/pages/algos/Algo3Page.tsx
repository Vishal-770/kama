import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, type AssessmentResponse } from "../../services/adminService";
import { DonutChart, MetricTile, SectionCard, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo3Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const score = snap?.layer1_fraud.algo_3_neighborhood_gcn.score ?? 0;

  return (
    <AlgoPageShell
      algoId={3}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Weber et al., Elliptic KDD"
      title="1–2 Hop Neighborhood Risk Aggregation"
      scoreLabel={`Risk ${score}`}
      scoreTone={score >= 0.4 ? "bad" : score > 0 ? "warn" : "good"}
      why="Combines local account features with 1-hop and 2-hop counterparty neighborhood risk so syndicated mule networks cannot hide behind clean-looking nodes."
      realLifeDanger="An applicant transacts with shell VPAs that are themselves flagged in circular-flow rings."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_3_neighborhood_gcn;
        const a1 = data.layer1_fraud.algo_1_flowscope;
        const totalCps = Math.max(a1.inflow_counterparties + a1.outflow_counterparties, algo.suspect_neighbor_vpas.length, 1);
        const cleanCps = Math.max(0, totalCps - algo.suspect_neighbor_vpas.length);

        return (
          <>
            <StepMathCard
              generalFormula="Risk_nbr = min(1, 0.30 * |V_suspect| + 0.50 * neighbor_risk_ratio)"
              substitutedFormula={`Risk_nbr = min(1.0, 0.30 * ${algo.suspect_neighbor_vpas.length} + 0.50 * ${algo.neighbor_risk_ratio}) = ${algo.score}`}
              steps={[
                { label: "Suspect VPAs", value: String(algo.suspect_neighbor_vpas.length) },
                { label: "Neighbor Risk Ratio", value: String(algo.neighbor_risk_ratio) },
                { label: "Clean Neighbors", value: String(cleanCps) },
                { label: "Neighborhood Score", value: String(algo.score) },
              ]}
            />

            <div className="grid grid-cols-3 gap-3">
              <MetricTile label="Neighborhood Risk" value={String(algo.score)} tone={algo.score >= 0.4 ? "bad" : "good"} />
              <MetricTile label="Suspect Neighbor VPAs" value={String(algo.suspect_neighbor_vpas.length)} tone={algo.suspect_neighbor_vpas.length > 0 ? "bad" : "good"} />
              <MetricTile label="Neighbor Risk Ratio" value={`${(algo.neighbor_risk_ratio * 100).toFixed(1)}%`} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <DonutChart
                title="1–2 Hop Counterparty Clean vs Suspect Split"
                centerValue={`${algo.suspect_neighbor_vpas.length}/${totalCps}`}
                centerLabel="Suspect CPs"
                slices={[
                  { label: "Clean Counterparties", value: cleanCps, color: "#10b981" },
                  { label: "Suspect Ring VPAs", value: algo.suspect_neighbor_vpas.length, color: "#f43f5e" },
                ]}
              />

              <SectionCard title="Flagged 1–2 Hop Neighbor VPAs">
                {algo.suspect_neighbor_vpas.length === 0 ? (
                  <p className="text-[13px] text-emerald-700">All 1–2 hop counterparties are clean.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {algo.suspect_neighbor_vpas.map((v) => (
                      <span key={v} className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 font-mono text-[12px] font-semibold text-rose-900">
                        {v}
                      </span>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
