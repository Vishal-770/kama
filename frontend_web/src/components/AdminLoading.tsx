import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function LoadingStatus({ label, className }: { label: string; className?: string }) {
  return (
    <div
      role="status"
      className={cn("flex items-center gap-2 text-sm font-medium text-muted-foreground", className)}
    >
      <Spinner aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function AssessmentLoading({ withHeading = false }: { withHeading?: boolean }) {
  return (
    <div className="space-y-5">
      <LoadingStatus label="Loading applicant assessment…" />
      <div aria-hidden="true" className="space-y-5">
        {withHeading && (
          <div className="space-y-3">
            <Skeleton className="h-9 w-64 max-w-full" />
            <Skeleton className="h-3 w-80 max-w-full" />
          </div>
        )}
        <div className="admin-metrics">
          {[1, 2, 3, 4].map((metric) => (
            <div className="admin-metric space-y-2" key={metric}>
              <Skeleton className="h-3 w-24 max-w-full" />
              <Skeleton className="h-6 w-16 max-w-full" />
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
    </div>
  );
}
