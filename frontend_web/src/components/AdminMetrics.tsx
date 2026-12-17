import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

type Metric = { label: string; value: ReactNode; detail?: string; icon: LucideIcon };

export function AdminMetrics({ items }: { items: Metric[] }) {
  return (
    <dl className="admin-metrics admin-overview" style={{ "--metrics": items.length } as CSSProperties}>
      {items.map(({ label, value, detail, icon: Icon }) => (
        <div className="admin-metric" key={label}>
          <dt>
            <span className="admin-symbol">
              <Icon aria-hidden="true" />
            </span>
            {label}
          </dt>
          <dd className="admin-number">{value}</dd>
          {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
        </div>
      ))}
    </dl>
  );
}
