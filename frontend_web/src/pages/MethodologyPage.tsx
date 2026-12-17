import { Check, SlidersHorizontal, Search } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminMetrics } from "../components/AdminMetrics";
import { fraudPenaltyCap, fraudWeights } from "./algos/algorithmWeights";
import { HorizontalBarChart } from "./algos/AlgoCharts";

const LAYER1_RANKED = [
  {
    rank: 1,
    id: 2,
    name: "Temporal transaction cycles (within 7 days)",
    paper: "Kim et al., 2024",
    role: "Catches A → B → C → A round-tripping",
  },
  {
    rank: 2,
    id: 1,
    name: "FlowScope Pass-Through & Fan-In/Out",
    paper: "Li et al., AAAI-20",
    role: "Catches 24h mule sweeps (>=85–95%)",
  },
  {
    rank: 3,
    id: 4,
    name: "MAD Cash-Stuffing & Smurfing Z-Score",
    paper: "Robust MAD",
    role: "Catches CDM spikes & sub-₹50k smurfing",
  },
  {
    rank: 4,
    id: 3,
    name: "1–2 Hop Neighborhood Risk Aggregation",
    paper: "Weber et al., Elliptic",
    role: "Flags exposure to suspect ring VPAs",
  },
  {
    rank: 5,
    id: 5,
    name: "Digital Footprint & Telemetry Anomaly",
    paper: "Berg et al., RFS 2020",
    role: "Shared devices, geo-jumps & 00–05h txns",
  },
].map((row) => {
  const weightPct = fraudWeights[row.id as keyof typeof fraudWeights];
  return { ...row, weightPct, maxImpactPts: `−${((weightPct * fraudPenaltyCap) / 100).toFixed(2)} pts` };
});

const SCORECARD_RANKED = [
  {
    rank: 1,
    component: "Layer-1 Composite Fraud Risk (Algos 1–5)",
    points: "Up to -45.0 pts",
    detail: "composite_fraud_risk × 45; hard REJECT if >= 0.45",
    neg: true,
  },
  {
    rank: 2,
    component: "Delinquent Loan DPD Penalty",
    points: "Up to -28.0 pts",
    detail: "min(28, max_dpd × 0.55); hard REJECT if >= 30 DPD",
    neg: true,
  },
  {
    rank: 3,
    component: "Open Identity / GSTIN-PAN Conflict",
    points: "-22.0 pts each",
    detail: "Hard REJECT if any open conflict > 0",
    neg: true,
  },
  {
    rank: 4,
    component: "Algo 8: CQR Income Stability (ISI)",
    points: "Up to +18.0 pts",
    detail: "isi × 18.0 (1 - CV of purified monthly income)",
    neg: false,
  },
  {
    rank: 5,
    component: "FOIR vs Conformal Lean Floor",
    points: "-8.0 / -18.0 pts",
    detail: "-8 pts if FOIR > 35%; -18 pts if FOIR > 55%",
    neg: true,
  },
  {
    rank: 6,
    component: "ADB Liquidity Cushion Ratio",
    points: "Up to +12.0 pts",
    detail: "min(12, adb_cushion_ratio × 2.5)",
    neg: false,
  },
  {
    rank: 7,
    component: "Algo 10: Lee Consumption Regularity",
    points: "Up to +10.0 pts",
    detail: "regularity_score × 10.0 on essential MCCs",
    neg: false,
  },
  {
    rank: 8,
    component: "Overdue Card Statement Penalty",
    points: "-10.0 pts each",
    detail: "Each overdue credit card cycle",
    neg: true,
  },
  {
    rank: 9,
    component: "Algo 11: Óskarsdóttir Social / SHG",
    points: "Up to +8.0 pts",
    detail: "SHG, peer links, UPI Circle & CP diversity",
    neg: false,
  },
  {
    rank: 10,
    component: "Failed NACH Auto-Debit Bounces",
    points: "-7.5 pts each",
    detail: "Insufficient-funds NACH bounces in lean months",
    neg: true,
  },
  {
    rank: 11,
    component: "Full KYC + Active Verified GST",
    points: "+6.0 + +6.0 pts",
    detail: "+6 for full KYC, +6 for verified active GSTIN",
    neg: false,
  },
  {
    rank: 12,
    component: "Recent Bureau Enquiries (>2)",
    points: "-3.5 pts each",
    detail: "Credit-hungry penalty above 2 enquiries",
    neg: true,
  },
];

