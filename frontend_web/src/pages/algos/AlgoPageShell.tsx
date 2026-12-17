import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Cpu, ShieldAlert } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { KamaMark } from "../../components/KamaMark";
import { ThemeToggle } from "../../components/ThemeToggle";
import { adminService, type AssessmentResponse } from "../../services/adminService";

export const ALGO_NAV = [
  { id: 1, short: "FlowScope" },
  { id: 2, short: "Temporal Cycles" },
  { id: 3, short: "1-2 Hop GCN" },
  { id: 4, short: "MAD Cash" },
  { id: 5, short: "Digital Footprint" },
  { id: 6, short: "Verifiability" },
  { id: 7, short: "Empirical Bayes" },
  { id: 8, short: "CQR Band" },
  { id: 9, short: "Adaptive Conformal" },
  { id: 10, short: "Consumption" },
  { id: 11, short: "Social / SHG" },
  { id: 12, short: "FinRegLab PD" },
];

export function AlgoPageShell({
  algoId,
  layerLabel,
  paper,
  title,
  scoreLabel,
  scoreTone = "neutral",
  why,
  realLifeDanger,
  children,
}: {
  algoId: number;
  layerLabel: string;
  paper: string;
  title: string;
  scoreLabel: string;
  scoreTone?: "neutral" | "good" | "warn" | "bad";
  why: string;
  realLifeDanger: string;
  children: (data: AssessmentResponse) => ReactNode;
}) {
  const { personId } = useParams<{ personId: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<AssessmentResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!personId) return;
    setLoading(true);
    adminService
      .getAssessment(personId)
      .then(setData)
      .finally(() => setLoading(false));
  }, [personId, algoId]);

  return (
    <main className="min-h-dvh bg-background pb-16 text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex min-h-[68px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => navigate(`/admin/customers/${personId}`)}>
              <ArrowLeft className="mr-1.5 size-3.5" /> Customer Overview
            </Button>
            <KamaMark />
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" size="sm" disabled={algoId <= 1} onClick={() => navigate(`/admin/customers/${personId}/algos/${algoId - 1}`)}>
              ← Algo #{algoId - 1}
            </Button>
            <Button variant="outline" size="sm" disabled={algoId >= 12} onClick={() => navigate(`/admin/customers/${personId}/algos/${algoId + 1}`)}>
              Algo #{algoId + 1} <ArrowRight className="ml-1 size-3.5" />
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
        <div className="mb-5 flex flex-wrap gap-1.5">
          {ALGO_NAV.map((a) => (
            <Button
              key={a.id}
              size="sm"
              variant={a.id === algoId ? "default" : "outline"}
              onClick={() => navigate(`/admin/customers/${personId}/algos/${a.id}`)}
              className="h-8 font-mono text-[11px]"
            >
              #{a.id} {a.short}
            </Button>
          ))}
        </div>

        {loading || !data ? (
          <Card>
            <CardContent className="p-12 text-center text-muted-foreground">
              Computing Algorithm #{algoId} metrics for applicant...
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardContent className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-widest text-accent-foreground">
                      {layerLabel} · {paper}
                    </span>
                    <h1 className="mt-1 text-2xl font-semibold">
                      Algorithm #{algoId}: {title}
                    </h1>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Applicant: <strong className="text-foreground">{data.person.full_name}</strong> (@
                      {data.person.user_id}) · Overall Decision:{" "}
                      <strong className="text-foreground">{data.layer3_underwriting.decision}</strong>
                    </p>
                  </div>
                  <Badge
                    variant={scoreTone === "bad" ? "destructive" : scoreTone === "good" ? "default" : "secondary"}
                    className="px-4 py-2 font-mono text-sm font-bold"
                  >
                    {scoreLabel}
                  </Badge>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Cpu className="size-4 text-primary" /> Why We Need This Algorithm
                    </div>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">{why}</p>
                  </div>
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
                    <div className="flex items-center gap-1.5 font-semibold text-destructive">
                      <ShieldAlert className="size-4" /> Real-Life Danger Prevented
                    </div>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">{realLifeDanger}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {children(data)}
          </div>
        )}
      </section>
    </main>
  );
}
