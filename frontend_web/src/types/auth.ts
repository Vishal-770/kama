export type UserRole = "PLATFORM_ADMIN" | "INSTITUTIONAL_REVIEWER";

export interface AdminUser {
  email: string;
  fullName: string;
  role: UserRole;
  accessToken: string;
}
