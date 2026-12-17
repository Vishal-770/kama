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
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KamaMark } from "../components/KamaMark";
import { ObsidianGraphView } from "../components/ObsidianGraphView";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  adminService,
  formatInr,
  type AssessmentResponse,
  type LoanDecisionResponse,
} from "../services/adminService";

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

  // Loan Sanction Form State
  const [loanType, setLoanType] = useState("working_capital");
  const [principalInr, setPrincipalInr] = useState("250000");
  const [tenureMonths, setTenureMonths] = useState("12");
  const [rateBps, setRateBps] = useState("1250");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [decisionResult, setDecisionResult] = useState<LoanDecisionResponse | null>(null);

  async function load(evalOpts?: { requested_amount_paise?: number; tenure_months?: number; rate_bps?: number }) {
    if (!personId) return;
    setLoading(true);
    setError("");
    try {
      const initialReq =
        evalOpts ??
        (reqAmount && Number(reqAmount) > 0
          ? {
              requested_amount_paise: Number(reqAmount),
              tenure_months: Number(reqTenure || 12),
              rate_bps: Number(rateBps || 1250),
            }
          : undefined);
      const res = await adminService.getAssessment(personId, initialReq);
      setData(res);
      if (!evalOpts) {
        if (reqAmount && Number(reqAmount) > 0) {
          if (reqType) setLoanType(reqType);
          setPrincipalInr(String(Math.round(Number(reqAmount) / 100)));
          if (reqTenure) setTenureMonths(reqTenure);
        } else {
          const maxElig = res.layer3_underwriting.requested_evaluation?.max_eligible_principal_paise;
          const topOffer = res.layer3_underwriting.recommended_loans[0];
          if (topOffer) {
            setLoanType(topOffer.loan_type);
            setPrincipalInr(String(Math.round(topOffer.recommended_principal_paise / 100)));
            setTenureMonths(String(topOffer.tenure_months));
            setRateBps(String(topOffer.rate_bps));
          } else if (maxElig > 0) {
            setPrincipalInr(String(Math.round(maxElig / 100)));
          }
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
      <main className="flex min-h-dvh items-center justify-center bg-background text-muted-foreground">
        Running 12-Algorithm Underwriting Pipeline...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="min-h-dvh bg-background p-8 text-foreground">
        <Button variant="outline" size="sm" onClick={() => navigate("/admin")}>
          <ArrowLeft className="mr-1.5 size-4" /> Back to Queue
        </Button>
        <p className="mt-6 text-destructive">{error || "Customer not found."}</p>
      </main>
    );
  }

  const { person, businesses, identity_conflicts, layer1_fraud: l1, layer2_income: l2, layer3_underwriting: l3 } = data;

  return (
    <main className="min-h-dvh bg-background pb-16 text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex min-h-[68px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => navigate("/admin")}>
              <ArrowLeft className="mr-1.5 size-3.5" /> Queue
            </Button>
            <KamaMark />
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Badge variant="outline" className="font-mono text-[11px]">
              {data.transaction_count} Ledger Txns · 12 Algorithms
            </Badge>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pt-7 sm:px-8">
        {error && (
          <Card className="mb-4 border-destructive/50 bg-destructive/10">
            <CardContent className="p-4 text-sm text-destructive">{error}</CardContent>
          </Card>
        )}

        {decisionResult && (
          <Card className="mb-5 border-primary/50 bg-accent/60">
            <CardContent className="flex items-center gap-2 p-4 text-sm text-accent-foreground">
              <CheckCircle2 className="size-4 text-primary" />
              <span>
                <strong>{decisionResult.message}</strong>
                {decisionResult.emi_paise ? ` · Monthly EMI: ${formatInr(decisionResult.emi_paise)}` : ""}
              </span>
            </CardContent>
          </Card>
        )}

        {appId && reqAmount && (
          <Card className="mb-5 border-primary/50 bg-accent/40">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-accent-foreground">
                  Pending Mobile App Loan Request · {appId}
                </div>
                <div className="mt-0.5 text-sm font-semibold">
                  Applicant requested {formatInr(Number(reqAmount))} ({(reqType || "loan").replace(/_/g, " ")}, {reqTenure || "12"} months)
                </div>
              </div>
              <Badge variant="secondary">Set custom amount &amp; Sanction or Reject →</Badge>
            </CardContent>
          </Card>
        )}

        {identity_conflicts.length > 0 && (
          <Card className="mb-5 border-destructive/50 bg-destructive/10">
            <CardContent className="flex items-start gap-3 p-4 text-destructive">
              <ShieldAlert className="mt-0.5 size-5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold">
                  Open Identity / Registry Conflict Detected ({identity_conflicts.length})
                </h3>
                <p className="mt-0.5 text-xs">
                  {identity_conflicts.map((c) => `${c.conflict_type} (${c.status})`).join(" · ")}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Customer Header + Sanction Desk */}
        <div className="mb-6 grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardContent className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    Applicant Profile · @{person.user_id || person.id}
                  </p>
                  <h1 className="mt-1 text-2xl font-semibold">{person.full_name}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {(person.occupation_tag || "general").replace(/_/g, " ")} · Pattern:{" "}
                    <span className="font-medium text-foreground">{person.income_pattern}</span> · KYC:{" "}
                    <span className="font-semibold uppercase text-foreground">{person.kyc_level}</span> ·{" "}
                    {person.district}, {person.state}
                  </p>
                </div>
                <Badge
                  variant={l3.decision === "REJECT" ? "destructive" : l3.decision === "APPROVE" ? "default" : "secondary"}
                  className="px-4 py-2 font-mono text-sm font-bold"
                >
                  {l3.decision.replace(/_/g, " ")}
                </Badge>
              </div>

              {businesses.length > 0 && (
                <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-xs">
                  {businesses.map((b) => (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-medium">
                        <Building2 className="size-4 text-muted-foreground" />
                        {b.legal_name} {b.trade_name ? `(${b.trade_name})` : ""}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        GSTIN: {b.gstin || "N/A"} ({b.gst_status || "unknown"}) ·{" "}
                        {b.cin ? `CIN: ${b.cin}` : b.udyam_number ? `Udyam: ${b.udyam_number}` : b.constitution}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Card className="bg-muted/30">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-muted-foreground">Scorecard / Grade</div>
                    <div className="mt-1 font-mono text-base font-semibold">
                      {l3.scorecard_points} / 100{" "}
                      <span className="text-xs text-accent-foreground">({l3.risk_grade})</span>
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-muted/30">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-muted-foreground">Calibrated PD</div>
                    <div className="mt-1 font-mono text-base font-semibold">
                      {(l3.calibrated_pd * 100).toFixed(2)}%
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-muted/30">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-muted-foreground">Conformal Lean Floor</div>
                    <div className="mt-1 font-mono text-base font-semibold">
                      {formatInr(l2.lean_month_floor_paise)}/mo
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-primary/40 bg-accent/50">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-muted-foreground">Max Safe EMI</div>
                    <div className="mt-1 font-mono text-base font-semibold text-accent-foreground">
                      {formatInr(l3.max_safe_emi_paise)}/mo
                    </div>
                  </CardContent>
                </Card>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Landmark className="size-4 text-primary" />
                Bank Manager Loan Action
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleDecision("APPROVE", e)} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground">Loan Product</label>
                  <select
                    value={loanType}
                    onChange={(e) => setLoanType(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                  >
                    <option value="working_capital">MSME Working Capital Loan</option>
                    <option value="microfinance">Cash-Flow Micro-Enterprise</option>
                    <option value="shg_topup">SHG Livelihood Top-Up</option>
                    <option value="personal">Personal Term Loan</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground">Principal (₹)</label>
                    <Input type="number" value={principalInr} onChange={(e) => setPrincipalInr(e.target.value)} className="mt-1 h-9" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground">Tenure (mo)</label>
                    <Input type="number" value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} className="mt-1 h-9" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground">Rate (bps)</label>
                    <Input type="number" value={rateBps} onChange={(e) => setRateBps(e.target.value)} className="mt-1 h-9" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground">Manager Remarks</label>
                  <Input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Underwriting note / condition..."
                    className="mt-1 h-9"
                  />
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loading}
                    onClick={() =>
                      void load({
                        requested_amount_paise: Math.max(0, Math.round(Number(principalInr || 0) * 100)),
                        tenure_months: Math.max(1, Number(tenureMonths || 12)),
                        rate_bps: Math.max(100, Number(rateBps || 1250)),
                      })
                    }
                    className="w-full text-xs"
                  >
                    Evaluate This Loan Amount with 12 Algos
                  </Button>
                  <Button type="submit" disabled={submitting} className="flex-1">
                    {submitting ? "Processing..." : "Sanction & Disburse"}
                  </Button>
                  <Button type="button" variant="destructive" disabled={submitting} onClick={() => void handleDecision("REJECT")}>
                    Reject
                  </Button>
                </div>
                {l3.requested_evaluation && (
                  <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Requested Evaluation</span>
                      <Badge
                        variant={
                          l3.requested_evaluation.verdict === "APPROVED_WITHIN_LIMIT"
                            ? "default"
                            : l3.requested_evaluation.verdict === "REJECT_HIGH_RISK"
                            ? "destructive"
                            : "secondary"
                        }
                        className="font-mono text-[10px]"
                      >
                        {l3.requested_evaluation.verdict.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 text-muted-foreground">
                      <div>Est. EMI: <strong className="text-foreground">{formatInr(l3.requested_evaluation.estimated_emi_paise)}/mo</strong></div>
                      <div>Post-Loan FOIR: <strong className="text-foreground">{(l3.requested_evaluation.post_loan_foir_lean * 100).toFixed(1)}%</strong></div>
                      <div className="col-span-2">Max Eligible Principal: <strong className="text-accent-foreground">{formatInr(l3.requested_evaluation.max_eligible_principal_paise)}</strong></div>
                    </div>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Full 600+ Node Obsidian Canvas */}
        <div className="mb-6">
          <ObsidianGraphView graph={data.graph_data} />
        </div>

        {/* 12 Algorithm Summary Cards */}
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              All 12 Research Algorithms — Individual Inspection Pages
            </h2>
            <span className="font-mono text-xs text-muted-foreground">
              Click any card for formula, live values &amp; Recharts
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
            ].map((c) => (
              <Card
                key={c.id}
                onClick={() => navigate(`/admin/customers/${personId}/algos/${c.id}`)}
                className={`group cursor-pointer transition hover:border-primary ${
                  c.alert ? "border-destructive/50 bg-destructive/5" : ""
                }`}
              >
                <CardContent className="p-3.5">
                  <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                    <span>ALGO #{c.id}</span>
                    <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" />
                  </div>
                  <div className="mt-1 text-sm font-semibold">{c.title}</div>
                  <div className={`mt-1 font-mono text-sm font-bold ${c.alert ? "text-destructive" : "text-accent-foreground"}`}>
                    {c.metric}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{c.sub}</div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {/* 3-Layer Tabs */}
        <Tabs defaultValue="layer3">
          <TabsList className="mb-4 flex-wrap">
            <TabsTrigger value="layer3" className="gap-1.5">
              <BadgeCheck className="size-4" /> Layer 3: Scorecard &amp; Offers
            </TabsTrigger>
            <TabsTrigger value="layer2" className="gap-1.5">
              <TrendingUp className="size-4" /> Layer 2: Income &amp; CQR
            </TabsTrigger>
            <TabsTrigger value="layer1" className="gap-1.5">
              <Network className="size-4" /> Layer 1: Graph Fraud ({l1.fraud_verdict})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="layer3">
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                    <Cpu className="size-4" /> Algo 12: {l3.algo_12_finreglab_scorecard.name}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-md border border-border bg-muted/40 p-3">
                      <div className="text-muted-foreground">FOIR (vs Lean Floor)</div>
                      <div className="mt-0.5 font-mono font-semibold">{(l3.algo_12_finreglab_scorecard.foir_lean * 100).toFixed(1)}%</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/40 p-3">
                      <div className="text-muted-foreground">ADB Cushion Ratio</div>
                      <div className="mt-0.5 font-mono font-semibold">{l3.algo_12_finreglab_scorecard.adb_cushion_ratio}x</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/40 p-3">
                      <div className="text-muted-foreground">Failed NACH Bounces</div>
                      <div className="mt-0.5 font-mono font-semibold">{l3.algo_12_finreglab_scorecard.failed_nach_count}</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/40 p-3">
                      <div className="text-muted-foreground">Max DPD / Bureau Enq</div>
                      <div className="mt-0.5 font-mono font-semibold">
                        {l3.algo_12_finreglab_scorecard.max_dpd} DPD · {l3.algo_12_finreglab_scorecard.recent_bureau_enquiries} Enq
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Underwriting Reason Codes
                    </div>
                    {l3.reason_codes.map((rc) => (
                      <div
                        key={rc.code}
                        className={`flex items-start gap-2 rounded-md border p-2.5 text-xs ${
                          rc.severity === "critical"
                            ? "border-destructive/40 bg-destructive/10 text-destructive"
                            : rc.severity === "warning"
                            ? "border-ring/50 bg-muted text-foreground"
                            : "border-primary/40 bg-accent/60 text-accent-foreground"
                        }`}
                      >
                        {rc.severity === "critical" ? (
                          <XCircle className="mt-0.5 size-4 shrink-0" />
                        ) : rc.severity === "warning" ? (
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                        )}
                        <div>
                          <span className="font-mono text-[11px] font-semibold">{rc.code}</span> — {rc.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">
                    Recommended Loan Products (Click to Pre-Fill)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {l3.recommended_loans.length === 0 ? (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                      No loan products recommended due to high risk / open conflict / delinquent loan.
                    </div>
                  ) : (
                    <div className="space-y-3">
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
                          className="w-full rounded-lg border border-border bg-card p-4 text-left transition hover:border-primary hover:bg-accent/30"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{offer.title}</span>
                            <span className="font-mono text-xs font-semibold text-accent-foreground">
                              {formatInr(offer.recommended_principal_paise)}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {offer.tenure_months} months · {(offer.rate_bps / 100).toFixed(2)}% p.a. · Est. EMI{" "}
                            {formatInr(offer.estimated_emi_paise)}
                          </div>
                          <p className="mt-1.5 text-xs text-muted-foreground">{offer.rationale}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="layer2">
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">
                    Purified Monthly Income &amp; Conformal Band (Algos 6–9)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ChartContainer
                    config={{ income: { label: "Purified Income (₹)", color: "var(--chart-1)" } } satisfies ChartConfig}
                    className="h-[220px] w-full"
                  >
                    <BarChart
                      data={l2.monthly_series.map((m) => ({
                        month: m.month,
                        income: Math.round(m.purified_paise / 100),
                      }))}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ReferenceLine y={Math.round(l2.lean_month_floor_paise / 100)} stroke="var(--chart-2)" strokeDasharray="4 4" />
                      <Bar dataKey="income" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">
                    Verifiability Waterfall, Empirical Bayes &amp; Consumption
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-md border border-border p-3">
                    <div className="font-semibold">Algo 6: {l2.algo_6_verifiability_tiers.name}</div>
                    <div className="mt-1 text-muted-foreground">
                      Tier 1: <strong>{formatInr(l2.algo_6_verifiability_tiers.tier1_verified_paise)}</strong> · Tier 2:{" "}
                      <strong>{formatInr(l2.algo_6_verifiability_tiers.tier2_corroborated_paise)}</strong> · Tier 3:{" "}
                      <strong>{formatInr(l2.algo_6_verifiability_tiers.tier3_capped_paise)}</strong>
                    </div>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <div className="font-semibold">Algo 7: {l2.algo_7_empirical_bayes.name}</div>
                    <div className="mt-1 text-muted-foreground">
                      Cohort ({l2.algo_7_empirical_bayes.cohort}) Prior: <strong>{formatInr(l2.algo_7_empirical_bayes.cohort_prior_paise)}</strong> · Posterior:{" "}
                      <strong>{formatInr(l2.algo_7_empirical_bayes.posterior_mean_paise)}</strong>
                    </div>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <div className="font-semibold">Algo 10: {l2.algo_10_consumption_regularity.name}</div>
                    <div className="mt-1 text-muted-foreground">
                      Essential Spend: <strong>{formatInr(l2.algo_10_consumption_regularity.essential_spend_paise)}</strong> · Regularity:{" "}
                      <strong>{l2.algo_10_consumption_regularity.regularity_score}</strong>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="layer1">
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center justify-between text-sm font-semibold">
                    <span>Graph Fraud &amp; Anomaly Signals (Algos 1–5)</span>
                    <Badge variant={l1.composite_fraud_risk >= 0.45 ? "destructive" : "secondary"}>
                      Risk: {l1.composite_fraud_risk} ({l1.fraud_verdict})
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-md border border-border p-3">
                    <div className="flex justify-between font-semibold">
                      <span>Algo 1: FlowScope</span><span>{l1.algo_1_flowscope.score}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">24h Sweeps: {l1.algo_1_flowscope.pass_through_count} · Out/In: {l1.algo_1_flowscope.overall_outflow_inflow_ratio}</p>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <div className="flex justify-between font-semibold">
                      <span>Algo 4: MAD Cash-Stuffing</span><span>{l1.algo_4_mad_cash_stuffing.score}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">CDM Spikes: {l1.algo_4_mad_cash_stuffing.cdm_spike_count} · Z-Score: {l1.algo_4_mad_cash_stuffing.mad_z_score}</p>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <div className="flex justify-between font-semibold">
                      <span>Algo 5: Berg Digital Footprint</span><span>{l1.algo_5_berg_digital_footprint.score}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">Shared Devices: {l1.algo_5_berg_digital_footprint.shared_device_persons} · Geo Jumps: {l1.algo_5_berg_digital_footprint.geo_jump_count}</p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center justify-between text-sm font-semibold">
                    <span>Algo 2: Temporal Cycles</span>
                    <Badge variant={l1.algo_2_temporal_cycles.cycle_count > 0 ? "destructive" : "secondary"}>
                      {l1.algo_2_temporal_cycles.cycle_count} Cycles
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs">
                  {l1.algo_2_temporal_cycles.samples.length === 0 ? (
                    <div className="rounded-md border border-primary/40 bg-accent/50 p-4 text-accent-foreground">
                      No circular A → B → C → A round-tripping cycles detected.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {l1.algo_2_temporal_cycles.samples.map((c, idx) => (
                        <div key={idx} className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-destructive">
                          <div className="font-mono font-semibold">{c.path.join(" → ")}</div>
                          <div className="mt-1">Amount: {formatInr(c.amount_paise)} · {c.delta_hours} hrs</div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </section>
    </main>
  );
}
