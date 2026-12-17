"""High-precision Decimal loan arithmetic and Indian currency amount parsing."""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP, getcontext

from app.services.assistant.formatting import (
    format_paise_inr,
    format_percent,
    format_whole_rupees_inr,
)

# High precision throughout intermediate steps; round only on final paise outputs.
getcontext().prec = 50

WORD_MULTIPLIERS: dict[str, int] = {
    "one": 1,
    "ek": 1,
    "two": 2,
    "do": 2,
    "three": 3,
    "teen": 3,
    "four": 4,
    "five": 5,
    "paanch": 5,
    "ten": 10,
    "das": 10,
    "fifteen": 15,
    "twenty": 20,
    "twenty five": 25,
    "thirty": 30,
    "fifty": 50,
    "hundred": 100,
    "sau": 100,
}

AMOUNT_UNIT_RE = re.compile(
    r"(?:(₹|rs\.?|inr|rupees?)\s*)?"
    r"(\d+(?:,\d+)*(?:\.\d+)?|one|ek|two|do|three|teen|four|five|paanch|ten|das|fifteen|twenty|thirty|fifty|hundred|sau)"
    r"(?:\s*(crore|cr|lakh|lakhs|lac|lacs|k|thousand|rupees?|rs\.?))?\b",
    re.I,
)
_TRAILING_NON_AMOUNT_UNIT_RE = re.compile(
    r"^\s*(?:days?|weeks?|months?|years?|yrs?|%|percent|hrs?|hours?|mins?|minutes?)\b",
    re.I,
)


