/**
 * Central API configuration for Kama Mobile.
 * Change VITE_API_BASE_URL in .env or update DEFAULT_API_BASE_URL below.
 */
export const DEFAULT_API_BASE_URL =
  "https://recipient-gizmo-ecology.ngrok-free.dev";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

export const NGROK_HEADERS: Record<string, string> = {
  "ngrok-skip-browser-warning": "true",
};
