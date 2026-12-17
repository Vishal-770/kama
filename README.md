# Kama

**Thin-File Cash-Flow Underwriting, Level-2 Transaction Graph Fraud Detection, Multi-Account Banking Sandbox & AI Financial Assistant**

Kama is a full-stack banking and credit underwriting platform built for thin-file, gig-economy, and MSME borrowers. Instead of relying solely on traditional credit bureau history, Kama evaluates multi-account bank ledgers, 1–2 hop money-flow graphs, conformal income intervals, household consumption regularity, and social/SHG network resilience to produce transparent, calibrated loan decisions.

**Team (`github-ids`):** `navdeep-r` · `AKASSH-M` · `Frank2006x` · `Vishal-770`

---

## Platform Architecture

| Component | Stack | Role |
| :--- | :--- | :--- |
| **Backend API & Engine** ([`backend/`](backend/README.md)) | FastAPI (MVC), PostgreSQL, SQLAlchemy, Alembic | Banking sandbox APIs, Account Aggregator simulator, 12-algorithm underwriting engine, and Ask Kama AI assistant |
| **Bank Manager Portal** ([`frontend_web/`](frontend_web/README.md)) | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Recharts | Loan review queue, custom loan decisioning, interactive 1–2 hop transaction graph, and 12 dedicated algorithm explainability pages |
| **Mobile Banking App** ([`mobile-app/`](mobile-app/)) | Tauri v2, React, TypeScript, Tailwind CSS, shadcn/ui | Native mobile UI for account onboarding, UPI & QR payments, cards, deposits, loan requests, AA consent, and Ask Kama chat |

---

## Final 12-Algorithm Underwriting Engine

Kama runs a **3-Layer sequential pipeline** across every applicant:

1. **Layer 1 — Graph Fraud & Behavioral Forensics (Algorithms 1–5):** Scores fraud risk in `[0.0, 1.0]` and flags tainted inflows before income estimation.
2. **Layer 2 — Income Reconstruction & Volatility (Algorithms 6–10):** Purifies multi-source inflows and estimates a conservative **Lean-Month Income Floor** with finite-sample uncertainty bounds.
3. **Layer 3 — Network Centrality & Final Scorecard (Algorithms 11–12):** Combines social/SHG resilience, liquidity cushion, obligations, and Layer-1 fraud risk into a **`0–100` Score**, **Isotonic Calibrated PD**, **Max Safe EMI**, and **Final Decision**.

---

### Layer 1: Graph Fraud & Telemetry (`composite_fraud_risk`)

Each Layer-1 algorithm outputs a normalized score $A_i \in [0, 1]$. They combine into `composite_fraud_risk`:

$$\text{Composite Fraud Risk} = \min\Big(1.0,\; 0.26 A_2 + 0.22 A_1 + 0.22 A_3 + 0.17 A_4 + 0.13 A_5\Big)$$

In the final scorecard (Algorithm 12), `composite_fraud_risk` carries up to **`−45.0` points** (`−45 × composite_fraud_risk`) and triggers an automatic **Hard Reject** if `>= 0.45`.

