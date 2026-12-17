import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AssessmentLoading } from "../../components/AdminLoading";
import { Separator } from "@/components/ui/separator";
import { buttonVariants } from "@/components/ui/button";
import { adminService, type AssessmentResponse } from "../../services/adminService";

const algorithmGroups = [
  {
    label: "Fraud detection",
    algorithms: ["FlowScope", "Temporal cycles", "Neighborhood risk", "Cash stuffing", "Digital footprint"],
  },
  {
    label: "Income analysis",
    algorithms: ["Verifiability", "Empirical Bayes", "CQR interval", "Adaptive conformal", "Consumption"],
  },
  { label: "Underwriting", algorithms: ["Social and SHG", "FinRegLab PD"] },
];

const algorithms = algorithmGroups.flatMap((group) => group.algorithms);

export function AlgoPageShell({
  algoId,
  layerLabel,
  paper,
  title,
  why,
  realLifeDanger,
  children,
}: {
  algoId: number;
  layerLabel: string;
  paper: string;
  title: string;
  why: string;
  realLifeDanger: string;
  children: (data: AssessmentResponse) => ReactNode;
}) {
  const { personId } = useParams<{ personId: string }>();
  const { search } = useLocation();
  const navigate = useNavigate();
  const customerPath = `/admin/customers/${personId}`;
  const [assessment, setAssessment] = useState<{
    personId: string;
    data?: AssessmentResponse;
    error?: string;
  }>();

  useEffect(() => {
    if (!personId) return;
    let active = true;
    adminService.getAssessment(personId).then(
      (data) => {
        if (active) setAssessment({ personId, data });
      },
      (error: unknown) => {
        if (active)
          setAssessment({
            personId,
            error: error instanceof Error ? error.message : "Could not load the assessment.",
          });
      },
    );
    return () => {
      active = false;
    };
  }, [personId]);

  const current = assessment?.personId === personId ? assessment : undefined;

  return (
    <div className="space-y-6">
      <header className="admin-hero admin-inverse admin-algo-hero">
        <Link
          className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 rounded-[2px]" })}
          to={customerPath + search}
        >
          <ArrowLeft className="size-4" /> Applicant overview
        </Link>
        <p className="mt-4 mb-2 text-sm text-muted-foreground">
          {layerLabel} / Algorithm {algoId}
        </p>
        <h1 className="admin-title">{title}</h1>
        {current?.data && (
          <p className="mt-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{current.data.person.full_name}</span>
            {" · Overall decision: "}
            {current.data.layer3_underwriting.decision.replace(/_/g, " ")}
          </p>
        )}
      </header>

      <div className="grid min-w-0 gap-7 lg:grid-cols-[12rem_minmax(0,1fr)] xl:gap-10">
        <nav aria-label="Assessment algorithms" className="admin-index hidden min-w-0 lg:block">
          <h2 className="mb-2 text-sm font-semibold">Algorithms</h2>
          <div className="flex flex-col gap-4">
            {algorithmGroups.map((group) => (
              <div key={group.label} className="shrink-0">
                <p className="mb-1 text-xs text-muted-foreground">{group.label}</p>
                <ul className="flex flex-col">
                  {group.algorithms.map((name) => {
                    const id = algorithms.indexOf(name) + 1;
                    return (
                      <li key={name}>
                        <NavLink
                          to={`${customerPath}/algos/${id}${search}`}
                          className="flex items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <span className="w-4 shrink-0 text-xs tabular-nums">{id}</span>
                          {name}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0 lg:hidden">
          <Select
            value={String(algoId)}
            onValueChange={(id) => {
              if (id) navigate(`${customerPath}/algos/${id}${search}`);
            }}
          >
            <SelectTrigger aria-label="Assessment algorithm" className="w-full data-[size=default]:h-10">
              <SelectValue>{`${algoId}. ${algorithms[algoId - 1]}`}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start" alignItemWithTrigger={false}>
              {algorithmGroups.map((group) => (
                <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.algorithms.map((name) => {
                    const id = algorithms.indexOf(name) + 1;
                    return (
                      <SelectItem key={name} value={String(id)} className="min-h-9">
                        {id}. {name}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <article className="min-w-0 space-y-6">
          <div className="admin-explanation grid gap-4 text-sm md:grid-cols-2 md:gap-8">
            <div>
              <h2 className="font-semibold">What it measures</h2>
              <p className="mt-1 leading-relaxed text-muted-foreground">{why}</p>
              <p className="mt-2 text-xs text-muted-foreground">{paper}</p>
            </div>
            <div>
              <h2 className="font-semibold">Why it matters</h2>
              <p className="mt-1 leading-relaxed text-muted-foreground">{realLifeDanger}</p>
            </div>
          </div>

          {current?.data ? (
            children(current.data)
          ) : current?.error ? (
            <p role="alert" className="border-l-2 border-destructive pl-3 text-sm text-destructive">
              {current.error}
            </p>
          ) : (
            <AssessmentLoading />
          )}

          <Separator aria-hidden="true" />
          <nav aria-label="Previous and next algorithm" className="flex flex-wrap justify-between gap-2">
            {algoId > 1 && (
              <Link
                className={buttonVariants({ variant: "outline", className: "rounded-[2px]" })}
                to={`${customerPath}/algos/${algoId - 1}${search}`}
              >
                <ArrowLeft className="size-4" /> {algorithms[algoId - 2]}
              </Link>
            )}
            {algoId < algorithms.length && (
              <Link
                className={buttonVariants({ variant: "outline", className: "ml-auto rounded-[2px]" })}
                to={`${customerPath}/algos/${algoId + 1}${search}`}
              >
                {algorithms[algoId]} <ArrowRight className="size-4" />
              </Link>
            )}
          </nav>
        </article>
      </div>
    </div>
  );
}
