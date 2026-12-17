# Kama

> Cash-flow underwriting, multi-account banking sandbox, Level-2 transaction graph fraud detection, and conversational AI financial guidance for thin-file & MSME borrowers.

**Team (`github-ids`):** `navdeep-r` · `AKASSH-M` · `Frank2006x` · `Vishal-770`

---

## Architecture

| Component | Stack | Purpose |
| --- | --- | --- |
| [`backend/`](backend/README.md) | FastAPI (MVC), PostgreSQL, SQLAlchemy (async), Alembic, `uv` | Banking sandbox APIs, 12-algorithm underwriting engine, AA simulator, and Ask Kama AI assistant |
| [`frontend_web/`](frontend_web/README.md) | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Recharts | Bank Manager & Underwriting Portal (interactive 1–2 hop transaction graph, 12 algorithm pages, loan queue & custom decisioning) |
| [`mobile-app/`](mobile-app/) | Tauri v2, React, TypeScript, Tailwind CSS, shadcn/ui (`pnpm`) | Mobile-first banking app (account onboarding, UPI/QR pay & receive, cards, deposits, loans, AA consent, Ask Kama chat) |

---

## Bank Sandbox Features

- **Multi-Account Ledger (`A`–`L3`)**: Jan Dhan / BSBDA (`A`), Savings (`B`), Current / MSME (`C` with GSTIN/CIN/Udyam), SHG Group (`D`), Co-op (`E`), Gig / Platform (`F`), Fixed Deposit (`S`), Mutual Fund (`M`), KamaPay Wallet (`W`), Credit Card (`L1`), Overdraft (`L2`), and Microfinance / Working Capital Loan (`L3`).
- **Payments & Banking Operations**: Internal & external transfers, UPI VPA & dynamic QR generation/scanning, payment requests, cards & statements, BBPS bill payments, NACH / payment mandates, beneficiaries, disputes, and statements.
- **Account Aggregator (AA) & Alternative Evidence**: Consent lifecycle (`POST /aa/consents` → approve → `GET /aa/fi/fetch/{consent_id}`), platform earnings, merchant settlements, co-op ledgers, peer confirmations, self-declared cash, and bureau tradelines/enquiries.
- **Population & Fraud Simulator**: `POST /api/v1/sim/population/generate`, `POST /api/v1/sim/fraud/inject`, ledger reconciliation (`reconcile_ledger`), and rich demo seeding ([`backend/scripts/seed_rich_profiles.py`](backend/scripts/seed_rich_profiles.py)).

---

## 12-Algorithm Underwriting & Level-2 Graph Engine

Located in [`backend/app/engine/`](backend/app/engine/):

### Layer 1 — Graph Fraud & Telemetry (`composite_fraud_risk`, `0..1`)
| # | Algorithm | Weight | What It Detects |
| --- | --- | :---: | --- |
| **1** | **FlowScope Pass-Through & Fan-In/Out** (*Li et al., AAAI-20*) | **22%** | Rapid 24h inflows immediately swept out (`>= 85–95%`) and mule fan-in/fan-out hubs |
| **2** | **Temporal Graph Cycles** (*Kim et al., 2024*) | **26%** | Bounded-hop circular round-tripping (`A → B → C → A`, `<= 5` hops, `dt <= 7d`) |
| **3** | **Level-2 Temporal Line-Graph & PPR Diffusion** (*LAS-GNN + LineMVGNN + AMLPD + CARE-GNN*) | **22%** | 1-hop & 2-hop open layering (`Applicant → Kama Intermediary → External Sink`), `0.45 × rapid_2hop_rate + 0.35 × diffused_ppr_risk + 0.20 × exposure_ratio` |
| **4** | **MAD Cash-Stuffing & Smurfing Z-Score** | **17%** | Abnormal CDM cash spikes and sub-₹50k structuring right before loan applications |
| **5** | **Digital Footprint & Telemetry** (*Berg et al., RFS 2020*) | **13%** | Shared devices across persons, untrusted devices, geo-location jumps, late-night (`00–05h`) spikes |

