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
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background text-foreground">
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
    return (
      <div className="h-full overflow-y-auto overscroll-contain">
        {showAuth ? (
          <AuthScreen onBack={() => setShowAuth(false)} />
        ) : (
          <OnboardingScreen onGetStarted={() => setShowAuth(true)} />
        )}
      </div>
    );
  }

  if (overlay === "sms") {
    return (
      <div className="h-full overflow-y-auto overscroll-contain">
        <SmsReaderScreen onBack={() => setOverlay("none")} />
      </div>
    );
  }

  if (overlay === "transfer") {
    return (
      <div className="h-full overflow-y-auto overscroll-contain">
        <TransferScreen
          onBack={() => setOverlay("none")}
          onSuccess={() => setActiveTab("activity")}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <div className="flex-1 overflow-y-auto overscroll-contain">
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
      </div>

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
      <div className="flex h-dvh w-full items-center justify-center overflow-hidden bg-muted/40">
        <div className="h-dvh w-full max-w-[430px] overflow-hidden bg-background shadow-sm sm:h-[min(92dvh,780px)] sm:aspect-[9/16] sm:rounded-3xl sm:border sm:border-border">
          <AppContent />
        </div>
      </div>
    </AuthProvider>
  );
}

export default App;
