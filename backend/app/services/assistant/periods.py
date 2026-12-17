"""Asia/Kolkata period parsing with explicit half-open UTC boundaries and equivalent comparisons."""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.services.income_calculation import resolve_ist_month_bounds
from app.services.income_reconciliation import IST

MONTH_NAMES = {
    "january": 1,
    "jan": 1,
    "february": 2,
    "feb": 2,
    "march": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "may": 5,
    "june": 6,
    "jun": 6,
    "july": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sep": 9,
    "sept": 9,
    "october": 10,
    "oct": 10,
    "november": 11,
    "nov": 11,
    "december": 12,
    "dec": 12,
}

ISO_MONTH_RE = re.compile(r"\b(20\d{2})-(0[1-9]|1[0-2])\b")
ISO_DATE_RE = re.compile(r"\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b")
FUTURE_DAYS_RE = re.compile(
    r"\b(?:next|coming|agle|upcoming)\s+(\d+|one|two|three|seven|ten|fourteen|thirty)\s+(?:day|days|din|week|weeks|hafta|hafte)\b",
    re.I,
)
PAST_DAYS_RE = re.compile(
    r"\b(?:past|last|pichle)\s+(\d+|seven|ten|fourteen|thirty)\s+(?:day|days|din)\b",
    re.I,
)
MULTI_MONTH_RE = re.compile(
    r"\b(?:last|past|pichle)\s+(\d+|two|three|four|five|six)\s+(?:month|months|mahine)\b",
    re.I,
)

WORD_NUMS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "ten": 10,
    "fourteen": 14,
    "thirty": 30,
}


def shift_month_str(month_str: str, delta: int) -> str:
    y, m = (int(x) for x in month_str.split("-"))
    total = y * 12 + (m - 1) + delta
    ny, nm = divmod(total, 12)
    return f"{ny:04d}-{nm + 1:02d}"


def _parse_small_int(token: str) -> int:
    low = token.strip().lower()
    if low in WORD_NUMS:
        return WORD_NUMS[low]
    return max(1, min(365, int(low)))


@dataclass
class ResolvedPeriod:
    kind: str  # month | today | yesterday | past_days | this_week | last_week | date_range | multi_month | future_days
    month_str: str
    start_utc: datetime
    end_utc: datetime  # half-open [start_utc, end_utc)
    end_inclusive_utc: datetime
    label: str
    is_partial: bool = False
    is_future_horizon: bool = False
    future_horizon_days: int | None = None
    multi_months: list[str] | None = None
    explicit: bool = False
    compare_month: str | None = None
    compare_start_utc: datetime | None = None
    compare_end_utc: datetime | None = None
    compare_label: str | None = None