### Layer 2 — Income Reconstruction & Volatility
6. **Verifiability-Weighted Income Aggregation** — Tier 1 (verified bank/platform/merchant/coop inflows at 100%), Tier 2 (corroborated peer confirmations at 65%–100%), Tier 3 (self-declared cash capped at `35%` of Tier 1).
7. **Empirical Bayes Hierarchical Shrinkage** (*Yu & Moyeed JRSS-A*) — Blends observed monthly mean with cohort priors (`occupation_tag`, `income_pattern`) for thin-file applicants.
8. **Conformalized Quantile Regression (CQR)** (*Romano et al., NeurIPS 2019*) — Distribution-free `[Q20, Q80]` income bounds and Income Stability Index (`ISI`).
9. **Non-Exchangeable Adaptive Conformal** (*Barber et al., 2023*) — Exponentially decayed monthly weights to compute the conservative **Lean-Month Floor**.
10. **Household Consumption Regularity** (*Lee, Yang & Anderson*) — Essential vs. discretionary spend stability across MCCs.

### Layer 3 — Network & Final Scorecard (`0..100` + Calibrated PD)
11. **Social & SHG Network Centrality** (*Óskarsdóttir et al., 2019*) — SHG membership, peer links, active UPI circles, and counterparty diversity (`+8.0 pts max`).
12. **FinRegLab Cash-Flow Scorecard + Isotonic Calibrated PD** — Base `52.0` + stability (`+18`), liquidity ADB cushion (`+12`), consumption (`+10`), network (`+8`), full KYC (`+6`), verified active GSTIN (`+6`), minus `45 × composite_fraud_risk`, `FOIR_lean`, failed NACH (`-7.5` each), DPD (`-28 max`), overdue cards (`-10` each), open identity conflicts (`-22` each), and excess enquiries.
    - **Hard Reject Gates**: `composite_fraud_risk >= 0.45`, `open_conflicts > 0`, or `max_dpd >= 30`.
    - **Decision Grades**: `>= 82` → **A (`APPROVE`)**, `>= 58` → **B (`CONDITIONAL_APPROVE`)**, `< 58` → **C**.

---

## Ask Kama AI Assistant

- **Endpoints**: `/api/v1/assistant/chat` (`POST`, `GET`, `DELETE`) and `/api/v1/assistant/preferences` (`GET`, `PUT`, `DELETE`) in [`backend/app/controllers/assistant.py`](backend/app/controllers/assistant.py).
- **Capabilities**: Conversational financial guidance with persistent chat history, retry idempotency, and **FinMemory** user preferences (`occupation`, `financial_goal`, `preferred_language`).

---

## Local Setup & Development

### 1. Database & Backend (`make setup` / `make dev`)
With Docker Compose, `uv`, OpenSSL, and `make` installed:

```bash
make setup   # Creates .env if missing, syncs Python deps, starts PostgreSQL, runs Alembic migrations
make dev     # Starts FastAPI development server on http://127.0.0.1:8000
```

- **PostgreSQL**: `make db-up`, `make db-shell`, `make db-down`, and `make db-clear CONFIRM=yes` (permanently wipes all app data while keeping schema). Default connection: `kama@127.0.0.1:5432/kama`.
- **Seed Rich Demo Profiles** (`arjun_enterprise`, `meera_hybrid`, `kabir_fraud` with 140–176 Level-2 transactions each):
  ```bash
  cd backend && uv run python -m scripts.seed_rich_profiles
  ```
- See the [backend guide](backend/README.md) for API conventions and migrations.

### 2. Admin & Underwriting Web Portal (`frontend_web/`)
```bash
cd frontend_web
pnpm install
pnpm dev      # Runs Vite dev server (default http://localhost:5173)
pnpm build    # Type-checks and builds production SPA into dist/
```
Configure `VITE_API_BASE_URL` in `frontend_web/.env` (see [`frontend_web/.env.example`](frontend_web/.env.example)).

### 3. Mobile App (`mobile-app/`)
```bash
cd mobile-app
pnpm install
pnpm dev          # Web/mobile viewport preview
pnpm tauri dev    # Tauri v2 desktop/mobile shell
pnpm build        # TypeScript & Vite production check
```
