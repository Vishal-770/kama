import { ArrowLeft, Award, Scale, ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { HorizontalBarChart } from "./algos/AlgoCharts";

const LAYER1_RANKED = [
  { rank: 1, id: 2, name: "Temporal Graph Cycles (<=5 hops, dt<=7d)", paper: "Kim et al., 2024", weightPct: 28, maxImpactPts: "-12.60 pts", role: "Catches A → B → C → A round-tripping" },
  { rank: 2, id: 1, name: "FlowScope Pass-Through & Fan-In/Out", paper: "Li et al., AAAI-20", weightPct: 25, maxImpactPts: "-11.25 pts", role: "Catches 24h mule sweeps (>=85–95%)" },
  { rank: 3, id: 4, name: "MAD Cash-Stuffing & Smurfing Z-Score", paper: "Robust MAD", weightPct: 18, maxImpactPts: "-8.10 pts", role: "Catches CDM spikes & sub-₹50k smurfing" },
  { rank: 4, id: 3, name: "1–2 Hop Neighborhood Risk Aggregation", paper: "Weber et al., Elliptic", weightPct: 15, maxImpactPts: "-6.75 pts", role: "Flags exposure to suspect ring VPAs" },
  { rank: 5, id: 5, name: "Digital Footprint & Telemetry Anomaly", paper: "Berg et al., RFS 2020", weightPct: 14, maxImpactPts: "-6.30 pts", role: "Shared devices, geo-jumps & 00–05h txns" },
];

const SCORECARD_RANKED = [
  { rank: 1, component: "Layer-1 Composite Fraud Risk (Algos 1–5)", points: "Up to -45.0 pts", detail: "composite_fraud_risk × 45; hard REJECT if >= 0.45", neg: true },
  { rank: 2, component: "Delinquent Loan DPD Penalty", points: "Up to -28.0 pts", detail: "min(28, max_dpd × 0.55); hard REJECT if >= 30 DPD", neg: true },
  { rank: 3, component: "Open Identity / GSTIN-PAN Conflict", points: "-22.0 pts each", detail: "Hard REJECT if any open conflict > 0", neg: true },
  { rank: 4, component: "Algo 8: CQR Income Stability (ISI)", points: "Up to +18.0 pts", detail: "isi × 18.0 (1 - CV of purified monthly income)", neg: false },
  { rank: 5, component: "FOIR vs Conformal Lean Floor", points: "-8.0 / -18.0 pts", detail: "-8 pts if FOIR > 35%; -18 pts if FOIR > 55%", neg: true },
  { rank: 6, component: "ADB Liquidity Cushion Ratio", points: "Up to +12.0 pts", detail: "min(12, adb_cushion_ratio × 2.5)", neg: false },
  { rank: 7, component: "Algo 10: Lee Consumption Regularity", points: "Up to +10.0 pts", detail: "regularity_score × 10.0 on essential MCCs", neg: false },
  { rank: 8, component: "Overdue Card Statement Penalty", points: "-10.0 pts each", detail: "Each overdue credit card cycle", neg: true },
  { rank: 9, component: "Algo 11: Óskarsdóttir Social / SHG", points: "Up to +8.0 pts", detail: "SHG, peer links, UPI Circle & CP diversity", neg: false },
  { rank: 10, component: "Failed NACH Auto-Debit Bounces", points: "-7.5 pts each", detail: "Insufficient-funds NACH bounces in lean months", neg: true },
  { rank: 11, component: "Full KYC + Active Verified GST", points: "+6.0 + +6.0 pts", detail: "+6 for full KYC, +6 for verified active GSTIN", neg: false },
  { rank: 12, component: "Recent Bureau Enquiries (>2)", points: "-3.5 pts each", detail: "Credit-hungry penalty above 2 enquiries", neg: true },
];

export function MethodologyPage() {
  const navigate = useNavigate();

  return (
    <main className="min-h-dvh bg-background pb-16 text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex min-h-[68px] max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => navigate("/admin")}>
              <ArrowLeft className="mr-1.5 size-3.5" /> Portfolio Queue
            </Button>
            <KamaMark />
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Badge variant="outline" className="font-mono text-[10px] uppercase tracking-wider">
              12-Algorithm Weights &amp; Ranking
            </Badge>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-6 px-5 pt-7 sm:px-8">
        <Card>
          <CardContent className="p-6">
            <p className="font-mono text-[10px] uppercase tracking-widest text-accent-foreground">
              Underwriting Governance &amp; Calibration
            </p>
            <h1 className="mt-1 text-2xl font-semibold">
              Full 12-Algorithm Weighting, Ranking &amp; Decision Thresholds
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Every loan applicant is scored on a 0–100 scale starting from a <strong className="text-foreground">52.0 pt base</strong>,
              combining Layer-1 graph fraud penalties, Layer-2 conformal income stability &amp; lean-month
              EMI sizing, and Layer-3 FinRegLab cash-flow factors.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <Card className="border-primary/40 bg-accent/60">
                <CardContent className="p-3.5">
                  <div className="font-mono text-[10px] uppercase text-accent-foreground">Grade A · APPROVE</div>
                  <div className="mt-1 font-mono text-lg font-bold">Score &gt;= 82.0</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3.5">
                  <div className="font-mono text-[10px] uppercase text-muted-foreground">Grade B · CONDITIONAL</div>
                  <div className="mt-1 font-mono text-lg font-bold">58.0 – 81.9</div>
                </CardContent>
              </Card>
              <Card className="bg-muted/50">
                <CardContent className="p-3.5">
                  <div className="font-mono text-[10px] uppercase text-muted-foreground">Grade C · MANUAL REVIEW</div>
                  <div className="mt-1 font-mono text-lg font-bold">Score &lt; 58.0</div>
                </CardContent>
              </Card>
              <Card className="border-destructive/50 bg-destructive/10">
                <CardContent className="p-3.5">
                  <div className="font-mono text-[10px] uppercase text-destructive">Hard REJECT Gates</div>
                  <div className="mt-1 text-xs font-semibold text-destructive">
                    Fraud &gt;= 0.45 · Conflict &gt; 0 · DPD &gt;= 30
                  </div>
                </CardContent>
              </Card>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <ShieldAlert className="size-4 text-destructive" />
                Layer 1 Fraud Algorithms — Ranked by Weight (Sum = 100%)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Rank</TableHead>
                    <TableHead>Algorithm</TableHead>
                    <TableHead>Weight</TableHead>
                    <TableHead className="text-right">Max Penalty</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {LAYER1_RANKED.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono font-bold">#{r.rank}</TableCell>
                      <TableCell>
                        <div className="font-semibold">Algo #{r.id}: {r.name}</div>
                        <div className="text-xs text-muted-foreground">{r.paper} · {r.role}</div>
                      </TableCell>
                      <TableCell className="font-mono font-semibold">{r.weightPct}%</TableCell>
                      <TableCell className="text-right font-mono font-semibold text-destructive">{r.maxImpactPts}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <HorizontalBarChart
            title="Layer 1 Fraud Weight Distribution (%)"
            maxOverride={30}
            items={LAYER1_RANKED.map((r) => ({
              label: `#${r.rank} Algo #${r.id} (${r.name.split("(")[0].trim()})`,
              value: r.weightPct,
              formatted: `${r.weightPct}% (${r.maxImpactPts})`,
            }))}
          />
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Award className="size-4 text-primary" />
              Overall Scorecard Impact Ranking (Base = 52.0 pts, Clamped 0–100)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rank</TableHead>
                  <TableHead>Component / Algorithm</TableHead>
                  <TableHead>Point Impact</TableHead>
                  <TableHead>Rule &amp; Formula</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SCORECARD_RANKED.map((row) => (
                  <TableRow key={row.rank}>
                    <TableCell className="font-mono font-bold">#{row.rank}</TableCell>
                    <TableCell className="font-semibold">{row.component}</TableCell>
                    <TableCell className={`font-mono font-semibold ${row.neg ? "text-destructive" : "text-accent-foreground"}`}>
                      {row.points}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Scale className="size-4 text-primary" />
              Layer 2 Income &amp; EMI Sizing Algorithms (Algos 6, 7, 8, 9)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">Algo 6 (Verifiability Tiers)</strong> purifies income (Tier 1 verified = 100%, Tier 2 peer = 65–100%, Tier 3 cash capped at &le;35% of Tier 1).{" "}
              <strong className="text-foreground">Algo 7 (Empirical Bayes)</strong> blends thin files (&lt;4 months) with cohort priors using <code>w = n / (n + 3)</code>.{" "}
              <strong className="text-foreground">Algo 8 (CQR)</strong> &amp; <strong className="text-foreground">Algo 9 (Non-Exchangeable Conformal, &lambda;=0.85)</strong> set the conservative{" "}
              <strong className="text-foreground">Lean-Month Floor</strong>, which strictly caps <code>MaxSafeEMI = max(0, 0.45 &times; LeanFloor - Obligations)</code>.
            </p>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
