export const appConfig = {
  apiBaseUrl:
    import.meta.env.VITE_API_BASE_URL ??
    "https://recipient-gizmo-ecology.ngrok-free.dev/api/v1",
  appName: "Kama",
  consoleName: "Bank Manager & Underwriting Console",
} as const;
