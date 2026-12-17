import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Cpu, ShieldAlert, Sigma } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { KamaMark } from "../components/KamaMark";
import {
  adminService,
  formatInr,
  type AssessmentResponse,
} from "../services/adminService";

interface AlgoMeta {
  id: number;
  layer: string;
  shortTitle: string;
  paper: string;
  why: string;
  realLifeDanger: string;
  formula: string;
}

const ALGO_META: AlgoMeta[] = [
  {
    id: 1,
    layer: "Layer 1 · Graph Fraud",
    shortTitle: "FlowScope Pass-Through",
    paper: "Li et al., AAAI-20",
    why: "Detects mule accounts and layering hubs that receive large inflows and sweep >=85–95% of funds out within 24 hours.",
    realLifeDanger: "A borrower inflates turnover using temporary pass-through mule transfers so their account looks active right before a loan application.",
    formula: "R_24h = Sum(Outflow in [t, t+24h]) / Inflow_t  ;  Flag if R_24h >= 0.85",
  },
  {
    id: 2,
    layer: "Layer 1 · Graph Fraud",
    shortTitle: "Temporal Graph Cycles",
    paper: "Kim et al., arXiv:2403.18731 (2024)",
    why: "Catches chronological A -> B -> C -> A round-tripping within <=5 hops and <=7 days, even when static graphs look normal.",
    realLifeDanger: "An applicant rotates the same ₹50,000 through 2 helper accounts in 3 hours to fake ₹5,00,000 of monthly business revenue.",
    formula: "Cycle(A -> ... -> A) valid iff t_1 <= t_2 <= ... <= t_k  AND  (t_k - t_1) <= 7d",
  },
  {
    id: 3,
    layer: "Layer 1 · Graph Fraud",
    shortTitle: "1–2 Hop Neighborhood GCN",
    paper: "Weber et al., Elliptic KDD",
    why: "Aggregates fraud exposure from 1-hop and 2-hop counterparties rather than judging an account in isolation.",
    realLifeDanger: "A seemingly clean account transacting heavily with known shell/ring VPAs is part of an organized fraud syndicate.",
    formula: "Risk_nbr = min(1, 0.30 * |V_suspect| + 0.50 * (|V_suspect| / |V_total|))",
  },
  {
    id: 4,
    layer: "Layer 1 · Graph Fraud",
    shortTitle: "MAD Cash-Stuffing & Smurfing",
    paper: "Robust Median Absolute Deviation",
    why: "Uses Median Absolute Deviation (resistant to outliers) to catch sudden round-number CDM cash spikes just below ₹50k PAN limits.",
    realLifeDanger: "Pre-loan cash stuffing: depositing borrowed cash via ATM/CDM for 2 weeks to artificially boost bank balance before underwriting.",
    formula: "Z_MAD = 0.6745 * (x_max - median(X)) / MAD(X)",
  },
  {
    id: 5,
    layer: "Layer 1 · Graph Fraud",
    shortTitle: "Digital Footprint Anomaly",
    paper: "Berg, Burg, Gombovic & Puri, RFS 2020",
    why: "Captures behavioral risk from shared devices, untrusted emulators, impossible geo-jumps, and late-night (00:00–05:00) activity.",
    realLifeDanger: "One fraud ring operator controlling multiple KYC identities from the same phone/emulator across Mumbai & Delhi.",
    formula: "Score_DF = 0.35*I(shared_dev > 1) + 0.25*untrusted + 0.08*geo_jumps + 0.20*I(night > 15%)",
  },
  {
    id: 6,
    layer: "Layer 2 · Income & Volatility",
    shortTitle: "Verifiability-Weighted Income",
    paper: "Multi-Rail Evidence Tiering",
    why: "Separates bank/POS/platform-verified credits (Tier 1) from peer confirmations (Tier 2) and caps unverified cash (Tier 3).",
    realLifeDanger: "Self-declared cash income cannot be trusted blindly; capping Tier 3 at 35% of Tier 1 prevents fabricated cash claims.",
    formula: "Y_purified = Tier1 + (1.0 or 0.65)*Tier2 + min(Tier3_raw, 0.35 * Tier1) ; HHI = Sum(s_i^2)",
  },
  {
    id: 7,
    layer: "Layer 2 · Income & Volatility",
    shortTitle: "Empirical Bayes Shrinkage",
    paper: "Yu & Moyeed, JRSS-A",
    why: "Borrows strength from occupation/income-pattern cohort priors when an applicant has a thin file (few observed months).",
    realLifeDanger: "A gig worker with only 1 lucky festival month shouldn't be underwritten as if that single spike is permanent.",
    formula: "mu_EB = w * mean(Y) + (1 - w) * mu_cohort ,  where w = n_months / (n_months + k)",
  },
  {
    id: 8,
    layer: "Layer 2 · Income & Volatility",
    shortTitle: "Conformalized Quantile Regression",
    paper: "Romano, Patterson & Candes, NeurIPS 2019",
    why: "Produces finite-sample, distribution-free income intervals [Q20 - q, Q80 + q] that widen automatically for volatile earners.",
    realLifeDanger: "Average income hides lean months; CQR guarantees the true income range with calibrated uncertainty.",
    formula: "C(x) = [ Q_0.20(x) - q , Q_0.80(x) + q ] ,  ISI = max(0, 1 - std(Y)/mean(Y))",
  },
  {
    id: 9,
    layer: "Layer 2 · Income & Volatility",
    shortTitle: "Non-Exchangeable Conformal",
    paper: "Barber, Candes, Ramdas & Tibshirani, Annals of Statistics 2023",
    why: "Applies exponentially decayed weights (lambda = 0.85) so recent months and seasonal shifts adapt the lean-month floor.",
    realLifeDanger: "If a business slowed down in the last 60 days, unweighted historical averages would over-lend and cause default.",
    formula: "w_i = lambda^(n - 1 - i)  (lambda = 0.85) -> Adaptive Q_0.20 & LeanFloor",
  },
  {
    id: 10,
    layer: "Layer 2 · Income & Volatility",
    shortTitle: "Consumption Regularity",
    paper: "Lee, Yang & Anderson, Management Science",
    why: "Measures household resilience via regularity of essential spending (groceries 5411, utilities 4900, pharmacy 5912, fuel 5541).",
    realLifeDanger: "Sudden collapse or erratic variance in essential household bills signals cash-flow distress before loan EMI bounces.",
    formula: "Regularity = max(0, 1 - std(Essential_m) / mean(Essential_m))",
  },
  {
    id: 11,
    layer: "Layer 3 · Underwriting",
    shortTitle: "Social & SHG Network Centrality",
    paper: "Oskarsdottir et al., Applied Soft Computing 2019",
    why: "Quantifies social collateral from active SHG memberships, accepted peer links, UPI Circle delegations, and counterparty diversity.",
    realLifeDanger: "Thin-file rural/gig borrowers often lack bureau history; verified SHG peer networks strongly predict repayment discipline.",
    formula: "NetScore = min(1, 0.35*SHG + 0.15*Links + 0.20*Circle + min(0.25, CPs/20))",
  },
  {
    id: 12,
    layer: "Layer 3 · Underwriting",
    shortTitle: "FinRegLab Scorecard & Isotonic PD",
    paper: "FinRegLab (2019–2023) + Isotonic Calibration",
    why: "Combines FOIR_lean, ADB cushion, NACH bounces, DPD, open conflicts, and Layer-1 fraud risk into calibrated PD and Max Safe EMI.",
    realLifeDanger: "Prevents over-leveraging by sizing EMI strictly to 45% of the Conformal Lean-Month Floor minus existing obligations.",
    formula: "FOIR_lean = Obligations / LeanFloor ; MaxSafeEMI = max(0, 0.45*LeanFloor - Obligations)",
  },
];

