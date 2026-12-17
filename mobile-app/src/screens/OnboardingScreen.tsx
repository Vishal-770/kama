import { ArrowRight, Building2, QrCode, ShieldCheck } from "lucide-react";
import onboardingVendor from "@/assets/onboarding-vendor.png";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface OnboardingScreenProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const HIGHLIGHTS = [
  { icon: Building2, title: "Accounts A–W", subtitle: "Savings & Business" },
  { icon: QrCode, title: "UPI & QR", subtitle: "Instant & Lite" },
  { icon: ShieldCheck, title: "KYC & GST", subtitle: "Verified Records" },
];

export function OnboardingScreen({ onGetStarted, onSignIn }: OnboardingScreenProps) {
  return (
    <div className="flex flex-1 flex-col justify-between bg-background px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Brand header */}
      <header className="flex items-center gap-2.5">
        <img
          src="/logo.png"
          alt="Kama logo"
          className="size-9 rounded-xl object-contain"
        />
        <span className="text-xl font-bold tracking-tight text-foreground">
          Kama
        </span>
      </header>

      {/* Hero Copy + Framed Illustration */}
      <section className="flex flex-1 flex-col justify-center gap-5 py-4">
        <div className="space-y-2">
          <h1 className="text-[1.85rem] leading-[1.15] font-bold tracking-tight text-foreground">
            From daily work to credible banking
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Open savings, Jan Dhan, or business accounts, pay with UPI & QR, and build verified financial records.
          </p>
        </div>

        {/* Clean framed hero visual */}
        <div className="relative flex h-64 w-full items-end justify-center overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-b from-primary/12 via-primary/6 to-card">
          <div
            aria-hidden="true"
            className="absolute top-6 size-48 rounded-full bg-primary/15 blur-2xl"
          />
          <img
            src={onboardingVendor}
            alt="Small business owner using Kama on smartphone"
            className="relative z-10 h-[94%] w-auto object-contain object-bottom mix-blend-multiply dark:mix-blend-normal"
          />
        </div>

        {/* Uniform 3-card feature strip */}
        <div className="grid grid-cols-3 gap-2.5">
          {HIGHLIGHTS.map(({ icon: Icon, title, subtitle }) => (
            <Card key={title} className="border-border bg-card shadow-none">
              <CardContent className="flex flex-col items-center gap-1.5 p-3 text-center">
                <span className="grid size-9 place-items-center rounded-xl bg-primary/12 text-primary">
                  <Icon className="size-4" />
                </span>
                <p className="text-xs font-semibold leading-tight text-foreground">
                  {title}
                </p>
                <p className="text-[11px] leading-tight text-muted-foreground">
                  {subtitle}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Bottom CTAs */}
      <footer className="flex flex-col gap-2.5">
        <Button
          type="button"
          className="h-12 w-full rounded-xl text-sm font-semibold shadow-sm active:scale-[0.98]"
          onClick={onGetStarted}
        >
          Get started <ArrowRight className="size-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full rounded-xl text-sm font-medium active:scale-[0.98]"
          onClick={onSignIn}
        >
          I already have an account
        </Button>
      </footer>
    </div>
  );
}
