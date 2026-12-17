import { ArrowLeft, Award, Scale, ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { KamaMark } from "../components/KamaMark";
import { HorizontalBarChart } from "./algos/AlgoCharts";

const LAYER1_RANKED = [
  { rank: 1, id: 2, name: "Temporal Graph Cycles (<=5 hops, dt<=7d)", paper: "Kim et al., 2024", weightPct: 28, maxImpactPts: "-12.60 pts", role: "Catches A → B → C → A round-tripping" },
  { rank: 2, id: 1, name: "FlowScope Pass-Through & Fan-In/Out", paper: "Li et al., AAAI-20", weightPct: 25, maxImpactPts: "-11.25 pts", role: "Catches 24h mule sweeps (>=85–95%)" },
  { rank: 3, id: 4, name: "MAD Cash-Stuffing & Smurfing Z-Score", paper: "Robust MAD", weightPct: 18, maxImpactPts: "-8.10 pts", role: "Catches CDM spikes & sub-₹50k smurfing" },
  { rank: 4, id: 3, name: "1–2 Hop Neighborhood Risk Aggregation", paper: "Weber et al., Elliptic", weightPct: 15, maxImpactPts: "-6.75 pts", role: "Flags exposure to suspect ring VPAs" },
  { rank: 5, id: 5, name: "Digital Footprint & Telemetry Anomaly", paper: "Berg et al., RFS 2020", weightPct: 14, maxImpactPts: "-6.30 pts", role: "Shared devices, geo-jumps & 00–05h txns" },
];

const SCORECARD_RANKED = [
  { rank: 1, component: "Layer-1 Composite Fraud Risk (Algos 1–5)", points: "Up to -45.0 pts", detail: "composite_fraud_risk × 45; hard REJECT if >= 0.45" },
  { rank: 2, component: "Delinquent Loan DPD Penalty", points: "Up to -28.0 pts", detail: "min(28, max_dpd × 0.55); hard REJECT if >= 30 DPD" },
  { rank: 3, component: "Open Identity / GSTIN-PAN Conflict", points: "-22.0 pts each", detail: "Hard REJECT if any open conflict > 0" },
  { rank: 4, component: "Algo 8: CQR Income Stability (ISI)", points: "Up to +18.0 pts", detail: "isi × 18.0 (1 - CV of purified monthly income)" },
  { rank: 5, component: "FOIR vs Conformal Lean Floor", points: "-8.0 / -18.0 pts", detail: "-8 pts if FOIR > 35%; -18 pts if FOIR > 55%" },
  { rank: 6, component: "ADB Liquidity Cushion Ratio", points: "Up to +12.0 pts", detail: "min(12, adb_cushion_ratio × 2.5)" },
  { rank: 7, component: "Algo 10: Lee Consumption Regularity", points: "Up to +10.0 pts", detail: "regularity_score × 10.0 on essential MCCs" },
  { rank: 8, component: "Overdue Card Statement Penalty", points: "-10.0 pts each", detail: "Each overdue credit card cycle" },
  { rank: 9, component: "Algo 11: Óskarsdóttir Social / SHG", points: "Up to +8.0 pts", detail: "SHG, peer links, UPI Circle & CP diversity" },
  { rank: 10, component: "Failed NACH Auto-Debit Bounces", points: "-7.5 pts each", detail: "Insufficient-funds NACH bounces in lean months" },
  { rank: 11, component: "Full KYC + Active Verified GST", points: "+6.0 + +6.0 pts", detail: "+6 for full KYC, +6 for verified active GSTIN" },
  { rank: 12, component: "Recent Bureau Enquiries (>2)", points: "-3.5 pts each", detail: "Credit-hungry penalty above 2 enquiries" },
];

export function MethodologyPage() {
  const navigate = useNavigate();

  return (
    <main className="min-h-dvh bg-slate-50 pb-16">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[68px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin")}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={14} /> Portfolio Queue
            </button>
            <KamaMark />
          </div>
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            12-Algorithm Weights &amp; Ranking
          </span>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-6 px-5 pt-7 sm:px-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-700">
            Underwriting Governance &amp; Calibration
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950">
            Full 12-Algorithm Weighting, Ranking &amp; Decision Thresholds
          </h1>
          <p className="mt-1.5 text-[13px] text-slate-600">
            Every loan applicant is scored on a 0–100 scale starting from a <strong>52.0 pt base</strong>,
            combining Layer-1 graph fraud penalties, Layer-2 conformal income stability &amp; lean-month
            EMI sizing, and Layer-3 FinRegLab cash-flow factors.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5">
              <div className="font-mono text-[10px] uppercase text-emerald-800">Grade A · APPROVE</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-950">Score &gt;= 82.0</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5">
              <div className="font-mono text-[10px] uppercase text-amber-800">Grade B · CONDITIONAL</div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-950">58.0 – 81.9</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-100 p-3.5">
              <div className="font-mono text-[10px] uppercase text-slate-600">Grade C · MANUAL REVIEW</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-950">Score &lt; 58.0</div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5">
              <div className="font-mono text-[10px] uppercase text-rose-800">Hard REJECT Gates</div>
              <div className="mt-1 text-[12px] font-semibold text-rose-950">
                Fraud &gt;= 0.45 · Conflict &gt; 0 · DPD &gt;= 30
              </div>
            </div>
          </div>
        </div>

        {/* Layer 1 Weights & Chart */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
              <ShieldAlert size={16} className="text-rose-600" />
              Layer 1 Fraud Algorithms — Ranked by Weight (Sum = 100%)
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Rank</th>
                    <th className="py-2">Algorithm</th>
                    <th className="py-2">Weight</th>
                    <th className="py-2 text-right">Max Penalty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {LAYER1_RANKED.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 font-mono font-bold text-slate-700">#{r.rank}</td>
                      <td className="py-2.5">
                        <div className="font-semibold text-slate-900">Algo #{r.id}: {r.name}</div>
                        <div className="text-[11px] text-slate-500">{r.paper} · {r.role}</div>
                      </td>
                      <td className="py-2.5 font-mono font-semibold text-[#0f2942]">{r.weightPct}%</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-rose-700">{r.maxImpactPts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <HorizontalBarChart
            title="Layer 1 Fraud Weight Distribution (%)"
            maxOverride={30}
            items={LAYER1_RANKED.map((r) => ({
              label: `#${r.rank} Algo #${r.id} (${r.name.split("(")[0].trim()})`,
              value: r.weightPct,
              formatted: `${r.weightPct}% (${r.maxImpactPts})`,
              color: r.rank <= 2 ? "#e11d48" : "#0f2942",
            }))}
          />
        </div>

        {/* Full Scorecard Factor Ranking */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
            <Award size={17} className="text-emerald-700" />
            Overall Scorecard Impact Ranking (Base = 52.0 pts, Clamped 0–100)
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Component / Algorithm</th>
                  <th className="px-3 py-2.5">Point Impact</th>
                  <th className="px-3 py-2.5">Rule &amp; Formula</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {SCORECARD_RANKED.map((row) => (
                  <tr key={row.rank}>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-700">#{row.rank}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{row.component}</td>
                    <td className={`px-3 py-2.5 font-mono font-semibold ${row.points.includes("-") ? "text-rose-700" : "text-emerald-700"}`}>
                      {row.points}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{row.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Layer 2 Sizing Note */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
            <Scale size={16} className="text-[#0f2942]" />
            Layer 2 Income &amp; EMI Sizing Algorithms (Algos 6, 7, 8, 9)
          </h2>
          <p className="mt-2 text-[13px] text-slate-600">
            <strong>Algo 6 (Verifiability Tiers)</strong> purifies income (Tier 1 verified = 100%, Tier 2 peer = 65–100%, Tier 3 cash capped at &le;35% of Tier 1).{" "}
            <strong>Algo 7 (Empirical Bayes)</strong> blends thin files (&lt;4 months) with cohort priors using <code>w = n / (n + 3)</code>.{" "}
            <strong>Algo 8 (CQR)</strong> &amp; <strong>Algo 9 (Non-Exchangeable Conformal, &lambda;=0.85)</strong> set the conservative{" "}
            <strong>Lean-Month Floor</strong>, which strictly caps <code>MaxSafeEMI = max(0, 0.45 &times; LeanFloor - Obligations)</code>.
          </p>
        </div>
      </section>
    </main>
  );
}
