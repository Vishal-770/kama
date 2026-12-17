import { ArrowRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInr, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, SectionCard } from "./AlgoCharts";
import { AlgorithmCalculation } from "./AlgorithmCalculation";
import { fraudPenaltyCap, fraudWeights } from "./algorithmWeights";

type Risk = AssessmentResponse["layer1_fraud"]["algo_3_neighborhood_gcn"];

export function RiskBreakdown({ algo }: { algo: Risk }) {
  return (
    <HorizontalBarChart
      title="Network risk signals"
      maxOverride={1}
      items={[
        { label: "Two-hop risk score", value: algo.score, formatted: String(algo.score) },
        {
          label: "Personalized PageRank risk",
          value: algo.ppr_risk ?? 0,
          formatted: algo.ppr_risk?.toString() ?? "Unavailable",
        },
        {
          label: "Flagged neighbor share",
          value: algo.neighbor_risk_ratio,
          formatted: (algo.neighbor_risk_ratio * 100).toFixed(1) + "%",
        },
      ]}
    />
  );
}

export function TransferPaths({ algo }: { algo: Risk }) {
  const paths = algo.hop2_paths_sample ?? [];
  return (
    <SectionCard title="Rapid transfers">
      <p className="text-sm leading-relaxed text-muted-foreground">
        A match requires a payment of at least ₹5,000 followed by a transfer of 80–105% of that amount within
        24 hours.
        {paths.length > 0 &&
          ` Showing ${paths.length} of ${algo.hop2_passthrough_count ?? paths.length} matching paths.`}
      </p>
      {paths.length === 0 ? (
        <p className="mt-4 text-sm">
          {algo.hop2_passthrough_count === 0
            ? "No transfers met these conditions."
            : "No sample paths are available."}
        </p>
      ) : (
        <Table aria-label="Rapid transfer paths" className="admin-stack mt-4">
          <TableHeader>
            <TableRow>
              <TableHead>Recipient and destination</TableHead>
              <TableHead>Sent</TableHead>
              <TableHead>Forwarded</TableHead>
              <TableHead>Share forwarded</TableHead>
              <TableHead className="text-right">Elapsed time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paths.map((p, i) => (
              <TableRow key={i}>
                <TableCell
                  data-label="Recipient and destination"
                  className="col-span-2 w-2/5 whitespace-normal max-[850px]:w-auto"
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{p.hop1_vpa}</span>
                    <ArrowRight aria-hidden className="size-4 shrink-0 text-primary" />
                    <span className="sr-only">to</span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{p.hop2_target}</span>
                  </span>
                </TableCell>
                <TableCell data-label="Sent" className="tabular-nums">
                  {formatInr(p.hop1_amount_paise)}
                </TableCell>
                <TableCell data-label="Forwarded" className="tabular-nums">
                  {formatInr(p.hop2_amount_paise)}
                </TableCell>
                <TableCell data-label="Share forwarded" className="tabular-nums">
                  {(p.retention_ratio * 100).toFixed(1)}%
                </TableCell>
                <TableCell data-label="Elapsed time" className="text-right tabular-nums">
                  {p.delta_hours} h
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

export function TwoHopCalculation({ data }: { data: AssessmentResponse }) {
  const algo = data.layer1_fraud.algo_3_neighborhood_gcn;
  const weight = fraudWeights[3] / 100;
  return (
    <AlgorithmCalculation
      id={3}
      assessment={data}
      equations={[
        {
          label: "Diffused risk P from seed risk S and rapid transfer rate M",
          math: String.raw`\begin{aligned}P &= \min(1,\,0.85B)\\ B &= 0.55S + 0.45M\end{aligned}`,
        },
        {
          label: "Exposure E from neighbor risk N and destination spread D",
          math: String.raw`E = \max(N,D)`,
        },
        {
          label: "Two-hop score R",
          math: String.raw`\begin{aligned}R &= \min(1,\,T)\\T &= 0.45M + 0.35P\\ &\quad + 0.20E\end{aligned}`,
        },
        {
          label: "Contribution to the scorecard",
          math: String.raw`\Delta = -${fraudPenaltyCap} \times ${weight.toFixed(2)} \times R`,
        },
      ]}
      applied={`The model weights the rapid transfer rate at 45%, diffused risk at 35% and exposure at 20%. The applicant’s score of ${algo.score} contributes ${(algo.score * weight).toFixed(3)} to composite fraud risk.`}
      inputs={[
        { label: "Internal payment addresses", value: String(algo.hop1_internal_vpas ?? "—") },
        { label: "Distinct destinations", value: String(algo.hop2_unique_targets ?? "—") },
        { label: "Shared external destinations", value: String(algo.shared_external_sinks?.length ?? "—") },
        { label: "Rapid transfers", value: String(algo.hop2_passthrough_count ?? "—") },
        { label: "Diffused risk (P)", value: String(algo.ppr_risk ?? "—") },
        { label: "Two-hop score (R)", value: String(algo.score) },
        { label: "Fraud model weight", value: fraudWeights[3] + "%" },
      ]}
    />
  );
}
