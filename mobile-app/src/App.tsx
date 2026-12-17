import { useState } from "react";
import { HomeScreen } from "@/screens/HomeScreen";
import { OnboardingScreen } from "@/screens/OnboardingScreen";
import { SmsReaderScreen } from "@/screens/SmsReaderScreen";

type Screen = "onboarding" | "home" | "sms";

function App() {
  const [screen, setScreen] = useState<Screen>("onboarding");

  return (
    <div className="flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-muted/40">
      <div className="min-h-dvh w-full max-w-[430px] bg-background shadow-sm sm:min-h-0 sm:aspect-[9/16] sm:overflow-y-auto sm:rounded-3xl sm:border sm:border-border">
        {screen === "onboarding" && (
          <OnboardingScreen onGetStarted={() => setScreen("home")} />
        )}
        {screen === "home" && (
          <HomeScreen
            onBackToOnboarding={() => setScreen("onboarding")}
            onOpenSmsReader={() => setScreen("sms")}
          />
        )}
        {screen === "sms" && (
          <SmsReaderScreen onBack={() => setScreen("home")} />
        )}
      </div>
    </div>
  );
}

export default App;
