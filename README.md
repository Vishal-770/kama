# Kama

**Cash-Flow Underwriting, Multi-Account Banking Sandbox, Level-2 Graph Fraud Detection & AI Financial Assistant**

Kama is a full-stack banking and credit underwriting platform built for thin-file, gig-economy, and MSME borrowers. Instead of relying solely on traditional credit bureau scores, Kama analyzes multi-account transaction ledgers, 1–2 hop money-flow graphs, conformal income intervals, and real-world obligations to produce transparent, calibrated loan decisions.

**Team (`github-ids`):** `navdeep-r` · `AKASSH-M` · `Frank2006x` · `Vishal-770`

---

## Platform Architecture

| Module | Stack | Role |
| :--- | :--- | :--- |
| **Backend API & Engine** ([`backend/`](backend/README.md)) | FastAPI (MVC), PostgreSQL, SQLAlchemy, Alembic | Banking sandbox APIs, Account Aggregator simulator, 12-algorithm underwriting engine, and Ask Kama AI assistant |
| **Bank Manager Portal** ([`frontend_web/`](frontend_web/README.md)) | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Recharts | Loan review queue, custom loan decisioning, interactive 1–2 hop transaction graph, and 12 dedicated algorithm explainability pages |
| **Mobile Banking App** ([`mobile-app/`](mobile-app/)) | Tauri v2, React, TypeScript, Tailwind CSS, shadcn/ui | Native mobile UI for account onboarding, UPI & QR payments, cards, deposits, loan requests, AA consent, and Ask Kama chat |

---

## How the 12-Algorithm Underwriting Engine Works

Kama's risk engine runs in **three sequential layers**:

1. **Layer 1 — Graph Fraud & Behavioral Forensics (5 Algorithms):** Detects money laundering, circular round-tripping, 2-hop mule layering, cash stuffing, and device anomalies. Produces a **Composite Fraud Risk (`0.0` – `1.0`)**.
2. **Layer 2 — Income Reconstruction & Volatility (5 Algorithms):** Purifies multi-source inflows and estimates a conservative **Lean-Month Income Floor** with finite-sample uncertainty bounds.
3. **Layer 3 — Network Centrality & Final Scorecard (2 Algorithms):** Combines social/SHG resilience, liquidity cushion, obligations, and Layer-1 fraud risk into a **0–100 Credit Score**, **Isotonic Calibrated Probability of Default (PD)**, and final decision.

---

### Layer 1: Graph Fraud & Telemetry (`composite_fraud_risk`)

Each algorithm outputs a normalized risk score in `[0, 1]`. Layer 1 combines them into a single `composite_fraud_risk` score:

$$\text{Composite Fraud Risk} = \min\Big(1.0,\; 0.26 A_2 + 0.22 A_1 + 0.22 A_3 + 0.17 A_4 + 0.13 A_5\Big)$$

#### 1. FlowScope Pass-Through & Fan-In/Out — **22% weight**
* **Research Basis:** Li et al. (*AAAI-20*) — *"FlowScope: Spotting Money Laundering Based on Graphs"*
* **What It Catches:** Mule accounts that receive bulk inflows and immediately sweep out 85%–95%+ of the funds within 24 hours, as well as suspicious fan-in/fan-out concentration across counterparties.
* **Why It Matters:** Traditional balance snapshots miss pass-through mules because money enters and exits the same day.

#### 2. Temporal Graph Cycles — **26% weight**
* **Research Basis:** Kim et al. (*arXiv:2403.18731, 2024*) — *"Temporal Graph Networks for Graph Anomaly Detection in Financial Networks"*
* **What It Catches:** Circular round-tripping (`A → B → C → A`) within `<= 5` hops and `<= 7` days, ordered strictly by transaction timestamps.
* **Why It Matters:** Borrowers or rings sometimes inflate apparent turnover by bouncing the same funds through accomplices and back to themselves before applying for a loan.

#### 3. Level-2 Temporal Line-Graph & PPR Diffusion — **22% weight**
* **Research Basis:** *LAS-GNN + LineMVGNN + AMLPD + CARE-GNN* (1–2 Hop Neighborhood & Personalized PageRank Diffusion)
* **What It Catches:** Open 2-hop layering (`Applicant → Kama Intermediary → External Exit Sink`) where funds do not return to the applicant directly, so 1-hop cycle detectors miss them.
* **How It Scores:** Combines three Level-2 signals:
  $$\text{Score} = 0.45 \times (\text{Rapid 2-Hop Layering Rate}) + 0.35 \times (\text{PPR Diffused Risk}) + 0.20 \times (\text{Suspect Neighbor Exposure})$$

