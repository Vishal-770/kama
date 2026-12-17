export type UserRole = "PLATFORM_ADMIN" | "INSTITUTIONAL_REVIEWER";

export interface AdminUser {
  email: string;
  role: UserRole;
}

export interface AuthState {
  user: AdminUser | null;
  isAuthenticated: boolean;
}
