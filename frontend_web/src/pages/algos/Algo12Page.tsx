import { Area, AreaChart, CartesianGrid, ReferenceDot, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { scorecardCaps } from "./algorithmWeights";
import { formatInr } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { AlgoPageShell } from "./AlgoPageShell";

function formatPoints(points: number) {
  const amount = Math.abs(points).toFixed(2);
  return `${points < 0 ? "−" : points > 0 ? "+" : ""}${amount} pts`;
}

export function Algo12Page() {
  return (
    <AlgoPageShell
      algoId={12}
      layerLabel="Layer 3 · Underwriting"
      paper="FinRegLab (2019–2023) + Isotonic Calibration"
      title="FinRegLab Cash-Flow Scorecard & Isotonic PD"
      why="Starts at 52 points and adjusts for cash-flow stability, liquidity, social signals, repayment problems, identity checks, and fraud risk. The final score maps to a probability of default."
      realLifeDanger="The score determines the grade unless a rejection rule takes precedence. The loan-sizing calculation separately limits the monthly instalment based on lean-month income and existing obligations."
    >
      {(data) => {
        const algo = data.layer3_underwriting.algo_12_finreglab_scorecard;
        const l2 = data.layer2_income;
        const l1 = data.layer1_fraud;
        const underwriting = data.layer3_underwriting;
        const grade = underwriting.risk_grade;
        const fullKyc = data.person.kyc_level === "full";
        const verifiedGst = data.businesses.some(
          (business) =>
            business.verification_status === "simulated_verified" && business.gst_status === "active",
        );
        const foirPenalty = algo.foir_lean > 0.55 ? -18 : algo.foir_lean > 0.35 ? -8 : 0;
        const factors = [
          {
            label: "Income stability",
            observed: String(l2.isi),
            rule: `Index × ${scorecardCaps.stability}`,
            points: Math.min(scorecardCaps.stability, l2.isi * scorecardCaps.stability),
          },
          {
            label: "Liquidity cushion",
            observed: `${algo.adb_cushion_ratio}×`,
            rule: `Ratio × 2.5, capped at +${scorecardCaps.liquidity}`,
            points: Math.min(scorecardCaps.liquidity, algo.adb_cushion_ratio * 2.5),
          },
          {
            label: "Consumption regularity",
            observed: String(l2.algo_10_consumption_regularity.regularity_score),
            rule: `Regularity × ${scorecardCaps.consumption}`,
            points: Math.min(
              scorecardCaps.consumption,
              l2.algo_10_consumption_regularity.regularity_score * scorecardCaps.consumption,
            ),
          },
          {
            label: "Social network",
            observed: String(underwriting.algo_11_social_network.network_score),
            rule: `Network score × ${scorecardCaps.network}`,
            points: Math.min(
              scorecardCaps.network,
              underwriting.algo_11_social_network.network_score * scorecardCaps.network,
            ),
          },
          {
            label: "Full KYC",
            observed: fullKyc ? "Yes" : "No",
            rule: "+6 for full KYC",
            points: fullKyc ? 6 : 0,
          },
          {
            label: "Verified active GST",
            observed: verifiedGst ? "Yes" : "No",
            rule: "+6 for an active verified record",
            points: verifiedGst ? 6 : 0,
          },
          {
            label: "FOIR",
            observed: `${(algo.foir_lean * 100).toFixed(1)}%`,
            rule: "−8 above 35%, or −18 above 55%",
            points: foirPenalty,
          },
          {
            label: "Failed NACH debits",
            observed: String(algo.failed_nach_count),
            rule: "−7.5 per failed debit",
            points: -7.5 * algo.failed_nach_count,
          },
          {
            label: "Days past due",
            observed: String(algo.max_dpd),
            rule: "−0.55 per day, capped at −28",
            points: -Math.min(28, algo.max_dpd * 0.55),
          },
          {
            label: "Overdue card cycles",
            observed: "Unavailable",
            rule: "−10 per overdue cycle",
            points: null,
          },
          {
            label: "Open identity conflicts",
            observed: String(algo.open_identity_conflicts),
            rule: "−22 per conflict",
            points: -22 * algo.open_identity_conflicts,
          },
          {
            label: "Recent bureau enquiries",
            observed: String(algo.recent_bureau_enquiries),
            rule: "−3.5 per enquiry above two",
            points: -3.5 * Math.max(0, algo.recent_bureau_enquiries - 2),
          },
          {
            label: "Composite fraud risk",
            observed: String(l1.composite_fraud_risk),
            rule: "−45 × composite risk",
            points: -45 * l1.composite_fraud_risk,
          },
        ];
        const rejectionGates = [
          { label: "Composite fraud risk ≥ 0.45", hit: l1.composite_fraud_risk >= 0.45 },
          { label: "Any open identity conflict", hit: algo.open_identity_conflicts > 0 },
          { label: "Loan ≥ 30 days past due", hit: algo.max_dpd >= 30 },
        ];
        const pdPct = (algo.calibrated_pd * 100).toFixed(2);

        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="Scorecard / Grade"
                value={`${algo.scorecard_points} (${data.layer3_underwriting.risk_grade})`}
                tone={grade === "A" ? "good" : grade === "B" ? "warn" : "bad"}
              />
              <MetricTile
                label="Calibrated PD"
                value={`${pdPct}%`}
                tone={algo.calibrated_pd < 0.08 ? "good" : "bad"}
              />
              <MetricTile label="ADB Cushion Ratio" value={`${algo.adb_cushion_ratio}x`} />
              <MetricTile
                label="Max Safe EMI"
                value={`${formatInr(data.layer3_underwriting.max_safe_emi_paise)}/mo`}
                tone="good"
              />
            </dl>

            <AlgorithmCalculation
              id={12}
              assessment={data}
              equations={[
                {
                  label: "Scorecard points (C = credits, D = deductions)",
                  math: String.raw`S=\operatorname{clip}_{[0,100]}(52+C-D)`,
                },
                {
                  label: "Fixed obligations to income (O = monthly obligations)",
                  math: String.raw`\mathrm{FOIR}=\frac{O}{\max(1,\,L)}`,
                },
                {
                  label: "Monthly instalment limit before a rejection override",
                  math: String.raw`\mathrm{EMI}_{\max}=\max(0,\ 0.45L-O)`,
                },
                {
                  label: "Linear interpolation between calibration anchors",
                  math: String.raw`\mathrm{PD}(S)=p_0+\frac{S-s_0}{s_1-s_0}(p_1-p_0)`,
                },
                {
                  label: "Applicant FOIR using monthly amounts in rupees",
                  math: String.raw`\frac{${(algo.existing_obligations_paise / 100).toFixed(2)}}{${(Math.max(1, l2.lean_month_floor_paise) / 100).toFixed(2)}}\approx${(algo.foir_lean * 100).toFixed(1)}\%`,
                },
              ]}
              applied={`The engine reports ${algo.scorecard_points} points out of 100, ${pdPct}% probability of default, and a safe monthly instalment of ${formatInr(data.layer3_underwriting.max_safe_emi_paise)}. A rejection sets the instalment limit to zero.`}
              inputs={[
                { label: "Lean-month income floor (L)", value: formatInr(l2.lean_month_floor_paise) },
                { label: "Existing monthly obligations", value: formatInr(algo.existing_obligations_paise) },
                { label: "FOIR against the income floor", value: `${(algo.foir_lean * 100).toFixed(1)}%` },
                { label: "Applicant grade", value: grade },
              ]}
            />

            <div className="grid gap-6 xl:grid-cols-2">
              <HorizontalBarChart
                title="Factors with the largest reported score changes"
                items={factors
                  .flatMap(({ label, points }) =>
                    points
                      ? [
                          {
                            label,
                            value: points,
                            formatted: formatPoints(points),
                            color: points < 0 ? "var(--destructive)" : "var(--chart-1)",
                          },
                        ]
                      : [],
                  )
                  .sort((first, second) => Math.abs(second.value) - Math.abs(first.value))
                  .slice(0, 6)}
              />

              <SectionCard title="Score to probability of default">
                <ChartContainer
                  config={
                    { pd: { label: "Calibrated PD (%)", color: "var(--chart-4)" } } satisfies ChartConfig
                  }
                  className="h-[230px] w-full"
                >
                  <AreaChart
                    data={[
                      { score: 0, pd: 85.0 },
                      { score: 25, pd: 62.0 },
                      { score: 45, pd: 34.0 },
                      { score: 60, pd: 16.0 },
                      { score: 75, pd: 6.5 },
                      { score: 88, pd: 2.2 },
                      { score: 100, pd: 0.8 },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="score" type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} unit="%" />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Area
                      type="linear"
                      isAnimationActive={false}
                      dataKey="pd"
                      stroke="var(--chart-4)"
                      fill="var(--chart-4)"
                      fillOpacity={0.25}
                      strokeWidth={2.5}
                    />
                    <ReferenceDot
                      x={algo.scorecard_points}
                      y={Number(pdPct)}
                      r={6}
                      fill="var(--primary)"
                      stroke="var(--foreground)"
                    />
                  </AreaChart>
                </ChartContainer>
                <p className="mt-2 text-xs text-muted-foreground">
                  The marker shows the applicant at {algo.scorecard_points} points and {pdPct}% probability of
                  default.
                </p>
              </SectionCard>
            </div>

            <SectionCard title="Scorecard factor weights">
              <Table aria-label="Scorecard factor weights" className="admin-stack min-w-[33rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Factor</TableHead>
                    <TableHead>Observed</TableHead>
                    <TableHead>Weight or rule</TableHead>
                    <TableHead className="text-right">Impact</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {factors.map((factor) => (
                    <TableRow key={factor.label}>
                      <TableCell data-label="Factor" className="font-medium">
                        {factor.label}
                      </TableCell>
                      <TableCell data-label="Observed" className="tabular-nums">
                        {factor.observed}
                      </TableCell>
                      <TableCell data-label="Weight or rule">{factor.rule}</TableCell>
                      <TableCell data-label="Impact" className="text-right tabular-nums">
                        {factor.points === null ? "—" : formatPoints(factor.points)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                The assessment does not return the count of overdue card cycles. The final reported score
                includes all engine inputs and rounding.
              </p>
            </SectionCard>

            <SectionCard title="Automatic rejection checks">
              <dl className="divide-y">
                {rejectionGates.map((gate) => (
                  <div
                    key={gate.label}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"
                  >
                    <dt>{gate.label}</dt>
                    <dd className={gate.hit ? "font-medium text-destructive" : "text-muted-foreground"}>
                      {gate.hit ? "Triggered" : "Clear"}
                    </dd>
                  </div>
                ))}
              </dl>
            </SectionCard>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
