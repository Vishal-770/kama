import { ChartNoAxesCombined, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Screen } from "@/features/banking/controls";

interface IncomeGraphScreenProps {
  onBack?: () => void;
  onDataChanged?: () => void;
}

/** Clean In-Progress placeholder for the upcoming Income Graph analytics backend. */
export function IncomeGraphScreen({ onBack }: IncomeGraphScreenProps) {
  return (
    <Screen title="Income Graph" back={onBack}>
      <div className="flex flex-col gap-4">
        <Card className="border-border bg-card">
          <CardContent className="flex flex-col items-start gap-3 p-5">
            <div className="flex w-full items-center justify-between gap-2">
              <div className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                <ChartNoAxesCombined className="size-5" aria-hidden />
              </div>
              <Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1">
                <Clock className="size-3.5" aria-hidden />
                In progress
              </Badge>
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-foreground">Income Graph is in progress</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Verified income categorization, circular-flow detection, and SMS/UPI cashflow graphs are currently being wired to the backend.
              </p>
            </div>
            <div className="w-full rounded-xl border border-border bg-background/60 p-3 text-xs text-muted-foreground">
              Meanwhile, you can view live account cash flow and category spending under <strong className="text-foreground">Insights</strong>.
            </div>
            {onBack && (
              <Button variant="outline" className="mt-1 h-11 w-full rounded-xl active:scale-[0.98]" onClick={onBack}>
                Back to services
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </Screen>
  );
}
