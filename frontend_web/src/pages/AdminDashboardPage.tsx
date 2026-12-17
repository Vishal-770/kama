import { Users, ShieldCheck, TriangleAlert, Activity } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Bell, RefreshCw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { LoadingStatus } from "../components/AdminLoading";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminMetrics } from "../components/AdminMetrics";
import {
  adminService,
  formatInr,
  type CustomerSummaryItem,
  type LoanRequestNotificationItem,
} from "../services/adminService";

const riskTiers = {
  ALL: "All risk tiers",
  PRIME: "Prime",
  MEDIUM: "Medium",
  HIGH_RISK: "High risk",
  REVIEW: "Review",
};

export function AdminDashboardPage() {
  const [customers, setCustomers] = useState<CustomerSummaryItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<LoanRequestNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const initialLoading = loading && !hasLoaded;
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
      setHasLoaded(true);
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
    <div className="space-y-7">
      <header className="admin-hero admin-inverse flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="admin-title">Customer portfolio</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Review applicants, assess credit risk, and respond to loan requests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={initialLoading}
              render={<Button className="admin-request h-10 px-4" />}
            >
              <Bell className="size-4" />
              Loan requests{initialLoading ? "" : ` (${pendingRequests.length})`}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-[min(23rem,calc(100vw-2rem))]">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-2.5 py-2">Pending loan requests</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {pendingRequests.length === 0 ? (
                  <DropdownMenuItem disabled className="px-2.5 py-2 opacity-100 text-muted-foreground">
                    No pending loan requests.
                  </DropdownMenuItem>
                ) : (
                  pendingRequests.map((request) => {
                    const params = new URLSearchParams({
                      appId: request.id,
                      reqAmount: String(request.requested_amount_paise),
                      reqTenure: String(request.tenure_months),
                      reqType: request.loan_type,
                    });
                    return (
                      <DropdownMenuItem
                        key={request.id}
                        render={<Link to={`/admin/customers/${request.person_id}?${params}`} />}
                        className="block cursor-pointer px-2.5 py-2.5"
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 break-words font-medium">{request.full_name}</span>
                          <span className="shrink-0 tabular-nums">
                            {formatInr(request.requested_amount_paise)}
                          </span>
                        </span>
                        <span className="mt-1 block break-words text-xs text-muted-foreground">
                          {request.loan_type.replace(/_/g, " ")} · {request.tenure_months} months · @
                          {request.username}
                        </span>
                      </DropdownMenuItem>
                    );
                  })
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="outline"
            size="icon-lg"
            onClick={() => void load()}
            disabled={loading}
            aria-busy={loading && hasLoaded}
            aria-label="Refresh portfolio"
            title="Refresh portfolio"
          >
            {loading && hasLoaded ? <Spinner aria-hidden="true" /> : <RefreshCw className="size-4" />}
          </Button>
        </div>
      </header>

      <AdminMetrics
        items={[
          { icon: Users, label: "Customers", count: stats.total },
          { icon: ShieldCheck, label: "Prime eligible", count: stats.prime },
          { icon: TriangleAlert, label: "High risk", count: stats.highRisk },
          { icon: Activity, label: "Ledger transactions", count: stats.totalTxns },
        ].map(({ label, count, icon }) => ({
          icon,
          label,
          value: initialLoading ? (
            <Skeleton aria-hidden="true" className="h-7 w-14 sm:h-8" />
          ) : hasLoaded ? (
            count.toLocaleString("en-IN")
          ) : (
            "—"
          ),
        }))}
      />

      <section aria-labelledby="applicants-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="applicants-heading" className="admin-section-title">
              Applicants
            </h2>
            {initialLoading ? (
              <LoadingStatus className="mt-0.5 text-xs [&_svg]:size-3" label="Loading customer portfolio…" />
            ) : (
              hasLoaded && (
                <p className="mt-0.5 text-xs text-muted-foreground" aria-live="polite">
                  {filtered.length.toLocaleString("en-IN")} of {customers.length.toLocaleString("en-IN")}{" "}
                  customers
                </p>
              )
            )}
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <InputGroup className="h-9 min-w-0 flex-1 sm:w-72">
              <InputGroupAddon>
                <Search aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label="Search applicants"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search applicants"
              />
            </InputGroup>
            <Select
              items={riskTiers}
              value={tierFilter}
              onValueChange={(value) => setTierFilter(value ?? "ALL")}
            >
              <SelectTrigger aria-label="Risk tier" className="min-w-36 data-[size=default]:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" alignItemWithTrigger={false}>
                <SelectGroup>
                  {Object.entries(riskTiers).map(([value, label]) => (
                    <SelectItem key={value} value={value} className="min-h-9">
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        {error && (
          <p role="alert" className="mb-4 border-l-2 border-destructive pl-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <div>
          <Table aria-label="Applicants" aria-busy={loading} className="admin-stack min-w-[47rem]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Customer</TableHead>
                <TableHead>Risk tier</TableHead>
                <TableHead>Occupation &amp; KYC</TableHead>
                <TableHead className="text-right">Liquid balance</TableHead>
                <TableHead className="text-right">Transactions</TableHead>
                <TableHead>Risk signals</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialLoading ? (
                [0, 1, 2, 3].map((row) => (
                  <TableRow key={row} aria-hidden="true" className="hover:bg-transparent">
                    {[32, 16, 28, 20, 12, 20].map((width, index) => (
                      <TableCell key={index} className="h-14">
                        <Skeleton
                          className={index === 3 || index === 4 ? "ml-auto h-3" : "h-3"}
                          style={{ width: `${width * 4}px` }}
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    {error && !hasLoaded
                      ? "Customer data is unavailable."
                      : "No customers match your filters."}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((customer) => (
                  <TableRow key={customer.person_id} className="focus-within:bg-muted/50">
                    <TableCell data-label="Customer" className="whitespace-normal">
                      <Link
                        to={`/admin/customers/${customer.person_id}`}
                        aria-label={`Review ${customer.full_name}`}
                        className="inline-flex items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
                      >
                        {customer.full_name}{" "}
                        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                      </Link>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        @{customer.username || customer.person_id}
                        {customer.business_names.length > 0 && ` · ${customer.business_names[0]}`}
                      </div>
                    </TableCell>
                    <TableCell
                      data-label="Risk tier"
                      className={customer.quick_risk_tier === "HIGH_RISK" ? "text-destructive" : undefined}
                    >
                      <span className="capitalize">
                        {customer.quick_risk_tier.toLowerCase().replace(/_/g, " ")}
                      </span>
                    </TableCell>
                    <TableCell data-label="Occupation &amp; KYC" className="whitespace-normal">
                      <div className="capitalize">
                        {(customer.occupation_tag || "general").replace(/_/g, " ")}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {customer.kyc_level.toUpperCase()} KYC ·{" "}
                        {customer.district || customer.state || "India"}
                      </div>
                    </TableCell>
                    <TableCell data-label="Liquid balance" className="text-right tabular-nums">
                      <div className="font-medium">{formatInr(customer.total_liquid_paise)}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {customer.account_count} {customer.account_count === 1 ? "account" : "accounts"}
                      </div>
                    </TableCell>
                    <TableCell data-label="Transactions" className="text-right tabular-nums">
                      {customer.tx_count.toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell data-label="Risk signals" className="text-xs">
                      {customer.open_conflict_count > 0 && (
                        <div className="text-destructive">
                          {customer.open_conflict_count} open{" "}
                          {customer.open_conflict_count === 1 ? "conflict" : "conflicts"}
                        </div>
                      )}
                      {customer.max_dpd > 0 && <div>{customer.max_dpd} days past due</div>}
                      {!customer.open_conflict_count && !customer.max_dpd && (
                        <span className="text-muted-foreground">No flags</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
