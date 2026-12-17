import { Landmark } from "lucide-react";

interface KamaMarkProps {
  inverse?: boolean;
}

export function KamaMark({ inverse = false }: KamaMarkProps) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex size-10 items-center justify-center rounded-md ${
          inverse ? "bg-white/10 text-white" : "bg-[#0f2942] text-white"
        }`}
        aria-hidden="true"
      >
        <Landmark size={21} strokeWidth={1.6} />
      </span>
      <span
        className={`text-[21px] font-semibold tracking-[-0.045em] ${
          inverse ? "text-white" : "text-slate-950"
        }`}
      >
        Kama
      </span>
    </div>
  );
}
