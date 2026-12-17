import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile, SectionCard, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo1Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const a1 = snap?.layer1_fraud.algo_1_flowscope;
  const score = a1?.score ?? 0;

  return (
    <AlgoPageShell
      algoId={1}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Li et al., AAAI-20"
      title="FlowScope Pass-Through & Fan-In/Out"
      scoreLabel={`Risk ${score}`}
      scoreTone={score >= 0.4 ? "bad" : score >= 0.2 ? "warn" : "good"}
      why="Detects mule accounts and layering hubs that receive large inflows and sweep >=85% (or >=95% for POS settlements) out within 24 hours."
      realLifeDanger="A borrower inflates turnover using temporary pass-through mule transfers so their account looks active right before a loan application."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_1_flowscope;
        return (
          <>
            <StepMathCard
              generalFormula="R_24h = Sum(Outflow in [t, t+24h]) / Inflow_t  ;  Score = min(1, 0.12*N_sweeps + 0.25*I(Out/In > 0.96))"
              substitutedFormula={`Score = min(1, 0.12 * ${algo.pass_through_count} + ${algo.overall_outflow_inflow_ratio > 0.96 && algo.pass_through_count >= 2 ? "0.25" : "0.00"}) = ${algo.score}`}
              steps={[
                { label: "24h Sweeps (N)", value: String(algo.pass_through_count) },
                { label: "Overall Out/In Ratio", value: String(algo.overall_outflow_inflow_ratio) },
                { label: "Inflow Sources", value: String(algo.inflow_counterparties) },
                { label: "Outflow Sinks", value: String(algo.outflow_counterparties) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="FlowScope Score" value={String(algo.score)} tone={algo.score >= 0.4 ? "bad" : "good"} />
              <MetricTile label="24h Pass-Throughs" value={String(algo.pass_through_count)} tone={algo.pass_through_count > 0 ? "warn" : "good"} />
              <MetricTile label="Outflow / Inflow" value={`${(algo.overall_outflow_inflow_ratio * 100).toFixed(1)}%`} />
              <MetricTile label="Total CPs" value={String(algo.inflow_counterparties + algo.outflow_counterparties)} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <DonutChart
                title="Counterparty Fan-In vs Fan-Out Mix"
                centerValue={String(algo.inflow_counterparties + algo.outflow_counterparties)}
                centerLabel="Unique CPs"
                slices={[
                  { label: "Inflow Sources", value: algo.inflow_counterparties, color: "#10b981" },
                  { label: "Outflow Sinks", value: algo.outflow_counterparties, color: "#0f2942" },
                ]}
              />

              <HorizontalBarChart
                title="24h Sweep Intensity (Samples)"
                maxOverride={1.1}
                items={
                  algo.samples.length > 0
                    ? algo.samples.map((s) => ({
                        label: `Txn #${s.txn_id} (${s.channel}) · ${formatInr(s.inflow_paise)}`,
                        value: s.ratio,
                        formatted: `${(s.ratio * 100).toFixed(1)}% swept`,
                        color: s.ratio >= 0.9 ? "#e11d48" : "#f59e0b",
                      }))
                    : [{ label: "No >=85% 24h sweeps detected", value: 0, formatted: "0.0%", color: "#10b981" }]
                }
              />
            </div>

            <SectionCard title="Multipartite FlowScope Graph (Sources → Applicant → Destinations)">
              <svg viewBox="0 0 700 180" className="h-44 w-full rounded-lg border border-border bg-muted/30 p-2">
                <circle cx="110" cy="90" r="24" fill="var(--chart-1)" />
                <text x="110" y="94" textAnchor="middle" className="fill-primary-foreground text-[11px] font-semibold">
                  {algo.inflow_counterparties} Sources
                </text>
                <line x1="138" y1="90" x2="315" y2="90" stroke="var(--chart-1)" strokeWidth="3" />
                <circle cx="350" cy="90" r="30" fill={algo.score >= 0.4 ? "var(--destructive)" : "var(--chart-4)"} />
                <text x="350" y="94" textAnchor="middle" className="fill-primary-foreground text-[11px] font-bold">
                  Applicant
                </text>
                <line x1="384" y1="90" x2="562" y2="90" stroke={algo.score >= 0.4 ? "var(--destructive)" : "var(--chart-4)"} strokeWidth="3" strokeDasharray={algo.score >= 0.4 ? "6 4" : undefined} />
                <circle cx="590" cy="90" r="24" fill="var(--chart-5)" />
                <text x="590" y="94" textAnchor="middle" className="fill-primary-foreground text-[11px] font-semibold">
                  {algo.outflow_counterparties} Sinks
                </text>
                <text x="225" y="76" textAnchor="middle" className="fill-foreground font-mono text-[10px]">Inflows</text>
                <text x="475" y="76" textAnchor="middle" className="fill-destructive font-mono text-[10px]">
                  Ratio: {(algo.overall_outflow_inflow_ratio * 100).toFixed(1)}%
                </text>
              </svg>
            </SectionCard>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
