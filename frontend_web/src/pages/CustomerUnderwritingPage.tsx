import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Cpu,
  Landmark,
  Network,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { KamaMark } from "../components/KamaMark";
import { ObsidianGraphView } from "../components/ObsidianGraphView";
import {
  adminService,
  formatInr,
  type AssessmentResponse,
  type LoanDecisionResponse,
} from "../services/adminService";

const DECISION_BADGE: Record<string, string> = {
  APPROVE: "border-emerald-300 bg-emerald-50 text-emerald-900",
  CONDITIONAL_APPROVE: "border-amber-300 bg-amber-50 text-amber-900",
  MANUAL_REVIEW: "border-slate-300 bg-slate-100 text-slate-900",
  REJECT: "border-rose-300 bg-rose-50 text-rose-900",
};

export function CustomerUnderwritingPage() {
  const { personId } = useParams<{ personId: string }>();
  const [searchParams] = useSearchParams();
  const appId = searchParams.get("appId");
  const reqAmount = searchParams.get("reqAmount");
  const reqTenure = searchParams.get("reqTenure");
  const reqType = searchParams.get("reqType");
  const navigate = useNavigate();

  const [data, setData] = useState<AssessmentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeLayer, setActiveLayer] = useState<"layer1" | "layer2" | "layer3">("layer3");

  // Loan Sanction Form State
  const [loanType, setLoanType] = useState("working_capital");
  const [principalInr, setPrincipalInr] = useState("250000");
  const [tenureMonths, setTenureMonths] = useState("12");
  const [rateBps, setRateBps] = useState("1250");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [decisionResult, setDecisionResult] = useState<LoanDecisionResponse | null>(null);

  async function load() {
    if (!personId) return;
    setLoading(true);
    setError("");
    try {
      const res = await adminService.getAssessment(personId);
      setData(res);
      if (reqAmount && Number(reqAmount) > 0) {
        if (reqType) setLoanType(reqType);
        setPrincipalInr(String(Math.round(Number(reqAmount) / 100)));
        if (reqTenure) setTenureMonths(reqTenure);
      } else {
        const topOffer = res.layer3_underwriting.recommended_loans[0];
        if (topOffer) {
          setLoanType(topOffer.loan_type);
          setPrincipalInr(String(Math.round(topOffer.recommended_principal_paise / 100)));
          setTenureMonths(String(topOffer.tenure_months));
          setRateBps(String(topOffer.rate_bps));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run 12-algorithm assessment.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [personId]);

  async function handleDecision(action: "APPROVE" | "HOLD" | "REJECT", e?: FormEvent) {
    e?.preventDefault();
    if (!personId) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await adminService.submitLoanDecision(personId, {
        decision: action,
        loan_type: loanType,
        principal_paise: Math.max(0, Math.round(Number(principalInr || 0) * 100)),
        tenure_months: Math.max(1, Number(tenureMonths || 12)),
        rate_bps: Math.max(100, Number(rateBps || 1250)),
        notes,
        application_id: appId || undefined,
      });
      setDecisionResult(res);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Decision submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 text-slate-600">
        Running 12-Algorithm Underwriting Pipeline...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="min-h-dvh bg-slate-50 p-8">
        <button
          type="button"
          onClick={() => navigate("/dashboard")}
          className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-700"
        >
          <ArrowLeft size={16} /> Back to Queue
        </button>
        <p className="mt-6 text-rose-700">{error || "Customer not found."}</p>
      </main>
    );
  }

  const { person, businesses, identity_conflicts, layer1_fraud: l1, layer2_income: l2, layer3_underwriting: l3 } = data;
  const maxMonthInc = Math.max(...l2.monthly_series.map((m) => m.purified_paise), 1);

  return (
    <main className="min-h-dvh bg-slate-50 pb-16">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[68px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={14} /> Queue
            </button>
            <KamaMark />
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            {data.transaction_count} Ledger Txns Analyzed · 12 Algorithms
          </span>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pt-7 sm:px-8">
        {error && (
          <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
            {error}
          </div>
        )}
        {decisionResult && (
          <div className="mb-5 flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-700" />
              <span>
                <strong>{decisionResult.message}</strong>
                {decisionResult.emi_paise ? ` · Monthly EMI: ${formatInr(decisionResult.emi_paise)}` : ""}
              </span>
            </div>
          </div>
        )}

        {appId && reqAmount && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-amber-800">
                Pending Mobile App Loan Request · {appId}
              </div>
              <div className="mt-0.5 text-[14px] font-semibold">
                Applicant requested {formatInr(Number(reqAmount))} ({(reqType || "loan").replace(/_/g, " ")}, {reqTenure || "12"} months)
              </div>
            </div>
            <span className="rounded bg-amber-200/70 px-2.5 py-1 text-[11px] font-semibold text-amber-950">
              Set custom amount &amp; Sanction or Reject on the right →
            </span>
          </div>
        )}

        {/* Identity Conflict Banner */}
        {identity_conflicts.length > 0 && (
          <div className="mb-5 flex items-start gap-3 rounded-lg border border-rose-300 bg-rose-50 p-4 text-rose-900">
            <ShieldAlert size={20} className="mt-0.5 shrink-0 text-rose-700" />
            <div>
              <h3 className="text-[13px] font-semibold">
                Open Identity / Registry Conflict Detected ({identity_conflicts.length})
              </h3>
              <p className="mt-0.5 text-[12px] text-rose-800">
                {identity_conflicts.map((c) => `${c.conflict_type} (${c.status})`).join(" · ")}
              </p>
            </div>
          </div>
        )}

        {/* Customer Header + Final Decision Card */}
        <div className="mb-6 grid gap-5 lg:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                  Applicant Profile · @{person.user_id || person.id}
                </p>
                <h1 className="mt-1 text-2xl font-semibold text-slate-950">{person.full_name}</h1>
                <p className="mt-1 text-[13px] text-slate-600">
                  {(person.occupation_tag || "general").replace(/_/g, " ")} · Pattern:{" "}
                  <span className="font-medium">{person.income_pattern}</span> · KYC:{" "}
                  <span className="font-semibold uppercase">{person.kyc_level}</span> ·{" "}
                  {person.district}, {person.state}
                </p>
              </div>
              <div
                className={`rounded-lg border px-4 py-2 text-right ${
                  DECISION_BADGE[l3.decision] ?? DECISION_BADGE.MANUAL_REVIEW
                }`}
              >
                <div className="font-mono text-[10px] uppercase tracking-wider">Engine Decision</div>
                <div className="text-lg font-bold">{l3.decision.replace(/_/g, " ")}</div>
              </div>
            </div>

            {businesses.length > 0 && (
              <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 text-[12px]">
                {businesses.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-medium text-slate-900">
                      <Building2 size={15} className="text-slate-500" />
                      {b.legal_name} {b.trade_name ? `(${b.trade_name})` : ""}
                    </div>
                    <div className="font-mono text-[11px] text-slate-600">
                      GSTIN: {b.gstin || "N/A"} ({b.gst_status || "unknown"}) ·{" "}
                      {b.cin ? `CIN: ${b.cin}` : b.udyam_number ? `Udyam: ${b.udyam_number}` : b.constitution}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Key Engine Metrics */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-slate-200 p-3">
                <div className="text-[11px] text-slate-500">Scorecard / Grade</div>
                <div className="mt-1 text-lg font-semibold text-slate-950">
                  {l3.scorecard_points} / 100{" "}
                  <span className="ml-1 text-[12px] font-bold text-emerald-700">({l3.risk_grade})</span>
                </div>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <div className="text-[11px] text-slate-500">Calibrated PD</div>
                <div className="mt-1 text-lg font-semibold text-slate-950">
                  {(l3.calibrated_pd * 100).toFixed(2)}%
                </div>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <div className="text-[11px] text-slate-500">Conformal Lean Floor</div>
                <div className="mt-1 text-lg font-semibold text-slate-950">
                  {formatInr(l2.lean_month_floor_paise)}/mo
                </div>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <div className="text-[11px] text-slate-500">Max Safe EMI</div>
                <div className="mt-1 text-lg font-semibold text-emerald-700">
                  {formatInr(l3.max_safe_emi_paise)}/mo
                </div>
              </div>
            </div>
          </div>

          {/* Bank Manager Loan Sanction Desk */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
              <Landmark size={16} className="text-[#0f2942]" />
              Bank Manager Loan Action
            </div>
            <form onSubmit={(e) => void handleDecision("APPROVE", e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Loan Product</label>
                <select
                  value={loanType}
                  onChange={(e) => setLoanType(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[13px]"
                >
                  <option value="working_capital">MSME Working Capital Loan</option>
                  <option value="microfinance">Cash-Flow Micro-Enterprise</option>
                  <option value="shg_topup">SHG Livelihood Top-Up</option>
                  <option value="personal">Personal Term Loan</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Principal (₹)</label>
                  <input
                    type="number"
                    value={principalInr}
                    onChange={(e) => setPrincipalInr(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Tenure (mo)</label>
                  <input
                    type="number"
                    value={tenureMonths}
                    onChange={(e) => setTenureMonths(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Rate (bps)</label>
                  <input
                    type="number"
                    value={rateBps}
                    onChange={(e) => setRateBps(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-[13px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Manager Remarks</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Underwriting note / condition..."
                  className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-[13px]"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 rounded-md bg-[#0f2942] py-2 text-[12px] font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
                >
                  {submitting ? "Processing..." : "Sanction & Disburse"}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDecision("REJECT")}
                  className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-800 hover:bg-rose-100"
                >
                  Reject
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Dynamic Obsidian-Style Knowledge & Transaction Graph */}
        <div className="mb-6">
          <ObsidianGraphView graph={data.graph_data} />
        </div>

        {/* 12-Algorithm Summary Cards (Each links to its dedicated page) */}
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-slate-900">
              All 12 Research Algorithms — Individual Inspection Pages
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              Click any card for formula, live values &amp; graph
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { id: 1, title: "FlowScope Pass-Through", metric: `Score ${l1.algo_1_flowscope.score}`, sub: `${l1.algo_1_flowscope.pass_through_count} 24h sweeps`, alert: l1.algo_1_flowscope.score >= 0.4 },
              { id: 2, title: "Temporal Graph Cycles", metric: `${l1.algo_2_temporal_cycles.cycle_count} Cycles`, sub: `Score ${l1.algo_2_temporal_cycles.score} (<=7d)`, alert: l1.algo_2_temporal_cycles.cycle_count > 0 },
              { id: 3, title: "1–2 Hop Neighborhood", metric: `Score ${l1.algo_3_neighborhood_gcn.score}`, sub: `${l1.algo_3_neighborhood_gcn.suspect_neighbor_vpas.length} suspect VPAs`, alert: l1.algo_3_neighborhood_gcn.score >= 0.4 },
              { id: 4, title: "MAD Cash-Stuffing", metric: `Z = ${l1.algo_4_mad_cash_stuffing.mad_z_score}`, sub: `${l1.algo_4_mad_cash_stuffing.cdm_spike_count} CDM spikes`, alert: l1.algo_4_mad_cash_stuffing.score >= 0.4 },
              { id: 5, title: "Berg Digital Footprint", metric: `Score ${l1.algo_5_berg_digital_footprint.score}`, sub: `${l1.algo_5_berg_digital_footprint.shared_device_persons} shared dev · ${l1.algo_5_berg_digital_footprint.geo_jump_count} geo`, alert: l1.algo_5_berg_digital_footprint.score >= 0.4 },
              { id: 6, title: "Verifiability Tiers", metric: formatInr(l2.algo_6_verifiability_tiers.tier1_verified_paise), sub: `HHI ${l2.hhi} · Tier 1 verified`, alert: false },
              { id: 7, title: "Empirical Bayes", metric: formatInr(l2.algo_7_empirical_bayes.posterior_mean_paise), sub: `Weight w=${l2.algo_7_empirical_bayes.eb_weight}`, alert: false },
              { id: 8, title: "CQR Quantile Band", metric: `${formatInr(l2.cqr_interval_paise[0])}–${formatInr(l2.cqr_interval_paise[1])}`, sub: `ISI ${l2.isi}`, alert: false },
              { id: 9, title: "Adaptive Conformal", metric: `${formatInr(l2.lean_month_floor_paise)}/mo`, sub: `λ=${l2.algo_9_non_exchangeable_conformal.decay_lambda} lean floor`, alert: false },
              { id: 10, title: "Consumption Regularity", metric: `Score ${l2.algo_10_consumption_regularity.regularity_score}`, sub: `${(l2.algo_10_consumption_regularity.essential_ratio * 100).toFixed(0)}% essential`, alert: false },
              { id: 11, title: "SHG & Social Network", metric: `Score ${l3.algo_11_social_network.network_score}`, sub: `${l3.algo_11_social_network.active_shg_memberships} SHG · ${l3.algo_11_social_network.unique_counterparties} CPs`, alert: false },
              { id: 12, title: "FinRegLab Scorecard", metric: `${l3.scorecard_points} pts (${l3.risk_grade})`, sub: `PD ${(l3.calibrated_pd * 100).toFixed(2)}%`, alert: l3.decision === "REJECT" },
            ].map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => navigate(`/admin/customers/${personId}/algos/${card.id}`)}
                className={`group rounded-lg border p-3.5 text-left transition hover:shadow-sm ${
                  card.alert
                    ? "border-rose-200 bg-rose-50/50 hover:border-rose-400"
                    : "border-slate-200 bg-white hover:border-[#0f2942]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] text-slate-500">
                  <span>ALGO #{card.id}</span>
                  <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
                </div>
                <div className="mt-1 text-[13px] font-semibold text-slate-900">{card.title}</div>
                <div className={`mt-1 font-mono text-[13px] font-bold ${card.alert ? "text-rose-700" : "text-[#0f2942]"}`}>
                  {card.metric}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">{card.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 3-Layer Navigation Tabs */}
        <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: "layer3", label: "Layer 3: FinRegLab Scorecard & Loan Offers (Algos 11-12)", icon: BadgeCheck },
            { id: "layer2", label: "Layer 2: Income, CQR & Consumption (Algos 6-10)", icon: TrendingUp },
            { id: "layer1", label: `Layer 1: Graph Fraud & Digital Footprint (Algos 1-5) · ${l1.fraud_verdict}`, icon: Network },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveLayer(tab.id as "layer1" | "layer2" | "layer3")}
                className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-[12px] font-medium transition ${
                  activeLayer === tab.id
                    ? "bg-[#0f2942] text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* LAYER 3 VIEW */}
        {activeLayer === "layer3" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
                <Cpu size={16} /> Algo 12: {l3.algo_12_finreglab_scorecard.name}
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 text-[12px]">
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">FOIR (vs Lean Floor)</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{(l3.algo_12_finreglab_scorecard.foir_lean * 100).toFixed(1)}%</div>
                </div>
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">ADB Cushion Ratio</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{l3.algo_12_finreglab_scorecard.adb_cushion_ratio}x</div>
                </div>
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">Failed NACH Bounces</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{l3.algo_12_finreglab_scorecard.failed_nach_count}</div>
                </div>
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">Max DPD / Bureau Enq</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {l3.algo_12_finreglab_scorecard.max_dpd} DPD · {l3.algo_12_finreglab_scorecard.recent_bureau_enquiries} Enq
                  </div>
                </div>
              </div>

              <h3 className="mt-5 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                Algo 11: {l3.algo_11_social_network.name}
              </h3>
              <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                <div className="rounded border border-slate-200 p-2.5">
                  <div className="text-slate-500">Network Score</div>
                  <div className="font-semibold">{l3.algo_11_social_network.network_score}</div>
                </div>
                <div className="rounded border border-slate-200 p-2.5">
                  <div className="text-slate-500">SHG / Links</div>
                  <div className="font-semibold">
                    {l3.algo_11_social_network.active_shg_memberships} SHG · {l3.algo_11_social_network.accepted_person_links} Links
                  </div>
                </div>
                <div className="rounded border border-slate-200 p-2.5">
                  <div className="text-slate-500">Counterparties</div>
                  <div className="font-semibold">{l3.algo_11_social_network.unique_counterparties}</div>
                </div>
              </div>

              <h3 className="mt-5 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                Underwriting Reason Codes
              </h3>
              <div className="mt-2 space-y-2">
                {l3.reason_codes.map((rc) => (
                  <div
                    key={rc.code}
                    className={`flex items-start gap-2 rounded-md border p-2.5 text-[12px] ${
                      rc.severity === "critical"
                        ? "border-rose-200 bg-rose-50 text-rose-900"
                        : rc.severity === "warning"
                        ? "border-amber-200 bg-amber-50 text-amber-900"
                        : "border-emerald-200 bg-emerald-50 text-emerald-900"
                    }`}
                  >
                    {rc.severity === "critical" ? (
                      <XCircle size={15} className="mt-0.5 shrink-0" />
                    ) : rc.severity === "warning" ? (
                      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    ) : (
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                    )}
                    <div>
                      <span className="font-mono text-[11px] font-semibold">{rc.code}</span> — {rc.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="text-[14px] font-semibold text-slate-900">
                Recommended Loan Products (Click to Pre-Fill Sanction)
              </h2>
              {l3.recommended_loans.length === 0 ? (
                <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-900">
                  No loan products recommended due to high risk / open conflict / delinquent loan.
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {l3.recommended_loans.map((offer) => (
                    <button
                      key={offer.loan_type}
                      type="button"
                      onClick={() => {
                        setLoanType(offer.loan_type);
                        setPrincipalInr(String(Math.round(offer.recommended_principal_paise / 100)));
                        setTenureMonths(String(offer.tenure_months));
                        setRateBps(String(offer.rate_bps));
                      }}
                      className="w-full rounded-lg border border-slate-200 p-4 text-left transition hover:border-[#0f2942] hover:bg-slate-50"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{offer.title}</span>
                        <span className="font-mono text-[12px] font-semibold text-emerald-700">
                          {formatInr(offer.recommended_principal_paise)}
                        </span>
                      </div>
                      <div className="mt-1 text-[12px] text-slate-600">
                        {offer.tenure_months} months · {(offer.rate_bps / 100).toFixed(2)}% p.a. · Est. EMI{" "}
                        {formatInr(offer.estimated_emi_paise)}
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-500">{offer.rationale}</p>
                    </button>
                  ))}
                </div>
              )}

              {l3.matched_schemes.length > 0 && (
                <>
                  <h3 className="mt-6 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                    Government Scheme Matches (schemes.yaml)
                  </h3>
                  <div className="mt-2 space-y-2">
                    {l3.matched_schemes.map((sch) => (
                      <div key={sch.scheme_id} className="rounded border border-emerald-200 bg-emerald-50/50 p-3 text-[12px]">
                        <span className="font-semibold text-emerald-900">{sch.name}</span> ·{" "}
                        {formatInr(sch.benefit_paise)} ({sch.schedule})
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* LAYER 2 VIEW */}
        {activeLayer === "layer2" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <h2 className="text-[14px] font-semibold text-slate-900">
                Purified Monthly Income &amp; Conformal Band (Algos 6–9)
              </h2>
              <div className="mt-4 space-y-2.5">
                {l2.monthly_series.map((m) => (
                  <div key={m.month} className="flex items-center gap-3 text-[12px]">
                    <span className="w-16 font-mono text-slate-500">{m.month}</span>
                    <div className="h-5 flex-1 overflow-hidden rounded bg-slate-100">
                      <div
                        className="h-full rounded bg-[#0f2942]"
                        style={{ width: `${Math.round((m.purified_paise / maxMonthInc) * 100)}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-medium text-slate-900">
                      {formatInr(m.purified_paise)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2 text-[12px]">
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">CQR Band</div>
                  <div className="mt-0.5 font-semibold">
                    {formatInr(l2.cqr_interval_paise[0])} – {formatInr(l2.cqr_interval_paise[1])}
                  </div>
                </div>
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">Stability (ISI)</div>
                  <div className="mt-0.5 font-semibold">{l2.isi}</div>
                </div>
                <div className="rounded bg-slate-50 p-3">
                  <div className="text-slate-500">Concentration (HHI)</div>
                  <div className="mt-0.5 font-semibold">{l2.hhi}</div>
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-[12px]">
              <h2 className="text-[14px] font-semibold text-slate-900">
                Verifiability Waterfall, Empirical Bayes &amp; Consumption
              </h2>
              <div className="rounded border border-slate-200 p-3">
                <div className="font-semibold text-slate-800">Algo 6: {l2.algo_6_verifiability_tiers.name}</div>
                <div className="mt-1.5 grid grid-cols-3 gap-2 text-slate-600">
                  <div>Tier 1 Verified: <strong>{formatInr(l2.algo_6_verifiability_tiers.tier1_verified_paise)}</strong></div>
                  <div>Tier 2 Peer: <strong>{formatInr(l2.algo_6_verifiability_tiers.tier2_corroborated_paise)}</strong></div>
                  <div>Tier 3 Capped: <strong>{formatInr(l2.algo_6_verifiability_tiers.tier3_capped_paise)}</strong></div>
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="font-semibold text-slate-800">Algo 7: {l2.algo_7_empirical_bayes.name}</div>
                <div className="mt-1 text-slate-600">
                  Cohort ({l2.algo_7_empirical_bayes.cohort}) Prior: <strong>{formatInr(l2.algo_7_empirical_bayes.cohort_prior_paise)}</strong> ·
                  Posterior Mean: <strong>{formatInr(l2.algo_7_empirical_bayes.posterior_mean_paise)}</strong> (w={l2.algo_7_empirical_bayes.eb_weight})
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="font-semibold text-slate-800">Algo 9: {l2.algo_9_non_exchangeable_conformal.name}</div>
                <div className="mt-1 text-slate-600">
                  Decay λ={l2.algo_9_non_exchangeable_conformal.decay_lambda} · Adaptive Q20: <strong>{formatInr(l2.algo_9_non_exchangeable_conformal.adaptive_q20_paise)}</strong> ·
                  Lean Floor: <strong>{formatInr(l2.algo_9_non_exchangeable_conformal.lean_month_floor_paise)}</strong>
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="font-semibold text-slate-800">Algo 10: {l2.algo_10_consumption_regularity.name}</div>
                <div className="mt-1 text-slate-600">
                  Essential Spend: <strong>{formatInr(l2.algo_10_consumption_regularity.essential_spend_paise)}</strong> (
                  {(l2.algo_10_consumption_regularity.essential_ratio * 100).toFixed(1)}%) · Regularity Score:{" "}
                  <strong>{l2.algo_10_consumption_regularity.regularity_score}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* LAYER 1 VIEW */}
        {activeLayer === "layer1" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-[12px]">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-slate-900">
                  Graph Fraud &amp; Anomaly Signals (Algos 1–5)
                </h2>
                <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-0.5 font-mono text-[11px] font-semibold">
                  Composite Risk: {l1.composite_fraud_risk} ({l1.fraud_verdict})
                </span>
              </div>

              <div className="rounded border border-slate-200 p-3">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>Algo 1: {l1.algo_1_flowscope.name}</span>
                  <span>Score: {l1.algo_1_flowscope.score}</span>
                </div>
                <p className="mt-1 text-slate-600">
                  24h Pass-Through Sweeps: <strong>{l1.algo_1_flowscope.pass_through_count}</strong> · Outflow/Inflow Ratio:{" "}
                  <strong>{l1.algo_1_flowscope.overall_outflow_inflow_ratio}</strong>
                </p>
              </div>

              <div className="rounded border border-slate-200 p-3">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>Algo 3: {l1.algo_3_neighborhood_gcn.name}</span>
                  <span>Score: {l1.algo_3_neighborhood_gcn.score}</span>
                </div>
                <p className="mt-1 text-slate-600">
                  Suspect Neighbor VPAs:{" "}
                  <strong>
                    {l1.algo_3_neighborhood_gcn.suspect_neighbor_vpas.length > 0
                      ? l1.algo_3_neighborhood_gcn.suspect_neighbor_vpas.join(", ")
                      : "None"}
                  </strong>
                </p>
              </div>

              <div className="rounded border border-slate-200 p-3">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>Algo 4: {l1.algo_4_mad_cash_stuffing.name}</span>
                  <span>Score: {l1.algo_4_mad_cash_stuffing.score}</span>
                </div>
                <p className="mt-1 text-slate-600">
                  CDM Spikes: <strong>{l1.algo_4_mad_cash_stuffing.cdm_spike_count}</strong> · Round Cash Deposits:{" "}
                  <strong>{l1.algo_4_mad_cash_stuffing.round_cash_count}</strong> · MAD Z-Score:{" "}
                  <strong>{l1.algo_4_mad_cash_stuffing.mad_z_score}</strong>
                </p>
              </div>

              <div className="rounded border border-slate-200 p-3">
                <div className="flex justify-between font-semibold text-slate-800">
                  <span>Algo 5: {l1.algo_5_berg_digital_footprint.name}</span>
                  <span>Score: {l1.algo_5_berg_digital_footprint.score}</span>
                </div>
                <p className="mt-1 text-slate-600">
                  Shared Device Persons: <strong>{l1.algo_5_berg_digital_footprint.shared_device_persons}</strong> · Geo Jumps:{" "}
                  <strong>{l1.algo_5_berg_digital_footprint.geo_jump_count}</strong> · Late-Night Ratio:{" "}
                  <strong>{(l1.algo_5_berg_digital_footprint.late_night_ratio * 100).toFixed(1)}%</strong>
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5 text-[12px]">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-slate-900">
                  Algo 2: {l1.algo_2_temporal_cycles.name}
                </h2>
                <span className="font-mono font-semibold text-rose-700">
                  {l1.algo_2_temporal_cycles.cycle_count} Cycles
                </span>
              </div>
              {l1.algo_2_temporal_cycles.samples.length === 0 ? (
                <div className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                  No circular A → B → C → A round-tripping cycles detected.
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {l1.algo_2_temporal_cycles.samples.map((c, idx) => (
                    <div key={idx} className="rounded border border-rose-200 bg-rose-50/60 p-3">
                      <div className="font-mono text-[11px] font-semibold text-rose-900">
                        {c.path.join(" → ")}
                      </div>
                      <div className="mt-1 text-rose-800">
                        Amount: <strong>{formatInr(c.amount_paise)}</strong> · Completed in{" "}
                        <strong>{c.delta_hours} hrs</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