def resolve_period(
    text: str,
    *,
    now_ist: datetime | None = None,
    default_month: str | None = None,
    default_start_utc: datetime | None = None,
    default_end_utc: datetime | None = None,
    default_label: str | None = None,
) -> ResolvedPeriod:
    """Resolve explicit/relative Asia/Kolkata dates into half-open UTC boundaries."""
    now = now_ist.astimezone(IST) if now_ist else datetime.now(IST)
    today_start_ist = now.replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow_start_ist = today_start_ist + timedelta(days=1)
    current_month = now.strftime("%Y-%m")
    lowered = text.lower().strip()

    # Check future horizon ("next one week", "agle hafte", "next 7 days") first so it stays distinct
    fut_match = FUTURE_DAYS_RE.search(lowered)
    future_days: int | None = None
    if fut_match:
        raw_count = _parse_small_int(fut_match.group(1))
        unit = fut_match.group(0).lower()
        future_days = min(90, raw_count * 7 if ("week" in unit or "haft" in unit) else raw_count)
    elif "next week" in lowered or "agle hafte" in lowered or "next one week" in lowered:
        future_days = 7

    # Explicit YYYY-MM-DD range
    iso_dates = ISO_DATE_RE.findall(lowered)
    if len(iso_dates) >= 2:
        d1 = datetime(int(iso_dates[0][0]), int(iso_dates[0][1]), int(iso_dates[0][2]), tzinfo=IST)
        d2 = datetime(int(iso_dates[1][0]), int(iso_dates[1][1]), int(iso_dates[1][2]), tzinfo=IST)
        if d1 > d2:
            d1, d2 = d2, d1
        end_ist = d2 + timedelta(days=1)
        start_utc = d1.astimezone(UTC)
        end_utc = end_ist.astimezone(UTC)
        span = (d2.date() - d1.date()).days + 1
        prev_start_utc = (d1 - timedelta(days=span)).astimezone(UTC)
        return ResolvedPeriod(
            kind="date_range",
            month_str=d2.strftime("%Y-%m"),
            start_utc=start_utc,
            end_utc=end_utc,
            end_inclusive_utc=end_utc - timedelta(microseconds=1),
            label=f"{d1.date().isoformat()} to {d2.date().isoformat()} (IST)",
            is_partial=end_ist > tomorrow_start_ist,
            explicit=True,
            compare_start_utc=prev_start_utc,
            compare_end_utc=start_utc,
            compare_label=f"prior {span}-day window (IST)",
        )

    # Today / Yesterday
    if re.search(r"\b(today|aaj)\b", lowered):
        s_utc = today_start_ist.astimezone(UTC)
        e_utc = tomorrow_start_ist.astimezone(UTC)
        prev_s = (today_start_ist - timedelta(days=1)).astimezone(UTC)
        return ResolvedPeriod(
            kind="today",
            month_str=current_month,
            start_utc=s_utc,
            end_utc=e_utc,
            end_inclusive_utc=e_utc - timedelta(microseconds=1),
            label=f"Today, {today_start_ist.date().isoformat()} (IST, in progress)",
            is_partial=True,
            explicit=True,
            compare_start_utc=prev_s,
            compare_end_utc=s_utc,
            compare_label=f"Yesterday, {(today_start_ist - timedelta(days=1)).date().isoformat()} (IST)",
        )

    if re.search(r"\b(yesterday|beeta\s+kal|kal\s+ka)\b", lowered):
        y_start = today_start_ist - timedelta(days=1)
        s_utc = y_start.astimezone(UTC)
        e_utc = today_start_ist.astimezone(UTC)
        prev_s = (y_start - timedelta(days=1)).astimezone(UTC)
        return ResolvedPeriod(
            kind="yesterday",
            month_str=y_start.strftime("%Y-%m"),
            start_utc=s_utc,
            end_utc=e_utc,
            end_inclusive_utc=e_utc - timedelta(microseconds=1),
            label=f"Yesterday, {y_start.date().isoformat()} (IST)",
            is_partial=False,
            explicit=True,
            compare_start_utc=prev_s,
            compare_end_utc=s_utc,
            compare_label=f"{(y_start - timedelta(days=1)).date().isoformat()} (IST)",
        )

    # Past N days
    past_days_match = PAST_DAYS_RE.search(lowered)
    if past_days_match:
        days = min(90, _parse_small_int(past_days_match.group(1)))
        p_start = tomorrow_start_ist - timedelta(days=days)
        s_utc = p_start.astimezone(UTC)
        e_utc = tomorrow_start_ist.astimezone(UTC)
        prev_s = (p_start - timedelta(days=days)).astimezone(UTC)
        return ResolvedPeriod(
            kind="past_days",
            month_str=current_month,
            start_utc=s_utc,
            end_utc=e_utc,
            end_inclusive_utc=e_utc - timedelta(microseconds=1),
            label=f"Past {days} days ({p_start.date().isoformat()} to {today_start_ist.date().isoformat()} IST)",
            is_partial=True,
            explicit=True,
            compare_start_utc=prev_s,
            compare_end_utc=s_utc,
            compare_label=f"Prior {days} days (IST)",
        )

    # This week / Last week (Monday-Sunday IST)
    if re.search(r"\b(this week|is hafte)\b", lowered):
        monday = today_start_ist - timedelta(days=today_start_ist.weekday())
        s_utc = monday.astimezone(UTC)
        e_utc = tomorrow_start_ist.astimezone(UTC)
        prev_monday = monday - timedelta(days=7)
        elapsed_days = (tomorrow_start_ist - monday).days
        return ResolvedPeriod(
            kind="this_week",
            month_str=current_month,
            start_utc=s_utc,
            end_utc=e_utc,
            end_inclusive_utc=e_utc - timedelta(microseconds=1),
            label=f"This week so far (from {monday.date().isoformat()} IST)",
            is_partial=True,
            explicit=True,
            compare_start_utc=prev_monday.astimezone(UTC),
            compare_end_utc=(prev_monday + timedelta(days=elapsed_days)).astimezone(UTC),
            compare_label=f"Equivalent {elapsed_days}-day window last week (IST)",
        )

    if re.search(r"\b(last week|previous week|pichle hafte)\b", lowered):
        this_monday = today_start_ist - timedelta(days=today_start_ist.weekday())
        last_monday = this_monday - timedelta(days=7)
        prior_monday = last_monday - timedelta(days=7)
        s_utc = last_monday.astimezone(UTC)
        e_utc = this_monday.astimezone(UTC)
        return ResolvedPeriod(
            kind="last_week",
            month_str=last_monday.strftime("%Y-%m"),
            start_utc=s_utc,
            end_utc=e_utc,
            end_inclusive_utc=e_utc - timedelta(microseconds=1),
            label=f"Last week ({last_monday.date().isoformat()} to {(this_monday - timedelta(days=1)).date().isoformat()} IST)",
            is_partial=False,
            explicit=True,
            compare_start_utc=prior_monday.astimezone(UTC),
            compare_end_utc=s_utc,
            compare_label=f"Week of {prior_monday.date().isoformat()} (IST)",
        )

    # Multi-month range ("last 3 months")
    mm_match = MULTI_MONTH_RE.search(lowered)
    if mm_match:
        count = max(2, min(12, _parse_small_int(mm_match.group(1))))
        months = [shift_month_str(current_month, -(count - 1 - i)) for i in range(count)]
        _, s_utc, _, _ = resolve_ist_month_bounds(months[0])
        _, _, end_inc, next_utc = resolve_ist_month_bounds(months[-1])
        return ResolvedPeriod(
            kind="multi_month",
            month_str=months[-1],
            start_utc=s_utc,
            end_utc=next_utc,
            end_inclusive_utc=end_inc,
            label=f"{months[0]} to {months[-1]} (Asia/Kolkata)",
            is_partial=months[-1] == current_month,
            multi_months=months,
            explicit=True,
        )

    # Last month / Previous month
    if re.search(r"\b(last month|previous month|pichle mahine|pichhla mahina)\b", lowered):
        target_month = shift_month_str(current_month, -1)
        m_str, s_utc, end_inc, next_utc = resolve_ist_month_bounds(target_month)
        cmp_month = shift_month_str(m_str, -1)
        _, cs, _, cn = resolve_ist_month_bounds(cmp_month)
        return ResolvedPeriod(
            kind="month",
            month_str=m_str,
            start_utc=s_utc,
            end_utc=next_utc,
            end_inclusive_utc=end_inc,
            label=f"{m_str} (Asia/Kolkata)",
            is_partial=False,
            is_future_horizon=future_days is not None,
            future_horizon_days=future_days,
            explicit=True,
            compare_month=cmp_month,
            compare_start_utc=cs,
            compare_end_utc=cn,
            compare_label=f"{cmp_month} (Asia/Kolkata)",
        )

    # This month / Current month
    if re.search(r"\b(this month|current month|is mahine)\b", lowered):
        return _build_month_period(
            current_month,
            now_ist=now,
            explicit=True,
            future_days=future_days,
        )

    # Explicit YYYY-MM
    iso_m = ISO_MONTH_RE.search(lowered)
    if iso_m:
        return _build_month_period(
            f"{iso_m.group(1)}-{iso_m.group(2)}",
            now_ist=now,
            explicit=True,
            future_days=future_days,
        )

    # Named month
    for name, mon in MONTH_NAMES.items():
        if re.search(rf"\b{name}\b", lowered):
            year_match = re.search(r"\b(20\d{2})\b", lowered)
            year = int(year_match.group(1)) if year_match else (
                now.year if mon <= now.month else now.year - 1
            )
            return _build_month_period(
                f"{year:04d}-{mon:02d}",
                now_ist=now,
                explicit=True,
                future_days=future_days,
            )

    # Future horizon with no historical period requested
    if future_days is not None:
        p = _build_month_period(default_month or current_month, now_ist=now, explicit=False)
        p.is_future_horizon = True
        p.future_horizon_days = future_days
        return p

    # Default or carried-over context period
    if default_start_utc and default_end_utc and default_month:
        return ResolvedPeriod(
            kind="month",
            month_str=default_month,
            start_utc=default_start_utc,
            end_utc=default_end_utc,
            end_inclusive_utc=default_end_utc - timedelta(microseconds=1),
            label=default_label or f"{default_month} (Asia/Kolkata)",
            is_partial=default_month == current_month,
            explicit=False,
        )

    return _build_month_period(default_month or current_month, now_ist=now, explicit=False)


