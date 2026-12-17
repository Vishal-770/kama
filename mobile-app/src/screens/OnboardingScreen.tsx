import { ArrowUpRight, Building2, QrCode, ShieldCheck } from "lucide-react";
import onboardingVendor from "@/assets/onboarding-vendor.png";
import { Button } from "@/components/ui/button";

interface OnboardingScreenProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const highlights = [
  { icon: Building2, title: "Accounts", subtitle: "Savings & business" },
  { icon: QrCode, title: "Payments", subtitle: "UPI & QR" },
  { icon: ShieldCheck, title: "Records", subtitle: "KYC & GST" },
];

export function OnboardingScreen({ onGetStarted, onSignIn }: OnboardingScreenProps) {
  return (
    <main className="kama-welcome flex flex-1 flex-col">
      <header className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] text-white">
        <div className="flex items-center gap-2 text-xl font-medium tracking-tight">
          <img src="/logo.png" alt="" className="size-9 rounded-xl bg-white object-contain" />
          Kama
        </div>
        <Button variant="ghost" className="rounded-full border-white/25 px-5" onClick={onSignIn}>Sign in</Button>
      </header>
      <section className="flex flex-1 flex-col items-center justify-end px-4 pt-9 text-center text-white">
        <h1 className="max-w-[16ch] text-[clamp(2rem,9.2vw,3rem)] leading-[1.1] font-medium tracking-tight text-balance">
          Banking for the way you work
        </h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-balance text-white/80">
          Pay with UPI, track your earnings and build an income record as you go.
        </p>
        <img src={onboardingVendor} alt="" className="mt-5 h-[clamp(11rem,35dvh,25rem)] object-contain" />
      </section>
      <footer className="px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <ul className="grid grid-cols-3 gap-2">
          {highlights.map(({ icon: Icon, title, subtitle }) => (
            <li key={title} className="flex flex-col items-center rounded-2xl bg-background px-1 py-4 text-center shadow-xs">
              <Icon className="mb-3 size-5 text-primary" />
              <span className="text-sm font-medium">{title}</span>
              <span className="mt-1 text-xs text-muted-foreground">{subtitle}</span>
            </li>
          ))}
        </ul>
        <Button className="relative mt-6 min-h-13 w-full text-base" onClick={onGetStarted}>
          Get started <span className="absolute right-1.5 grid size-10 place-items-center rounded-full bg-navy text-lime"><ArrowUpRight /></span>
        </Button>
        <p className="mt-4 text-center text-xs text-muted-foreground">Sandbox banking with simulated funds</p>
      </footer>
    </main>
  );
}
