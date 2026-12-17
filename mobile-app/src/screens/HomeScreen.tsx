import { useState } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Bot,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  MobileBottomNav,
  type MobileTabId,
} from "@/components/mobile/MobileBottomNav";
import { MobileTopBar } from "@/components/mobile/MobileTopBar";
import { GpayActivity } from "@/features/gpay/GpayActivity";

interface HomeScreenProps {
  onBackToOnboarding?: () => void;
  onOpenSmsReader?: () => void;
}

const QUICK_ACTIONS = [
  {
    id: "consultant",
    title: "AI Consultant",
    description: "Ask about loans, policies & more",
    icon: Bot,
  },
  {
    id: "passport",
    title: "Income Passport",
    description: "Your verified financial profile",
    icon: BadgeCheck,
  },
  {
    id: "upload",
    title: "Upload / Connect",
    description: "Add bank or business records",
    icon: UploadCloud,
  },
  {
    id: "insights",
    title: "Insights",
    description: "Track your income, expenses & patterns",
    icon: TrendingUp,
  },
] as const;

/** Second screen: Mobile Home Dashboard with financial snapshot and 2x2 quick actions. */
export function HomeScreen({
  onBackToOnboarding,
  onOpenSmsReader,
}: HomeScreenProps) {
  const [activeTab, setActiveTab] = useState<MobileTabId>("home");
  const [selectedAction, setSelectedAction] = useState<string | null>(null);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <MobileTopBar
        userName="Ravi"
        onAvatarClick={onBackToOnboarding}
      />

      <main className="flex-1 space-y-5 px-4 pb-6">
        {/* Financial Snapshot Hero Card */}
        <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-primary via-primary to-secondary text-primary-foreground shadow-md">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-primary-foreground/90">
                  Your Financial Snapshot
                </p>
                <p className="mt-2.5 text-xs text-primary-foreground/75">
                  Estimated Monthly Income
                </p>
                <p className="mt-0.5 text-2xl font-bold tracking-tight">
                  ₹28,000 – ₹36,000
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <Badge className="border-0 bg-primary-foreground/15 px-2.5 py-1 text-xs font-semibold text-primary-foreground">
                  <ArrowUpRight className="mr-1 size-3.5" />
                  12%
                </Badge>
                <p className="mt-1.5 text-xs text-primary-foreground/80">
                  vs last 3 months
                </p>
              </div>

              {/* Minimal trend sparkline */}
              <svg
                viewBox="0 0 140 52"
                className="h-14 w-36 shrink-0 text-primary-foreground"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="snapshotArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="currentColor" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M6 42 L38 35 L70 30 L102 18 L134 10 L134 52 L6 52 Z"
                  fill="url(#snapshotArea)"
                />
                <path
                  d="M6 42 L38 35 L70 30 L102 18 L134 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {[
                  [6, 42],
                  [38, 35],
                  [70, 30],
                  [102, 18],
                  [134, 10],
                ].map(([cx, cy]) => (
                  <circle
                    key={`${cx}-${cy}`}
                    cx={cx}
                    cy={cy}
                    r="3"
                    fill="currentColor"
                  />
                ))}
              </svg>
            </div>
          </CardContent>
        </Card>

        {/* 2x2 Quick Action Cards */}
        <section aria-label="Quick actions" className="grid grid-cols-2 gap-3">
          {QUICK_ACTIONS.map(({ id, title, description, icon: Icon }) => {
            const isSelected = selectedAction === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSelectedAction(id);
                  if (id === "upload") {
                    onOpenSmsReader?.();
                  }
                }}
                className="text-left transition-transform active:scale-[0.97]"
              >
                <Card
                  className={`h-full min-h-[132px] border transition-colors ${
                    isSelected
                      ? "border-primary bg-accent"
                      : "border-border bg-card"
                  }`}
                >
                  <CardContent className="flex h-full flex-col items-center justify-center p-4 text-center">
                    <div className="flex size-11 items-center justify-center rounded-xl bg-primary/12 text-primary">
                      <Icon className="size-5.5" strokeWidth={1.9} />
                    </div>
                    <h2 className="mt-3 text-sm font-semibold text-card-foreground">
                      {title}
                    </h2>
                    <p className="mt-1 text-xs leading-snug text-muted-foreground">
                      {description}
                    </p>
                  </CardContent>
                </Card>
              </button>
            );
          })}
        </section>

        <GpayActivity />
      </main>

      <MobileBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onActionPress={onOpenSmsReader}
      />
    </div>
  );
}
