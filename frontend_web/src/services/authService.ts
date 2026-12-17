import type { AdminUser, UserRole } from "../types/auth";

const SESSION_STORAGE_KEY = "kama-admin-session";
const SANDBOX_EMAIL = "admin@kama.in";
const SANDBOX_PASSWORD = "Admin@1234";

function isUserRole(value: unknown): value is UserRole {
  return value === "PLATFORM_ADMIN" || value === "INSTITUTIONAL_REVIEWER";
}

function isAdminUser(value: unknown): value is AdminUser {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.email === "string" &&
    isUserRole(candidate.role)
  );
}

export const authService = {
  async login(
    email: string,
    password: string,
    role: UserRole,
  ): Promise<AdminUser> {
    // TODO: Replace this mock with POST ${VITE_API_BASE_URL}/auth/login.
    await new Promise((resolve) => window.setTimeout(resolve, 400));

    if (
      email.trim().toLowerCase() !== SANDBOX_EMAIL ||
      password !== SANDBOX_PASSWORD
    ) {
      throw new Error("The email or password you entered is incorrect.");
    }

    const user: AdminUser = { email: email.trim(), role };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    return user;
  },

  logout(): void {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  },

  getSession(): AdminUser | null {
    const storedSession = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!storedSession) {
      return null;
    }

    try {
      const session: unknown = JSON.parse(storedSession);
      if (isAdminUser(session)) {
        return session;
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }
    }

    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  },
};
