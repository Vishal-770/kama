import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Activity, Network, Route, ScanLine } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { AssessmentLoading } from "../components/AdminLoading";
import { AdminMetrics } from "../components/AdminMetrics";
import { ObsidianGraphView } from "../components/ObsidianGraphView";
import { adminService, type AssessmentResponse } from "../services/adminService";
import { DonutChart } from "./algos/AlgoCharts";
import { RiskBreakdown, TransferPaths, TwoHopCalculation } from "./algos/TwoHopEvidence";
import { algorithmImpact } from "./algos/algorithmWeights";

export function Level2GraphPage() {
  const { personId } = useParams<{ personId: string }>();
  const { search } = useLocation();
  const customer = `/admin/customers/${personId}`;
  const [data, setData] = useState<AssessmentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!personId) return;
    setLoading(true);
    setError("");
    adminService
      .getAssessment(personId)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load Level-2 analysis."))
      .finally(() => setLoading(false));
  }, [personId]);

  const back = (
    <Link
      className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2" })}
      to={customer + search}
    >
      <ArrowLeft /> Applicant overview
    </Link>
  );
  if (loading && !data)
    return (
      <div className="pt-6">
        <AssessmentLoading withHeading />
      </div>
    );
  if (!data)
    return (
      <div className="space-y-4 pt-6">
        {back}
        <p role="alert" className="text-sm text-destructive">
          {error || "Customer not found."}
        </p>
      </div>
    );

  const algo = data.layer1_fraud.algo_3_neighborhood_gcn;
  const hop1 = data.graph_data.nodes.filter((n) => n.type === "counterparty").length;
  const hop2 = data.graph_data.nodes.filter((n) => n.type === "hop2_counterparty").length;
  return (
    <div className="space-y-7">
      <header className="admin-hero admin-inverse">
        {back}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-2 text-muted-foreground">Layer 1 · Algorithm 3 · {data.person.full_name}</p>
            <h1 className="admin-title">Two-hop transaction network</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Trace payments from the applicant to direct recipients and see where those recipients sent funds
              next.
            </p>
          </div>
          <Link
            className={buttonVariants({ className: "admin-request h-10 rounded-full px-4" })}
            to={customer + "/algos/3" + search}
          >
            View Algorithm 3 <ArrowUpRight />
          </Link>
        </div>
      </header>
      <AdminMetrics
        items={[
          {
            icon: Activity,
            label: "Two-hop risk score",
            value: algo.score,
            detail: algorithmImpact(3, data).result,
          },
          { icon: ScanLine, label: "Transactions reviewed", value: algo.hop2_txn_count ?? "—" },
          { icon: Route, label: "Rapid transfers", value: algo.hop2_passthrough_count ?? "—" },
          { icon: Network, label: "Diffused risk", value: algo.ppr_risk ?? "—" },
        ]}
      />
      <ObsidianGraphView graph={data.graph_data} />
      <TransferPaths algo={algo} />
      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <DonutChart
          title="Counterparty breakdown"
          centerValue={String(hop1 + hop2)}
          centerLabel="Counterparties"
          slices={[
            { label: "Direct recipients", value: hop1, color: "var(--chart-4)" },
            { label: "Second-hop destinations", value: hop2, color: "var(--chart-5)" },
          ]}
        />
        <RiskBreakdown algo={algo} />
      </div>
      <TwoHopCalculation data={data} />
    </div>
  );
}
