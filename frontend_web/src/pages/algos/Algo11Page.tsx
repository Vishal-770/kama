import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { adminService, type AssessmentResponse } from "../../services/adminService";
import { HorizontalBarChart, MetricTile, SectionCard, StepMathCard } from "./AlgoCharts";
import { AlgoPageShell } from "./AlgoPageShell";

export function Algo11Page() {
  const { personId } = useParams<{ personId: string }>();
  const [snap, setSnap] = useState<AssessmentResponse | null>(null);
  useEffect(() => {
    if (personId) adminService.getAssessment(personId).then(setSnap);
  }, [personId]);

  const score = snap?.layer3_underwriting.algo_11_social_network.network_score ?? 0;

  return (
    <AlgoPageShell
      algoId={11}
      layerLabel="Layer 3 · Underwriting"
      paper="Oskarsdottir et al., Applied Soft Computing 2019"
      title="Social & SHG Network Centrality"
      scoreLabel={`Score ${score}`}
      scoreTone={score >= 0.4 ? "good" : "neutral"}
      why="Quantifies social collateral from active SHG memberships, accepted peer links, UPI Circle delegations, and counterparty diversity."
      realLifeDanger="Thin-file rural/gig borrowers often lack bureau history; verified SHG peer networks strongly predict repayment discipline."
    >
      {(data) => {
        const algo = data.layer3_underwriting.algo_11_social_network;
        return (
          <>
            <StepMathCard
              generalFormula="NetScore = min(1, 0.35*SHG + min(0.30, 0.15*Links) + 0.20*Circle + min(0.25, CPs/20))"
              substitutedFormula={`NetScore = min(1.0, 0.35*${algo.active_shg_memberships} + ${Math.min(0.3, algo.accepted_person_links * 0.15).toFixed(2)} + 0.20*${algo.active_circle_delegations} + ${Math.min(0.25, algo.unique_counterparties / 20).toFixed(2)}) = ${algo.network_score}`}
              steps={[
                { label: "Active SHG Groups", value: String(algo.active_shg_memberships) },
                { label: "Accepted Peer Links", value: String(algo.accepted_person_links) },
                { label: "UPI Circle Delegations", value: String(algo.active_circle_delegations) },
                { label: "Unique Counterparties", value: String(algo.unique_counterparties) },
              ]}
            />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile label="Network Centrality" value={String(algo.network_score)} tone={algo.network_score >= 0.4 ? "good" : "neutral"} />
              <MetricTile label="SHG Memberships" value={String(algo.active_shg_memberships)} />
              <MetricTile label="Peer Links" value={String(algo.accepted_person_links)} />
              <MetricTile label="Counterparties" value={String(algo.unique_counterparties)} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <HorizontalBarChart
                title="Social Collateral Contributions"
                maxOverride={0.4}
                items={[
                  { label: "SHG Membership (0.35 * count)", value: algo.active_shg_memberships * 0.35, formatted: `+${(algo.active_shg_memberships * 0.35).toFixed(2)}`, color: "#14b8a6" },
                  { label: "Accepted Peer Links", value: Math.min(0.3, algo.accepted_person_links * 0.15), formatted: `+${Math.min(0.3, algo.accepted_person_links * 0.15).toFixed(2)}`, color: "#3b82f6" },
                  { label: "UPI Circle Delegations", value: algo.active_circle_delegations * 0.2, formatted: `+${(algo.active_circle_delegations * 0.2).toFixed(2)}`, color: "#8b5cf6" },
                  { label: "Counterparty Diversity", value: Math.min(0.25, algo.unique_counterparties / 20), formatted: `+${Math.min(0.25, algo.unique_counterparties / 20).toFixed(2)}`, color: "#0f2942" },
                ]}
              />

              <SectionCard title="Social & Peer Anchor Graph">
                <svg viewBox="0 0 420 200" className="h-48 w-full rounded-lg border border-border bg-muted/30">
                  <circle cx="210" cy="100" r="24" fill="var(--primary)" />
                  <text x="210" y="104" textAnchor="middle" className="fill-primary-foreground font-mono text-[10px] font-bold">Applicant</text>
                  <circle cx="80" cy="60" r="18" fill={algo.active_shg_memberships > 0 ? "var(--chart-1)" : "var(--muted)"} />
                  <text x="80" y="64" textAnchor="middle" className="fill-foreground text-[9px]">{algo.active_shg_memberships} SHG</text>
                  <line x1="98" y1="68" x2="188" y2="92" stroke="var(--chart-1)" strokeWidth="2" />
                  <circle cx="80" cy="145" r="18" fill={algo.accepted_person_links > 0 ? "var(--chart-4)" : "var(--muted)"} />
                  <text x="80" y="149" textAnchor="middle" className="fill-foreground text-[9px]">{algo.accepted_person_links} Peers</text>
                  <line x1="98" y1="136" x2="188" y2="108" stroke="var(--chart-4)" strokeWidth="2" />
                  <circle cx="340" cy="100" r="20" fill="var(--chart-5)" />
                  <text x="340" y="104" textAnchor="middle" className="fill-foreground text-[9px]">{algo.unique_counterparties} CPs</text>
                  <line x1="234" y1="100" x2="320" y2="100" stroke="var(--chart-5)" strokeWidth="2" />
                </svg>
              </SectionCard>
            </div>
          </>
        );
      }}
    </AlgoPageShell>
  );
}
