import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface EmptyStateCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Clean, centered shadcn Card empty state for mobile lists and tabs. */
export function EmptyStateCard({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateCardProps) {
  return (
    <Card className="border-border bg-card">
      <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="size-6" />
        </span>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="max-w-[260px] text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
        {actionLabel && onAction && (
          <Button
            type="button"
            className="mt-1 h-11 rounded-xl px-5 active:scale-[0.98]"
            onClick={onAction}
          >
            {actionLabel}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
