"""Layer 3: Social Network Centrality & FinRegLab Cash-Flow Scorecard (Algorithms 11-12)."""

from __future__ import annotations

import math
from datetime import date
from typing import Any

from app.core.config_loader import get_config


def _isotonic_pd_calibration(raw_score: float) -> float:
    """Piecewise-monotonic isotonic calibration from scorecard [0..100] to PD [0.008..0.85]."""
    # Higher score = safer borrower -> lower PD
    anchors = [
        (0.0, 0.85),
        (25.0, 0.62),
        (45.0, 0.34),
        (60.0, 0.16),
        (75.0, 0.065),
        (88.0, 0.022),
        (100.0, 0.008),
    ]
    s = max(0.0, min(100.0, raw_score))
    for i in range(1, len(anchors)):
        x0, y0 = anchors[i - 1]
        x1, y1 = anchors[i]
        if s <= x1:
            t = (s - x0) / max(x1 - x0, 1e-6)
            return round(y0 + t * (y1 - y0), 4)
    return 0.008


def run_layer3_underwriting(
    *,
    person: dict[str, Any],
    accounts: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    loans: list[dict[str, Any]],
    card_statements: list[dict[str, Any]],
    nach_mandates: list[dict[str, Any]],
    shg_memberships: list[dict[str, Any]],
    person_links: list[dict[str, Any]],
    circle_delegations: list[dict[str, Any]],
    identity_conflicts: list[dict[str, Any]],
    business_profiles: list[dict[str, Any]],
    bureau_enquiries: list[dict[str, Any]],
    layer1: dict[str, Any],
    layer2: dict[str, Any],
    requested_amount_paise: int | None = None,
    tenure_months: int = 12,
    rate_bps: int = 1250,
) -> dict[str, Any]:
    """Run Algorithms 11-12 to compute Social Centrality, Calibrated PD, Max Safe EMI, and Loan Offers."""
    # --- Algorithm 11: Social & SHG Network Centrality (Oskarsdottir et al., 2019) ---
    accepted_links = sum(1 for l in person_links if l.get("status") == "accepted")
    active_shgs = sum(1 for s in shg_memberships if s.get("status") == "active")
    active_circles = sum(1 for c in circle_delegations if c.get("status") == "active")
    unique_cps = len({e.get("counterparty_id") or e.get("counterparty_vpa") for e in entries if e.get("counterparty_id") or e.get("counterparty_vpa")})

    network_score = round(
        min(
            1.0,
            active_shgs * 0.35
            + min(0.30, accepted_links * 0.15)
            + active_circles * 0.20
            + min(0.25, unique_cps / 20.0),
        ),
        3,
    )

    # --- Algorithm 12: FinRegLab Cash-Flow Scorecard + Isotonic Calibrated PD ---
    lean_floor = max(layer2["lean_month_floor_paise"], 1)
    median_inc = layer2["median_monthly_income_paise"]
    isi = layer2["isi"]
    consumption_reg = layer2["algo_10_consumption_regularity"]["regularity_score"]
    fraud_risk = layer1["composite_fraud_risk"]

    # Existing monthly obligations: active loan EMIs + overdue card min dues + SHG contributions
    existing_emi = sum(l["emi_amount"] for l in loans if l["status"] == "active")
    card_min_due = sum(cs["min_due"] for cs in card_statements if cs["status"] in ("open", "overdue"))
    total_obligations = existing_emi + card_min_due
    foir_lean = round(total_obligations / lean_floor, 3)

    # Average Daily Balance (ADB) cushion relative to monthly obligations or 10% of median income
    liquid_balance = sum(
        a["balance"] for a in accounts if a["account_code"] in ("A", "B", "C", "F", "S", "W")
    )
    baseline_need = max(total_obligations, int(median_inc * 0.15), 100_000)
    adb_cushion_ratio = round(liquid_balance / baseline_need, 2)

    # Failed NACH / bounce count & DPD
    failed_nach_count = sum(1 for e in entries if e["channel"] == "NACH" and e["status"] == "failed")
    max_dpd = max([l["dpd"] for l in loans], default=0)
    overdue_cards = sum(1 for cs in card_statements if cs["status"] == "overdue")
    open_conflicts = sum(1 for c in identity_conflicts if c["status"] == "open")
    recent_enquiries = len(bureau_enquiries)

    # Scorecard [0..100]
    score = 52.0
    score += min(18.0, isi * 18.0)
    score += min(12.0, adb_cushion_ratio * 2.5)
    score += min(10.0, consumption_reg * 10.0)
    score += min(8.0, network_score * 8.0)
    if person.get("kyc_level") == "full":
        score += 6.0
    if any(b.get("verification_status") == "simulated_verified" and b.get("gst_status") == "active" for b in business_profiles):
        score += 6.0

    # Penalties
    if foir_lean > 0.55:
        score -= 18.0
    elif foir_lean > 0.35:
        score -= 8.0
    score -= failed_nach_count * 7.5
    score -= min(28.0, max_dpd * 0.55)
    score -= overdue_cards * 10.0
    score -= open_conflicts * 22.0
    score -= max(0, recent_enquiries - 2) * 3.5
    score -= fraud_risk * 45.0

    score = round(max(0.0, min(100.0, score)), 1)
    calibrated_pd = _isotonic_pd_calibration(score)

    if fraud_risk >= 0.45 or open_conflicts > 0 or max_dpd >= 30:
        risk_grade = "REJECT"
        decision = "REJECT"
    elif score >= 82.0:
        risk_grade = "A"
        decision = "APPROVE"
    elif score >= 58.0:
        risk_grade = "B"
        decision = "CONDITIONAL_APPROVE"
    else:
        risk_grade = "C"
        decision = "MANUAL_REVIEW"

    # Max Safe EMI = 45% of lean-month floor minus existing obligations
    max_safe_emi = max(0, int(lean_floor * 0.45) - total_obligations)
    if decision == "REJECT":
        max_safe_emi = 0

    # Reducing-balance PV formula for max eligible principal at requested tenure & rate
    r_mo = (rate_bps / 10000.0) / 12.0
    n_mo = max(1, tenure_months)
    if max_safe_emi <= 0:
        max_eligible_principal = 0
    elif r_mo > 0:
        max_eligible_principal = int(max_safe_emi * (((1 + r_mo) ** n_mo) - 1) / (r_mo * ((1 + r_mo) ** n_mo)))
    else:
        max_eligible_principal = max_safe_emi * n_mo

    # Evaluate specific requested loan amount if provided
    eval_principal = requested_amount_paise if (requested_amount_paise and requested_amount_paise > 0) else max_eligible_principal
    if eval_principal > 0 and r_mo > 0:
        eval_emi = int(round(eval_principal * r_mo * ((1 + r_mo) ** n_mo) / (((1 + r_mo) ** n_mo) - 1)))
    elif eval_principal > 0:
        eval_emi = int(round(eval_principal / n_mo))
    else:
        eval_emi = 0

    post_loan_foir = round((total_obligations + eval_emi) / lean_floor, 3)
    if decision == "REJECT":
        req_verdict = "REJECT_HIGH_RISK"
    elif eval_emi <= max_safe_emi and eval_principal > 0:
        req_verdict = "APPROVED_WITHIN_LIMIT"
    elif max_eligible_principal > 0:
        req_verdict = "OVER_LEVERAGED_COUNTER_OFFER"
    else:
        req_verdict = "INELIGIBLE_LOW_SURPLUS"

    requested_evaluation = {
        "requested_amount_paise": eval_principal,
        "tenure_months": n_mo,
        "rate_bps": rate_bps,
        "estimated_emi_paise": eval_emi,
        "post_loan_foir_lean": post_loan_foir,
        "max_eligible_principal_paise": max_eligible_principal,
        "verdict": req_verdict,
    }

    # Recommended Loan Products based on customer profile & safe EMI
    recommended_loans: list[dict[str, Any]] = []
    if decision != "REJECT" and max_safe_emi >= 150_000:
        # 12% APR ~ 0.01/mo, 24% APR ~ 0.015/mo
        if business_profiles:
            wc_principal = int(max_safe_emi * 18.5)
            recommended_loans.append({
                "loan_type": "working_capital",
                "title": "MSME Working Capital Term Loan",
                "recommended_principal_paise": wc_principal,
                "tenure_months": 24,
                "rate_bps": 1250,
                "estimated_emi_paise": int(wc_principal / 21),
                "rationale": "Backed by verified GST/POS settlements and strong lean-month floor.",
            })
        if person.get("occupation_tag") in ("delivery_rider", "small_shop_owner"):
            micro_principal = int(max_safe_emi * 10.5)
            recommended_loans.append({
                "loan_type": "microfinance",
                "title": "Cash-Flow Micro-Enterprise / Equipment Line",
                "recommended_principal_paise": micro_principal,
                "tenure_months": 12,
                "rate_bps": 1550,
                "estimated_emi_paise": int(micro_principal / 11),
                "rationale": "Sized conservatively to 45% of Conformal Lean-Month Floor.",
            })
        if shg_memberships:
            recommended_loans.append({
                "loan_type": "shg_topup",
                "title": "SHG-Backed Livelihood Top-Up",
                "recommended_principal_paise": min(5_000_000, int(max_safe_emi * 8)),
                "tenure_months": 12,
                "rate_bps": 1100,
                "estimated_emi_paise": min(450_000, int(max_safe_emi * 0.7)),
                "rationale": "Supported by active Mahila Bachat SHG peer centrality.",
            })

    # Reason Codes
    reason_codes: list[dict[str, str]] = []
    if open_conflicts > 0:
        reason_codes.append({"code": "ID_CONFLICT_OPEN", "severity": "critical", "detail": "Open GSTIN-PAN mismatch / identity conflict detected."})
    if fraud_risk >= 0.45:
        reason_codes.append({"code": "GRAPH_FRAUD_ALERT", "severity": "critical", "detail": f"Layer-1 composite fraud risk {fraud_risk:.2f} (circular flows / cash stuffing / mule sweep)."})
    if max_dpd >= 30:
        reason_codes.append({"code": "DELINQUENT_LOAN", "severity": "critical", "detail": f"Existing loan has {max_dpd} DPD."})
    if failed_nach_count > 0:
        reason_codes.append({"code": "NACH_BOUNCE", "severity": "warning", "detail": f"{failed_nach_count} failed NACH auto-debit(s) in lean months."})
    if recent_enquiries >= 4:
        reason_codes.append({"code": "CREDIT_HUNGRY", "severity": "warning", "detail": f"{recent_enquiries} recent bureau enquiries."})
    if isi >= 0.75:
        reason_codes.append({"code": "STABLE_CASHFLOW", "severity": "positive", "detail": f"High Income Stability Index ({isi:.2f}) and consistent inflows."})
    if active_shgs > 0:
        reason_codes.append({"code": "SHG_PEER_ANCHOR", "severity": "positive", "detail": "Active SHG membership improves thin-file social resilience."})

    # Schemes matcher from config/schemes.yaml
    schemes_cfg = get_config("schemes").get("schemes", [])
    age = 30
    if person.get("dob"):
        dob = person["dob"]
        today = date.today()
        age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    own_codes = {a["account_code"] for a in accounts}
    matched_schemes: list[dict[str, Any]] = []
    for sch in schemes_cfg:
        rules = sch.get("rules", {})
        if age < rules.get("min_age", 0):
            continue
        if person.get("occupation_tag") not in rules.get("occupations", []):
            continue
        if not (own_codes & set(rules.get("allowed_account_codes", []))):
            continue
        if median_inc > rules.get("max_monthly_income_paise", 10**12):
            continue
        matched_schemes.append({
            "scheme_id": sch["scheme_id"],
            "name": sch["name"],
            "benefit_paise": sch["benefit_paise"],
            "schedule": sch["schedule"],
        })

    return {
        "decision": decision,
        "risk_grade": risk_grade,
        "scorecard_points": score,
        "calibrated_pd": calibrated_pd,
        "max_safe_emi_paise": max_safe_emi,
        "requested_evaluation": requested_evaluation,
        "recommended_loans": recommended_loans,
        "reason_codes": reason_codes,
        "matched_schemes": matched_schemes,
        "algo_11_social_network": {
            "name": "Social & SHG Network Centrality (Oskarsdottir et al., 2019)",
            "network_score": network_score,
            "active_shg_memberships": active_shgs,
            "accepted_person_links": accepted_links,
            "active_circle_delegations": active_circles,
            "unique_counterparties": unique_cps,
        },
        "algo_12_finreglab_scorecard": {
            "name": "FinRegLab Cash-Flow Scorecard + Isotonic Calibrated PD",
            "scorecard_points": score,
            "calibrated_pd": calibrated_pd,
            "foir_lean": foir_lean,
            "adb_cushion_ratio": adb_cushion_ratio,
            "liquid_balance_paise": liquid_balance,
            "existing_obligations_paise": total_obligations,
            "failed_nach_count": failed_nach_count,
            "max_dpd": max_dpd,
            "open_identity_conflicts": open_conflicts,
            "recent_bureau_enquiries": recent_enquiries,
        },
    }
