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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KamaMark } from "../components/KamaMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import {
  adminService,
  formatInr,
  type CustomerSummaryItem,
  type LoanRequestNotificationItem,
} from "../services/adminService";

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
    <main className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex min-h-[70px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <KamaMark />
            <Badge variant="outline" className="hidden font-mono text-[10px] uppercase tracking-wider sm:inline-flex">
              12-Algo Underwriting Desk
            </Badge>
            <Button variant="outline" size="sm" onClick={() => navigate("/admin/methodology")}>
              Weights &amp; Ranking
            </Button>
          </div>

          <div className="relative flex items-center gap-2.5">
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative gap-1.5"
            >
              <Bell className={`size-4 ${pendingRequests.length > 0 ? "text-primary" : "text-muted-foreground"}`} />
              <span className="hidden sm:inline">Loan Requests</span>
              {pendingRequests.length > 0 && (
                <Badge variant="destructive" className="ml-1 size-5 justify-center rounded-full p-0 font-mono text-[10px]">
                  {pendingRequests.length}
                </Badge>
              )}
            </Button>

            {notifOpen && (
              <Card className="absolute top-12 right-0 z-30 w-96 border-border bg-popover text-popover-foreground shadow-xl">
                <CardContent className="p-4">
                  <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                    <span className="text-sm font-semibold">
                      Pending Mobile Loan Requests ({pendingRequests.length})
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => setNotifOpen(false)} className="h-7 text-xs">
                      Close
                    </Button>
                  </div>
                  {pendingRequests.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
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
                          className="w-full rounded-lg border border-primary/40 bg-accent/60 p-3 text-left transition hover:bg-accent"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{req.full_name}</span>
                            <span className="font-mono text-xs font-bold text-accent-foreground">
                              {formatInr(req.requested_amount_paise)}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {req.loan_type.replace(/_/g, " ")} · {req.tenure_months}m · @{req.username}
                          </div>
                          <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-accent-foreground">
                            Review with 12-Algo Engine <ArrowRight className="size-3" />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Badge variant="secondary" className="hidden gap-1.5 sm:inline-flex">
              <ShieldCheck className="size-3.5 text-primary" />
              {user?.fullName || user?.email}
            </Badge>
            <Button variant="outline" size="sm" onClick={logout} className="gap-1.5">
              <LogOut className="size-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-accent-foreground">
              Bank Manager Credit Queue
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              Customer Portfolio &amp; Loan Underwriting
            </h1>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()} className="gap-2">
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Portfolio
          </Button>
        </div>

        {/* KPI Cards */}
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">Total Customers</span>
                <Users className="size-4" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold">{stats.total}</p>
            </CardContent>
          </Card>
          <Card className="border-primary/40 bg-accent/30">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-accent-foreground">
                <span className="text-xs font-medium">Prime Eligible</span>
                <CheckCircle2 className="size-4" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-accent-foreground">{stats.prime}</p>
            </CardContent>
          </Card>
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-destructive">
                <span className="text-xs font-medium">High-Risk / Alerts</span>
                <ShieldAlert className="size-4" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-destructive">{stats.highRisk}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">Ledger Txns Indexed</span>
                <Building2 className="size-4" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold">
                {stats.totalTxns.toLocaleString("en-IN")}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Search & Filter */}
        <Card className="mb-4">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search customer, username, business or occupation..."
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "PRIME", "MEDIUM", "HIGH_RISK", "REVIEW"].map((t) => (
                <Button
                  key={t}
                  size="sm"
                  variant={tierFilter === t ? "default" : "outline"}
                  onClick={() => setTierFilter(t)}
                  className="h-8 text-xs"
                >
                  {t.replace("_", " ")}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        {error && (
          <Card className="mb-4 border-destructive/50 bg-destructive/10">
            <CardContent className="p-4 text-sm text-destructive">{error}</CardContent>
          </Card>
        )}

        {/* Customer Table */}
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer / Entity</TableHead>
                <TableHead>Occupation &amp; KYC</TableHead>
                <TableHead>Liquid Balance</TableHead>
                <TableHead>Txns</TableHead>
                <TableHead>Risk Signals</TableHead>
                <TableHead>Tier</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    Loading customer portfolio...
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    No matching customers found.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((c) => (
                  <TableRow
                    key={c.person_id}
                    onClick={() => navigate(`/admin/customers/${c.person_id}`)}
                    className="cursor-pointer"
                  >
                    <TableCell>
                      <div className="font-semibold">{c.full_name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        @{c.username || c.person_id}
                        {c.business_names.length > 0 && ` · ${c.business_names[0]}`}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="capitalize">
                        {(c.occupation_tag || "general").replace(/_/g, " ")}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        KYC: <span className="uppercase">{c.kyc_level}</span> ·{" "}
                        {c.district || c.state || "India"}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono font-medium">
                      {formatInr(c.total_liquid_paise)}
                      <div className="font-sans text-xs text-muted-foreground">
                        {c.account_count} accounts
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{c.tx_count}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {c.open_conflict_count > 0 && (
                          <Badge variant="destructive" className="gap-1 text-[10px]">
                            <AlertTriangle className="size-3" />
                            {c.open_conflict_count} Conflict
                          </Badge>
                        )}
                        {c.max_dpd > 0 && (
                          <Badge variant="secondary" className="text-[10px]">
                            {c.max_dpd} DPD
                          </Badge>
                        )}
                        {c.open_conflict_count === 0 && c.max_dpd === 0 && (
                          <span className="text-xs text-muted-foreground">No flags</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          c.quick_risk_tier === "HIGH_RISK"
                            ? "destructive"
                            : c.quick_risk_tier === "PRIME"
                            ? "default"
                            : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {c.quick_risk_tier}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-accent-foreground">
                        Run 12-Algo Review
                        <ArrowRight className="size-3.5" />
                      </span>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      </section>
    </main>
  );
}