| # | Algorithm | Research Reference | Weight | Max Scorecard Impact | How It Is Valued & Used |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **1** | **FlowScope Pass-Through & Fan-In/Out** | Li, Liu, Li, Han, Shi, Hooi, Huang, & Cheng (2020), *"FlowScope: Spotting Money Laundering Based on Graphs"*, **AAAI-20** | **22%** | `−9.90 pts` | Tracks 24-hour inflows immediately swept out (`>= 85%–95%` retention) and high fan-in/fan-out concentration. Excludes flagged pass-through inflows from Layer-2 income. |
| **2** | **Temporal Graph Cycles** | Kim, Lee, Lee, Choe, & Oh (2024), *"Temporal Graph Networks for Graph Anomaly Detection in Financial Networks"*, **arXiv:2403.18731** | **26%** | `−11.70 pts` | Searches timestamp-ordered circular paths (`A → B → C → A`, `<= 5` hops, `Δt <= 7 days`). Scored as `min(1.0, cycles × 0.18)`. Catches artificial turnover inflation. |
| **3** | **Level-2 Temporal Line-Graph & PPR Diffusion** | **LAS-GNN + LineMVGNN + AMLPD + CARE-GNN** (adapted with Weber et al., 2019, *"Anti-Money Laundering in Bitcoin"*, KDD REVEAL) | **22%** | `−9.90 pts` | Expands 1-hop Kama counterparties into 2-hop external sinks (`Applicant → Intermediary → External Sink`). Scored as `0.45 × rapid_2hop_rate + 0.35 × ppr_risk + 0.20 × max(neighbor_risk_ratio, dispersion_score)`, where PPR risk diffuses with `0.85` decay. |
| **4** | **MAD Cash-Stuffing & Smurfing Z-Score** | Robust Median Absolute Deviation (MAD) + Threshold Structuring | **17%** | `−7.65 pts` | Computes `Z = 0.6745 × (max_cash − median_in) / MAD_in` on CDM/agent deposits, counting `>= ₹10,000` CDM spikes (`+0.10` each), round/sub-₹50k structuring deposits (`+0.06` each), and `Z > 3.5` (`+0.25`). |
| **5** | **Digital Footprint & Telemetry Anomaly** | Berg, Burg, Gombović, & Puri (2020), *"On the Rise of FinTechs: Credit Scoring using Digital Footprints"*, **Review of Financial Studies / NBER** | **13%** | `−5.85 pts` | Scores shared devices across multiple persons (`+0.35`), untrusted devices (`+0.25` each), impossible geo-location jumps (`+0.08` each, max `0.30`), and late-night `00:00–05:00` ratio `> 15%` (`+0.20`). |

---

### Layer 2: Income Reconstruction & Volatility

Layer 2 purifies inflows (removing own-money transfers, Layer-1 fraud transactions, and uncorroborated CDM spikes `>= ₹10,000`) and produces the **Income Stability Index (`ISI`)**, **Conformal Band**, and **Lean-Month Floor** used in Layer 3.

| # | Algorithm | Research Reference | How It Is Valued & Used |
| :---: | :--- | :--- | :--- |
| **6** | **Verifiability-Weighted Income Aggregation** | Multi-tier cash-flow verification model (adapted for Account Aggregator + Indian MSME/gig evidence) | Aggregates monthly inflows by credibility: **Tier 1** (bank, platform, merchant, co-op credits) at **100%**; **Tier 2** (customer confirmations) at **100%** if matched to a ledger entry or **65%** if peer-confirmed; **Tier 3** (self-declared cash) capped at **`35%` of Tier 1**. Also computes source concentration **HHI**. |
| **7** | **Empirical Bayes Hierarchical Shrinkage** | Yu & Moyeed, Asymmetric Laplace / Bayesian Mixed-Effect Quantile Regression, **JRSS Series A** | Shrinks thin-file applicants toward cohort priors `(occupation_tag, income_pattern)` using weight `w = n / (n + 3)`. When `n < 3` months, supplies the quantile baseline; when `n < 4` months, sets the conservative floor at `0.70 × posterior_mean`. |
| **8** | **Conformalized Quantile Regression (CQR)** | Romano, Patterson, & Candès (2019), *"Conformalized Quantile Regression"*, **NeurIPS 2019** | Computes `[Q20, Q50, Q80]` and adds a finite-sample conformal margin `q = 0.15 × max(Q80 − Q20, 0.12 × Q50)` to form `[cqr_low, cqr_high]`. Derives **ISI** = `clamp(1 − CV, 0, 1)`, worth up to **`+18.0 pts`** in Layer 3. |
| **9** | **Non-Exchangeable Adaptive Conformal** | Barber, Candès, Ramdas, & Tibshirani (2023), *"Conformal Prediction Beyond Exchangeability"*, **The Annals of Statistics** | Weights recent months higher using exponential decay `λ = 0.85` (`0.85^(n − 1 − i)`) to compute `adaptive_Q20`. For `>= 4` months, **Lean-Month Floor** = `min(cqr_low, adaptive_Q20)`. |
| **10** | **Household Consumption Regularity** | Lee, Yang, & Anderson, *"Using Grocery Data for Credit Decisions"*, **Management Science** | Tracks monthly spending consistency across essential MCCs (`5411` groceries, `4900` utilities, `5912` pharmacy, `5541` fuel, `4814` telecom, `9311` tax). `regularity_score = clamp(1 − CV_essential, 0, 1)`, worth up to **`+10.0 pts`** in Layer 3. |

