import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LoaderCircle, ArrowDownToLine, ArrowUpFromLine, Banknote, ChartNoAxesCombined, CreditCard, HandCoins, History, Landmark, Layers, List, Receipt, ScanLine, Shield, ShieldCheck, Sparkles, TrendingUp, Users, Wallet } from "lucide-react";
import { MobileBottomNav, type MobileTabId } from "@/components/mobile/MobileBottomNav";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { AccountsScreen, AccountDetails } from "@/screens/AccountsScreen";
import { ActivityScreen, TransactionDetail } from "@/screens/ActivityScreen";
import { AuthScreen } from "@/screens/AuthScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { OnboardingScreen } from "@/screens/OnboardingScreen";
import { ProfileScreen } from "@/screens/ProfileScreen";
import { TransferScreen } from "@/screens/TransferScreen";
import { Analytics, BankingSetup, Beneficiaries, Disputes, PinSettings } from "@/features/banking/SettingsScreens";
import { LoadState, Screen, useBankData } from "@/features/banking/controls";
import type { PaymentPage } from "@/features/banking/PaymentsScreen";
import type { AccountInfo, Transaction } from "@/types/api";
import type { PinStatus } from "@/types/banking";

const Cards = lazy(() => import("@/features/banking/CardsScreen").then(module => ({ default: module.CardsScreen })));
const Upi = lazy(() => import("@/features/banking/UpiScreen").then(module => ({ default: module.UpiScreen })));
const Payments = lazy(() => import("@/features/banking/PaymentsScreen").then(module => ({ default: module.PaymentsScreen })));
const IncomeGraph = lazy(() => import("@/features/income-graph/IncomeGraphScreen").then(module => ({ default: module.IncomeGraphScreen })));
const SmsReader = lazy(() => import("@/screens/SmsReaderScreen").then(module => ({ default: module.SmsReaderScreen })));
const AskKama = lazy(() => import("@/features/assistant/AskKamaScreen").then(module => ({ default: module.AskKamaScreen })));
const SandboxV3 = lazy(() => import("@/features/banking/SandboxV3Screen").then(module => ({ default: module.SandboxV3Screen })));
const WealthAndCredit = lazy(() => import("@/features/banking/WealthAndCreditScreen").then(module => ({ default: module.WealthAndCreditScreen })));
const RailsAndGroups = lazy(() => import("@/features/banking/RailsAndGroupsScreen").then(module => ({ default: module.RailsAndGroupsScreen })));

type Destination = MobileTabId | PaymentPage | "accounts" | "deposit" | "withdraw" | "send" | "services" | "beneficiaries" | "insights" | "income" | "sms" | "assistant" | "disputes" | "pin" | "sandbox_v3" | "wealth" | "rails";
interface Route {
  page: Destination;
  entry?: number;
  account?: number;
  accountHistory?: boolean;
  activityTab?: "transactions" | "notifications";
}

const directory = [
  { title: "Payments", services: [
    { page: "send", label: "Send money", icon: Banknote },
    { page: "scan", label: "Scan & Pay", icon: ScanLine },
    { page: "requests", label: "Request money", icon: HandCoins },
    { page: "bank", label: "Bank transfer", icon: Landmark },
    { page: "bills", label: "Pay bills", icon: Receipt },
    { page: "mandates", label: "Autopay", icon: History },
  ] },
  { title: "Accounts and cards", services: [
    { page: "accounts", label: "Accounts & statements", icon: Wallet },
    { page: "cards", label: "Virtual cards", icon: CreditCard },
    { page: "deposit", label: "Deposit cash", icon: ArrowDownToLine },
    { page: "withdraw", label: "Withdraw cash", icon: ArrowUpFromLine },
    { page: "beneficiaries", label: "Saved recipients", icon: Users },
    { page: "transfers", label: "Transfer history", icon: List },
  ] },
  { title: "Income and planning", services: [
    { page: "assistant", label: "Ask Kama", icon: Sparkles },
    { page: "income", label: "Income Graph", icon: ChartNoAxesCombined },
    { page: "insights", label: "Insights", icon: ChartNoAxesCombined },
    { page: "wealth", label: "Loans, FD/RD & Invest", icon: TrendingUp },
  ] },
  { title: "More tools", services: [
    { page: "sms", label: "SMS & Data Sync", icon: Receipt },
    { page: "rails", label: "Cash, Cheques & SHG", icon: Layers },
    { page: "sandbox_v3", label: "Identity, GST, AA & Family", icon: ShieldCheck },
    { page: "disputes", label: "Disputes", icon: Shield },
  ] },
] as const;

