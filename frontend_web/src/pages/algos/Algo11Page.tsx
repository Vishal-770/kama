import { HorizontalBarChart, MetricTile } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo11Page() {
  return (
    <AlgoPageShell
      algoId={11}
      layerLabel="Layer 3 · Underwriting"
      paper="Oskarsdottir et al., Applied Soft Computing 2019"
      title="Social & SHG Network Centrality"
      why="Scores active self-help group memberships, accepted peer links, active UPI Circle delegations, and unique counterparties. The peer-link and counterparty terms have separate caps."
      realLifeDanger="The combined score contributes up to eight points to underwriting. A high count in a capped category stops increasing its contribution once it reaches the cap."
    >
      {(data) => {
        const algo = data.layer3_underwriting.algo_11_social_network;
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="Network Centrality"
                value={String(algo.network_score)}
                tone={algo.network_score >= 0.4 ? "good" : "neutral"}
              />
              <MetricTile label="SHG Memberships" value={String(algo.active_shg_memberships)} />
              <MetricTile label="Peer Links" value={String(algo.accepted_person_links)} />
              <MetricTile label="Counterparties" value={String(algo.unique_counterparties)} />
            </dl>

            <AlgorithmCalculation
              id={11}
              assessment={data}
              equations={[
                {
                  label: "Peer and counterparty contributions",
                  math: String.raw`\begin{aligned}P &= \min(0.30,\ 0.15N_{\mathrm{peers}})\\C &= \min(0.25,\ N_{\mathrm{counterparties}}/20)\end{aligned}`,
                },
                {
                  label: "Network score",
                  math: String.raw`\begin{aligned}R &= 0.35N_{\mathrm{SHG}}+0.20N_{\mathrm{Circle}}\\S &= \min(1,\ R+P+C)\end{aligned}`,
                },
                {
                  label: "Applicant network score expression",
                  math: String.raw`\begin{aligned}R &= 0.35\times ${algo.active_shg_memberships}+0.20\times ${algo.active_circle_delegations}\\S &= \min(1,\ R+${Math.min(0.3, 0.15 * algo.accepted_person_links).toFixed(2)}+${Math.min(0.25, algo.unique_counterparties / 20).toFixed(2)})\end{aligned}`,
                },
              ]}
              applied={`The four signals are weighted as shown, then the combined score is capped at 1. The reported network score is ${algo.network_score}.`}
              inputs={[
                { label: "Active self-help groups", value: String(algo.active_shg_memberships) },
                { label: "Accepted peer links", value: String(algo.accepted_person_links) },
                { label: "Active UPI Circle delegates", value: String(algo.active_circle_delegations) },
                { label: "Unique counterparties", value: String(algo.unique_counterparties) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <HorizontalBarChart
                title="Social Collateral Contributions"
                items={[
                  {
                    label: "SHG Membership (0.35 * count)",
                    value: algo.active_shg_memberships * 0.35,
                    formatted: `+${(algo.active_shg_memberships * 0.35).toFixed(2)}`,
                    color: "var(--chart-1)",
                  },
                  {
                    label: "Accepted Peer Links",
                    value: Math.min(0.3, algo.accepted_person_links * 0.15),
                    formatted: `+${Math.min(0.3, algo.accepted_person_links * 0.15).toFixed(2)}`,
                    color: "var(--chart-4)",
                  },
                  {
                    label: "UPI Circle Delegations",
                    value: algo.active_circle_delegations * 0.2,
                    formatted: `+${(algo.active_circle_delegations * 0.2).toFixed(2)}`,
                    color: "var(--chart-4)",
                  },
                  {
                    label: "Counterparty Diversity",
                    value: Math.min(0.25, algo.unique_counterparties / 20),
                    formatted: `+${Math.min(0.25, algo.unique_counterparties / 20).toFixed(2)}`,
                    color: "var(--chart-2)",
                  },
                ]}
              />

              <HorizontalBarChart
                title="Reported network activity"
                items={[
                  {
                    label: "Active self-help groups",
                    value: algo.active_shg_memberships,
                    formatted: String(algo.active_shg_memberships),
                  },
                  {
                    label: "Accepted peer links",
                    value: algo.accepted_person_links,
                    formatted: String(algo.accepted_person_links),
                  },
                  {
                    label: "Active UPI Circle delegations",
                    value: algo.active_circle_delegations,
                    formatted: String(algo.active_circle_delegations),
                  },
                  {
                    label: "Unique counterparties",
                    value: algo.unique_counterparties,
                    formatted: String(algo.unique_counterparties),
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
