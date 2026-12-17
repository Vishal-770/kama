export const appConfig = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000",
  appName: "Kama",
  consoleName: "Bank Manager & Underwriting Console",
} as const;