export function AlgoDetailPage() {
  const { personId, algoId } = useParams<{ personId: string; algoId: string }>();
  const navigate = useNavigate();
  const numId = Math.max(1, Math.min(12, Number(algoId?.replace("algo-", "") || 1)));
  const meta = ALGO_META[numId - 1];

  const [data, setData] = useState<AssessmentResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!personId) return;
    setLoading(true);
    adminService
      .getAssessment(personId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [personId]);

  if (loading || !data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 text-slate-600">
        Loading Algorithm #{numId} Telemetry...
      </main>
    );
  }

  const { layer1_fraud: l1, layer2_income: l2, layer3_underwriting: l3 } = data;

  return (
    <main className="min-h-dvh bg-slate-50 pb-16">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[68px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/admin/customers/${personId}`)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={14} /> Customer Overview
            </button>
            <KamaMark />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={numId <= 1}
              onClick={() => navigate(`/admin/customers/${personId}/algos/${numId - 1}`)}
              className="rounded border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              ← Prev
            </button>
            <button
              type="button"
              disabled={numId >= 12}
              onClick={() => navigate(`/admin/customers/${personId}/algos/${numId + 1}`)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pt-7 sm:px-8">
        {/* Quick 1-12 Pill Switcher */}
        <div className="mb-6 flex flex-wrap gap-1.5">
          {ALGO_META.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => navigate(`/admin/customers/${personId}/algos/${a.id}`)}
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                a.id === numId
                  ? "bg-[#0f2942] text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              #{a.id} {a.shortTitle}
            </button>
          ))}
        </div>

        {/* Title Header */}
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-emerald-700">
              {meta.layer} · {meta.paper}
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Applicant: {data.person.full_name} (@{data.person.user_id})
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950">
            Algorithm #{meta.id}: {meta.shortTitle}
          </h1>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-[13px]">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Cpu size={15} className="text-[#0f2942]" /> Why We Need It
              </div>
              <p className="mt-1.5 leading-relaxed text-slate-600">{meta.why}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-[13px]">
              <div className="flex items-center gap-1.5 font-semibold text-amber-950">
                <ShieldAlert size={15} className="text-amber-700" /> Real-Life Danger Prevented
              </div>
              <p className="mt-1.5 leading-relaxed text-amber-900">{meta.realLifeDanger}</p>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-slate-800 bg-[#0b1120] p-4 text-slate-100">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-400">
              <Sigma size={13} /> Mathematical Formulation
            </div>
            <pre className="mt-1.5 overflow-x-auto font-mono text-[13px] text-white">
              {meta.formula}
            </pre>
          </div>
        </div>

        {/* Algorithm-Specific Live Values & Graphs */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          {numId === 1 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Live FlowScope Telemetry (Score: {l1.algo_1_flowscope.score})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="24h Pass-Through Sweeps" value={String(l1.algo_1_flowscope.pass_through_count)} />
                <MetricBox label="Outflow / Inflow Ratio" value={String(l1.algo_1_flowscope.overall_outflow_inflow_ratio)} />
                <MetricBox label="Inflow Counterparties" value={String(l1.algo_1_flowscope.inflow_counterparties)} />
                <MetricBox label="Outflow Counterparties" value={String(l1.algo_1_flowscope.outflow_counterparties)} />
              </div>
              {l1.algo_1_flowscope.samples.length > 0 && (
                <div className="mt-5 space-y-2">
                  <div className="text-[12px] font-semibold text-slate-700">Flagged 24h Sweep Windows</div>
                  {l1.algo_1_flowscope.samples.map((s) => (
                    <div key={s.txn_id} className="flex flex-wrap items-center justify-between rounded border border-rose-200 bg-rose-50 px-3 py-2 text-[12px]">
                      <span>Txn #{s.txn_id} ({s.channel})</span>
                      <span>In: <strong>{formatInr(s.inflow_paise)}</strong> → Out 24h: <strong>{formatInr(s.outflow_24h_paise)}</strong> ({(s.ratio * 100).toFixed(1)}%)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {numId === 2 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Temporal Graph Cycles (Score: {l1.algo_2_temporal_cycles.score} · {l1.algo_2_temporal_cycles.cycle_count} Cycles)
              </h2>
              {l1.algo_2_temporal_cycles.samples.length === 0 ? (
                <p className="mt-3 text-[13px] text-emerald-700">Zero A → B → C → A round-tripping cycles detected.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {l1.algo_2_temporal_cycles.samples.map((c, i) => (
                    <div key={i} className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-[12px]">
                      <div className="font-mono font-semibold text-rose-900">{c.path.join(" → ")}</div>
                      <div className="mt-1 text-rose-800">Amount: {formatInr(c.amount_paise)} · Completed in {c.delta_hours} hours</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {numId === 3 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                1–2 Hop Neighborhood Aggregation (Score: {l1.algo_3_neighborhood_gcn.score})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <MetricBox label="Neighbor Risk Ratio" value={String(l1.algo_3_neighborhood_gcn.neighbor_risk_ratio)} />
                <MetricBox label="Suspect Neighbor VPAs" value={l1.algo_3_neighborhood_gcn.suspect_neighbor_vpas.join(", ") || "None"} />
              </div>
            </div>
          )}

          {numId === 4 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                MAD Cash-Stuffing &amp; Smurfing (Score: {l1.algo_4_mad_cash_stuffing.score})
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <MetricBox label="CDM Spikes (>=₹10k)" value={String(l1.algo_4_mad_cash_stuffing.cdm_spike_count)} />
                <MetricBox label="Round / Sub-50k Cash" value={String(l1.algo_4_mad_cash_stuffing.round_cash_count)} />
                <MetricBox label="MAD Z-Score" value={String(l1.algo_4_mad_cash_stuffing.mad_z_score)} />
              </div>
            </div>
          )}

          {numId === 5 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Digital Footprint Telemetry (Score: {l1.algo_5_berg_digital_footprint.score})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Shared Device Users" value={String(l1.algo_5_berg_digital_footprint.shared_device_persons)} />
                <MetricBox label="Untrusted Devices" value={String(l1.algo_5_berg_digital_footprint.untrusted_devices)} />
                <MetricBox label="Geo-Jump Count" value={String(l1.algo_5_berg_digital_footprint.geo_jump_count)} />
                <MetricBox label="Late-Night Ratio" value={`${(l1.algo_5_berg_digital_footprint.late_night_ratio * 100).toFixed(1)}%`} />
              </div>
            </div>
          )}

          {numId === 6 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Verifiability-Weighted Waterfall (HHI: {l2.algo_6_verifiability_tiers.hhi})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Tier 1 Verified" value={formatInr(l2.algo_6_verifiability_tiers.tier1_verified_paise)} />
                <MetricBox label="Tier 2 Corroborated" value={formatInr(l2.algo_6_verifiability_tiers.tier2_corroborated_paise)} />
                <MetricBox label="Tier 3 Raw Cash" value={formatInr(l2.algo_6_verifiability_tiers.tier3_self_declared_raw_paise)} />
                <MetricBox label="Tier 3 Capped (<=35%)" value={formatInr(l2.algo_6_verifiability_tiers.tier3_capped_paise)} />
              </div>
            </div>
          )}

          {numId === 7 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Empirical Bayes Shrinkage ({l2.algo_7_empirical_bayes.cohort})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Cohort Prior" value={formatInr(l2.algo_7_empirical_bayes.cohort_prior_paise)} />
                <MetricBox label="Observed Raw Mean" value={formatInr(l2.algo_7_empirical_bayes.raw_mean_paise)} />
                <MetricBox label="Shrinkage Weight (w)" value={String(l2.algo_7_empirical_bayes.eb_weight)} />
                <MetricBox label="EB Posterior Mean" value={formatInr(l2.algo_7_empirical_bayes.posterior_mean_paise)} />
              </div>
            </div>
          )}

          {numId === 8 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Conformalized Quantile Regression (ISI: {l2.algo_8_cqr.isi})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Q20 (20th Pct)" value={formatInr(l2.algo_8_cqr.q20_paise)} />
                <MetricBox label="Q50 (Median)" value={formatInr(l2.algo_8_cqr.q50_paise)} />
                <MetricBox label="Q80 (80th Pct)" value={formatInr(l2.algo_8_cqr.q80_paise)} />
                <MetricBox label="Conformal Band" value={`${formatInr(l2.algo_8_cqr.conformal_band_paise[0])} – ${formatInr(l2.algo_8_cqr.conformal_band_paise[1])}`} />
              </div>
              <MonthlyBarChart series={l2.monthly_series} floorPaise={l2.lean_month_floor_paise} />
            </div>
          )}

          {numId === 9 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Non-Exchangeable Adaptive Conformal (λ = {l2.algo_9_non_exchangeable_conformal.decay_lambda})
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <MetricBox label="Adaptive Q20" value={formatInr(l2.algo_9_non_exchangeable_conformal.adaptive_q20_paise)} />
                <MetricBox label="Adaptive Q50" value={formatInr(l2.algo_9_non_exchangeable_conformal.adaptive_q50_paise)} />
                <MetricBox label="Final Lean-Month Floor" value={formatInr(l2.algo_9_non_exchangeable_conformal.lean_month_floor_paise)} />
              </div>
              <MonthlyBarChart series={l2.monthly_series} floorPaise={l2.lean_month_floor_paise} />
            </div>
          )}

          {numId === 10 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Household Consumption Regularity (Score: {l2.algo_10_consumption_regularity.regularity_score})
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <MetricBox label="Essential Spend (MCC 5411/4900/5912/5541)" value={formatInr(l2.algo_10_consumption_regularity.essential_spend_paise)} />
                <MetricBox label="Essential Share" value={`${(l2.algo_10_consumption_regularity.essential_ratio * 100).toFixed(1)}%`} />
                <MetricBox label="Regularity Score" value={String(l2.algo_10_consumption_regularity.regularity_score)} />
              </div>
            </div>
          )}

          {numId === 11 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                Social &amp; SHG Network Centrality (Score: {l3.algo_11_social_network.network_score})
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Active SHG Groups" value={String(l3.algo_11_social_network.active_shg_memberships)} />
                <MetricBox label="Accepted Peer Links" value={String(l3.algo_11_social_network.accepted_person_links)} />
                <MetricBox label="UPI Circle Delegations" value={String(l3.algo_11_social_network.active_circle_delegations)} />
                <MetricBox label="Unique Counterparties" value={String(l3.algo_11_social_network.unique_counterparties)} />
              </div>
            </div>
          )}

          {numId === 12 && (
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                FinRegLab Cash-Flow Scorecard &amp; Isotonic Calibrated PD
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricBox label="Scorecard Points" value={`${l3.scorecard_points} / 100 (${l3.risk_grade})`} />
                <MetricBox label="Calibrated PD" value={`${(l3.calibrated_pd * 100).toFixed(2)}%`} />
                <MetricBox label="FOIR (vs Lean Floor)" value={`${(l3.algo_12_finreglab_scorecard.foir_lean * 100).toFixed(1)}%`} />
                <MetricBox label="Max Safe EMI" value={`${formatInr(l3.max_safe_emi_paise)}/mo`} />
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-[14px] font-semibold text-slate-950">{value}</div>
    </div>
  );
}

function MonthlyBarChart({
  series,
  floorPaise,
}: {
  series: { month: string; purified_paise: number }[];
  floorPaise: number;
}) {
  const maxVal = Math.max(...series.map((s) => s.purified_paise), floorPaise, 1);
  return (
    <div className="mt-6 rounded-lg border border-slate-200 p-4">
      <div className="mb-3 flex items-center justify-between text-[12px]">
        <span className="font-semibold text-slate-800">Monthly Purified Income vs Lean-Month Floor</span>
        <span className="font-mono text-emerald-700">Floor: {formatInr(floorPaise)}</span>
      </div>
      <div className="space-y-2">
        {series.map((s) => (
          <div key={s.month} className="flex items-center gap-3 text-[12px]">
            <span className="w-16 font-mono text-slate-500">{s.month}</span>
            <div className="relative h-5 flex-1 overflow-hidden rounded bg-slate-100">
              <div
                className="h-full rounded bg-[#0f2942]"
                style={{ width: `${Math.round((s.purified_paise / maxVal) * 100)}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-emerald-500"
                style={{ left: `${Math.round((floorPaise / maxVal) * 100)}%` }}
                title={`Lean Floor: ${formatInr(floorPaise)}`}
              />
            </div>
            <span className="w-24 text-right font-mono font-medium text-slate-900">
              {formatInr(s.purified_paise)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
