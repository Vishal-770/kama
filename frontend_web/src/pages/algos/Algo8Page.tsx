import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { adminService, formatInr, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo8Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const isi = snap?.layer2_income.algo_8_cqr.isi ?? 0;

  return (
    <AlgoPageShell
      algoId={8}
      layerLabel="Layer 2 · Income & Volatility"
      paper="Romano, Patterson & Candes, NeurIPS 2019"
      title="Conformalized Quantile Regression (CQR)"
      scoreLabel={`ISI ${isi}`}
      scoreTone={isi >= 0.7 ? "good" : isi >= 0.45 ? "warn" : "bad"}
      why="Produces finite-sample, distribution-free income intervals [Q20 - q, Q80 + q] that widen automatically for volatile earners."
      realLifeDanger="Average income hides lean months; CQR guarantees the true income range with calibrated uncertainty."
    >
      {(data) => {
        const algo = data.layer2_income.algo_8_cqr;
        const series = data.layer2_income.monthly_series;
        const maxVal = Math.max(...series.map((s) => s.purified_paise), algo.conformal_band_paise[1], 1);

        return (
          <>
            <StepMathCard
              generalFormula="C(x) = [ Q_0.20(x) - q , Q_0.80(x) + q ]  ;  ISI = max(0, 1 - std(Y) / mean(Y))"
              substitutedFormula={`C(x) = [ ${formatInr(algo.conformal_band_paise[0])} , ${formatInr(algo.conformal_band_paise[1])} ]  ;  Q50 = ${formatInr(algo.q50_paise)}  ;  ISI = ${algo.isi}`}
              steps={[
                { label: "Q20 Lower Quantile", value: formatInr(algo.q20_paise) },
                { label: "Q50 Median", value: formatInr(algo.q50_paise) },
                { label: "Q80 Upper Quantile", value: formatInr(algo.q80_paise) },
                { label: "Stability (ISI)", value: String(algo.isi) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Conformal Lower" value={formatInr(algo.conformal_band_paise[0])} />
              <MetricTile label="Median (Q50)" value={formatInr(algo.q50_paise)} tone="good" />
              <MetricTile label="Conformal Upper" value={formatInr(algo.conformal_band_paise[1])} />
              <MetricTile label="Stability (ISI)" value={String(algo.isi)} tone={algo.isi >= 0.7 ? "good" : "warn"} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <HorizontalBarChart
                title="Quantile & Conformal Band Bounds"
                maxOverride={maxVal}
                items={[
                  { label: "Conformal Lower Bound", value: algo.conformal_band_paise[0], formatted: formatInr(algo.conformal_band_paise[0]), color: "#f59e0b" },
                  { label: "Q20 Quantile", value: algo.q20_paise, formatted: formatInr(algo.q20_paise), color: "#64748b" },
                  { label: "Q50 Median", value: algo.q50_paise, formatted: formatInr(algo.q50_paise), color: "#0f2942" },
                  { label: "Q80 Quantile", value: algo.q80_paise, formatted: formatInr(algo.q80_paise), color: "#3b82f6" },
                  { label: "Conformal Upper Bound", value: algo.conformal_band_paise[1], formatted: formatInr(algo.conformal_band_paise[1]), color: "#10b981" },
                ]}
              />

              <SectionCard title="Monthly Income Series vs CQR Band (Recharts)">
                <ChartContainer
                  config={{ income: { label: "Purified Income (₹)", color: "var(--chart-1)" } } satisfies ChartConfig}
                  className="h-[230px] w-full"
                >
                  <BarChart
                    data={series.map((m) => ({
                      month: m.month,
                      income: Math.round(m.purified_paise / 100),
                    }))}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ReferenceLine y={Math.round(algo.conformal_band_paise[0] / 100)} stroke="var(--chart-5)" strokeDasharray="4 4" />
                    <ReferenceLine y={Math.round(algo.conformal_band_paise[1] / 100)} stroke="var(--chart-2)" strokeDasharray="4 4" />
                    <Bar dataKey="income" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