---

### Layer 3: Network Centrality & Final Scorecard

#### 11. Social & SHG Network Centrality
* **Research Reference:** Óskarsdóttir, Bravo, Sarraute, Vanthienen, & Baesens (2019), *"The Value of Big Data for Credit Scoring: Enhancing Financial Inclusion using Mobile Phone Data and Social Network Analytics"*, **Applied Soft Computing**
* **Valuation (`0.0` – `1.0`, up to `+8.0 pts` in Layer 3):**
  $$\text{Network Score} = \min\Big(1.0,\; 0.35(\text{Active SHGs}) + \min(0.30,\; 0.15 \times \text{Accepted Peer Links}) + 0.20(\text{Active UPI Circles}) + \min\Big(0.25,\; \frac{\text{Unique Counterparties}}{20}\Big)\Big)$$

#### 12. FinRegLab Cash-Flow Scorecard + Isotonic Calibrated PD
* **Research Reference:** FinRegLab (2019–2023), *"The Use of Cash-Flow Data in Underwriting Credit: Empirical Research Findings"*

| Component | Scoring Rule | Impact Range |
| :--- | :--- | :---: |
| **Base Score** | Starting cash-flow baseline | **`52.0 pts`** |
| **Income Stability (Algo 8)** | `ISI × 18.0` | `0` to `+18.0 pts` |
| **ADB Liquidity Cushion** | `min(12.0, adb_cushion_ratio × 2.5)` | `0` to `+12.0 pts` |
| **Consumption Regularity (Algo 10)** | `regularity_score × 10.0` | `0` to `+10.0 pts` |
| **Network Centrality (Algo 11)** | `network_score × 8.0` | `0` to `+8.0 pts` |
| **Full KYC & Verified GSTIN** | `+6.0` for `kyc_level == full`; `+6.0` for verified active GSTIN | `0` to `+12.0 pts` |
| **Layer-1 Composite Fraud (Algos 1–5)** | `−45.0 × composite_fraud_risk` | `0` to `−45.0 pts` |
| **Lean-Month FOIR (`FOIR_lean`)** | `−8.0` if `> 0.35`; `−18.0` if `> 0.55` | `0` to `−18.0 pts` |
| **Delinquency (Max DPD)** | `−min(28.0, max_dpd × 0.55)` | `0` to `−28.0 pts` |
| **Open Identity / GSTIN-PAN Conflicts** | `−22.0` per open conflict | `−22.0 pts` each |
| **Overdue Card Statements** | `−10.0` per overdue statement | `−10.0 pts` each |
| **Failed NACH / Auto-Debits** | `−7.5` per failed NACH | `−7.5 pts` each |
| **Excess Bureau Enquiries** | `−3.5` per enquiry above 2 | `−3.5 pts` each |

* **Hard Reject Gates:** `composite_fraud_risk >= 0.45`, OR `open_conflicts > 0`, OR `max_dpd >= 30` $\rightarrow$ **`REJECT`**.
* **Decision Grades:** `>= 82` $\rightarrow$ **Grade A (`APPROVE`)**, `>= 58` $\rightarrow$ **Grade B (`CONDITIONAL_APPROVE`)**, `< 58` $\rightarrow$ **Grade C (`MANUAL_REVIEW`)**.
* **Max Safe EMI & Principal:** `max_safe_emi = max(0, 0.45 × lean_month_floor − existing_obligations)`, converted to max eligible principal via reducing-balance PV.
* **Isotonic Calibrated PD:** Score `[0, 25, 45, 60, 75, 88, 100]` maps monotonically to Probability of Default `[0.85, 0.62, 0.34, 0.16, 0.065, 0.022, 0.008]`.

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
