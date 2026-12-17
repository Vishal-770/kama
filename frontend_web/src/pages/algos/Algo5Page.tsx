import { DonutChart, HorizontalBarChart, MetricTile } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo5Page() {
  return (
    <AlgoPageShell
      algoId={5}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Berg, Burg, Gombovic & Puri, RFS 2020"
      title="Digital Footprint & Telemetry Anomaly"
      why="Checks shared-device users, untrusted devices, large geographic changes between transactions, and the share of activity from midnight to 05:00."
      realLifeDanger="Each signal has a separate weight. Shared access or unusual activity warrants review alongside other evidence."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_5_berg_digital_footprint;
        const nightPct = Number((algo.late_night_ratio * 100).toFixed(1));
        const dayPct = Number((100 - nightPct).toFixed(1));
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="Footprint Risk"
                value={String(algo.score)}
                tone={algo.score >= 0.4 ? "bad" : "good"}
              />
              <MetricTile
                label="Shared Device Users"
                value={String(algo.shared_device_persons)}
                tone={algo.shared_device_persons > 1 ? "bad" : "good"}
              />
              <MetricTile
                label="Geo-Jumps"
                value={String(algo.geo_jump_count)}
                tone={algo.geo_jump_count > 2 ? "warn" : "good"}
              />
              <MetricTile
                label="Late-Night Txns"
                value={`${nightPct}%`}
                tone={nightPct > 15 ? "warn" : "good"}
              />
            </dl>

            <AlgorithmCalculation
              id={5}
              assessment={data}
              equations={[
                {
                  label: "Shared-device and late-night terms",
                  math: String.raw`\begin{aligned}B_{\mathrm{shared}} &= 0.35\mathbf{1}[N_{\mathrm{users}}>1]\\B_{\mathrm{night}} &= 0.20\mathbf{1}[r_{\mathrm{night}}>0.15]\end{aligned}`,
                },
                {
                  label: "Digital footprint risk score",
                  math: String.raw`\begin{aligned}G &= \min(0.30,\ 0.08N_{\mathrm{jumps}})\\R &= B_{\mathrm{shared}}+0.25N_{\mathrm{untrusted}}\\S &= \min(1,\ R+G+B_{\mathrm{night}})\end{aligned}`,
                },
                {
                  label: "Applicant footprint score expression",
                  math: String.raw`\begin{aligned}G &= \min(0.30,\ 0.08\times ${algo.geo_jump_count})\\R &= ${algo.shared_device_persons > 1 ? 0.35 : 0}+0.25\times ${algo.untrusted_devices}\\S &= \min(1,\ R+G+${algo.late_night_ratio > 0.15 ? 0.2 : 0})\end{aligned}`,
                },
              ]}
              applied={`The inputs below produce a reported footprint risk of ${algo.score}. The geographic term is capped at 0.30 and the combined score is capped at 1.`}
              inputs={[
                { label: "Shared-device users", value: String(algo.shared_device_persons) },
                { label: "Untrusted devices", value: String(algo.untrusted_devices) },
                { label: "Geographic jumps", value: String(algo.geo_jump_count) },
                { label: "Late-night share", value: `${nightPct}%` },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <DonutChart
                title="Daytime vs Late-Night (00:00–05:00) Activity"
                centerValue={`${nightPct}%`}
                centerLabel="Late Night"
                slices={[
                  { label: "Daytime / Business Hours", value: dayPct, color: "var(--chart-2)" },
                  { label: "Late Night (00:00–05:00)", value: nightPct, color: "var(--destructive)" },
                ]}
              />

              <HorizontalBarChart
                title="Digital Footprint Risk Components"
                maxOverride={0.4}
                items={[
                  {
                    label: "Shared Device Penalty",
                    value: algo.shared_device_persons > 1 ? 0.35 : 0,
                    formatted: algo.shared_device_persons > 1 ? "+0.35" : "0.00",
                    color: "var(--destructive)",
                  },
                  {
                    label: "Untrusted Device Penalty",
                    value: algo.untrusted_devices * 0.25,
                    formatted: `+${(algo.untrusted_devices * 0.25).toFixed(2)}`,
                    color: "var(--chart-3)",
                  },
                  {
                    label: "Geo-Jump Velocity",
                    value: Math.min(0.3, algo.geo_jump_count * 0.08),
                    formatted: `+${Math.min(0.3, algo.geo_jump_count * 0.08).toFixed(2)}`,
                    color: "var(--chart-4)",
                  },
                  {
                    label: "Late-Night Spike (>15%)",
                    value: algo.late_night_ratio > 0.15 ? 0.2 : 0,
                    formatted: algo.late_night_ratio > 0.15 ? "+0.20" : "0.00",
                    color: "var(--chart-2)",
                  },
                ]}
              />
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
