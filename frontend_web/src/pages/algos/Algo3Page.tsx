import { ArrowUpRight } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { MetricTile, SectionCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";
import { RiskBreakdown, TransferPaths, TwoHopCalculation } from "./TwoHopEvidence";

export function Algo3Page() {
  const { personId } = useParams();
  const { search } = useLocation();
  return (
    <AlgoPageShell
      algoId={3}
      layerLabel="Layer 1 · Fraud detection"
      paper="LAS-GNN · LineMVGNN · AMLPD · CARE-GNN"
      title="Two-hop transaction risk"
      why="Follows payments of ₹5,000 or more from the applicant to a recipient, then checks where the recipient sent money over the next 24 hours."
      realLifeDanger="A recipient may pass money on quickly, even when it never returns to the applicant. Review the amounts, timing and shared destinations before drawing conclusions."
    >
      {(data) => {
        const algo = data.layer1_fraud.algo_3_neighborhood_gcn;
        return (
          <>
            <dl aria-label="Applicant metrics" className="admin-metrics">
              <MetricTile
                label="Two-hop risk score"
                value={String(algo.score)}
                tone={algo.score >= 0.4 ? "bad" : "good"}
              />
              <MetricTile label="Rapid transfers" value={String(algo.hop2_passthrough_count ?? "—")} />
              <MetricTile label="Diffused risk" value={String(algo.ppr_risk ?? "—")} />
              <MetricTile label="Transactions reviewed" value={String(algo.hop2_txn_count ?? "—")} />
            </dl>
            <TwoHopCalculation data={data} />
            <RiskBreakdown algo={algo} />
            <Link
              className={buttonVariants({ variant: "outline", className: "rounded-full" })}
              to={`/admin/customers/${personId}/level2${search}`}
            >
              Explore two-hop network <ArrowUpRight />
            </Link>
            <TransferPaths algo={algo} />
            <SectionCard title="Payment addresses for review">
              <div className="grid gap-6 sm:grid-cols-2">
                <AddressList title="Flagged neighbors" addresses={algo.suspect_neighbor_vpas} />
                <AddressList title="Shared external destinations" addresses={algo.shared_external_sinks} />
              </div>
            </SectionCard>
          </>
        );
      }}
    </AlgoPageShell>
  );
}

function AddressList({ title, addresses }: { title: string; addresses?: string[] }) {
  return (
    <div className="min-w-0 text-sm">
      <h3 className="mb-2 font-medium">
        {title} {addresses && `(${addresses.length})`}
      </h3>
      {addresses?.length ? (
        <ul className="divide-y">
          {addresses.map((address) => (
            <li key={address} className="py-2 font-mono [overflow-wrap:anywhere]">
              {address}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">
          {addresses ? "None found." : "Unavailable for this assessment."}
        </p>
      )}
    </div>
  );
}
