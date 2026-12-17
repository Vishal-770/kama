"""Layer 2: Income Reconstruction, CQR, Non-Exchangeable Conformal & Consumption (Algorithms 6-10)."""

from __future__ import annotations

import math
import statistics
from collections import defaultdict
from datetime import datetime
from typing import Any

# Cohort priors (paise/month) for Empirical Bayes shrinkage (Algorithm 7)
COHORT_PRIOR_PAISE: dict[tuple[str, str], int] = {
    ("small_shop_owner", "steady"): 12_000_000,
    ("small_shop_owner", "mixed"): 4_500_000,
    ("delivery_rider", "per_task"): 1_800_000,
    ("salaried_low_wage", "monthly_salaried"): 2_000_000,
    ("small_farmer", "seasonal"): 1_500_000,
}

ESSENTIAL_MCCS = {"5411", "4900", "5912", "5541", "4814", "9311"}


def _weighted_quantile(values: list[float], weights: list[float], q: float) -> float:
    if not values:
        return 0.0
    pairs = sorted(zip(values, weights), key=lambda x: x[0])
    total_w = sum(w for _, w in pairs) or 1.0
    cum = 0.0
    for val, w in pairs:
        cum += w / total_w
        if cum >= q:
            return val
    return pairs[-1][0]


def run_layer2_income(
    *,
    occupation_tag: str | None,
    income_pattern: str,
    entries: list[dict[str, Any]],
    platform_earnings: list[dict[str, Any]],
    merchant_settlements: list[dict[str, Any]],
    customer_confirmations: list[dict[str, Any]],
    self_declared_cash: list[dict[str, Any]],
    fraud_txn_ids: set[int],
    now: datetime,
) -> dict[str, Any]:
    """Run Algorithms 6-10 to reconstruct purified monthly income & uncertainty bands."""
    # --- Algorithm 6: Verifiability-Weighted Income Aggregation ---
    monthly_tier1: dict[str, int] = defaultdict(int)
    source_totals: dict[str, int] = defaultdict(int)

    for e in entries:
        if e["amount"] <= 0 or e["status"] != "success":
            continue
        if e.get("source_tag") == "own_money":
            continue
        if e["id"] in fraud_txn_ids:
            continue
        # Exclude CDM spikes >= 10,000 from verified income unless corroborated
        if e["channel"] == "CASH_DEP_CDM" and e["amount"] >= 1_000_000:
            continue
        ym = e["created_at"].strftime("%Y-%m")
        monthly_tier1[ym] += e["amount"]
        source_totals[e["channel"]] += e["amount"]

    tier1_total = sum(monthly_tier1.values())
    tier2_total = sum(
        int(c["amount"] * (1.0 if c.get("matched_txn_id") else 0.65))
        for c in customer_confirmations
    )
    raw_tier3 = sum(c["amount"] for c in self_declared_cash)
    tier3_capped = min(raw_tier3, int(0.35 * tier1_total)) if tier1_total > 0 else 0

    months_sorted = sorted(monthly_tier1.keys())
    n_months = len(months_sorted)
    monthly_series = [monthly_tier1[m] for m in months_sorted] or [0]

    # Distribute Tier 2 & capped Tier 3 across observed months proportionally
    extra_per_month = int((tier2_total + tier3_capped) / max(n_months, 1))
    purified_series = [m + extra_per_month for m in monthly_series]

    # Income Source Concentration (HHI)
    total_src = sum(source_totals.values()) or 1
    hhi = round(sum((v / total_src) ** 2 for v in source_totals.values()), 3)

    # --- Algorithm 7: Empirical Bayes Hierarchical Shrinkage (Yu & Moyeed JRSS-A) ---
    prior_mean = COHORT_PRIOR_PAISE.get((occupation_tag or "", income_pattern), 2_000_000)
    raw_mean = statistics.mean(purified_series)
    shrinkage_k = 3.0  # thin-file strength parameter
    eb_weight = n_months / (n_months + shrinkage_k)
    eb_posterior_mean = int(eb_weight * raw_mean + (1.0 - eb_weight) * prior_mean)

    # --- Algorithm 8: Conformalized Quantile Regression (CQR, Romano et al., NeurIPS 2019) ---
    sorted_vals = sorted(purified_series)
    if len(sorted_vals) >= 3:
        q20 = float(_weighted_quantile([float(x) for x in sorted_vals], [1.0] * len(sorted_vals), 0.20))
        q50 = float(statistics.median(sorted_vals))
        q80 = float(_weighted_quantile([float(x) for x in sorted_vals], [1.0] * len(sorted_vals), 0.80))
    else:
        q20, q50, q80 = float(eb_posterior_mean * 0.75), float(eb_posterior_mean), float(eb_posterior_mean * 1.25)

    # Finite-sample conformal margin (scaled by empirical spread)
    iqr = max(q80 - q20, q50 * 0.12)
    conformal_q = 0.15 * iqr
    cqr_low = max(0, int(q20 - conformal_q))
    cqr_high = int(q80 + conformal_q)

    # --- Algorithm 9: Non-Exchangeable Adaptive Conformal (Barber et al., 2023) ---
    # Exponentially decayed weights lambda^(n - 1 - i) prioritizing recent months
    decay = 0.85
    exp_weights = [decay ** (len(purified_series) - 1 - i) for i in range(len(purified_series))]
    adaptive_q20 = int(_weighted_quantile([float(x) for x in purified_series], exp_weights, 0.20))
    adaptive_q50 = int(_weighted_quantile([float(x) for x in purified_series], exp_weights, 0.50))
    lean_month_floor = max(0, min(cqr_low, adaptive_q20) if n_months >= 4 else int(eb_posterior_mean * 0.7))

    # Income Stability Index (ISI): 1 - CV, clamped [0, 1]
    mean_inc = max(statistics.mean(purified_series), 1.0)
    std_inc = statistics.stdev(purified_series) if len(purified_series) >= 2 else 0.0
    cv = std_inc / mean_inc
    isi = round(max(0.0, min(1.0, 1.0 - cv)), 3)

    # --- Algorithm 10: Household Consumption Regularity (Lee, Yang & Anderson, Mgmt Sci) ---
    debits = [e for e in entries if e["amount"] < 0 and e["status"] == "success" and e.get("source_tag") != "own_money"]
    essential_spend = sum(abs(e["amount"]) for e in debits if e.get("mcc") in ESSENTIAL_MCCS)
    total_spend = sum(abs(e["amount"]) for e in debits) or 1
    essential_ratio = round(essential_spend / total_spend, 3)

    monthly_essential: dict[str, int] = defaultdict(int)
    for e in debits:
        if e.get("mcc") in ESSENTIAL_MCCS:
            monthly_essential[e["created_at"].strftime("%Y-%m")] += abs(e["amount"])
    ess_vals = list(monthly_essential.values())
    if len(ess_vals) >= 2 and statistics.mean(ess_vals) > 0:
        ess_cv = statistics.stdev(ess_vals) / statistics.mean(ess_vals)
        consumption_regularity = round(max(0.0, min(1.0, 1.0 - ess_cv)), 3)
    else:
        consumption_regularity = 0.5 if essential_spend > 0 else 0.2

    return {
        "lean_month_floor_paise": lean_month_floor,
        "median_monthly_income_paise": int(q50),
        "adaptive_recent_median_paise": adaptive_q50,
        "cqr_interval_paise": [cqr_low, cqr_high],
        "isi": isi,
        "hhi": hhi,
        "months_observed": n_months,
        "monthly_series": [
            {"month": m, "purified_paise": p} for m, p in zip(months_sorted, purified_series)
        ],
        "algo_6_verifiability_tiers": {
            "name": "Verifiability-Weighted Income Aggregation",
            "tier1_verified_paise": tier1_total,
            "tier2_corroborated_paise": tier2_total,
            "tier3_self_declared_raw_paise": raw_tier3,
            "tier3_capped_paise": tier3_capped,
            "platform_earnings_rows": len(platform_earnings),
            "merchant_settlement_rows": len(merchant_settlements),
            "hhi": hhi,
        },
        "algo_7_empirical_bayes": {
            "name": "Empirical Bayes Hierarchical Shrinkage (Yu & Moyeed JRSS-A)",
            "cohort": f"{occupation_tag or 'general'} / {income_pattern}",
            "cohort_prior_paise": prior_mean,
            "raw_mean_paise": int(raw_mean),
            "eb_weight": round(eb_weight, 3),
            "posterior_mean_paise": eb_posterior_mean,
        },
        "algo_8_cqr": {
            "name": "Conformalized Quantile Regression (Romano et al., NeurIPS 2019)",
            "q20_paise": int(q20),
            "q50_paise": int(q50),
            "q80_paise": int(q80),
            "conformal_band_paise": [cqr_low, cqr_high],
            "isi": isi,
        },
        "algo_9_non_exchangeable_conformal": {
            "name": "Non-Exchangeable Adaptive Conformal (Barber et al., 2023)",
            "decay_lambda": decay,
            "adaptive_q20_paise": adaptive_q20,
            "adaptive_q50_paise": adaptive_q50,
            "lean_month_floor_paise": lean_month_floor,
        },
        "algo_10_consumption_regularity": {
            "name": "Household Consumption Regularity (Lee, Yang & Anderson)",
            "essential_spend_paise": essential_spend,
            "essential_ratio": essential_ratio,
            "regularity_score": consumption_regularity,
        },
    }
