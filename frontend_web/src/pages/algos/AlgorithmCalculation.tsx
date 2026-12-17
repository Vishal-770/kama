import { lazy, Suspense } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingStatus } from "../../components/AdminLoading";
import type { AssessmentResponse } from "../../services/adminService";
import { algorithmImpact, type AlgorithmId } from "./algorithmWeights";
import { SectionCard } from "./AlgoCharts";

const AlgorithmEquations = lazy(() => import("./AlgorithmEquations"));

export function AlgorithmCalculation({
  id,
  assessment,
  equations,
  applied,
  inputs,
}: {
  id: AlgorithmId;
  assessment: AssessmentResponse;
  equations: { label: string; math: string }[];
  applied: string;
  inputs: { label: string; value: string }[];
}) {
  const impact = algorithmImpact(id, assessment);

  return (
    <div className="grid min-w-0 gap-6">
      <section
        aria-label="Score impact"
        className="admin-impact admin-inverse grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)] sm:items-center sm:gap-6"
      >
        <div>
          <h2 className="text-sm font-semibold">{impact.rule}</h2>
          <p className="mt-1 text-2xl font-medium tracking-tight text-primary tabular-nums">{impact.result}</p>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{impact.detail}</p>
      </section>

      <SectionCard title="How the result is calculated">
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-8">
          <div className="min-w-0">
            <h3 className="mb-4 text-sm font-semibold">Model equations</h3>
            <Suspense
              fallback={
                <div className="space-y-4">
                  <LoadingStatus label="Loading equations…" />
                  <div aria-hidden="true" className="space-y-5">
                    {equations.map(({ label }) => (
                      <Skeleton key={label} className="h-9 w-72 max-w-full" />
                    ))}
                  </div>
                </div>
              }
            >
              <AlgorithmEquations equations={equations} />
            </Suspense>
            <h3 className="mt-6 text-sm font-semibold">Applied to this applicant</h3>
            <p className="mt-1 text-sm leading-relaxed">{applied}</p>
          </div>
          <Table aria-label="Applicant calculation inputs">
            <TableHeader>
              <TableRow>
                <TableHead>Input / result</TableHead>
                <TableHead className="text-right">Applicant value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inputs.map(({ label, value }) => (
                <TableRow key={label}>
                  <TableCell className="whitespace-normal">{label}</TableCell>
                  <TableCell className="text-right font-medium whitespace-normal tabular-nums">
                    {value}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
    </div>
  );
}
