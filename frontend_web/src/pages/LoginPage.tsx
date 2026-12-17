import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowRight, Eye, EyeOff } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Input } from "@/components/ui/input";
import { KamaMark } from "../components/KamaMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../types/auth";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("PLATFORM_ADMIN");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  function validateEmail(value: string): string {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? "" : "Enter a valid work email address.";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextEmailError = validateEmail(email);
    const nextPasswordError = password ? "" : "Enter your password.";
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setErrorMessage("");

    if (nextEmailError || nextPasswordError) {
      return;
    }

    setIsSubmitting(true);
    try {
      await login(email, password, role);
      const destination =
        (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "/dashboard";
      navigate(destination, { replace: true });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Sign-in could not be completed. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function fillManagerCredentials() {
    setEmail("manager@kama.bank");
    setPassword("Manager@1234");
    setRole("INSTITUTIONAL_REVIEWER");
    setEmailError("");
    setPasswordError("");
    setErrorMessage("");
  }

  return (
    <div className="admin-layout admin-login min-h-dvh bg-background text-foreground">
      <header className="admin-mast admin-inverse">
        <div className="admin-gutter flex items-center justify-between gap-4 py-3">
          <Link to="/" aria-label="Kama home">
            <KamaMark inverse />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="admin-gutter flex flex-col items-center">
        <section aria-labelledby="sign-in-heading" className="admin-login-panel w-full max-w-md space-y-5">
          <div>
            <h1 id="sign-in-heading" className="admin-title">
              Sign in to Kama
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Use your administrator or institutional reviewer credentials.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {errorMessage && (
              <p
                role="alert"
                className="flex items-start gap-2 border-l-2 border-destructive pl-3 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {errorMessage}
              </p>
            )}

            <Field data-invalid={Boolean(emailError)} className="gap-1.5">
              <FieldLabel htmlFor="email">Work email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setEmailError("");
                }}
                onBlur={() => setEmailError(validateEmail(email))}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "email-error" : undefined}
                placeholder="name@institution.in"
                className="h-11"
              />
              <FieldError id="email-error" className="text-xs">
                {emailError}
              </FieldError>
            </Field>

            <Field data-invalid={Boolean(passwordError)} className="gap-1.5">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <InputGroup className="h-11">
                <InputGroupInput
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setPasswordError("");
                  }}
                  onBlur={() => setPasswordError(password ? "" : "Enter your password.")}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? "password-error" : undefined}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-sm"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <FieldError id="password-error" className="text-xs">
                {passwordError}
              </FieldError>
            </Field>

            <Button type="submit" disabled={isSubmitting} className="h-11 w-full">
              {isSubmitting ? (
                <>
                  <Spinner aria-hidden="true" /> Signing in
                </>
              ) : (
                <>
                  Sign in <ArrowRight className="size-4" />
                </>
              )}
            </Button>
          </form>

          <div className="border-t pt-4">
            <Button type="button" variant="outline" onClick={fillManagerCredentials} className="h-9">
              Fill sandbox manager credentials
            </Button>
            <p className="mt-3 text-xs text-muted-foreground">
              Administrative sessions and Passport reviews are logged.
            </p>
          </div>
        </section>

        <section
          className="admin-inverse order-first py-8 text-center sm:py-12"
          aria-labelledby="console-heading"
        >
          <h2 id="console-heading" className="text-3xl font-medium tracking-tight sm:text-5xl">
            Underwriting console
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Review income records, trace transactions and assess loan applications.
          </p>
          <dl className="mt-4 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm">
            <div>
              <dt className="text-muted-foreground">Environment</dt>
              <dd className="mt-0.5 font-medium">Sandbox</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Data residency</dt>
              <dd className="mt-0.5 font-medium">India region</dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}
