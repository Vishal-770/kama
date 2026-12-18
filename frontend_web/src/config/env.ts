export const appConfig = {
  apiBaseUrl:
    import.meta.env.VITE_API_BASE_URL ??
    "https://recipient-gizmo-ecology.ngrok-free.dev",
  appName: "Kama",
  consoleName: "Bank Manager & Underwriting Console",
} as const;