def parse_indian_amount_to_paise(expr: str) -> int | None:
    """Parse INR numbers like '1 crore', '1 cr', 'one crore', '100 lakh', '₹1,00,00,000', '10,000' -> paise."""
    text = (expr or "").strip()
    if not text:
        return None

    best_explicit: int | None = None
    best_bare: int | None = None

    for m in AMOUNT_UNIT_RE.finditer(text):
        prefix = (m.group(1) or "").strip().lower()
        raw_num = m.group(2).lower().replace(",", "")
        unit = (m.group(3) or "").lower()

        if raw_num in WORD_MULTIPLIERS:
            # Never interpret bare English/Hindi words like "do" ("How much do I...") or "one" ("next one week") as INR.
            if not prefix and not unit:
                continue
            base = Decimal(WORD_MULTIPLIERS[raw_num])
        else:
            if not prefix and not unit and _TRAILING_NON_AMOUNT_UNIT_RE.match(text[m.end():]):
                continue
            try:
                base = Decimal(raw_num)
            except Exception:
                continue

        multiplier = Decimal(1)
        if unit in ("crore", "cr"):
            multiplier = Decimal(10_000_000)
        elif unit in ("lakh", "lakhs", "lac", "lacs"):
            multiplier = Decimal(100_000)
        elif unit in ("k", "thousand"):
            multiplier = Decimal(1_000)

        paise_dec = (base * multiplier * Decimal(100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
        val = int(paise_dec)
        if val <= 0:
            continue
        if prefix or unit:
            if best_explicit is None:
                best_explicit = val
        elif best_bare is None:
            best_bare = val

    return best_explicit if best_explicit is not None else best_bare


@dataclass(frozen=True)
class LoanComputedRow:
    tenure_years: int
    tenure_months: int
    monthly_emi_paise: int
    total_repayment_paise: int
    total_interest_paise: int
    target_monthly_income_paise: int


def _round_paise(d: Decimal) -> int:
    return int(d.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def compute_loan_metrics(
    *,
    principal_paise: int,
    annual_rate_percent: float | Decimal,
    tenure_months: int,
    budget_share_percent: float | Decimal,
    existing_monthly_emis_paise: int = 0,
) -> LoanComputedRow:
    """Reducing-balance loan EMI and illustrative income target in exact integer paise."""
    if principal_paise <= 0 or principal_paise > 100_000_000_000_000:
        raise ValueError("Loan principal must be a positive INR amount")
    if tenure_months <= 0 or tenure_months > 600:
        raise ValueError("Tenure must be between 1 and 600 months (up to 50 years)")
    rate_dec = Decimal(str(annual_rate_percent))
    if rate_dec < 0 or rate_dec > 60:
        raise ValueError("Annual interest rate must be between 0% and 60%")
    share_pct = Decimal(str(budget_share_percent))
    if share_pct <= 0 or share_pct > 100:
        raise ValueError("EMI budget share must be greater than 0% and at most 100%")
    if existing_monthly_emis_paise < 0:
        raise ValueError("Existing monthly EMIs cannot be negative")

    P = Decimal(principal_paise)
    n = Decimal(tenure_months)
    r = rate_dec / Decimal(1200)
    s = share_pct / Decimal(100)
    existing = Decimal(existing_monthly_emis_paise)

    if r == 0:
        emi_dec = P / n
    else:
        one_plus_r_neg_n = (Decimal(1) + r) ** (-tenure_months)
        emi_dec = (P * r) / (Decimal(1) - one_plus_r_neg_n)

    total_repayment_dec = emi_dec * n
    interest_dec = total_repayment_dec - P
    target_income_dec = (emi_dec + existing) / s

    return LoanComputedRow(
        tenure_years=max(1, tenure_months // 12),
        tenure_months=tenure_months,
        monthly_emi_paise=_round_paise(emi_dec),
        total_repayment_paise=_round_paise(total_repayment_dec),
        total_interest_paise=_round_paise(interest_dec),
        target_monthly_income_paise=_round_paise(target_income_dec),
    )


def compute_loan_scenario_with_comparisons(
    *,
    principal_paise: int,
    annual_rate_percent: float = 9.0,
    tenure_months: int = 240,
    budget_share_percent: float = 40.0,
    existing_monthly_emis_paise: int = 0,
    alternative_tenures_months: list[int] | None = None,
) -> dict:
    """Compute primary loan metrics plus tenure alternatives and rate/share sensitivity notes."""
    selected = compute_loan_metrics(
        principal_paise=principal_paise,
        annual_rate_percent=annual_rate_percent,
        tenure_months=tenure_months,
        budget_share_percent=budget_share_percent,
        existing_monthly_emis_paise=existing_monthly_emis_paise,
    )

    tenures = list(alternative_tenures_months or [180, 240, 300])
    if tenure_months not in tenures:
        tenures.append(tenure_months)
    tenures = sorted(set(t for t in tenures if 1 <= t <= 600))

    comparisons = [
        compute_loan_metrics(
            principal_paise=principal_paise,
            annual_rate_percent=annual_rate_percent,
            tenure_months=t_mo,
            budget_share_percent=budget_share_percent,
            existing_monthly_emis_paise=existing_monthly_emis_paise,
        )
        for t_mo in tenures
    ]

    # Sensitivity: +1% rate and budget share adjustment
    higher_rate_val = min(60.0, float(annual_rate_percent) + 1.0)
    higher_rate = compute_loan_metrics(
        principal_paise=principal_paise,
        annual_rate_percent=higher_rate_val,
        tenure_months=tenure_months,
        budget_share_percent=budget_share_percent,
        existing_monthly_emis_paise=existing_monthly_emis_paise,
    )
    alt_share_pct = 50.0 if float(budget_share_percent) < 50.0 else 35.0
    alt_share = compute_loan_metrics(
        principal_paise=principal_paise,
        annual_rate_percent=annual_rate_percent,
        tenure_months=tenure_months,
        budget_share_percent=alt_share_pct,
        existing_monthly_emis_paise=existing_monthly_emis_paise,
    )

    sensitivity_notes = [
        (
            f"At {format_percent(higher_rate_val)} interest (+1%), EMI rises to "
            f"{format_whole_rupees_inr(higher_rate.monthly_emi_paise)}/mo and income target to "
            f"{format_whole_rupees_inr(higher_rate.target_monthly_income_paise)}/mo."
        ),
        (
            f"Allocating {format_percent(alt_share_pct, places=0)} of monthly income to all EMIs "
            f"changes the illustrative income target to "
            f"{format_whole_rupees_inr(alt_share.target_monthly_income_paise)}/mo."
        ),
    ]

    return {
        "selected": selected,
        "comparisons": comparisons,
        "sensitivity_notes": sensitivity_notes,
        "extra_allowed_amounts": {
            selected.monthly_emi_paise,
            selected.total_interest_paise,
            selected.total_repayment_paise,
            selected.target_monthly_income_paise,
            higher_rate.monthly_emi_paise,
            higher_rate.target_monthly_income_paise,
            alt_share.target_monthly_income_paise,
            *(c.monthly_emi_paise for c in comparisons),
            *(c.total_interest_paise for c in comparisons),
            *(c.target_monthly_income_paise for c in comparisons),
        },
        "summary_line": (
            f"For {format_whole_rupees_inr(principal_paise)} at {format_percent(annual_rate_percent)} over "
            f"{tenure_months // 12} years ({tenure_months} months), the EMI is "
            f"{format_paise_inr(selected.monthly_emi_paise)} (~{format_whole_rupees_inr(selected.monthly_emi_paise)}/mo)."
        ),
    }
