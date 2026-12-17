import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInr } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo1Page() {
  return (
    <AlgoPageShell
      algoId={1}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Li et al., AAAI-20"
      title="FlowScope Pass-Through & Fan-In/Out"
      why="Counts successful inflows of at least ₹5,000 followed by substantial outflows within 24 hours. The sweep threshold is 85%, or 95% for merchant settlements."
      realLifeDanger="Rapid outflows can make turnover look stronger than the cash the applicant keeps. Source and destination counts show where to review the underlying transfers."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_1_flowscope;
        const bonus = algo.overall_outflow_inflow_ratio > 0.96 && algo.pass_through_count >= 2 ? 0.25 : 0;
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="FlowScope Score"
                value={String(algo.score)}
                tone={algo.score >= 0.4 ? "bad" : "good"}
              />
              <MetricTile
                label="24h Pass-Throughs"
                value={String(algo.pass_through_count)}
                tone={algo.pass_through_count > 0 ? "warn" : "good"}
              />
              <MetricTile
                label="Outflow / Inflow"
                value={`${(algo.overall_outflow_inflow_ratio * 100).toFixed(1)}%`}
              />
              <MetricTile
                label="Inflow + outflow counterparties"
                value={String(algo.inflow_counterparties + algo.outflow_counterparties)}
              />
            </dl>

            <AlgorithmCalculation
              id={1}
              assessment={data}
              equations={[
                {
                  label: "Share of an inflow swept in 24 hours",
                  math: String.raw`r_{24} = \frac{\text{24-hour outflows}}{\text{qualifying inflow}}`,
                },
                {
                  label: "Bonus for high overall outflow",
                  math: String.raw`B = 0.25\,\mathbf{1}[r_{\mathrm{overall}}>0.96,\ N\ge 2]`,
                },
                { label: "FlowScope risk score", math: String.raw`S = \min(1,\ 0.12N + B)` },
                {
                  label: "Applicant sweep score expression",
                  math: String.raw`\min(1,\ 0.12\times ${algo.pass_through_count} + ${bonus.toFixed(2)})`,
                },
              ]}
              applied={`The engine found ${algo.pass_through_count} qualifying sweeps and an overall outflow-to-inflow ratio of ${(algo.overall_outflow_inflow_ratio * 100).toFixed(1)}%. The bonus is ${bonus.toFixed(2)}. The calculation is capped at 1 and returned ${algo.score}.`}
              inputs={[
                { label: "Qualifying sweeps (N)", value: String(algo.pass_through_count) },
                {
                  label: "Overall outflow / inflow",
                  value: `${(algo.overall_outflow_inflow_ratio * 100).toFixed(1)}%`,
                },
                { label: "Sweep term (0.12 × N)", value: (0.12 * algo.pass_through_count).toFixed(2) },
                { label: "High-outflow bonus", value: bonus.toFixed(2) },
                { label: "FlowScope score", value: String(algo.score) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <DonutChart
                title="Counterparty Fan-In vs Fan-Out Mix"
                centerValue={String(algo.inflow_counterparties + algo.outflow_counterparties)}
                centerLabel="Direction counts"
                slices={[
                  { label: "Inflow Sources", value: algo.inflow_counterparties, color: "var(--chart-1)" },
                  { label: "Outflow Sinks", value: algo.outflow_counterparties, color: "var(--chart-2)" },
                ]}
              />

              <HorizontalBarChart
                title="24-hour sweep share by sampled inflow"
                items={algo.samples.map((sample) => ({
                  label: `Transaction ${sample.txn_id} · ${sample.channel.replace(/_/g, " ")}`,
                  value: sample.ratio,
                  formatted: `${(sample.ratio * 100).toFixed(1)}%`,
                }))}
              />
            </div>

            <SectionCard title="Sampled inflows and matched outflows">
              {algo.samples.length ? (
                <Table aria-label="Sampled FlowScope transfers" className="admin-stack min-w-[27rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Transaction</TableHead>
                      <TableHead>Channel</TableHead>
                      <TableHead className="text-right">Inflow</TableHead>
                      <TableHead className="text-right">24-hour outflow</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {algo.samples.map((sample) => (
                      <TableRow key={sample.txn_id}>
                        <TableCell data-label="Transaction">{sample.txn_id}</TableCell>
                        <TableCell data-label="Channel" className="capitalize">
                          {sample.channel.toLowerCase().replace(/_/g, " ")}
                        </TableCell>
                        <TableCell data-label="Inflow" className="text-right tabular-nums">
                          {formatInr(sample.inflow_paise)}
                        </TableCell>
                        <TableCell data-label="24-hour outflow" className="text-right tabular-nums">
                          {formatInr(sample.outflow_24h_paise)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This assessment returned no qualifying sweep samples.
                </p>
              )}
            </SectionCard>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
