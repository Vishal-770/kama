import { ArrowUpRight, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { KamaMark } from "../components/KamaMark";
import type { UserRole } from "../types/auth";

const roleLabels: Record<UserRole, string> = {
  PLATFORM_ADMIN: "Platform Administrator",
  INSTITUTIONAL_REVIEWER: "Institutional Reviewer",
};

export function DashboardPlaceholder() {
  const { user, logout } = useAuth();

  return (
    <main className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[72px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <KamaMark />
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800 sm:inline-flex">
              <ShieldCheck size={14} strokeWidth={1.8} />
              {user ? roleLabels[user.role] : "Authenticated"}
            </span>
            <span className="hidden text-[12px] text-slate-500 md:inline">
              {user?.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="flex min-h-10 items-center gap-2 rounded-md border border-slate-200 px-3 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
            >
              <LogOut size={15} strokeWidth={1.8} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-emerald-700">
              Institutional workspace
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-[-0.045em] text-slate-950">
              Console overview
            </h1>
          </div>
          <span className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">
            Sandbox environment
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:px-10 sm:py-24">
          <span className="mx-auto flex size-12 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700">
            <ShieldCheck size={23} strokeWidth={1.6} />
          </span>
          <p className="mt-6 font-mono text-[9px] uppercase tracking-[0.15em] text-slate-400">
            Access verified
          </p>
          <h2 className="mt-2 text-xl font-semibold tracking-[-0.035em] text-slate-900">
            Console Ready
          </h2>
          <p className="mx-auto mt-2 max-w-md text-[13px] leading-6 text-slate-500">
            Awaiting FastAPI backend integration. Your authenticated workspace
            is ready for institutional review tools.
          </p>
          <div className="mx-auto mt-8 inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[10px] text-slate-500">
            Passport review workspace
            <ArrowUpRight size={13} strokeWidth={1.8} />
          </div>
        </div>
      </section>
      <footer className="mx-auto max-w-7xl px-5 pb-8 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400 sm:px-8">
        Kama · Administrative session protected
      </footer>
    </main>
  );
}
