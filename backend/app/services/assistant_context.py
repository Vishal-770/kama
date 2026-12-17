"""Intent resolution, FinMemory extraction, and grounded financial context retrieval."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.controllers.banking import ledger
from app.controllers.dashboard import entry_totals
from app.models import Account, Entry, Transfer, User
from app.models.assistant import AssistantConversation, AssistantPreference
from app.models.income import IncomeTransaction, TransactionObservation
from app.services.income_calculation import (
    get_income_graph,
    get_transaction_detail,
    resolve_ist_month_bounds,
)
from app.services.income_reconciliation import IST
from app.views.assistant import MemorySuggestion, SourceLink

ALLOWED_INTENTS = frozenset(
    {
        "spending_summary",
        "cashflow_summary",
        "transactions_list",
        "income_summary",
        "explain_income",
        "clarify",
    }
)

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
TX_ID_RE = re.compile(r"(?:#|transaction\s+|tx\s+|id\s*)(\d+)\b", re.IGNORECASE)


def format_paise_inr(paise: int) -> str:
    """Format integer paise using Indian numbering without floating-point drift."""
    sign = "-" if paise < 0 else ""
    abs_val = abs(paise)
    rupees, rem = divmod(abs_val, 100)
    s = str(rupees)
    if len(s) > 3:
        last3 = s[-3:]
        rest = s[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        grouped = ",".join(reversed(groups)) + "," + last3
    else:
        grouped = s
    return f"{sign}₹{grouped}.{rem:02d}"


def _shift_month_str(month_str: str, delta: int) -> str:
    y, m = (int(x) for x in month_str.split("-"))
    total = y * 12 + (m - 1) + delta
    ny, nm = divmod(total, 12)
    return f"{ny:04d}-{nm + 1:02d}"


def _extract_period_month(
    text: str, *, default_month: str, now_ist: datetime
) -> tuple[str, bool]:
    """Return (YYYY-MM, period_explicitly_mentioned)."""
    lowered = text.lower()
    if "last month" in lowered or "previous month" in lowered:
        return _shift_month_str(now_ist.strftime("%Y-%m"), -1), True
    if "this month" in lowered or "current month" in lowered:
        return now_ist.strftime("%Y-%m"), True

    iso_match = ISO_MONTH_RE.search(lowered)
    if iso_match:
        return f"{iso_match.group(1)}-{iso_match.group(2)}", True

    for name, mon in MONTH_NAMES.items():
        if re.search(rf"\b{name}\b", lowered):
            year_match = re.search(r"\b(20\d{2})\b", lowered)
            if year_match:
                year = int(year_match.group(1))
            else:
                year = now_ist.year if mon <= now_ist.month else now_ist.year - 1
            return f"{year:04d}-{mon:02d}", True

    return default_month, False


def _is_follow_up_query(text: str) -> bool:
    lowered = text.lower().strip()
    follow_up_markers = (
        "what about",
        "how about",
        "and last month",
        "same for",
        "what of",
        "compare with",
        "vs last month",
        "last month?",
        "this month?",
    )
    return any(m in lowered for m in follow_up_markers)


def _extract_cost_filter(text: str) -> str | None:
    lowered = text.lower()
    for term in ("fuel", "petrol", "diesel", "fabric", "cloth", "supplies", "rent"):
        if re.search(rf"\b{term}\b", lowered):
            return term
    return None


@dataclass
class ResolvedQuery:
    intent: str
    month_str: str
    compare_month: str | None = None
    cost_filter: str | None = None
    target_tx_id: int | None = None
    clarification_prompt: str | None = None


def resolve_intent_and_period(
    message: str,
    conversation: AssistantConversation | None,
    *,
    now_ist: datetime | None = None,
) -> ResolvedQuery:
    now = now_ist or datetime.now(IST)
    current_month = now.strftime("%Y-%m")
    lowered = message.lower().strip()

    default_month = (
        conversation.last_month
        if conversation and conversation.last_month and _is_follow_up_query(lowered)
        else current_month
    )
    month_str, explicit_period = _extract_period_month(
        lowered, default_month=default_month, now_ist=now
    )

    compare_month = (
        _shift_month_str(month_str, -1)
        if any(k in lowered for k in ("compare", " vs ", "versus"))
        else None
    )

    tx_match = TX_ID_RE.search(message)
    target_tx_id = int(tx_match.group(1)) if tx_match else None
    cost_filter = _extract_cost_filter(lowered)

    # Check explicit intent signals
    intent: str | None = None
    if any(
        k in lowered
        for k in (
            "review",
            "circular",
            "duplicate",
            "explain",
            "why is",
            "why was",
            "flagged",
        )
    ):
        intent = "explain_income"
    elif any(
        k in lowered
        for k in (
            "earn",
            "earnings",
            "income",
            "net income",
            "gross",
            "profit",
            "after fuel",
            "delivery",
            "tailoring",
        )
    ):
        intent = "income_summary"
    elif any(
        k in lowered
        for k in (
            "where did my money go",
            "where did most of my money go",
            "spending",
            "spent",
            "most of my money",
            "expenses",
        )
    ):
        intent = "spending_summary"
    elif any(
        k in lowered
        for k in (
            "cash flow",
            "cashflow",
            "money in",
            "money out",
            "inflow",
            "outflow",
            "deposits",
        )
    ):
        intent = "cashflow_summary"
    elif any(
        k in lowered
        for k in (
            "largest",
            "biggest",
            "top transactions",
            "recent transactions",
            "transactions",
            "payments",
        )
    ):
        intent = "transactions_list"

    # Follow-up carry-over (e.g. "What about last month?")
    if intent is None and _is_follow_up_query(lowered):
        if conversation and conversation.last_intent in ALLOWED_INTENTS - {"clarify"}:
            intent = conversation.last_intent
            if not cost_filter and conversation.last_filter:
                cost_filter = conversation.last_filter
        else:
            return ResolvedQuery(
                intent="clarify",
                month_str=month_str,
                clarification_prompt=(
                    "Which financial topic would you like for that period — "
                    "spending summary, cash flow, earnings, or recent transactions?"
                ),
            )

    if intent is None:
        if target_tx_id is not None:
            intent = "explain_income"
        elif explicit_period:
            return ResolvedQuery(
                intent="clarify",
                month_str=month_str,
                clarification_prompt=(
                    f"What would you like to check for {month_str} — spending, "
                    "cash flow, earnings, or largest transactions?"
                ),
            )
        else:
            return ResolvedQuery(
                intent="clarify",
                month_str=month_str,
                clarification_prompt=(
                    "I can check your spending summary, cash flow, largest or recent "
                    "transactions, earned income, or review items. What would you like to check?"
                ),
            )

    return ResolvedQuery(
        intent=intent,
        month_str=month_str,
        compare_month=compare_month,
        cost_filter=cost_filter,
        target_tx_id=target_tx_id,
    )


def detect_memory_candidate(
    message: str, prefs: AssistantPreference | None
) -> tuple[MemorySuggestion | None, dict[str, str]]:
    """
    Detect explicit user statements about occupation, financial goal, or language.
    Returns (confirmation_suggestion_to_persist, session_ephemeral_overrides).
    """
    text = message.strip()
    lowered = text.lower()
    ephemeral: dict[str, str] = {}
    suggestion: MemorySuggestion | None = None

    occ_patterns = (
        re.compile(r"\bi\s+do\s+([a-zA-Z0-9\s\-]{3,60}?)(?:\s+work)?(?:[.,!?]|$)", re.I),
        re.compile(r"\bi\s+work\s+(?:as\s+(?:a|an)\s+|in\s+)([a-zA-Z0-9\s\-]{3,60})(?:[.,!?]|$)", re.I),
        re.compile(r"\bi(?:'m|\s+am)\s+(?:a|an)\s+([a-zA-Z0-9\s\-]{3,60})(?:[.,!?]|$)", re.I),
    )
    for pat in occ_patterns:
        m = pat.search(text)
        if m:
            raw_occ = " ".join(m.group(1).strip().split())
            if raw_occ.lower() not in ("user", "confused", "trying", "asking"):
                val = (
                    f"{raw_occ} work"
                    if "do " in m.group(0).lower() and not raw_occ.lower().endswith("work")
                    else raw_occ
                )
                val = val[:120]
                ephemeral["occupation"] = val
                if not prefs or (prefs.occupation or "").lower() != val.lower():
                    suggestion = MemorySuggestion(
                        field="occupation",
                        value=val,
                        prompt=f"Remember that I do {val}?" if val.endswith("work") else f"Remember that my occupation is {val}?",
                    )
                break

    goal_match = re.search(
        r"\bmy\s+(?:financial\s+)?goal\s+is\s+(?:to\s+)?([^.!?\n]{4,140})",
        text,
        re.I,
    )
    if goal_match and suggestion is None:
        goal_val = " ".join(goal_match.group(1).strip().split())[:240]
        ephemeral["financial_goal"] = goal_val
        if not prefs or (prefs.financial_goal or "").lower() != goal_val.lower():
            suggestion = MemorySuggestion(
                field="financial_goal",
                value=goal_val,
                prompt=f"Remember your goal: {goal_val}?",
            )

    lang_match = re.search(
        r"\b(?:reply|respond|speak|answer)\s+in\s+(hindi|english|tamil|telugu|kannada|marathi|bengali|gujarati)\b",
        lowered,
    )
    if lang_match:
        lang_val = lang_match.group(1).title()
        ephemeral["preferred_language"] = lang_val
        if suggestion is None and (
            not prefs or (prefs.preferred_language or "").lower() != lang_val.lower()
        ):
            suggestion = MemorySuggestion(
                field="preferred_language",
                value=lang_val,
                prompt=f"Remember to reply in {lang_val}?",
            )

    return suggestion, ephemeral


@dataclass
class GroundedContext:
    resolved: ResolvedQuery
    period_start: datetime
    period_end: datetime
    coverage_note: str
    facts: dict[str, Any]
    source_links: list[SourceLink] = field(default_factory=list)
    allowed_amounts_paise: set[int] = field(default_factory=set)
    deterministic_answer: str = ""
    memory_suggestion: MemorySuggestion | None = None
    clarification_needed: bool = False
    resolved_tx_id: int | None = None
    resolved_tx_kind: str | None = None


async def build_grounded_context(
    db: AsyncSession,
    owner: str,
    message: str,
    conversation: AssistantConversation | None,
    prefs: AssistantPreference | None,
) -> GroundedContext:
    resolved = resolve_intent_and_period(message, conversation)
    month_str, start_utc, end_utc, next_utc = resolve_ist_month_bounds(
        resolved.month_str
    )

    memory_suggestion, ephemeral_prefs = detect_memory_candidate(message, prefs)
    effective_occupation = ephemeral_prefs.get("occupation") or (
        prefs.occupation if prefs else None
    )
    effective_goal = ephemeral_prefs.get("financial_goal") or (
        prefs.financial_goal if prefs else None
    )
    effective_language = ephemeral_prefs.get("preferred_language") or (
        prefs.preferred_language if prefs else None
    )

    user_row = await db.scalar(select(User).where(User.username == owner))
    display_name = (user_row.full_name if user_row and user_row.full_name else owner)

    # Check source coverage for the owner across observations
    obs_counts_rows = (
        await db.execute(
            select(
                TransactionObservation.source_type,
                func.count(TransactionObservation.id),
            )
            .where(TransactionObservation.owner == owner)
            .group_by(TransactionObservation.source_type)
        )
    ).all()
    obs_by_source = {src: int(cnt) for src, cnt in obs_counts_rows}

    has_sms = obs_by_source.get("bank_sms", 0) > 0
    has_gpay = obs_by_source.get("gpay_notification", 0) > 0
    has_sim = obs_by_source.get("bank_simulator", 0) > 0

    coverage_parts: list[str] = []
    if has_sim:
        coverage_parts.append("includes Kama simulator ledger records")
    if has_sms and has_gpay:
        coverage_parts.append("includes bank SMS and Google Pay notifications")
    elif has_sms:
        coverage_parts.append("includes bank SMS (Google Pay notifications not synced)")
    elif has_gpay:
        coverage_parts.append("includes Google Pay notifications (bank SMS not synced)")
    else:
        coverage_parts.append("SMS and Google Pay imports are not connected yet")

    if resolved.intent == "clarify" and resolved.clarification_prompt:
        return GroundedContext(
            resolved=resolved,
            period_start=start_utc,
            period_end=end_utc,
            coverage_note="; ".join(coverage_parts).capitalize() + ".",
            facts={
                "user_name": display_name,
                "month": month_str,
                "clarification_needed": True,
            },
            deterministic_answer=resolved.clarification_prompt,
            memory_suggestion=memory_suggestion,
            clarification_needed=True,
        )

    # Reused backend queries
    bank_rows = await entry_totals(db, owner, start_utc, end_utc)
    bank_deposits = sum(credit for cat, credit, _ in bank_rows if cat == "deposit")
    bank_money_in = sum(credit for _, credit, _ in bank_rows) - bank_deposits
    bank_money_out = sum(debit for _, _, debit in bank_rows)

    recent_bank_rows = (
        await db.execute(
            ledger(owner)
            .where(Entry.created_at >= start_utc, Entry.created_at < next_utc)
            .order_by(func.abs(Entry.amount).desc(), Entry.created_at.desc())
            .limit(8)
        )
    ).all()

    graph = await get_income_graph(db, owner, month_str)
    summary = graph.summary

    if summary.partial_evidence_coverage:
        coverage_parts.append(
            f"partial evidence ({format_paise_inr(summary.unsupported_earnings)} notification-only)"
        )
    if summary.missing_cost_coverage:
        coverage_parts.append("no business costs recorded")
    coverage_note = "; ".join(coverage_parts).capitalize() + "."

    source_links: list[SourceLink] = []
    allowed_amounts: set[int] = {
        0,
        bank_deposits,
        bank_money_in,
        bank_money_out,
        bank_money_in + bank_deposits - bank_money_out,
        summary.total_bank_credits,
        summary.gross_earnings,
        summary.supported_earnings,
        summary.unsupported_earnings,
        summary.business_costs,
        summary.estimated_net_earnings,
        summary.other_movement_total,
        summary.review_total,
        summary.household_spending,
        summary.debt_payments,
    }

    for entry, _ref in recent_bank_rows:
        amt = abs(int(entry.amount))
        allowed_amounts.add(amt)
        source_links.append(
            SourceLink(
                id=f"bank_entry:{entry.id}",
                kind="bank_entry",
                target_id=entry.id,
                label=entry.description or entry.category.capitalize(),
                amount=amt,
                direction="credit" if entry.amount > 0 else "debit",
                created_at=entry.created_at,
            )
        )

    all_income_items = (
        graph.earnings_view.transactions
        + graph.other_movement_view.transactions
        + graph.review_view.transactions
    )
    seen_income_ids: set[int] = set()
    for tx in all_income_items[:12]:
        if tx.id in seen_income_ids:
            continue
        seen_income_ids.add(tx.id)
        allowed_amounts.add(tx.amount)
        label = tx.earning_source_label or tx.purpose.replace("_", " ").title()
        source_links.append(
            SourceLink(
                id=f"income_tx:{tx.id}",
                kind="income_tx",
                target_id=tx.id,
                label=label,
                amount=tx.amount,
                direction=tx.direction,
                created_at=tx.transaction_at,
            )
        )

    # Category totals from bank entries for spending_summary
    spending_by_category = {
        cat: debit for cat, _, debit in bank_rows if debit > 0
    }
    for val in spending_by_category.values():
        allowed_amounts.add(val)

    # Comparison period if requested
    compare_data: dict[str, Any] | None = None
    if resolved.compare_month:
        _, c_start, c_end, _ = resolve_ist_month_bounds(resolved.compare_month)
        c_bank = await entry_totals(db, owner, c_start, c_end)
        c_deposits = sum(cr for cat, cr, _ in c_bank if cat == "deposit")
        c_in = sum(cr for _, cr, _ in c_bank) - c_deposits
        c_out = sum(db_amt for _, _, db_amt in c_bank)
        c_graph = await get_income_graph(db, owner, resolved.compare_month)
        compare_data = {
            "month": resolved.compare_month,
            "money_in": format_paise_inr(c_in),
            "money_out": format_paise_inr(c_out),
            "gross_earnings": format_paise_inr(c_graph.summary.gross_earnings),
            "estimated_net_earnings": format_paise_inr(
                c_graph.summary.estimated_net_earnings
            ),
        }
        allowed_amounts.update(
            {
                c_in,
                c_out,
                c_graph.summary.gross_earnings,
                c_graph.summary.estimated_net_earnings,
            }
        )

    # Build intent-specific answer & minimal structured facts
    det_answer = ""
    clarification_needed = False
    resolved_tx_id: int | None = None
    resolved_tx_kind: str | None = None

    occ_prefix = (
        f"For your {effective_occupation}, "
        if effective_occupation
        else ""
    )
    goal_suffix = (
        f" Keeping your goal ({effective_goal}) in mind, track these figures closely."
        if effective_goal
        else ""
    )

    if resolved.intent == "spending_summary":
        outgoing_bank = [
            l for l in source_links if l.kind == "bank_entry" and l.direction == "debit"
        ]
        top_cat = (
            max(spending_by_category.items(), key=lambda kv: kv[1])
            if spending_by_category
            else None
        )
        if bank_money_out == 0 and summary.business_costs == 0 and summary.household_spending == 0:
            det_answer = (
                f"No outgoing spending was recorded for {month_str} (Asia/Kolkata). "
                "Import bank SMS, capture GPay activity, or record simulator activity to see where money goes."
            )
        else:
            top_item = outgoing_bank[0] if outgoing_bank else None
            cat_str = (
                f"Top category is {top_cat[0]} at {format_paise_inr(top_cat[1])}."
                if top_cat
                else ""
            )
            top_str = (
                f" Largest outgoing entry: {top_item.label} ({format_paise_inr(top_item.amount)})."
                if top_item
                else ""
            )
            det_answer = (
                f"{occ_prefix}In {month_str} (Asia/Kolkata), total money out from your bank ledger "
                f"was {format_paise_inr(bank_money_out)}. {cat_str}{top_str}{goal_suffix}"
            ).strip()
        source_links = outgoing_bank[:5] or source_links[:5]

    elif resolved.intent == "cashflow_summary":
        net_flow = bank_money_in + bank_deposits - bank_money_out
        det_answer = (
            f"{occ_prefix}In {month_str} (Asia/Kolkata): Money in was {format_paise_inr(bank_money_in)}, "
            f"simulated deposits were {format_paise_inr(bank_deposits)}, and Money out was "
            f"{format_paise_inr(bank_money_out)} (net change {format_paise_inr(net_flow)}). "
            f"Deposits and repayments are kept separate from earned income.{goal_suffix}"
        )
        if compare_data:
            det_answer += (
                f" Compared with {compare_data['month']}: money in was {compare_data['money_in']} "
                f"and money out was {compare_data['money_out']}."
            )
        source_links = [l for l in source_links if l.kind == "bank_entry"][:5]

    elif resolved.intent == "transactions_list":
        if not source_links:
            det_answer = f"No recorded transactions were found for {month_str} (Asia/Kolkata)."
        else:
            top_lines = ", ".join(
                f"{l.label} ({'+' if l.direction == 'credit' else '-'}{format_paise_inr(l.amount)})"
                for l in source_links[:4]
            )
            det_answer = (
                f"Your largest recorded transactions in {month_str} (Asia/Kolkata) are: {top_lines}."
            )
        source_links = source_links[:6]

    elif resolved.intent == "income_summary":
        if resolved.cost_filter:
            # e.g. "How much did I earn after fuel?"
            matching_costs = [
                t
                for t in graph.earnings_view.transactions
                if t.direction == "debit"
                and t.purpose == "business_cost"
                and (
                    resolved.cost_filter in (t.earning_source_label or "").lower()
                    or resolved.cost_filter in (t.counterparty_hint or "").lower()
                    or (
                        resolved.cost_filter == "fuel"
                        and any(
                            k in ((t.earning_source_label or "") + " " + (t.counterparty_hint or "")).lower()
                            for k in ("fuel", "petrol", "diesel")
                        )
                    )
                )
            ]
            if not matching_costs:
                det_answer = (
                    f"{occ_prefix}In {month_str} (Asia/Kolkata), your gross earnings are "
                    f"{format_paise_inr(summary.gross_earnings)} (supported: "
                    f"{format_paise_inr(summary.supported_earnings)}). However, no separately "
                    f"documented {resolved.cost_filter} cost records were found to deduct—you can "
                    f"label {resolved.cost_filter} expenses as Business Cost in Income Graph."
                )
            else:
                fuel_total = sum(t.amount for t in matching_costs)
                after_cost = summary.gross_earnings - fuel_total
                allowed_amounts.update({fuel_total, after_cost})
                det_answer = (
                    f"{occ_prefix}In {month_str} (Asia/Kolkata), gross earnings are "
                    f"{format_paise_inr(summary.gross_earnings)}, documented {resolved.cost_filter} costs "
                    f"are {format_paise_inr(fuel_total)}, leaving {format_paise_inr(after_cost)} after "
                    f"{resolved.cost_filter} (overall estimated net earnings: "
                    f"{format_paise_inr(summary.estimated_net_earnings)})."
                )
        else:
            det_answer = (
                f"{occ_prefix}For {month_str} (Asia/Kolkata): Gross earnings are "
                f"{format_paise_inr(summary.gross_earnings)}, supported earnings are "
                f"{format_paise_inr(summary.supported_earnings)}, recorded business costs are "
                f"{format_paise_inr(summary.business_costs)}, and estimated net earnings are "
                f"{format_paise_inr(summary.estimated_net_earnings)}. "
                f"Other non-earning movement ({format_paise_inr(summary.other_movement_total)}) "
                f"and items under review ({format_paise_inr(summary.review_total)}) are excluded.{goal_suffix}"
            )
        if compare_data:
            det_answer += (
                f" In {compare_data['month']}, gross earnings were {compare_data['gross_earnings']} "
                f"and estimated net earnings were {compare_data['estimated_net_earnings']}."
            )
        source_links = [l for l in source_links if l.kind == "income_tx"][:6]

    elif resolved.intent == "explain_income":
        review_txs = graph.review_view.transactions
        if resolved.target_tx_id is not None:
            detail = await get_transaction_detail(db, owner, resolved.target_tx_id)
            if detail is None:
                det_answer = (
                    f"I could not find an income transaction #{resolved.target_tx_id} on your account."
                )
                source_links = []
            else:
                resolved_tx_id = detail.id
                resolved_tx_kind = "income_tx"
                allowed_amounts.add(detail.amount)
                reason = detail.review_reason or detail.purpose
                det_answer = (
                    f"Income record #{detail.id} is a {detail.direction} of "
                    f"{format_paise_inr(detail.amount)} classified as {detail.purpose.replace('_', ' ')} "
                    f"with evidence status '{detail.evidence_status.replace('_', ' ')}' "
                    f"({len(detail.observations)} observation(s); reason: {reason.replace('_', ' ')})."
                )
                source_links = [
                    SourceLink(
                        id=f"income_tx:{detail.id}",
                        kind="income_tx",
                        target_id=detail.id,
                        label=detail.earning_source_label
                        or detail.purpose.replace("_", " ").title(),
                        amount=detail.amount,
                        direction=detail.direction,
                        created_at=detail.transaction_at,
                    )
                ]
        elif len(review_txs) == 1:
            rtx = review_txs[0]
            resolved_tx_id = rtx.id
            resolved_tx_kind = "income_tx"
            reason = rtx.review_reason or rtx.purpose
            det_answer = (
                f"One item is under review in {month_str} (Asia/Kolkata): "
                f"{format_paise_inr(rtx.amount)} ({rtx.purpose.replace('_', ' ')}), "
                f"flagged for {reason.replace('_', ' ')} with evidence '{rtx.evidence_status.replace('_', ' ')}'. "
                "Tap the record below to inspect its observations or reclassify it."
            )
            source_links = [
                l for l in source_links if l.id == f"income_tx:{rtx.id}"
            ]
        elif len(review_txs) > 1:
            clarification_needed = True
            items_desc = ", ".join(
                f"#{t.id} ({format_paise_inr(t.amount)} - {(t.review_reason or t.purpose).replace('_', ' ')})"
                for t in review_txs[:4]
            )
            det_answer = (
                f"You have {len(review_txs)} items under review in {month_str} totaling "
                f"{format_paise_inr(summary.review_total)}: {items_desc}. "
                "Which transaction would you like me to explain?"
            )
            source_links = [
                l
                for l in source_links
                if l.kind == "income_tx" and l.target_id in {t.id for t in review_txs[:5]}
            ]
        else:
            det_answer = (
                f"There are no items currently under review in {month_str} (Asia/Kolkata)."
            )
            source_links = [l for l in source_links if l.kind == "income_tx"][:4]

    facts: dict[str, Any] = {
        "user_name": display_name,
        "intent": resolved.intent,
        "month": month_str,
        "timezone": "Asia/Kolkata",
        "preferences": {
            "occupation": effective_occupation,
            "financial_goal": effective_goal,
            "preferred_language": effective_language,
        },
        "coverage": coverage_note,
        "banking_ledger": {
            "money_in": format_paise_inr(bank_money_in),
            "money_out": format_paise_inr(bank_money_out),
            "simulated_deposits": format_paise_inr(bank_deposits),
            "spending_by_category": {
                k: format_paise_inr(v) for k, v in spending_by_category.items()
            },
        },
        "income_summary": {
            "total_bank_credits": format_paise_inr(summary.total_bank_credits),
            "gross_earnings": format_paise_inr(summary.gross_earnings),
            "supported_earnings": format_paise_inr(summary.supported_earnings),
            "business_costs": format_paise_inr(summary.business_costs),
            "estimated_net_earnings": format_paise_inr(summary.estimated_net_earnings),
            "other_movement_total": format_paise_inr(summary.other_movement_total),
            "review_total": format_paise_inr(summary.review_total),
        },
        "available_facts": [
            {
                "id": link.id,
                "label": link.label,
                "amount": format_paise_inr(link.amount),
                "amount_paise": link.amount,
                "direction": link.direction,
            }
            for link in source_links
        ],
        "comparison": compare_data,
        "fallback_summary": det_answer,
    }

    return GroundedContext(
        resolved=resolved,
        period_start=start_utc,
        period_end=end_utc,
        coverage_note=coverage_note,
        facts=facts,
        source_links=source_links,
        allowed_amounts_paise=allowed_amounts,
        deterministic_answer=det_answer,
        memory_suggestion=memory_suggestion,
        clarification_needed=clarification_needed,
        resolved_tx_id=resolved_tx_id,
        resolved_tx_kind=resolved_tx_kind,
    )
