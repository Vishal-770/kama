import { renderToString } from "katex";
import "katex/dist/katex.min.css";

export default function AlgorithmEquations({ equations }: { equations: { label: string; math: string }[] }) {
  return (
    <div className="space-y-5">
      {equations.map(({ label, math }) => (
        <div key={label} className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <div
            className="admin-equation min-w-0 overflow-x-auto py-1 text-lg sm:text-xl"
            tabIndex={0}
            aria-label={label}
            dangerouslySetInnerHTML={{
              __html: renderToString(math, {
                displayMode: true,
                throwOnError: false,
                trust: false,
                output: "htmlAndMathml",
              }),
            }}
          />
        </div>
      ))}
    </div>
  );
}
