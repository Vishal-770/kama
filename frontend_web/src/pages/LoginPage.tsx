import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { KamaMark } from "../components/KamaMark";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../types/auth";

const pillars = [
  {
    icon: Waypoints,
    title: "Evidence Provenance",
    description:
      "Distinguish supported records from operational estimates.",
  },
  {
    icon: Fingerprint,
    title: "Deterministic Auditability",
    description:
      "Rule-based reconciliation and tamper-evident integrity seals.",
  },
  {
    icon: ShieldCheck,
    title: "Consent-First Governance",
    description: "DPDP-aligned institutional access controls.",
  },
];

const roleOptions: { value: UserRole; label: string }[] = [
  { value: "PLATFORM_ADMIN", label: "Platform Administrator" },
  { value: "INSTITUTIONAL_REVIEWER", label: "Institutional Reviewer" },
];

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
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
      ? ""
      : "Enter a valid work email address.";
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
        (location.state as { from?: { pathname?: string } } | null)?.from
          ?.pathname ?? "/dashboard";
      navigate(destination, { replace: true });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Sign-in could not be completed. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function fillSandboxCredentials() {
    setEmail("admin@kama.in");
    setPassword("Admin@1234");
    setRole("PLATFORM_ADMIN");
    setEmailError("");
    setPasswordError("");
    setErrorMessage("");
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
    <main className="min-h-dvh bg-slate-50 lg:grid lg:grid-cols-[42%_58%]">
      <aside className="governance-grid flex min-h-[440px] flex-col bg-[#0f172a] px-7 py-8 text-white sm:px-10 lg:min-h-dvh lg:px-[clamp(2.5rem,6vw,6.75rem)] lg:py-11">
        <header className="flex items-center justify-between gap-5">
          <KamaMark inverse />
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-slate-400 sm:text-[10px]">
            Admin &amp; governance console
          </span>
        </header>

        <div className="my-auto max-w-[570px] py-14 lg:py-20">
          <p className="mb-5 font-mono text-[10px] uppercase tracking-[0.19em] text-emerald-400">
            Evidence-led financial identity
          </p>
          <h1 className="max-w-[540px] text-[clamp(2.1rem,4vw,3.55rem)] font-medium leading-[1.12] tracking-[-0.052em] text-white">
            Structured financial evidence for informal-sector underwriting.
          </h1>
          <p className="mt-6 max-w-[490px] text-[15px] leading-7 text-slate-300">
            Review consent-governed Living Income Passports, trace record
            provenance, and audit deterministic income assessments.
          </p>

          <div className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {pillars.map(({ icon: Icon, title, description }) => (
              <div key={title} className="flex gap-4 py-[18px]">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-white/10 text-emerald-300">
                  <Icon size={17} strokeWidth={1.6} />
                </span>
                <div>
                  <h2 className="text-[13px] font-medium text-slate-100">
                    {title}
                  </h2>
                  <p className="mt-1 text-[12px] leading-5 text-slate-400">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <footer className="flex flex-wrap gap-x-3 gap-y-1 border-t border-white/10 pt-5 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400 sm:text-[10px]">
          <span>Environment: Sandbox</span>
          <span aria-hidden="true" className="text-emerald-400">
            •
          </span>
          <span>Data residency: India-region</span>
        </footer>
      </aside>

      <section className="flex min-h-[620px] items-center justify-center px-5 py-12 sm:px-10 lg:min-h-dvh lg:px-[clamp(2.5rem,7vw,8rem)]">
        <div className="w-full max-w-[440px]">
          <div className="mb-8 lg:hidden">
            <KamaMark />
          </div>
          <div className="mb-7">
            <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-emerald-700">
              Secure institutional access
            </p>
            <h2 className="text-[27px] font-semibold tracking-[-0.045em] text-slate-950">
              Sign in to Kama Console
            </h2>
            <p className="mt-2 text-[14px] leading-6 text-slate-600">
              Enter your authorised administrator or institutional reviewer
              credentials.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-7">
            <form onSubmit={handleSubmit} noValidate>
              {errorMessage && (
                <div
                  className="mb-5 flex gap-3 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] leading-5 text-red-800"
                  role="alert"
                >
                  <AlertCircle
                    className="mt-0.5 shrink-0"
                    size={17}
                    strokeWidth={1.8}
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-[12px] font-medium text-slate-800"
                  >
                    Work email
                  </label>
                  <div className="relative">
                    <Mail
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      size={17}
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                    <input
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
                      className={`h-11 w-full rounded-md border bg-white pl-10 pr-3 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-900/10 ${
                        emailError ? "border-red-400" : "border-slate-200"
                      }`}
                    />
                  </div>
                  {emailError && (
                    <p
                      id="email-error"
                      className="mt-1.5 text-[11px] text-red-700"
                    >
                      {emailError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-[12px] font-medium text-slate-800"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <LockKeyhole
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      size={17}
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setPasswordError("");
                      }}
                      onBlur={() =>
                        setPasswordError(
                          password ? "" : "Enter your password.",
                        )
                      }
                      aria-invalid={Boolean(passwordError)}
                      aria-describedby={
                        passwordError ? "password-error" : undefined
                      }
                      placeholder="Enter your password"
                      className={`h-11 w-full rounded-md border bg-white pl-10 pr-11 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-900/10 ${
                        passwordError ? "border-red-400" : "border-slate-200"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1 top-1 flex size-9 items-center justify-center rounded text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff size={17} strokeWidth={1.7} />
                      ) : (
                        <Eye size={17} strokeWidth={1.7} />
                      )}
                    </button>
                  </div>
                  {passwordError && (
                    <p
                      id="password-error"
                      className="mt-1.5 text-[11px] text-red-700"
                    >
                      {passwordError}
                    </p>
                  )}
                </div>

                <fieldset>
                  <legend className="mb-2 block text-[12px] font-medium text-slate-800">
                    Access role
                  </legend>
                  <div className="grid grid-cols-2 rounded-md border border-slate-200 bg-slate-50 p-1">
                    {roleOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={role === option.value}
                        onClick={() => setRole(option.value)}
                        className={`min-h-10 rounded-[5px] px-2 text-[11px] font-medium leading-4 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-700 ${
                          role === option.value
                            ? "border border-slate-200 bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                            : "border border-transparent text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#0f2942] px-4 text-[13px] font-medium text-white transition hover:bg-[#1e3a5f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800 disabled:cursor-wait disabled:opacity-75"
              >
                {isSubmitting ? (
                  <>
                    <span
                      className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white"
                      aria-hidden="true"
                    />
                    Signing in
                  </>
                ) : (
                  <>
                    Continue to Console
                    <ArrowRight size={16} strokeWidth={1.8} />
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-3 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">
                <span className="size-1.5 rounded-full bg-emerald-600" />
                Sandbox access utility
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={fillManagerCredentials}
                  className="flex min-h-9 w-full items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50/50 px-3 text-left text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                >
                  <span>Fill Bank Manager (manager@kama.bank)</span>
                  <Check size={15} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={fillSandboxCredentials}
                  className="flex min-h-9 w-full items-center justify-between gap-3 rounded-md border border-slate-200 px-3 text-left text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
                >
                  <span>Fill Platform Admin (admin@kama.in)</span>
                  <Check size={15} strokeWidth={1.8} />
                </button>
              </div>
            </div>
          </div>

          <p className="mt-5 text-center text-[11px] leading-5 text-slate-500">
            All administrative sessions and Passport reviews are logged for
            compliance and audit integrity.
          </p>
          <p className="mt-4 text-center font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400">
            Restricted access · India-region
          </p>
        </div>
      </section>
    </main>
  );
}
