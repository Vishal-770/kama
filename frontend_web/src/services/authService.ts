import { appConfig } from "../config/env";
import type { AdminUser, UserRole } from "../types/auth";

const SESSION_STORAGE_KEY = "kama-admin-session";

function isUserRole(value: unknown): value is UserRole {
  return value === "PLATFORM_ADMIN" || value === "INSTITUTIONAL_REVIEWER";
}

function isAdminUser(value: unknown): value is AdminUser {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.email === "string" &&
    typeof c.accessToken === "string" &&
    isUserRole(c.role)
  );
}

export const authService = {
  async login(
    email: string,
    password: string,
    role: UserRole,
  ): Promise<AdminUser> {
    const res = await fetch(`${appConfig.apiBaseUrl}/admin/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({ email: email.trim(), password, role }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(
        typeof err.detail === "string"
          ? err.detail
          : "Invalid manager email or password.",
      );
    }
    const data = await res.json();
    const user: AdminUser = {
      email: data.email,
      fullName: data.full_name ?? data.email,
      role: isUserRole(data.role) ? data.role : role,
      accessToken: data.access_token,
    };
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    return user;
  },

  logout(): void {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  },

  getSession(): AdminUser | null {
    const storedSession = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!storedSession) return null;
    try {
      const parsed: unknown = JSON.parse(storedSession);
      if (isAdminUser(parsed)) return parsed;
    } catch {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
    return null;
  },
};