#### 4. MAD Cash-Stuffing & Smurfing Z-Score — **17% weight**
* **Method:** Robust Median Absolute Deviation (MAD) anomaly detection on Cash Deposit Machine (CDM) & agent deposits.
* **What It Catches:** Sudden pre-loan cash-deposit spikes and structured sub-₹50,000 deposits designed to artificially pad bank balances or evade PAN reporting thresholds.

#### 5. Digital Footprint & Telemetry Anomaly — **13% weight**
* **Research Basis:** Berg, Burg, Gombović, & Puri (*Review of Financial Studies, 2020*) — *"Credit Scoring using Digital Footprints"*
* **What It Catches:** Multiple people logging in from the same device, untrusted devices, impossible geo-location jumps across transactions, and abnormal late-night (`00:00–05:00`) activity ratios.

---

### Layer 2: Income Reconstruction & Volatility

#### 6. Verifiability-Weighted Income Aggregation
* **What It Does:** Aggregates monthly inflows by source credibility rather than treating all credits equally:
  * **Tier 1 (100% weight):** Verified bank credits, gig platform earnings, merchant settlements (cross-checked with GST), and co-op ledgers.
  * **Tier 2 (65%–100% weight):** Peer/customer confirmations (full weight when matched to a ledger transaction, 65% when peer-confirmed).
  * **Tier 3 (Capped at 35% of Tier 1):** Self-declared cash income, preventing unverified cash claims from inflating borrowing capacity.

#### 7. Empirical Bayes Hierarchical Shrinkage
* **Research Basis:** Yu & Moyeed (*Journal of the Royal Statistical Society: Series A*)
* **What It Does:** Thin-file applicants with only 1–3 months of history are shrunk toward cohort priors grouped by occupation and income pattern, preventing noisy early months from over- or under-estimating true earning power.

#### 8. Conformalized Quantile Regression (CQR)
* **Research Basis:** Romano, Patterson, & Candès (*NeurIPS 2019*)
* **What It Does:** Produces distribution-free `[Q20, Q80]` income prediction intervals and the **Income Stability Index (ISI)**, adapting interval width automatically between steady salaried earners and seasonal workers.

#### 9. Non-Exchangeable Adaptive Conformal Inference
* **Research Basis:** Barber, Candès, Ramdas, & Tibshirani (*The Annals of Statistics, 2023*)
* **What It Does:** Applies exponentially decayed time weights so recent months carry higher influence than older months, yielding a conservative **Lean-Month Income Floor** resilient to seasonality and income shocks.

#### 10. Household Consumption Regularity
* **Research Basis:** Lee, Yang, & Anderson (*Management Science*)
* **What It Does:** Measures spending consistency across essential merchant categories (groceries, utilities, pharmacy, fuel) versus discretionary spikes—revealing household cash-flow resilience before delinquencies appear.

---

### Layer 3: Network Centrality & Final Scorecard

#### 11. Social & SHG Network Centrality
* **Research Basis:** Óskarsdóttir et al. (*Applied Soft Computing, 2019*)
* **What It Does:** Evaluates Self-Help Group (SHG) participation, verified peer links, active UPI Circle delegations, and counterparty diversity to reward community-anchored thin-file borrowers (up to `+8.0` points).

#### 12. FinRegLab Cash-Flow Scorecard + Isotonic Calibrated PD
* **Research Basis:** FinRegLab Empirical Cash-Flow Underwriting Research (*2019–2023*)
* **How the Final `0–100` Score Is Computed:**
  * **Base Score:** `52.0`
  * **Positive Additions:** Income Stability (`+18.0 max`), Liquid Balance ADB Cushion (`+12.0 max`), Consumption Regularity (`+10.0 max`), Network Centrality (`+8.0 max`), Full KYC (`+6.0`), Verified Active GSTIN (`+6.0`).
  * **Risk Deductions:**
    * Layer-1 Composite Fraud Risk: `−45.0 × composite_fraud_risk` (up to `−45.0` pts)
    * Lean-Month Obligation Ratio (`FOIR_lean`): `−8.0` if `> 35%`, `−18.0` if `> 55%`
    * Failed NACH / Auto-Debits: `−7.5` per bounce
    * Delinquent Loan DPD: up to `−28.0` pts
    * Overdue Credit Card Statements: `−10.0` each
    * Open Identity / GSTIN-PAN Conflicts: `−22.0` each
    * Excess Bureau Enquiries: `−3.5` per enquiry above 2
* **Hard Reject Gates:** Any applicant with `composite_fraud_risk >= 0.45`, any open identity conflict, or `max_dpd >= 30` is automatically **`REJECT`** regardless of score.
* **Decision Grades:** `>= 82` → **Grade A (`APPROVE`)**, `>= 58` → **Grade B (`CONDITIONAL_APPROVE`)**, `< 58` → **Grade C**. The final score is mapped to a **Calibrated Probability of Default (PD)** via monotonic isotonic calibration.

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
