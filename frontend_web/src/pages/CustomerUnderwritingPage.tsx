import { Gauge, ChartNoAxesCombined, Wallet, CalendarDays } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { AssessmentLoading } from "../components/AdminLoading";
import { AdminMetrics } from "../components/AdminMetrics";
import { ObsidianGraphView } from "../components/ObsidianGraphView";
import { algorithmImpact } from "./algos/algorithmWeights";
import {
  adminService,
  formatInr,
  type AssessmentResponse,
  type LoanDecisionResponse,
} from "../services/adminService";

const loanProducts: Record<string, string> = {
  working_capital: "MSME Working Capital Loan",
  microfinance: "Cash-Flow Micro-Enterprise",
  shg_topup: "SHG Livelihood Top-Up",
  personal: "Personal Term Loan",
};

export function CustomerUnderwritingPage() {
  const { personId } = useParams<{ personId: string }>();
  const [searchParams] = useSearchParams();
  const appId = searchParams.get("appId");
  const reqAmount = searchParams.get("reqAmount");
  const reqTenure = searchParams.get("reqTenure");
  const reqType = searchParams.get("reqType");
  const { search } = useLocation();

  const [data, setData] = useState<AssessmentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Loan Sanction Form State
  const [loanType, setLoanType] = useState("working_capital");
  const [principalInr, setPrincipalInr] = useState("250000");
  const [tenureMonths, setTenureMonths] = useState("12");
  const [rateBps, setRateBps] = useState("1250");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState<"APPROVE" | "HOLD" | "REJECT" | null>(null);
  const actionPending = loading || submitting !== null;
  const [decisionResult, setDecisionResult] = useState<LoanDecisionResponse | null>(null);

  async function load(evalOpts?: {
    requested_amount_paise?: number;
    tenure_months?: number;
    rate_bps?: number;
  }) {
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
  }, [personId, appId, reqAmount, reqTenure, reqType]);

  async function handleDecision(action: "APPROVE" | "HOLD" | "REJECT", e?: FormEvent) {
    e?.preventDefault();
    if (!personId || actionPending) return;
    setSubmitting(action);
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
      setSubmitting(null);
    }
  }

  const backLink = (
    <Link
      className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 rounded-[2px]" })}
      to="/admin"
    >
      <ArrowLeft className="size-4" /> Portfolio
    </Link>
  );

  if (!data) {
    return (
      <div className="space-y-4 pt-6">
        {backLink}
        {loading ? (
          <AssessmentLoading withHeading />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {error || "Customer not found."}
          </p>
        )}
      </div>
    );
  }

  const {
    person,
    businesses,
    identity_conflicts,
    layer1_fraud: l1,
    layer2_income: l2,
    layer3_underwriting: l3,
  } = data;

  return (
    <div className="space-y-7">
      <header className="admin-hero admin-inverse">
        {backLink}
        <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="admin-title">{person.full_name}</h1>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>@{person.user_id || person.id}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{(person.occupation_tag || "general").replace(/_/g, " ")}</span>
              <span aria-hidden="true">·</span>
              <span>{person.kyc_level.toUpperCase()} KYC</span>
              {(person.district || person.state) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{[person.district, person.state].filter(Boolean).join(", ")}</span>
                </>
              )}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Income pattern: {person.income_pattern.replace(/_/g, " ")}
              {" · "}
              {data.transaction_count.toLocaleString("en-IN")} ledger transactions
            </p>
          </div>
          <dl className="sm:border-l sm:pl-5">
            <dt className="text-sm text-muted-foreground">Assessment decision</dt>
            <dd
              className={`mt-1 text-xl font-semibold capitalize ${l3.decision === "REJECT" ? "text-destructive" : ""}`}
            >
              {l3.decision.toLowerCase().replace(/_/g, " ")}
            </dd>
          </dl>
        </div>
        {businesses.length > 0 && (
          <ul className="mt-4 divide-y border-t">
            {businesses.map((business) => (
              <li
                key={business.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Building2 className="size-4 shrink-0 text-muted-foreground" />
                  {business.legal_name} {business.trade_name ? `(${business.trade_name})` : ""}
                </span>
                <span className="break-words text-xs text-muted-foreground">
                  GSTIN: {business.gstin || "N/A"} ({business.gst_status || "unknown"}) ·{" "}
                  {business.cin
                    ? `CIN: ${business.cin}`
                    : business.udyam_number
                      ? `Udyam: ${business.udyam_number}`
                      : business.constitution}
                </span>
              </li>
            ))}
          </ul>
        )}
      </header>

      <AdminMetrics
        items={[
          {
            icon: Gauge,
            label: "Scorecard",
            value: `${l3.scorecard_points} / 100`,
            detail: `Grade ${l3.risk_grade}`,
          },
          {
            icon: ChartNoAxesCombined,
            label: "Probability of default",
            value: `${(l3.calibrated_pd * 100).toFixed(2)}%`,
          },
          {
            icon: Wallet,
            label: "Lean-month income floor",
            value: formatInr(l2.lean_month_floor_paise),
            detail: "Per month",
          },
          {
            icon: CalendarDays,
            label: "Maximum safe EMI",
            value: formatInr(l3.max_safe_emi_paise),
            detail: "Per month",
          },
        ]}
      />

      {identity_conflicts.length > 0 && (
        <div className="flex items-start gap-2 border-l-2 border-destructive pl-3 text-sm text-destructive">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Open identity conflicts ({identity_conflicts.length})</p>
            <p className="mt-0.5">
              {identity_conflicts
                .map((conflict) => `${conflict.conflict_type} (${conflict.status})`)
                .join(" · ")}
            </p>
          </div>
        </div>
      )}

      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,26rem)] lg:gap-10">
        <section aria-labelledby="loan-decision" className="admin-decision min-w-0 space-y-4 lg:order-2">
          <h2 id="loan-decision" className="admin-section-title">
            Loan decision
          </h2>
          {appId && reqAmount && (
            <div className="text-sm">
              <p className="font-medium">Pending loan request</p>
              <p className="mt-1 text-muted-foreground">
                {formatInr(Number(reqAmount))} · {(reqType || "loan").replace(/_/g, " ")} ·{" "}
                {reqTenure || "12"} months
              </p>
              <p className="mt-1 break-all text-xs text-muted-foreground">Request {appId}</p>
            </div>
          )}
          {error && (
            <p role="alert" className="border-l-2 border-destructive pl-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {decisionResult && (
            <p role="status" className="flex items-start gap-2 border-l-2 border-primary pl-3 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                {decisionResult.message}
                {decisionResult.emi_paise ? ` · Monthly EMI: ${formatInr(decisionResult.emi_paise)}` : ""}
              </span>
            </p>
          )}
          <form onSubmit={(e) => void handleDecision("APPROVE", e)} className="space-y-4">
            <Field className="min-w-0 gap-1.5">
              <FieldLabel id="loan-product-label" htmlFor="review-product">
                Loan product
              </FieldLabel>
              <Select
                items={loanProducts}
                value={loanType}
                onValueChange={(value) => {
                  if (value !== null) setLoanType(value);
                }}
              >
                <SelectTrigger
                  id="review-product"
                  aria-labelledby="loan-product-label"
                  className="w-full min-w-0 data-[size=default]:h-9"
                >
                  <SelectValue>
                    {Object.hasOwn(loanProducts, loanType)
                      ? loanProducts[loanType]
                      : loanType.replace(/_/g, " ")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="start" alignItemWithTrigger={false}>
                  <SelectGroup>
                    {Object.entries(loanProducts).map(([value, label]) => (
                      <SelectItem key={value} value={value} className="min-h-9">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Field className="min-w-0 gap-1.5">
                <FieldLabel htmlFor="review-principal">Principal (₹)</FieldLabel>
                <Input
                  id="review-principal"
                  type="number"
                  value={principalInr}
                  onChange={(e) => setPrincipalInr(e.target.value)}
                  className="h-9"
                />
              </Field>
              <Field className="min-w-0 gap-1.5">
                <FieldLabel htmlFor="review-tenure">Tenure (months)</FieldLabel>
                <Input
                  id="review-tenure"
                  type="number"
                  value={tenureMonths}
                  onChange={(e) => setTenureMonths(e.target.value)}
                  className="h-9"
                />
              </Field>
              <Field className="min-w-0 gap-1.5">
                <FieldLabel htmlFor="review-rate">Rate (bps)</FieldLabel>
                <Input
                  id="review-rate"
                  type="number"
                  value={rateBps}
                  onChange={(e) => setRateBps(e.target.value)}
                  className="h-9"
                />
              </Field>
            </div>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="review-notes">Manager remarks</FieldLabel>
              <Textarea
                id="review-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add a note or condition"
                rows={2}
                className="min-h-16 resize-y"
              />
            </Field>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={actionPending}
                onClick={() =>
                  void load({
                    requested_amount_paise: Math.max(0, Math.round(Number(principalInr || 0) * 100)),
                    tenure_months: Math.max(1, Number(tenureMonths || 12)),
                    rate_bps: Math.max(100, Number(rateBps || 1250)),
                  })
                }
                className="w-full text-xs"
              >
                {loading && !submitting ? (
                  <>
                    <Spinner aria-hidden="true" /> Evaluating loan terms…
                  </>
                ) : (
                  "Evaluate loan terms"
                )}
              </Button>
              <Button type="submit" disabled={actionPending} className="flex-1">
                {submitting === "APPROVE" ? (
                  <>
                    <Spinner aria-hidden="true" /> Submitting decision…
                  </>
                ) : (
                  "Sanction and disburse"
                )}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={actionPending}
                onClick={() => void handleDecision("REJECT")}
              >
                {submitting === "REJECT" ? (
                  <>
                    <Spinner aria-hidden="true" /> Rejecting…
                  </>
                ) : (
                  "Reject"
                )}
              </Button>
            </div>
            {l3.requested_evaluation && (
              <div className="space-y-2 text-sm">
                <Separator aria-hidden="true" className="mb-3" />
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 font-semibold">
                  <span>Loan evaluation</span>
                  <span className="text-xs capitalize text-muted-foreground">
                    {l3.requested_evaluation.verdict.toLowerCase().replace(/_/g, " ")}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-muted-foreground">
                  <div>
                    Est. EMI:{" "}
                    <strong className="text-foreground">
                      {formatInr(l3.requested_evaluation.estimated_emi_paise)}/mo
                    </strong>
                  </div>
                  <div>
                    Post-Loan FOIR:{" "}
                    <strong className="text-foreground">
                      {(l3.requested_evaluation.post_loan_foir_lean * 100).toFixed(1)}%
                    </strong>
                  </div>
                  <div className="col-span-2">
                    Max Eligible Principal:{" "}
                    <strong className="text-accent-foreground">
                      {formatInr(l3.requested_evaluation.max_eligible_principal_paise)}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </form>
        </section>

        <section aria-labelledby="evidence-heading" className="@container min-w-0 space-y-2">
          <h2 id="evidence-heading" className="admin-section-title">
            Assessment evidence
          </h2>
          <Tabs defaultValue="layer3" className="min-w-0 flex-col">
            <TabsList variant="line" aria-label="Assessment evidence" className="mb-4">
              <TabsTrigger value="layer3" className="h-full">
                Scorecard &amp; offers
              </TabsTrigger>
              <TabsTrigger value="layer2" className="h-full">
                Income
              </TabsTrigger>
              <TabsTrigger value="layer1" className="h-full">
                Fraud signals
              </TabsTrigger>
            </TabsList>

            <TabsContent value="layer3">
              <div className="grid min-w-0 gap-6 @3xl:grid-cols-2">
                <Card variant="flat">
                  <CardHeader>
                    <h3 className="flex items-center gap-2 text-base font-semibold">
                      Algo 12: {l3.algo_12_finreglab_scorecard.name}
                    </h3>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                      <div className="min-w-0">
                        <div className="text-muted-foreground">FOIR (vs Lean Floor)</div>
                        <div className="mt-0.5 font-mono font-semibold">
                          {(l3.algo_12_finreglab_scorecard.foir_lean * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-muted-foreground">ADB Cushion Ratio</div>
                        <div className="mt-0.5 font-mono font-semibold">
                          {l3.algo_12_finreglab_scorecard.adb_cushion_ratio}x
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-muted-foreground">Failed NACH Bounces</div>
                        <div className="mt-0.5 font-mono font-semibold">
                          {l3.algo_12_finreglab_scorecard.failed_nach_count}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-muted-foreground">Max DPD / Bureau Enq</div>
                        <div className="mt-0.5 font-mono font-semibold">
                          {l3.algo_12_finreglab_scorecard.max_dpd} DPD ·{" "}
                          {l3.algo_12_finreglab_scorecard.recent_bureau_enquiries} Enq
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
                          className={`flex items-start gap-2 border-t py-2 text-sm ${
                            rc.severity === "critical"
                              ? "text-destructive"
                              : rc.severity === "warning"
                                ? "text-foreground"
                                : "text-muted-foreground"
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
                            <span className="font-mono text-[11px] font-semibold">{rc.code}</span> —{" "}
                            {rc.detail}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card variant="flat">
                  <CardHeader>
                    <h3 className="text-base font-semibold">Recommended loan products</h3>
                  </CardHeader>
                  <CardContent>
                    {l3.recommended_loans.length === 0 ? (
                      <div className="border-l-2 border-destructive pl-3 text-sm text-destructive">
                        No loan products recommended due to high risk / open conflict / delinquent loan.
                      </div>
                    ) : (
                      <div className="space-y-0">
                        {l3.recommended_loans.map((offer) => (
                          <Button
                            variant="ghost"
                            key={offer.loan_type}
                            type="button"
                            onClick={() => {
                              setLoanType(offer.loan_type);
                              setPrincipalInr(String(Math.round(offer.recommended_principal_paise / 100)));
                              setTenureMonths(String(offer.tenure_months));
                              setRateBps(String(offer.rate_bps));
                            }}
                            className="block h-auto w-full rounded-none border-0 border-b px-0 py-3 text-left whitespace-normal"
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <span className="font-semibold">{offer.title}</span>
                              <span className="font-mono text-xs font-semibold text-foreground">
                                {formatInr(offer.recommended_principal_paise)}
                              </span>
                            </div>
                            <div className="mt-1 text-xs text-muted-foreground">
                              {offer.tenure_months} months · {(offer.rate_bps / 100).toFixed(2)}% p.a. · Est.
                              EMI {formatInr(offer.estimated_emi_paise)}
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground">{offer.rationale}</p>
                          </Button>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="layer2">
              <div className="grid min-w-0 gap-6 @3xl:grid-cols-2">
                <Card variant="flat">
                  <CardHeader>
                    <h3 className="text-base font-semibold">Purified monthly income</h3>
                  </CardHeader>
                  <CardContent>
                    <ChartContainer
                      config={
                        {
                          income: { label: "Purified Income (₹)", color: "var(--chart-1)" },
                        } satisfies ChartConfig
                      }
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
                        <ReferenceLine
                          y={Math.round(l2.lean_month_floor_paise / 100)}
                          stroke="var(--chart-2)"
                          strokeDasharray="4 4"
                        />
                        <Bar dataKey="income" fill="var(--chart-1)" />
                      </BarChart>
                    </ChartContainer>
                  </CardContent>
                </Card>

                <Card variant="flat">
                  <CardHeader>
                    <h3 className="text-base font-semibold">Income and consumption signals</h3>
                  </CardHeader>
                  <CardContent className="divide-y text-sm">
                    <div className="py-2 first:pt-0">
                      <div className="font-semibold">Algo 6: {l2.algo_6_verifiability_tiers.name}</div>
                      <div className="mt-1 text-muted-foreground">
                        Tier 1:{" "}
                        <strong>{formatInr(l2.algo_6_verifiability_tiers.tier1_verified_paise)}</strong> ·
                        Tier 2:{" "}
                        <strong>{formatInr(l2.algo_6_verifiability_tiers.tier2_corroborated_paise)}</strong> ·
                        Tier 3: <strong>{formatInr(l2.algo_6_verifiability_tiers.tier3_capped_paise)}</strong>
                      </div>
                    </div>
                    <div className="py-2 first:pt-0">
                      <div className="font-semibold">Algo 7: {l2.algo_7_empirical_bayes.name}</div>
                      <div className="mt-1 text-muted-foreground">
                        Cohort ({l2.algo_7_empirical_bayes.cohort}) Prior:{" "}
                        <strong>{formatInr(l2.algo_7_empirical_bayes.cohort_prior_paise)}</strong> ·
                        Posterior:{" "}
                        <strong>{formatInr(l2.algo_7_empirical_bayes.posterior_mean_paise)}</strong>
                      </div>
                    </div>
                    <div className="py-2 first:pt-0">
                      <div className="font-semibold">Algo 10: {l2.algo_10_consumption_regularity.name}</div>
                      <div className="mt-1 text-muted-foreground">
                        Essential Spend:{" "}
                        <strong>{formatInr(l2.algo_10_consumption_regularity.essential_spend_paise)}</strong>{" "}
                        · Regularity: <strong>{l2.algo_10_consumption_regularity.regularity_score}</strong>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="layer1">
              <div className="grid min-w-0 gap-6 @3xl:grid-cols-2">
                <Card variant="flat">
                  <CardHeader>
                    <h3 className="flex flex-wrap items-baseline justify-between gap-x-2 text-base font-semibold">
                      <span>Graph Fraud &amp; Anomaly Signals (Algos 1–5)</span>
                      <span
                        className={
                          l1.composite_fraud_risk >= 0.45
                            ? "text-xs font-medium text-destructive"
                            : "text-xs font-medium text-muted-foreground"
                        }
                      >
                        Risk: {l1.composite_fraud_risk} ({l1.fraud_verdict})
                      </span>
                    </h3>
                  </CardHeader>
                  <CardContent className="divide-y text-sm">
                    <div className="py-2 first:pt-0">
                      <div className="flex justify-between font-semibold">
                        <span>Algo 1: FlowScope</span>
                        <span>{l1.algo_1_flowscope.score}</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        24h Sweeps: {l1.algo_1_flowscope.pass_through_count} · Out/In:{" "}
                        {l1.algo_1_flowscope.overall_outflow_inflow_ratio}
                      </p>
                    </div>
                    <div className="py-2 first:pt-0">
                      <div className="flex justify-between font-semibold">
                        <span>Algo 4: MAD Cash-Stuffing</span>
                        <span>{l1.algo_4_mad_cash_stuffing.score}</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        CDM Spikes: {l1.algo_4_mad_cash_stuffing.cdm_spike_count} · Z-Score:{" "}
                        {l1.algo_4_mad_cash_stuffing.mad_z_score}
                      </p>
                    </div>
                    <div className="py-2 first:pt-0">
                      <div className="flex justify-between font-semibold">
                        <span>Algo 5: Berg Digital Footprint</span>
                        <span>{l1.algo_5_berg_digital_footprint.score}</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        Shared Devices: {l1.algo_5_berg_digital_footprint.shared_device_persons} · Geo Jumps:{" "}
                        {l1.algo_5_berg_digital_footprint.geo_jump_count}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                <Card variant="flat">
                  <CardHeader>
                    <h3 className="flex flex-wrap items-baseline justify-between gap-x-2 text-base font-semibold">
                      <span>Algo 2: Temporal Cycles</span>
                      <span
                        className={
                          l1.algo_2_temporal_cycles.cycle_count > 0
                            ? "text-xs font-medium text-destructive"
                            : "text-xs font-medium text-muted-foreground"
                        }
                      >
                        {l1.algo_2_temporal_cycles.cycle_count} Cycles
                      </span>
                    </h3>
                  </CardHeader>
                  <CardContent className="text-xs">
                    {l1.algo_2_temporal_cycles.samples.length === 0 ? (
                      <div className="text-sm text-muted-foreground">
                        No circular A → B → C → A round-tripping cycles detected.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {l1.algo_2_temporal_cycles.samples.map((c, idx) => (
                          <div key={idx} className="border-l-2 border-destructive pl-3 text-destructive">
                            <div className="font-mono font-semibold">{c.path.join(" → ")}</div>
                            <div className="mt-1">
                              Amount: {formatInr(c.amount_paise)} · {c.delta_hours} hrs
                            </div>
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
      </div>

      <section aria-labelledby="algorithms-heading">
        <Separator aria-hidden="true" className="mb-4" />
        <h2 id="algorithms-heading" className="admin-section-title mb-3">
          Algorithm results
        </h2>
        <Table aria-label="Algorithm results" className="admin-stack min-w-[44rem]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-12">No.</TableHead>
              <TableHead>Algorithm</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>Model role</TableHead>
              <TableHead>Observations</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(
              [
                {
                  id: 1,
                  title: "FlowScope Pass-Through",
                  metric: `Score ${l1.algo_1_flowscope.score}`,
                  sub: `${l1.algo_1_flowscope.pass_through_count} 24h sweeps`,
                  alert: l1.algo_1_flowscope.score >= 0.4,
                },
                {
                  id: 2,
                  title: "Temporal Graph Cycles",
                  metric: `${l1.algo_2_temporal_cycles.cycle_count} Cycles`,
                  sub: `Score ${l1.algo_2_temporal_cycles.score} (<=7d)`,
                  alert: l1.algo_2_temporal_cycles.cycle_count > 0,
                },
                {
                  id: 3,
                  title: "1–2 Hop Neighborhood",
                  metric: `Score ${l1.algo_3_neighborhood_gcn.score}`,
                  sub: `${l1.algo_3_neighborhood_gcn.suspect_neighbor_vpas.length} suspect VPAs`,
                  alert: l1.algo_3_neighborhood_gcn.score >= 0.4,
                },
                {
                  id: 4,
                  title: "MAD Cash-Stuffing",
                  metric: `Z = ${l1.algo_4_mad_cash_stuffing.mad_z_score}`,
                  sub: `${l1.algo_4_mad_cash_stuffing.cdm_spike_count} CDM spikes`,
                  alert: l1.algo_4_mad_cash_stuffing.score >= 0.4,
                },
                {
                  id: 5,
                  title: "Berg Digital Footprint",
                  metric: `Score ${l1.algo_5_berg_digital_footprint.score}`,
                  sub: `${l1.algo_5_berg_digital_footprint.shared_device_persons} shared dev · ${l1.algo_5_berg_digital_footprint.geo_jump_count} geo`,
                  alert: l1.algo_5_berg_digital_footprint.score >= 0.4,
                },
                {
                  id: 6,
                  title: "Verifiability Tiers",
                  metric: formatInr(l2.algo_6_verifiability_tiers.tier1_verified_paise),
                  sub: `HHI ${l2.hhi} · Tier 1 verified`,
                  alert: false,
                },
                {
                  id: 7,
                  title: "Empirical Bayes",
                  metric: formatInr(l2.algo_7_empirical_bayes.posterior_mean_paise),
                  sub: `Weight w=${l2.algo_7_empirical_bayes.eb_weight}`,
                  alert: false,
                },
                {
                  id: 8,
                  title: "CQR Quantile Band",
                  metric: `${formatInr(l2.cqr_interval_paise[0])}–${formatInr(l2.cqr_interval_paise[1])}`,
                  sub: `ISI ${l2.isi}`,
                  alert: false,
                },
                {
                  id: 9,
                  title: "Adaptive Conformal",
                  metric: `${formatInr(l2.lean_month_floor_paise)}/mo`,
                  sub: `λ=${l2.algo_9_non_exchangeable_conformal.decay_lambda} lean floor`,
                  alert: false,
                },
                {
                  id: 10,
                  title: "Consumption Regularity",
                  metric: `Score ${l2.algo_10_consumption_regularity.regularity_score}`,
                  sub: `${(l2.algo_10_consumption_regularity.essential_ratio * 100).toFixed(0)}% essential`,
                  alert: false,
                },
                {
                  id: 11,
                  title: "SHG & Social Network",
                  metric: `Score ${l3.algo_11_social_network.network_score}`,
                  sub: `${l3.algo_11_social_network.active_shg_memberships} SHG · ${l3.algo_11_social_network.unique_counterparties} CPs`,
                  alert: false,
                },
                {
                  id: 12,
                  title: "FinRegLab Scorecard",
                  metric: `${l3.scorecard_points} pts (${l3.risk_grade})`,
                  sub: `PD ${(l3.calibrated_pd * 100).toFixed(2)}%`,
                  alert: l3.decision === "REJECT",
                },
              ] as const
            ).map((algorithm) => (
              <TableRow key={algorithm.id} className="focus-within:bg-muted/50">
                <TableCell data-label="No." className="text-muted-foreground tabular-nums">
                  {algorithm.id}
                </TableCell>
                <TableCell data-label="Algorithm">
                  <Link
                    to={`/admin/customers/${personId}/algos/${algorithm.id}${search}`}
                    aria-label={`Inspect ${algorithm.title}`}
                    className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
                  >
                    {algorithm.title} <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </Link>
                </TableCell>
                <TableCell
                  data-label="Result"
                  className={`tabular-nums ${algorithm.alert ? "font-medium text-destructive" : ""}`}
                >
                  {algorithm.metric}
                </TableCell>
                <TableCell data-label="Model role" className="whitespace-normal">
                  {algorithmImpact(algorithm.id, data).rule}
                </TableCell>
                <TableCell data-label="Observations" className="text-muted-foreground">
                  {algorithm.sub}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <ObsidianGraphView
        graph={data.graph_data}
        action={
          <Link
            to={`/admin/customers/${personId}/level2${search}`}
            className={buttonVariants({ className: "admin-request h-10 rounded-full px-4" })}
          >
            Explore two-hop network <ArrowRight className="size-4" />
          </Link>
        }
      />
    </div>
  );
}