def _build_month_period(
    month_str: str,
    *,
    now_ist: datetime,
    explicit: bool,
    future_days: int | None = None,
) -> ResolvedPeriod:
    m_str, s_utc, end_inc, next_utc = resolve_ist_month_bounds(month_str)
    current_month = now_ist.strftime("%Y-%m")
    is_partial = m_str == current_month
    cmp_month = shift_month_str(m_str, -1)
    _, cs_utc, _, cn_utc = resolve_ist_month_bounds(cmp_month)

    # For equivalent-window comparisons when the current month is partial, clamp prior window to same day/time
    if is_partial:
        y, m = (int(x) for x in cmp_month.split("-"))
        max_day = calendar.monthrange(y, m)[1]
        eq_day = min(now_ist.day, max_day)
        eq_ist = datetime(
            y, m, eq_day, now_ist.hour, now_ist.minute, now_ist.second, tzinfo=IST
        ) + timedelta(seconds=1)
        cmp_end_utc = min(cn_utc, eq_ist.astimezone(UTC))
        cmp_label = f"{cmp_month} (days 1–{eq_day}, equivalent window IST)"
        label = f"{m_str} (month-to-date, Asia/Kolkata)"
    else:
        cmp_end_utc = cn_utc
        cmp_label = f"{cmp_month} (Asia/Kolkata)"
        label = f"{m_str} (Asia/Kolkata)"

    return ResolvedPeriod(
        kind="month",
        month_str=m_str,
        start_utc=s_utc,
        end_utc=next_utc,
        end_inclusive_utc=end_inc,
        label=label,
        is_partial=is_partial,
        is_future_horizon=future_days is not None,
        future_horizon_days=future_days,
        explicit=explicit,
        compare_month=cmp_month,
        compare_start_utc=cs_utc,
        compare_end_utc=cmp_end_utc,
        compare_label=cmp_label,
    )
