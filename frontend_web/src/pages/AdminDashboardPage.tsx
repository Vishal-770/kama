import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { KamaMark } from "../components/KamaMark";
import { useAuth } from "../context/AuthContext";
import {
  adminService,
  formatInr,
  type CustomerSummaryItem,
  type LoanRequestNotificationItem,
} from "../services/adminService";

const TIER_STYLES: Record<string, string> = {
  PRIME: "border-emerald-200 bg-emerald-50 text-emerald-800",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
  HIGH_RISK: "border-rose-200 bg-rose-50 text-rose-800",
  REVIEW: "border-slate-200 bg-slate-100 text-slate-700",
};

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<CustomerSummaryItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<LoanRequestNotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState("ALL");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [data, reqs] = await Promise.all([
        adminService.listCustomers(),
        adminService.listLoanRequests("pending").catch(() => []),
      ]);
      setCustomers(data);
      setPendingRequests(reqs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customers.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      adminService
        .listLoanRequests("pending")
        .then(setPendingRequests)
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (tierFilter !== "ALL" && c.quick_risk_tier !== tierFilter) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        (c.username ?? "").toLowerCase().includes(q) ||
        c.business_names.some((b) => b.toLowerCase().includes(q)) ||
        (c.occupation_tag ?? "").toLowerCase().includes(q)
      );
    });
  }, [customers, query, tierFilter]);

  const stats = useMemo(() => {
    const prime = customers.filter((c) => c.quick_risk_tier === "PRIME").length;
    const highRisk = customers.filter((c) => c.quick_risk_tier === "HIGH_RISK").length;
    const totalTxns = customers.reduce((s, c) => s + c.tx_count, 0);
    return { total: customers.length, prime, highRisk, totalTxns };
  }, [customers]);

  return (
    <main className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[70px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-4">
            <KamaMark />
            <span className="hidden rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-600 sm:inline">
              12-Algo Underwriting Desk
            </span>
            <button
              type="button"
              onClick={() => navigate("/admin/methodology")}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              Weights &amp; Ranking
            </button>
          </div>
          <div className="relative flex items-center gap-3">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative flex min-h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
              title="Mobile Loan Request Notifications"
            >
              <Bell size={15} className={pendingRequests.length > 0 ? "text-amber-600" : "text-slate-500"} />
              <span className="hidden sm:inline">Loan Requests</span>
              {pendingRequests.length > 0 && (
                <span className="flex size-5 items-center justify-center rounded-full bg-rose-600 font-mono text-[10px] font-bold text-white">
                  {pendingRequests.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute top-12 right-0 z-30 w-96 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-[13px] font-semibold text-slate-900">
                    Pending Mobile Loan Requests ({pendingRequests.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-[11px] text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>
                {pendingRequests.length === 0 ? (
                  <p className="py-4 text-center text-[12px] text-slate-500">
                    No pending mobile loan applications.
                  </p>
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto">
                    {pendingRequests.map((req) => (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() =>
                          navigate(
                            `/admin/customers/${req.person_id}?appId=${encodeURIComponent(req.id)}&reqAmount=${req.requested_amount_paise}&reqTenure=${req.tenure_months}&reqType=${encodeURIComponent(req.loan_type)}`,
                          )
                        }
                        className="w-full rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-left transition hover:border-amber-400 hover:bg-amber-50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{req.full_name}</span>
                          <span className="font-mono text-[12px] font-bold text-[#0f2942]">
                            {formatInr(req.requested_amount_paise)}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          {req.loan_type.replace(/_/g, " ")} · {req.tenure_months}m · @{req.username}
                        </div>
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          Review with 12-Algo Engine <ArrowRight size={12} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-800 sm:inline-flex">
              <ShieldCheck size={14} />
              {user?.fullName || user?.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="flex min-h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <LogOut size={14} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-700">
              Bank Manager Credit Queue
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              Customer Portfolio &amp; Loan Underwriting
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-[12px] font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh Portfolio
          </button>
        </div>

        {/* KPI Cards */}
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[12px] font-medium">Total Customers</span>
              <Users size={16} />
            </div>
            <p className="mt-2 text-2xl font-semibold text-slate-950">{stats.total}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-white p-4">
            <div className="flex items-center justify-between text-emerald-700">
              <span className="text-[12px] font-medium">Prime Eligible</span>
              <CheckCircle2 size={16} />
            </div>
            <p className="mt-2 text-2xl font-semibold text-emerald-800">{stats.prime}</p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-white p-4">
            <div className="flex items-center justify-between text-rose-700">
              <span className="text-[12px] font-medium">High-Risk / Alerts</span>
              <ShieldAlert size={16} />
            </div>
            <p className="mt-2 text-2xl font-semibold text-rose-800">{stats.highRisk}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[12px] font-medium">Ledger Txns Indexed</span>
              <Building2 size={16} />
            </div>
            <p className="mt-2 text-2xl font-semibold text-slate-950">
              {stats.totalTxns.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative min-w-[240px] flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer, username, business or occupation..."
              className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pr-3 pl-9 text-[13px] text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "PRIME", "MEDIUM", "HIGH_RISK", "REVIEW"].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTierFilter(t)}
                className={`rounded-md px-3 py-1.5 text-[11px] font-medium transition ${
                  tierFilter === t
                    ? "bg-[#0f2942] text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {t.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">
            {error}
          </div>
        )}

        {/* Customer Table */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer / Entity</th>
                  <th className="px-4 py-3">Occupation &amp; KYC</th>
                  <th className="px-4 py-3">Liquid Balance</th>
                  <th className="px-4 py-3">Txns</th>
                  <th className="px-4 py-3">Risk Signals</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      Loading customer portfolio...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No matching customers found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr
                      key={c.person_id}
                      onClick={() => navigate(`/admin/customers/${c.person_id}`)}
                      className="cursor-pointer transition hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">{c.full_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          @{c.username || c.person_id}
                          {c.business_names.length > 0 && ` · ${c.business_names[0]}`}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="capitalize text-slate-800">
                          {(c.occupation_tag || "general").replace(/_/g, " ")}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          KYC: <span className="uppercase">{c.kyc_level}</span> ·{" "}
                          {c.district || c.state || "India"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-900">
                        {formatInr(c.total_liquid_paise)}
                        <div className="text-[11px] font-normal text-slate-500">
                          {c.account_count} accounts
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] text-slate-700">
                        {c.tx_count}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {c.open_conflict_count > 0 && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                              <AlertTriangle size={11} />
                              {c.open_conflict_count} Conflict
                            </span>
                          )}
                          {c.max_dpd > 0 && (
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              {c.max_dpd} DPD
                            </span>
                          )}
                          {c.open_conflict_count === 0 && c.max_dpd === 0 && (
                            <span className="text-[11px] text-slate-400">No flags</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                            TIER_STYLES[c.quick_risk_tier] ?? TIER_STYLES.REVIEW
                          }`}
                        >
                          {c.quick_risk_tier}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0f2942]">
                          Run 12-Algo Review
                          <ArrowRight size={14} />
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
