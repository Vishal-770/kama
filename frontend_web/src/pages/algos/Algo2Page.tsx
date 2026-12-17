import { ArrowRight } from "lucide-react";
import { formatInr } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo2Page() {
  return (
    <AlgoPageShell
      algoId={2}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Kim et al., arXiv:2403.18731 (2024)"
      title="Temporal transaction cycles"
      why="Follows successful transfers in time order until funds return to one of the applicant’s UPI addresses. The initial transfer must be at least ₹5,000, and each later transfer must retain at least half the smallest amount seen on the path."
      realLifeDanger="A sequence can count as a return path even when it ends at a different address owned by the same applicant. Review the actual path, amount, and elapsed time together."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_2_temporal_cycles;
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics [--metrics:3]">
              <MetricTile
                label="Temporal Cycles Found"
                value={String(algo.cycle_count)}
                tone={algo.cycle_count > 0 ? "bad" : "good"}
              />
              <MetricTile
                label="Cycle Risk Score"
                value={String(algo.score)}
                tone={algo.score >= 0.4 ? "bad" : "good"}
              />
              <MetricTile
                label="Shortest sampled return"
                value={
                  algo.samples.length
                    ? `${Math.min(...algo.samples.map((sample) => sample.delta_hours))} hours`
                    : "—"
                }
              />
            </dl>

            <AlgorithmCalculation
              id={2}
              assessment={data}
              equations={[
                {
                  label: "Timing rule for a return path",
                  math: String.raw`\begin{aligned}t_1 &\leq \cdots \leq t_k\\ t_k-t_1 &\leq 7\ \text{days}\end{aligned}`,
                },
                { label: "Cycle risk score", math: String.raw`S = \min(1,\ 0.18N_{\mathrm{cycles}})` },
                {
                  label: "Applicant cycle score expression",
                  math: String.raw`\min(1,\ 0.18\times ${algo.cycle_count})`,
                },
              ]}
              applied={`Each detected return path adds 0.18 before the cap. The engine found ${algo.cycle_count} paths, giving a cycle risk score of ${algo.score}.`}
              inputs={[
                { label: "Detected return paths", value: String(algo.cycle_count) },
                { label: "Points per path before cap", value: "0.18" },
                { label: "Maximum window", value: "7 days" },
                { label: "Cycle risk score", value: String(algo.score) },
              ]}
            />

            <SectionCard title="Detected return paths">
              {algo.samples.length ? (
                <ol className="divide-y">
                  {algo.samples.map((cycle, index) => (
                    <li key={`${cycle.started_at}-${index}`} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="font-medium">Path {index + 1}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatInr(cycle.amount_paise)} · {cycle.delta_hours} hours
                        </span>
                      </div>
                      <ol
                        className="flex flex-wrap items-center gap-2"
                        aria-label={`Transfers in path ${index + 1}`}
                      >
                        {cycle.path.map((address, hop) => (
                          <li key={`${address}-${hop}`} className="flex max-w-full items-center gap-2">
                            {hop > 0 && (
                              <ArrowRight
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-muted-foreground"
                              />
                            )}
                            <span className="break-all border px-2 py-1 font-mono text-xs">{address}</span>
                          </li>
                        ))}
                      </ol>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No return paths were recorded in this assessment.
                </p>
              )}
            </SectionCard>

            {algo.samples.length > 0 && (
              <HorizontalBarChart
                title="Minimum transfer amount in each path"
                items={algo.samples.map((cycle, index) => ({
                  label: `Path ${index + 1} · ${cycle.delta_hours} hours`,
                  value: cycle.amount_paise,
                  formatted: formatInr(cycle.amount_paise),
                  color: "var(--destructive)",
                }))}
              />
            )}
          </>
        );
      }}
    </AlgoPageShell>
  );
}
