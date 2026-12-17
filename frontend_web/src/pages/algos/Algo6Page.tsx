import { formatInr } from "../../services/adminService";
import { DonutChart, HorizontalBarChart, MetricTile } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo6Page() {
  return (
    <AlgoPageShell
      algoId={6}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Multi-Rail Evidence Tiering"
      title="Verifiability-Weighted Income Aggregation"
      why="Groups eligible tracked inflows, customer confirmations, and declared cash by strength of evidence. Own-money transfers, flagged transactions, and large cash-machine deposits are excluded from verified inflows."
      realLifeDanger="The engine spreads corroborated income and capped cash evenly over the observed months. The resulting series feeds the income estimates used for underwriting."
    >
      {(data) => {
        const algo = data.layer2_income.algo_6_verifiability_tiers;
        const total = algo.tier1_verified_paise + algo.tier2_corroborated_paise + algo.tier3_capped_paise;
        const extraPerMonth = Math.trunc(
          (algo.tier2_corroborated_paise + algo.tier3_capped_paise) /
            Math.max(1, data.layer2_income.months_observed),
        );
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile label="Tier 1 Verified" value={formatInr(algo.tier1_verified_paise)} tone="good" />
              <MetricTile label="Tier 2 Corroborated" value={formatInr(algo.tier2_corroborated_paise)} />
              <MetricTile
                label="Tier 3 Capped Cash"
                value={formatInr(algo.tier3_capped_paise)}
                tone={algo.tier3_self_declared_raw_paise > algo.tier3_capped_paise ? "warn" : "neutral"}
              />
              <MetricTile label="Source HHI" value={String(algo.hhi)} />
            </dl>

            <AlgorithmCalculation
              id={6}
              assessment={data}
              equations={[
                {
                  label: "Cash amount allowed",
                  math: String.raw`T_{3,\mathrm{allowed}}=\min(T_{3,\mathrm{declared}},\ 0.35T_1)`,
                },
                {
                  label: "Adjustment to each observed month",
                  math: String.raw`Y_i=T_{1,i}+\left\lfloor\frac{T_{2,\mathrm{weighted}}+T_{3,\mathrm{allowed}}}{\max(1,n)}\right\rfloor`,
                },
                {
                  label: "Verified income source concentration",
                  math: String.raw`\mathrm{HHI}=\sum_j s_j^2`,
                },
                {
                  label: "Applicant adjustment in rupees per month",
                  math: String.raw`\frac{${(algo.tier2_corroborated_paise / 100).toFixed(2)} + ${(algo.tier3_capped_paise / 100).toFixed(2)}}{${Math.max(1, data.layer2_income.months_observed)}} \approx ${(extraPerMonth / 100).toFixed(2)}`,
                },
              ]}
              applied={`The engine accepted ${formatInr(algo.tier2_corroborated_paise)} of confirmations and ${formatInr(algo.tier3_capped_paise)} of declared cash. Those amounts add ${formatInr(extraPerMonth)} per observed month. HHI is the sum of squared shares of verified inflows by channel.`}
              inputs={[
                { label: "Verified inflows (Tier 1)", value: formatInr(algo.tier1_verified_paise) },
                { label: "Weighted confirmations (Tier 2)", value: formatInr(algo.tier2_corroborated_paise) },
                {
                  label: "Declared cash before cap (Tier 3)",
                  value: formatInr(algo.tier3_self_declared_raw_paise),
                },
                { label: "Declared cash accepted", value: formatInr(algo.tier3_capped_paise) },
                { label: "Observed months", value: String(data.layer2_income.months_observed) },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <DonutChart
                title="Income Evidence Tier Share"
                centerValue={formatInr(total)}
                centerLabel="Total 6m"
                slices={[
                  {
                    label: "Tier 1 (Bank/POS/Gig)",
                    value: algo.tier1_verified_paise,
                    color: "var(--chart-1)",
                  },
                  {
                    label: "Tier 2 (Peer Confirmed)",
                    value: algo.tier2_corroborated_paise,
                    color: "var(--chart-4)",
                  },
                  { label: "Tier 3 (Capped Cash)", value: algo.tier3_capped_paise, color: "var(--chart-3)" },
                ]}
              />

              <HorizontalBarChart
                title="Tier Comparison & Cash Cap"
                items={[
                  {
                    label: "Tier 1 Verified Credits",
                    value: algo.tier1_verified_paise,
                    formatted: formatInr(algo.tier1_verified_paise),
                    color: "var(--chart-1)",
                  },
                  {
                    label: "Tier 2 Peer Confirmations",
                    value: algo.tier2_corroborated_paise,
                    formatted: formatInr(algo.tier2_corroborated_paise),
                    color: "var(--chart-4)",
                  },
                  {
                    label: "Tier 3 Raw Self-Declared",
                    value: algo.tier3_self_declared_raw_paise,
                    formatted: formatInr(algo.tier3_self_declared_raw_paise),
                    color: "var(--chart-5)",
                  },
                  {
                    label: "Tier 3 Capped (<=35% Tier 1)",
                    value: algo.tier3_capped_paise,
                    formatted: formatInr(algo.tier3_capped_paise),
                    color: "var(--chart-3)",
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
