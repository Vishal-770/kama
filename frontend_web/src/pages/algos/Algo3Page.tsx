import { HorizontalBarChart, MetricTile, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo3Page() {
  return (
    <AlgoPageShell
      algoId={3}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Weber et al., Elliptic KDD"
      title="1–2 Hop Neighborhood Risk Aggregation"
      why="Counts other UPI addresses in the applicant’s detected return paths. The engine divides that count by the number of unique counterparties across inflows and outflows."
      realLifeDanger="A flagged address connects this applicant to a detected return path. The same counterparty can appear on both sides of the ledger, so the calculation uses their union."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_3_neighborhood_gcn;

        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics [--metrics:3]">
              <MetricTile
                label="Neighborhood Risk"
                value={String(algo.score)}
                tone={algo.score >= 0.4 ? "bad" : "good"}
              />
              <MetricTile
                label="Suspect Neighbor VPAs"
                value={String(algo.suspect_neighbor_vpas.length)}
                tone={algo.suspect_neighbor_vpas.length > 0 ? "bad" : "good"}
              />
              <MetricTile
                label="Neighbor Risk Ratio"
                value={`${(algo.neighbor_risk_ratio * 100).toFixed(1)}%`}
              />
            </dl>

            <AlgorithmCalculation
              id={3}
              assessment={data}
              equations={[
                {
                  label: "Neighborhood ratio",
                  math: String.raw`R = \frac{N_{\mathrm{flagged}}}{\max(1,\,|C_{\mathrm{in}}\cup C_{\mathrm{out}}|)}`,
                },
                {
                  label: "Neighborhood risk score",
                  math: String.raw`S = \min(1,\ 0.30N_{\mathrm{flagged}} + 0.50R)`,
                },
                {
                  label: "Applicant neighborhood score expression",
                  math: String.raw`\min(1,\ 0.30\times ${algo.suspect_neighbor_vpas.length} + 0.50\times ${algo.neighbor_risk_ratio})`,
                },
              ]}
              applied={`The score starts with 0.30 × ${algo.suspect_neighbor_vpas.length} flagged addresses, then adds 0.50 × ${algo.neighbor_risk_ratio} for the reported ratio. After the cap, the result is ${algo.score}.`}
              inputs={[
                { label: "Flagged addresses", value: String(algo.suspect_neighbor_vpas.length) },
                { label: "Reported neighborhood ratio", value: String(algo.neighbor_risk_ratio) },
                { label: "Address term", value: (0.3 * algo.suspect_neighbor_vpas.length).toFixed(2) },
                { label: "Ratio term", value: (0.5 * algo.neighbor_risk_ratio).toFixed(3) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <HorizontalBarChart
                title="Neighborhood score components before cap"
                items={[
                  {
                    label: "Flagged addresses × 0.30",
                    value: algo.suspect_neighbor_vpas.length * 0.3,
                    formatted: (algo.suspect_neighbor_vpas.length * 0.3).toFixed(2),
                  },
                  {
                    label: "Reported ratio × 0.50",
                    value: algo.neighbor_risk_ratio * 0.5,
                    formatted: (algo.neighbor_risk_ratio * 0.5).toFixed(3),
                  },
                ]}
              />

              <SectionCard title="Flagged 1–2 Hop Neighbor VPAs">
                {algo.suspect_neighbor_vpas.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No other UPI addresses were flagged in detected return paths.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {algo.suspect_neighbor_vpas.map((v) => (
                      <span key={v} className="break-all font-mono text-sm text-destructive">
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
