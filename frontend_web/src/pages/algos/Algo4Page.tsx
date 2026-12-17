import { HorizontalBarChart, MetricTile } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo4Page() {
  return (
    <AlgoPageShell
      algoId={4}
      layerLabel="Layer 1 · Graph Fraud"
      paper="Robust Median Absolute Deviation (MAD)"
      title="MAD Cash-Stuffing & Sub-50k Smurfing"
      why="Counts cash-machine deposits of at least ₹10,000 and round or near-₹50,000 cash deposits. It compares the largest cash deposit with typical successful inflows using the median absolute deviation (MAD)."
      realLifeDanger="The deposit counts measure repeated patterns. The MAD score separately measures how far the largest cash deposit is from the applicant’s typical inflow."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_4_mad_cash_stuffing;
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="Cash-Stuffing Score"
                value={String(algo.score)}
                tone={algo.score >= 0.4 ? "bad" : "good"}
              />
              <MetricTile
                label="MAD Z-Score"
                value={String(algo.mad_z_score)}
                tone={algo.mad_z_score > 3.5 ? "bad" : "good"}
              />
              <MetricTile
                label="CDM Spikes"
                value={String(algo.cdm_spike_count)}
                tone={algo.cdm_spike_count > 0 ? "warn" : "good"}
              />
              <MetricTile label="Round Cash Deposits" value={String(algo.round_cash_count)} />
            </dl>

            <AlgorithmCalculation
              id={4}
              assessment={data}
              equations={[
                {
                  label: "Median absolute deviation",
                  math: String.raw`\mathrm{MAD}=\operatorname{median}\bigl(|x_i-\operatorname{median}(x)|\bigr)`,
                },
                {
                  label: "Largest cash deposit versus typical inflow (use 1 paise if MAD is zero)",
                  math: String.raw`Z=0.6745\,\frac{x_{\mathrm{cash,max}}-\operatorname{median}(x)}{\mathrm{MAD}}`,
                },
                {
                  label: "Cash-deposit risk score",
                  math: String.raw`\begin{aligned}R &= 0.10N_{\mathrm{CDM}}+0.06N_{\mathrm{round}}\\B &= 0.25\mathbf{1}[Z>3.5]\\S &= \min(1,\ R+B)\end{aligned}`,
                },
                {
                  label: "Applicant cash risk score expression",
                  math: String.raw`\min(1,\ 0.10\times ${algo.cdm_spike_count}+0.06\times ${algo.round_cash_count}+${algo.mad_z_score > 3.5 ? 0.25 : 0})`,
                },
              ]}
              applied={`The engine counted ${algo.cdm_spike_count} large cash-machine deposits and ${algo.round_cash_count} round or near-threshold deposits. The MAD signal is ${algo.mad_z_score > 3.5 ? "above 3.5 and adds 0.25" : "at or below 3.5 and adds zero"}. The final score is ${algo.score}.`}
              inputs={[
                { label: "Large cash-machine deposits", value: String(algo.cdm_spike_count) },
                { label: "Round or near-threshold deposits", value: String(algo.round_cash_count) },
                { label: "Reported MAD Z-score", value: String(algo.mad_z_score) },
                { label: "Risk score", value: String(algo.score) },
              ]}
            />

            <HorizontalBarChart
              title="Cash-Stuffing Signal Breakdown"
              maxOverride={1.0}
              items={[
                {
                  label: "CDM Spike Contribution (0.10 * count)",
                  value: Math.min(1, algo.cdm_spike_count * 0.1),
                  formatted: `${algo.cdm_spike_count} spikes`,
                  color: "var(--destructive)",
                },
                {
                  label: "Round / Sub-50k Smurfing (0.06 * count)",
                  value: Math.min(1, algo.round_cash_count * 0.06),
                  formatted: `${algo.round_cash_count} deposits`,
                  color: "var(--chart-3)",
                },
                {
                  label: "MAD Z-Score Anomaly (>3.5)",
                  value: algo.mad_z_score > 3.5 ? 0.25 : 0.0,
                  formatted: `Z = ${algo.mad_z_score}`,
                  color: "var(--chart-4)",
                },
              ]}
            />
          </>
        );
      }}
    </AlgoPageShell>
  );
}
