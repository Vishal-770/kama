import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo2Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const a2 = snap?.layer1_fraud.algo_2_temporal_cycles;
  const cycles = a2?.cycle_count ?? 0;

  return (
    <AlgoPageShell
      algoId={2}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Kim et al., arXiv:2403.18731 (2024)"
      title="Temporal Graph Cycles (<=5 hops, Δt <= 7 days)"
      scoreLabel={`${cycles} Cycles`}
      scoreTone={cycles > 0 ? "bad" : "good"}
      why="Catches chronological A -> B -> C -> A round-tripping motifs even when static transaction graphs look like normal business."
      realLifeDanger="An applicant rotates ₹50,000 through 2 mule accounts in 3 hours to fake ₹5,00,000 of monthly business turnover."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_2_temporal_cycles;
        return (
          <>
            <StepMathCard
              generalFormula="Valid Cycle iff t_1 <= t_2 <= ... <= t_k  AND  (t_k - t_1) <= 7 days  ;  Score = min(1, 0.18 * N_cycles)"
              substitutedFormula={`Score = min(1.0, 0.18 * ${algo.cycle_count}) = ${algo.score}`}
              steps={[
                { label: "Detected Cycles", value: String(algo.cycle_count) },
                { label: "Max Hop Bound", value: "<= 5 hops" },
                { label: "Max Time Window", value: "<= 168 hrs (7d)" },
                { label: "Cycle Risk Score", value: String(algo.score) },
              ]}
            />

            <div className="grid grid-cols-3 gap-3">
              <MetricTile label="Temporal Cycles Found" value={String(algo.cycle_count)} tone={algo.cycle_count > 0 ? "bad" : "good"} />
              <MetricTile label="Cycle Risk Score" value={String(algo.score)} tone={algo.score >= 0.4 ? "bad" : "good"} />
              <MetricTile label="Fastest Round-Trip" value={algo.samples[0] ? `${algo.samples[0].delta_hours} hrs` : "N/A"} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <SectionCard title="Detected Round-Trip Cycle Graph">
                {algo.samples.length === 0 ? (
                  <div className="rounded-lg border border-primary/40 bg-accent/50 p-6 text-center text-sm text-accent-foreground">
                    No chronological A → B → C → A round-tripping cycles detected.
                  </div>
                ) : (
                  <svg viewBox="0 0 420 230" className="h-56 w-full rounded-lg border border-border bg-muted/30">
                    <circle cx="210" cy="45" r="22" fill="var(--destructive)" />
                    <text x="210" y="49" textAnchor="middle" className="fill-destructive-foreground font-mono text-[10px] font-bold">Applicant</text>
                    <circle cx="95" cy="180" r="22" fill="var(--chart-5)" />
                    <text x="95" y="184" textAnchor="middle" className="fill-primary-foreground font-mono text-[10px] font-bold">Node A</text>
                    <circle cx="325" cy="180" r="22" fill="var(--chart-3)" />
                    <text x="325" y="184" textAnchor="middle" className="fill-primary-foreground font-mono text-[10px] font-bold">Node B</text>
                    <line x1="190" y1="62" x2="112" y2="160" stroke="var(--destructive)" strokeWidth="2.5" strokeDasharray="5 3" />
                    <line x1="120" y1="180" x2="300" y2="180" stroke="var(--destructive)" strokeWidth="2.5" strokeDasharray="5 3" />
                    <line x1="308" y1="160" x2="228" y2="62" stroke="var(--destructive)" strokeWidth="2.5" strokeDasharray="5 3" />
                    <text x="210" y="205" textAnchor="middle" className="fill-destructive font-mono text-[10px]">
                      {algo.samples[0].path.join(" → ")} ({algo.samples[0].delta_hours}h)
                    </text>
                  </svg>
                )}
              </SectionCard>

              <HorizontalBarChart
                title="Cycle Amounts & Completion Speed"
                items={
                  algo.samples.length > 0
                    ? algo.samples.map((c, idx) => ({
                        label: `Cycle #${idx + 1} (${c.delta_hours}h)`,
                        value: c.amount_paise,
                        formatted: formatInr(c.amount_paise),
                        color: "#e11d48",
                      }))
                    : [{ label: "No cycles", value: 0, formatted: "₹0", color: "#10b981" }]
                }
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
