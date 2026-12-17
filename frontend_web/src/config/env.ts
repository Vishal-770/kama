export const appConfig = {
  apiBaseUrl:
    import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1",
  appName: "Kama",
  consoleName: "Admin & Governance Console",
} as const;
