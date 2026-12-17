import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Cpu, ShieldAlert } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { KamaMark } from "../../components/KamaMark";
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

  const badgeCls =
    scoreTone === "good"
      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
      : scoreTone === "bad"
      ? "border-rose-300 bg-rose-50 text-rose-900"
      : scoreTone === "warn"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : "border-slate-300 bg-slate-100 text-slate-900";

  return (
    <main className="min-h-dvh bg-slate-50 pb-16">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[68px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/admin/customers/${personId}`)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={14} /> Customer Overview
            </button>
            <KamaMark />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={algoId <= 1}
              onClick={() => navigate(`/admin/customers/${personId}/algos/${algoId - 1}`)}
              className="rounded border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              ← Algo #{algoId - 1}
            </button>
            <button
              type="button"
              disabled={algoId >= 12}
              onClick={() => navigate(`/admin/customers/${personId}/algos/${algoId + 1}`)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Algo #{algoId + 1} <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
        <div className="mb-5 flex flex-wrap gap-1.5">
          {ALGO_NAV.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => navigate(`/admin/customers/${personId}/algos/${a.id}`)}
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                a.id === algoId
                  ? "bg-[#0f2942] text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              #{a.id} {a.short}
            </button>
          ))}
        </div>

        {loading || !data ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-slate-500">
            Computing Algorithm #{algoId} metrics for applicant...
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-emerald-700">
                    {layerLabel} · {paper}
                  </span>
                  <h1 className="mt-1 text-2xl font-semibold text-slate-950">
                    Algorithm #{algoId}: {title}
                  </h1>
                  <p className="mt-1 text-[12px] text-slate-500">
                    Applicant: <strong className="text-slate-800">{data.person.full_name}</strong> (@
                    {data.person.user_id}) · Overall Decision:{" "}
                    <strong className="text-slate-900">{data.layer3_underwriting.decision}</strong>
                  </p>
                </div>
                <div className={`rounded-lg border px-4 py-2 text-right ${badgeCls}`}>
                  <div className="font-mono text-[10px] uppercase">Algorithm Output</div>
                  <div className="font-mono text-lg font-bold">{scoreLabel}</div>
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-[13px]">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Cpu size={15} className="text-[#0f2942]" /> Why We Need This Algorithm
                  </div>
                  <p className="mt-1.5 leading-relaxed text-slate-600">{why}</p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-[13px]">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-950">
                    <ShieldAlert size={15} className="text-amber-700" /> Real-Life Danger Prevented
                  </div>
                  <p className="mt-1.5 leading-relaxed text-amber-900">{realLifeDanger}</p>
                </div>
              </div>
            </div>

            {children(data)}
          </div>
        )}
      </section>
    </main>
  );
}
