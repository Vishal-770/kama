interface KamaMarkProps {
  inverse?: boolean;
}

export function KamaMark({ inverse = false }: KamaMarkProps) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex size-10 items-center justify-center rounded-md border bg-white p-1 ${
          inverse ? "border-white/20" : "border-slate-200"
        }`}
        aria-hidden="true"
      >
        <img src="/logo.png" alt="" className="size-full object-contain" />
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
