import { useState, type FormEvent } from "react";
import { ArrowLeft, Lock, Mail, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";

interface AuthScreenProps {
  onBack?: () => void;
}

/** Native mobile authentication screen (Sign In / Create Account). */
export function AuthScreen({ onBack }: AuthScreenProps) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");

  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !loginPassword) {
      setError("Enter your username or email and password.");
      return;
    }
    setIsSubmitting(true);
    try {
      await login(identifier, loginPassword);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to reach the server. Check your connection."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[a-zA-Z0-9_]{3,255}$/.test(username.trim())) {
      setError(
        "Username must be at least 3 characters (letters, numbers, underscores)."
      );
      return;
    }
    if (!email.trim().includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (registerPassword.length < 15) {
      setError("Password must be at least 15 characters.");
      return;
    }
    setIsSubmitting(true);
    try {
      await register(username, email, registerPassword);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to create account. Check your connection."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-foreground">
      <header className="flex items-center justify-between py-2">
        {onBack ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label="Back"
            className="size-11 rounded-full active:scale-[0.96]"
          >
            <ArrowLeft className="size-5" />
          </Button>
        ) : (
          <div className="size-11" />
        )}
        <div className="flex items-center gap-2">
          <img
            src="/logo.png"
            alt="Kama logo"
            className="size-7 rounded-lg object-contain"
          />
          <span className="text-base font-bold tracking-tight">Kama</span>
        </div>
        <div className="size-11" />
      </header>

      <main className="my-auto py-4">
        <div className="mb-5">
          <h1 className="text-2xl font-bold tracking-tight">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "login"
              ? "Sign in to manage your INR accounts and transfers."
              : "Open your Kama banking profile in seconds."}
          </p>
        </div>

        <Tabs
          value={mode}
          onValueChange={(v) => {
            setMode(v as "login" | "register");
            setError(null);
          }}
        >
          <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-muted p-1">
            <TabsTrigger value="login" className="h-9 rounded-lg text-sm">
              Sign In
            </TabsTrigger>
            <TabsTrigger value="register" className="h-9 rounded-lg text-sm">
              Register
            </TabsTrigger>
          </TabsList>

          {error && (
            <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
              {error}
            </div>
          )}

          <TabsContent value="login" className="mt-4">
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-identifier" className="text-xs">
                      Username or Email
                    </Label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
                      <Input
                        id="login-identifier"
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="ravi_sharma"
                        className="h-11 bg-background pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="login-password" className="text-xs">
                      Password
                    </Label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
                      <Input
                        id="login-password"
                        type="password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter password"
                        className="h-11 bg-background pl-9"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-11 w-full rounded-xl bg-primary font-semibold text-primary-foreground active:scale-[0.98]"
                  >
                    {isSubmitting ? "Signing in..." : "Sign In"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="register" className="mt-4">
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-username" className="text-xs">
                      Username
                    </Label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
                      <Input
                        id="reg-username"
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="ravi_sharma"
                        className="h-11 bg-background pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-email" className="text-xs">
                      Email
                    </Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
                      <Input
                        id="reg-email"
                        type="email"
                        autoCapitalize="none"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ravi@example.com"
                        className="h-11 bg-background pl-9"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-password" className="text-xs">
                      Password (min 15 characters)
                    </Label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
                      <Input
                        id="reg-password"
                        type="password"
                        value={registerPassword}
                        onChange={(e) => setRegisterPassword(e.target.value)}
                        placeholder="At least 15 characters"
                        className="h-11 bg-background pl-9"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-11 w-full rounded-xl bg-primary font-semibold text-primary-foreground active:scale-[0.98]"
                  >
                    {isSubmitting ? "Creating account..." : "Create Account"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