export function MethodologyPage() {
  return (
    <div className="space-y-8">
      <header className="admin-hero admin-inverse">
        <h1 className="admin-title">Underwriting methodology</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Each applicant starts with 52 points on a 0–100 scorecard. Twelve algorithms assess fraud risk,
          income stability, and repayment capacity to inform the lending decision.
        </p>
      </header>

      <section aria-labelledby="thresholds-heading">
        <h2 id="thresholds-heading" className="sr-only">
          Decision thresholds
        </h2>
        <AdminMetrics
          items={[
            { icon: Check, label: "Grade A · Approve", value: "82 and above" },
            { icon: SlidersHorizontal, label: "Grade B · Conditional", value: "58–81.9" },
            { icon: Search, label: "Grade C · Manual review", value: "Below 58" },
          ]}
        />
        <p className="mt-3 border-l-2 border-destructive pl-3 text-sm text-muted-foreground">
          <strong className="font-semibold text-destructive">Automatic rejection</strong>
          {" applies at fraud risk ≥ 0.45, any open identity conflict, or 30 or more days past due."}
        </p>
      </section>

      <section aria-labelledby="fraud-heading" className="border-t pt-4">
        <h2 id="fraud-heading" className="admin-section-title">
          Fraud algorithm weights
        </h2>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          Layer 1 weights total 100%. The combined fraud score can deduct up to 45 points.
        </p>
        <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-9">
          <Table aria-label="Fraud algorithm weights" className="admin-stack min-w-[29rem] border-y">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12">Rank</TableHead>
                <TableHead>Algorithm</TableHead>
                <TableHead className="text-right">Weight</TableHead>
                <TableHead className="text-right">Max penalty</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {LAYER1_RANKED.map((row) => (
                <TableRow key={row.id}>
                  <TableCell data-label="Rank" className="py-3 text-muted-foreground tabular-nums">
                    {row.rank}
                  </TableCell>
                  <TableCell data-label="Algorithm" className="py-3 whitespace-normal">
                    <div className="font-medium">{row.name}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      Algorithm {row.id} · {row.paper} · {row.role}
                    </div>
                  </TableCell>
                  <TableCell data-label="Weight" className="py-3 text-right tabular-nums">
                    {row.weightPct}%
                  </TableCell>
                  <TableCell
                    data-label="Max penalty"
                    className="py-3 text-right text-destructive tabular-nums"
                  >
                    {row.maxImpactPts}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <HorizontalBarChart
            title="Weight distribution"
            maxOverride={100}
            items={LAYER1_RANKED.map((row) => ({
              label: `Algorithm ${row.id}`,
              value: row.weightPct,
              formatted: `${row.weightPct}%`,
            }))}
          />
        </div>
      </section>

      <section aria-labelledby="scorecard-heading" className="border-t pt-4">
        <h2 id="scorecard-heading" className="admin-section-title">
          Scorecard impact
        </h2>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          Factors ranked by their potential effect on the 52-point base score.
        </p>
        <Table aria-label="Scorecard impact" className="admin-stack min-w-[38rem] border-y">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-12">Rank</TableHead>
              <TableHead>Factor</TableHead>
              <TableHead className="text-right">Point impact</TableHead>
              <TableHead>Rule</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SCORECARD_RANKED.map((row) => (
              <TableRow key={row.rank}>
                <TableCell data-label="Rank" className="py-3 text-muted-foreground tabular-nums">
                  {row.rank}
                </TableCell>
                <TableCell data-label="Factor" className="py-3 font-medium whitespace-normal">
                  {row.component}
                </TableCell>
                <TableCell
                  data-label="Point impact"
                  className={`py-3 text-right tabular-nums ${row.neg ? "text-destructive" : ""}`}
                >
                  {row.points}
                </TableCell>
                <TableCell data-label="Rule" className="py-3 whitespace-normal text-muted-foreground">
                  {row.detail}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section aria-labelledby="income-heading" className="border-t pt-4">
        <h2 id="income-heading" className="admin-section-title">
          Income verification and loan sizing
        </h2>
        <dl className="mt-3 grid gap-x-8 gap-y-4 text-sm md:grid-cols-3">
          <div>
            <dt className="font-medium">Verifiability tiers · Algorithm 6</dt>
            <dd className="mt-1 leading-relaxed text-muted-foreground">
              Counts verified income in full and peer-confirmed income at 65–100%. Caps unverified cash income
              at 35% of verified income.
            </dd>
          </div>
          <div>
            <dt className="font-medium">Empirical Bayes · Algorithm 7</dt>
            <dd className="mt-1 leading-relaxed text-muted-foreground">
              Blends the observed monthly mean with a cohort estimate using the weight{" "}
              <code>w = n / (n + 3)</code>.
            </dd>
          </div>
          <div>
            <dt className="font-medium">Conformal estimates · Algorithms 8–9</dt>
            <dd className="mt-1 leading-relaxed text-muted-foreground">
              Estimate a lean-month income floor using a decay factor of 0.85. The maximum safe EMI is 45% of
              that floor minus existing obligations, with a minimum of zero.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
