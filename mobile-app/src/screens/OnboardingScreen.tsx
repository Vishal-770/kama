import {
  ArrowRight,
  FileCheck2,
  Landmark,
  Leaf,
  MessageSquareText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import onboardingVendor from "@/assets/onboarding-vendor.png";

interface OnboardingScreenProps {
  onGetStarted: () => void;
}

const VALUE_PILLARS = [
  { icon: FileCheck2, label: "Build\nIncome Proof" },
  { icon: MessageSquareText, label: "Get Personalised\nGuidance" },
  { icon: Landmark, label: "Access\nLoans & Schemes" },
];

/** First-screen mobile onboarding (9:16) with transparent hero cutout and three core pillars. */
export function OnboardingScreen({ onGetStarted }: OnboardingScreenProps) {
  return (
    <div className="flex h-full min-h-dvh flex-col justify-between bg-background px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Brand header */}
      <header className="flex items-center gap-2">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Leaf className="size-4.5" strokeWidth={2.25} />
        </div>
        <span className="text-lg font-bold tracking-tight text-foreground">
          AaySetu
        </span>
      </header>

      {/* Main hero content */}
      <section className="my-auto flex flex-col pt-3 pb-2">
        <h1 className="text-[28px] leading-[1.15] font-bold tracking-tight text-foreground">
          From Your
          <br />
          Work to Financial
          <br />
          Opportunities
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
          Turn your business activity into credible financial proof, get loan
          guidance and improve your financial readiness.
        </p>

        {/* Background-free cutout over subtle primary glow */}
        <div className="relative mt-4 flex h-60 w-full items-end justify-center overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute bottom-2 size-48 rounded-full bg-primary/15 blur-xl"
          />
          <img
            src={onboardingVendor}
            alt="Small business vendor using AaySetu on smartphone"
            className="relative z-10 h-full w-auto object-contain object-bottom drop-shadow-sm"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-8 bg-gradient-to-t from-background to-transparent"
          />
        </div>

        {/* 3 Value Pillars */}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {VALUE_PILLARS.map(({ icon: Icon, label }) => (
            <div key={label} className="flex flex-col items-center gap-2">
              <div className="flex size-11 items-center justify-center rounded-xl border border-border bg-accent text-accent-foreground">
                <Icon className="size-5" strokeWidth={1.9} />
              </div>
              <span className="whitespace-pre-line text-xs leading-snug font-medium text-foreground">
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* Step dots */}
        <div
          className="mt-5 flex items-center justify-center gap-1.5"
          aria-hidden="true"
        >
          <span className="h-1.5 w-5 rounded-full bg-primary" />
          <span className="size-1.5 rounded-full bg-border" />
          <span className="size-1.5 rounded-full bg-border" />
        </div>
      </section>

      {/* Primary CTA */}
      <Button
        type="button"
        onClick={onGetStarted}
        className="h-12 w-full rounded-xl bg-primary text-base font-semibold text-primary-foreground shadow-sm transition-transform active:scale-[0.98]"
      >
        <span>Get Started</span>
        <ArrowRight className="ml-1.5 size-4.5" />
      </Button>
    </div>
  );
}
