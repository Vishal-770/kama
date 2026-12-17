import type { ReactNode } from "react";
import { Sigma } from "lucide-react";

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  title,
  slices,
  centerLabel,
  centerValue,
}: {
  title: string;
  slices: DonutSlice[];
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
      <div className="mt-4 flex flex-wrap items-center gap-6">
        <svg viewBox="0 0 140 140" className="size-36 shrink-0">
          <circle cx="70" cy="70" r={r} fill="none" stroke="#f1f5f9" strokeWidth="18" />
          {slices.map((sl) => {
            const pct = Math.max(0, sl.value) / total;
            const dash = pct * c;
            const curOffset = offset;
            offset += dash;
            if (dash <= 0.1) return null;
            return (
              <circle
                key={sl.label}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={sl.color}
                strokeWidth="18"
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-curOffset}
                transform="rotate(-90 70 70)"
              />
            );
          })}
          {centerValue && (
            <text x="70" y="68" textAnchor="middle" className="fill-slate-950 font-mono text-[13px] font-bold">
              {centerValue}
            </text>
          )}
          {centerLabel && (
            <text x="70" y="83" textAnchor="middle" className="fill-slate-500 text-[9px]">
              {centerLabel}
            </text>
          )}
        </svg>

        <div className="min-w-[160px] flex-1 space-y-2 text-[12px]">
          {slices.map((sl) => {
            const pct = ((Math.max(0, sl.value) / total) * 100).toFixed(1);
            return (
              <div key={sl.label} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-slate-700">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: sl.color }} />
                  {sl.label}
                </span>
                <span className="font-mono font-semibold text-slate-900">{pct}%</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function HorizontalBarChart({
  title,
  items,
  maxOverride,
}: {
  title: string;
  items: { label: string; value: number; formatted: string; color?: string }[];
  maxOverride?: number;
}) {
  const maxVal = maxOverride ?? Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
      <div className="mt-4 space-y-3">
        {items.map((item) => {
          const pct = Math.min(100, Math.round((Math.abs(item.value) / Math.max(maxVal, 1e-6)) * 100));
          return (
            <div key={item.label}>
              <div className="mb-1 flex items-center justify-between text-[12px]">
                <span className="text-slate-700">{item.label}</span>
                <span className="font-mono font-semibold text-slate-950">{item.formatted}</span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, backgroundColor: item.color ?? "#0f2942" }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StepMathCard({
  generalFormula,
  substitutedFormula,
  steps,
}: {
  generalFormula: string;
  substitutedFormula: string;
  steps?: { label: string; value: string }[];
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-5 text-slate-100">
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-400">
        <Sigma size={14} /> Mathematical Formula &amp; Live Applicant Substitution
      </div>
      <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
        <div className="font-mono text-[10px] uppercase text-slate-400">General Equation</div>
        <pre className="mt-1 overflow-x-auto font-mono text-[13px] text-white">{generalFormula}</pre>
      </div>
      <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
        <div className="font-mono text-[10px] uppercase text-emerald-400">Live Applicant Values Plugged In</div>
        <pre className="mt-1 overflow-x-auto font-mono text-[13px] text-emerald-200">{substitutedFormula}</pre>
      </div>
      {steps && steps.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((st) => (
            <div key={st.label} className="rounded border border-slate-800 bg-slate-900/60 px-3 py-2">
              <div className="text-[10px] text-slate-400">{st.label}</div>
              <div className="font-mono text-[12px] font-semibold text-white">{st.value}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "good" | "warn" | "bad";
}) {
  const toneCls =
    tone === "good"
      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
      : tone === "bad"
      ? "border-rose-200 bg-rose-50/70 text-rose-950"
      : tone === "warn"
      ? "border-amber-200 bg-amber-50/70 text-amber-950"
      : "border-slate-200 bg-slate-50 text-slate-950";
  return (
    <div className={`rounded-lg border p-3.5 ${toneCls}`}>
      <div className="text-[11px] opacity-75">{label}</div>
      <div className="mt-1 font-mono text-[15px] font-bold">{value}</div>
    </div>
  );
}

export function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="text-[14px] font-semibold text-slate-900">{title}</h3>
      <div className="mt-3">{children}</div>
    </div>
  );
}
