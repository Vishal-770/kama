import { useState } from "react";
import {
  MobileBottomNav,
  type MobileTabId,
} from "@/components/mobile/MobileBottomNav";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { AccountsScreen } from "@/screens/AccountsScreen";
import { ActivityScreen } from "@/screens/ActivityScreen";
import { AuthScreen } from "@/screens/AuthScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { OnboardingScreen } from "@/screens/OnboardingScreen";
import { ProfileScreen } from "@/screens/ProfileScreen";
import { SmsReaderScreen } from "@/screens/SmsReaderScreen";
import { TransferScreen } from "@/screens/TransferScreen";

type OverlayScreen = "none" | "transfer" | "sms";

function AppContent() {
  const { isAuthenticated, isHydrating } = useAuth();
  const [showAuth, setShowAuth] = useState(false);
  const [activeTab, setActiveTab] = useState<MobileTabId>("home");
  const [activityTab, setActivityTab] = useState<
    "transactions" | "notifications"
  >("transactions");
  const [overlay, setOverlay] = useState<OverlayScreen>("none");

  if (isHydrating) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background text-foreground">
        <img
          src="/logo.png"
          alt="Kama"
          className="size-12 rounded-2xl object-contain"
        />
        <p className="text-xs text-muted-foreground">Loading Kama...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return showAuth ? (
      <AuthScreen onBack={() => setShowAuth(false)} />
    ) : (
      <OnboardingScreen onGetStarted={() => setShowAuth(true)} />
    );
  }

  if (overlay === "sms") {
    return <SmsReaderScreen onBack={() => setOverlay("none")} />;
  }

  if (overlay === "transfer") {
    return (
      <TransferScreen
        onBack={() => setOverlay("none")}
        onSuccess={() => setActiveTab("activity")}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {activeTab === "home" && (
        <HomeScreen
          onOpenAccounts={() => setActiveTab("accounts")}
          onOpenTransfer={() => setOverlay("transfer")}
          onOpenActivity={(initial = "transactions") => {
            setActivityTab(initial);
            setActiveTab("activity");
          }}
          onOpenProfile={() => setActiveTab("more")}
          onOpenSmsReader={() => setOverlay("sms")}
        />
      )}
      {activeTab === "accounts" && <AccountsScreen />}
      {activeTab === "activity" && (
        <ActivityScreen key={activityTab} initialTab={activityTab} />
      )}
      {activeTab === "more" && (
        <ProfileScreen onOpenSmsReader={() => setOverlay("sms")} />
      )}

      <MobileBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onActionPress={() => setOverlay("transfer")}
      />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <div className="flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-muted/40">
        <div className="min-h-dvh w-full max-w-[430px] bg-background shadow-sm sm:min-h-0 sm:aspect-[9/16] sm:overflow-y-auto sm:rounded-3xl sm:border sm:border-border">
          <AppContent />
        </div>
      </div>
    </AuthProvider>
  );
}

export default App;
