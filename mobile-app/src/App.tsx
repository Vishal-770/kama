import { useState } from "react";
import { HomeScreen } from "@/screens/HomeScreen";
import { OnboardingScreen } from "@/screens/OnboardingScreen";

function App() {
  const [hasStarted, setHasStarted] = useState(false);

  return (
    <div className="flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-muted/40">
      <div className="min-h-dvh w-full max-w-[430px] bg-background shadow-sm sm:min-h-0 sm:aspect-[9/16] sm:overflow-y-auto sm:rounded-3xl sm:border sm:border-border">
        {hasStarted ? (
          <HomeScreen onBackToOnboarding={() => setHasStarted(false)} />
        ) : (
          <OnboardingScreen onGetStarted={() => setHasStarted(true)} />
        )}
      </div>
    </div>
  );
}

export default App;
