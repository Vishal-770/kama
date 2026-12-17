# Kama

**Cash-Flow Underwriting, Multi-Account Banking Sandbox, Level-2 Graph Fraud Detection & AI Financial Assistant**

Kama is a full-stack banking and credit underwriting platform built for thin-file, gig-economy, and MSME borrowers.

**Team (`github-ids`):** `navdeep-r` · `AKASSH-M` · `Frank2006x` · `Vishal-770`

---

## Platform Architecture

| Module | Stack | Role |
| :--- | :--- | :--- |
| **Backend API & Engine** ([`backend/`](backend/README.md)) | FastAPI (MVC), PostgreSQL, SQLAlchemy, Alembic | Banking sandbox APIs, Account Aggregator simulator, 12-algorithm underwriting engine, and Ask Kama AI assistant |
| **Bank Manager Portal** ([`frontend_web/`](frontend_web/README.md)) | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Recharts | Loan review queue, custom loan decisioning, interactive 1–2 hop transaction graph, and 12 algorithm pages |
| **Mobile Banking App** ([`mobile-app/`](mobile-app/)) | Tauri v2, React, TypeScript, Tailwind CSS, shadcn/ui | Native mobile UI for account onboarding, UPI & QR payments, cards, deposits, loan requests, AA consent, and Ask Kama chat |

---

## Underwriting & Fraud Engine

See **[`ALGORITHMS.md`](ALGORITHMS.md)** for the complete breakdown of all **12 algorithms**, academic research references, exact valuation formulas, weights, and scorecard decision rules.

---

## Bank Sandbox & AI Capabilities

* **12 Account Types (`A`–`L3`):** Jan Dhan (`A`), Savings (`B`), Current / MSME (`C` with GSTIN/CIN/Udyam), SHG (`D`), Co-op (`E`), Gig Platform (`F`), Fixed Deposit (`S`), Mutual Fund (`M`), KamaPay Wallet (`W`), Credit Card (`L1`), Overdraft (`L2`), and Loan (`L3`).
* **Full Banking Flows:** UPI & dynamic QR generation/scanning, internal & external transfers, payment requests, BBPS bill payments, cards & statements, NACH mandates, disputes, and Account Aggregator (AA) consent & FI data fetch.
* **Ask Kama AI Assistant:** Conversational financial advisor with persistent chat history, retry idempotency, and **FinMemory** user preferences (occupation, financial goal, preferred language).
* **Population & Fraud Simulator:** Synthetic population generator, 15-pattern fraud injector, ledger reconciliation checks, and rich multi-hop demo profiles (`arjun_enterprise`, `meera_hybrid`, `kabir_fraud`).

---

## Quick Start

### 1. Database & Backend API
Requires Docker Compose, `uv`, OpenSSL, and `make`.

```bash
make setup   # Creates .env, installs Python deps, starts PostgreSQL, runs migrations
make dev     # Starts FastAPI on http://127.0.0.1:8000
```

Seed the three rich multi-hop demo profiles (with 140–176 Level-2 transactions each):

```bash
cd backend && uv run python -m scripts.seed_rich_profiles
```

Other helpful database commands: `make db-up`, `make db-shell`, `make db-down`, and `make db-clear CONFIRM=yes` (permanently clears all app data while preserving the schema). See the [Backend Guide](backend/README.md) for API conventions.

### 2. Bank Manager & Underwriting Portal
```bash
cd frontend_web
pnpm install
pnpm dev      # Runs Vite dev server on http://localhost:5173
pnpm build    # Type-checks and builds production bundle
```

### 3. Mobile Banking App
```bash
cd mobile-app
pnpm install
pnpm dev          # Mobile viewport preview
pnpm tauri dev    # Tauri v2 native app
pnpm build        # Production build check
```
