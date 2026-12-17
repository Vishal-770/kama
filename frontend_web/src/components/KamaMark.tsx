export function KamaMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <span
        className={`flex size-9 items-center justify-center rounded-md border ${
          inverse ? "border-primary/40 bg-primary/10" : "border-border bg-card"
        }`}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 5.5H12.5M4 12H10.5M4 18.5H12.5"
            stroke="currentColor"
            className="text-primary"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M15 5.5L20 12L15 18.5"
            stroke="currentColor"
            className={inverse ? "text-primary-foreground" : "text-foreground"}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="leading-none">
        <span
          className={`block text-[17px] font-semibold tracking-[-0.04em] ${
            inverse ? "text-primary-foreground" : "text-foreground"
          }`}
        >
          Kama
        </span>
      </span>
    </div>
  );
}