function LoadingScreen({ label }: { label: string }) {
  return <div role="status" className="flex min-h-[60dvh] flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
    <LoaderCircle className="size-7 animate-spin text-primary" aria-hidden />
    {label}
  </div>;
}

function AppContent() {
  const { user, isHydrating, sessionState, restoreSession } = useAuth();
  const [auth, setAuth] = useState<"login" | "register">();
  useEffect(() => {
    if (user || !sessionState) return;
    if (sessionState === "expired") {
      toast.error("Your session has expired. Sign in again to continue.", { id: "kama-session-state" });
    } else {
      toast.error("Kama could not restore your session. Check your connection.", {
        id: "kama-session-state",
        action: { label: "Retry", onClick: () => void restoreSession() },
      });
    }
  }, [user, sessionState, restoreSession]);

  if (isHydrating) return <LoadingScreen label="Opening Kama…" />;
  if (!user) return <div className="flex flex-1 flex-col">
    {auth ? <AuthScreen initialMode={auth} onBack={() => setAuth(undefined)} />
      : <OnboardingScreen onGetStarted={() => setAuth("register")} onSignIn={() => setAuth("login")} />}
  </div>;
  return <BankingApp key={user.username} />;
}

function BankingApp() {
  const accounts = useBankData<AccountInfo[]>("/accounts");
  const pin = useBankData<PinStatus>("/auth/transaction-pin");
  const [route, setRoute] = useState<Route>({ page: "home" });
  const [setup, setSetup] = useState<"account" | "pin">();
  const [setupDone, setSetupDone] = useState(false);
  const [disputeEntry, setDisputeEntry] = useState<Transaction>();
  const [activityMounted, setActivityMounted] = useState(false);
  const [activityTab, setActivityTab] = useState<"transactions" | "notifications">("transactions");
  const scrollPositions = useRef(new Map<number, number>());
  const historyDepth = useRef(0);

  useEffect(() => {
    history.replaceState({ kamaRoute: { page: "home" }, depth: 0 }, "");
    const onPop = (event: PopStateEvent) => {
      if (!event.state?.kamaRoute) return;
      historyDepth.current = event.state.depth;
      setRoute(event.state.kamaRoute);
      requestAnimationFrame(() => scrollTo(0, scrollPositions.current.get(event.state.depth) ?? 0));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!accounts.data || !pin.data || setupDone || setup) return;
    if (accounts.data.length === 0) setSetup("account");
    else if (!pin.data.has_pin) setSetup("pin");
    else setSetupDone(true);
  }, [accounts.data, pin.data, setupDone, setup]);

  function go(next: Route | Destination) {
    const destination = typeof next === "string" ? { page: next } : next;
    if (destination.page === "activity" && !destination.account && !destination.entry) {
      setActivityMounted(true);
      setActivityTab(destination.activityTab ?? "transactions");
    }
    if (JSON.stringify(route) === JSON.stringify(destination)) return;
    scrollPositions.current.set(historyDepth.current, window.scrollY);
    historyDepth.current++;
    scrollPositions.current.delete(historyDepth.current);
    history.pushState({ kamaRoute: destination, depth: historyDepth.current }, "");
    setRoute(destination);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }

  const back = () => historyDepth.current > 0 ? history.back() : go("home");
  const activity = (entry?: number) => go({ page: "activity", entry });
  const dispute = (entry: Transaction) => { setDisputeEntry(entry); go({ page: "disputes", entry: entry.id }); };
  const { page } = route;
  const active = (["home", "activity", "scan", "cards", "profile"] as const).find(item => item === page);

  if (!accounts.data || !pin.data) return <Screen title="Opening Kama">
    <LoadState error={accounts.error ?? pin.error} reload={() => { accounts.reload(); pin.reload(); }} />
  </Screen>;
  if (setup) return <BankingSetup stage={setup} next={() => {
    if (setup === "account") {
      accounts.reload();
      if (!pin.data?.has_pin) { setSetup("pin"); return; }
    }
    setSetupDone(true);
    setSetup(undefined);
  }} />;
  if (!setupDone) return <LoadingScreen label="Opening your accounts…" />;

  let content;
  switch (page) {
    case "home": content = <HomeScreen onOpenAccounts={() => go("accounts")} onOpenTransfer={() => go("send")}
      onOpenActivity={(tab = "transactions") => go({ page: "activity", activityTab: tab })}
      onOpenProfile={() => go("profile")} onService={go} onTransaction={activity} />; break;
    case "profile": content = <ProfileScreen onPin={() => go("pin")} onBeneficiaries={() => go("beneficiaries")} />; break;
    case "accounts":
    case "deposit":
    case "withdraw":
      content = route.account && route.accountHistory
        ? <ActivityScreen account={route.account} back={back} onTransaction={activity} />
        : route.account ? <AccountDetails id={route.account} back={back} history={() => go({ page: "accounts", account: route.account, accountHistory: true })} />
        : <AccountsScreen key={page} initialAction={page === "accounts" ? undefined : page} onBack={back} onDetails={id => go({ page: "accounts", account: id })} />; break;
    case "activity":
      if (route.entry) content = <TransactionDetail id={route.entry} back={back} dispute={dispute} />;
      break;
    case "send": content = <TransferScreen onBack={back} onSuccess={() => activity()} />; break;
    case "scan": content = <Upi activity={activity} />; break;
    case "cards": content = <Cards activity={activity} />; break;
    case "requests":
    case "mandates":
    case "bills":
    case "bank":
    case "transfers":
      content = <Payments key={page} page={page} back={back} activity={activity} />; break;
    case "pin": content = <PinSettings back={back} />; break;
    case "beneficiaries": content = <Beneficiaries back={back} />; break;
    case "insights": content = <Analytics back={back} />; break;
    case "assistant": content = <AskKama onBack={back} onOpenBankEntry={activity} onOpenIncomeGraph={() => go("income")} onOpenSmsImport={() => go("sms")} />; break;
    case "income": content = <IncomeGraph onBack={back} />; break;
    case "sms": content = <SmsReader onBack={back} />; break;
    case "sandbox_v3": content = <SandboxV3 back={back} />; break;
    case "wealth": content = <WealthAndCredit back={back} />; break;
    case "rails": content = <RailsAndGroups back={back} />; break;
    case "disputes": content = <Disputes key={route.entry ?? "all"} back={back} entry={route.entry ? disputeEntry : undefined} detail={activity} />; break;
    case "services":
      content = <Screen title="Banking services" back={back}>
        <div className="space-y-6">
          {directory.map(({ title, services }) => (
            <section key={title}>
              <h2 className="mb-3 text-lg font-medium tracking-tight">{title}</h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {services.map(({ page: destination, label, icon: Icon }) => (
                  <Button key={destination} variant="ghost" onClick={() => go(destination)}
                    className="min-w-0 flex-col items-start justify-start gap-3 rounded-2xl bg-card p-3.5 text-left leading-snug">
                    <Icon className="size-5 shrink-0 text-primary" />{label}
                  </Button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </Screen>; break;
  }

  return <div className="flex min-w-0 flex-1 flex-col">
    <div className="min-w-0 flex-1">
      {activityMounted && <div hidden={page !== "activity" || Boolean(route.entry)}>
        <ActivityScreen initialTab={activityTab} onTransaction={activity} />
      </div>}
      <Suspense fallback={<LoadingScreen label="Loading…" />}>{content}</Suspense>
    </div>
    {active && !route.entry && <MobileBottomNav activeTab={active} onTabChange={go} />}
  </div>;
}

function App() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const root = document.documentElement;
    const updateKeyboardInset = () => {
      // Pinch zoom also shrinks the visual viewport. Keep normal browser panning
      // in that case and only lift the sheet for a keyboard at normal scale.
      const inset = Math.abs(viewport.scale - 1) < 0.01
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
        : 0;
      root.style.setProperty("--kama-keyboard-inset", `${inset}px`);
    };
    updateKeyboardInset();
    viewport.addEventListener("resize", updateKeyboardInset);
    viewport.addEventListener("scroll", updateKeyboardInset);
    window.addEventListener("resize", updateKeyboardInset);
    return () => {
      viewport.removeEventListener("resize", updateKeyboardInset);
      viewport.removeEventListener("scroll", updateKeyboardInset);
      window.removeEventListener("resize", updateKeyboardInset);
      root.style.removeProperty("--kama-keyboard-inset");
    };
  }, []);

  return (
    <AuthProvider>
      <div className="kama-shell">
        <AppContent />
        <Toaster position="top-center" />
      </div>
    </AuthProvider>
  );
}

export default App;
