# Kama Admin & Institutional Reviewer Portal

The React + TypeScript frontend lives in `frontend_web/`, separate from the
FastAPI backend and Tauri mobile app.

## Run locally

```bash
cd frontend_web
pnpm install
cp .env.example .env
pnpm dev
```

The mock sandbox login is `admin@kama.in` / `Admin@1234`. The role selector
can be used to preview either authenticated workspace role. Sessions are stored
in browser local storage for this prototype.

Set `VITE_API_BASE_URL` in `.env` when connecting to the FastAPI backend. The
mock behavior is isolated in `src/services/authService.ts`.

## Build

```bash
pnpm build
```
