"""Layer 1: Graph Fraud, Circular Flows, Cash Stuffing & Digital Footprint (Algorithms 1-5)."""

from __future__ import annotations

import math
import statistics
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any


def _to_float_ts(dt: datetime) -> float:
    return dt.timestamp()


def run_layer1_fraud(
    *,
    person_id: str,
    own_account_ids: set[int],
    own_vpas: set[str],
    entries: list[dict[str, Any]],
    all_recent_entries: list[dict[str, Any]],
    devices: list[dict[str, Any]],
    shared_device_person_count: int,
    now: datetime,
) -> dict[str, Any]:
    """Run Algorithms 1-5 on a customer's transaction & device telemetry."""
    # Sort chronologically
    txns = sorted(entries, key=lambda x: x["created_at"])

    # --- Algorithm 1: FlowScope Pass-Through & Fan-In/Out (Li et al., AAAI-20) ---
    # Check 24h windows where large inflow is followed by >=85% outflow
    inflows_24h = [t for t in txns if t["amount"] > 0 and t["status"] == "success"]
    outflows_24h = [t for t in txns if t["amount"] < 0 and t["status"] == "success"]
    pass_through_events: list[dict[str, Any]] = []
    for inf in inflows_24h:
        if inf["amount"] < 500_000:  # >= Rs 5,000
            continue
        t_start = inf["created_at"]
        t_end = t_start + timedelta(hours=24)
        matched_out = sum(
            abs(o["amount"])
            for o in outflows_24h
            if t_start <= o["created_at"] <= t_end
        )
        ratio = matched_out / max(inf["amount"], 1)
        # Verified POS/Merchant settlements paying inventory suppliers are normal business, not mule sweeps unless >=95% rapid sweep
        min_ratio = 0.95 if inf["channel"] == "MERCHANT_SETTLEMENT" else 0.85
        if ratio >= min_ratio:
            pass_through_events.append(
                {
                    "txn_id": inf["id"],
                    "inflow_paise": inf["amount"],
                    "outflow_24h_paise": matched_out,
                    "ratio": round(ratio, 3),
                    "channel": inf["channel"],
                    "at": t_start.isoformat(),
                }
            )

    inflow_counterparties = {
        t["counterparty_vpa"] or t["counterparty_id"]
        for t in inflows_24h
        if t.get("counterparty_vpa") or t.get("counterparty_id")
    }
    outflow_counterparties = {
        t["counterparty_vpa"] or t["counterparty_id"]
        for t in outflows_24h
        if t.get("counterparty_vpa") or t.get("counterparty_id")
    }
    total_in = sum(t["amount"] for t in inflows_24h)
    total_out = sum(abs(t["amount"]) for t in outflows_24h)
    overall_out_in_ratio = round(total_out / max(total_in, 1), 3)
    flowscope_score = min(
        1.0,
        len(pass_through_events) * 0.12 + (0.25 if overall_out_in_ratio > 0.96 and len(pass_through_events) >= 2 else 0.0),
    )

    # --- Algorithm 2: Temporal Graph Cycles (Kim et al., arXiv:2403.18731) ---
    # Detect bounded-hop (<= 5 hops, delta_t <= 7 days) A -> ... -> A round trips across VPAs
    adj: dict[str, list[dict[str, Any]]] = defaultdict(list)
    vpa_to_owner: dict[str, str] = {}
    for row in all_recent_entries:
        src = row.get("owner_vpa")
        dst = row.get("counterparty_vpa")
        if src and dst and row["amount"] < 0 and row["status"] == "success":
            adj[src].append(
                {
                    "dst": dst,
                    "amount": abs(row["amount"]),
                    "ts": row["created_at"],
                    "txn_id": row["id"],
                }
            )
            vpa_to_owner[src] = row.get("owner_username", src)

    detected_cycles: list[dict[str, Any]] = []
    seen_cycle_keys: set[tuple[str, ...]] = set()
    for start_vpa in own_vpas:
        for e1 in adj.get(start_vpa, []):
            if e1["amount"] < 500_000:
                continue
            # 2-hop or 3-hop DFS with chronological constraint (delta_t <= 7 days)
            stack: list[tuple[list[str], datetime, datetime, int]] = [
                ([start_vpa, e1["dst"]], e1["ts"], e1["ts"], e1["amount"])
            ]
            while stack:
                path, t_first, t_last, min_amt = stack.pop()
                curr = path[-1]
                if len(path) > 5:
                    continue
                for nxt in adj.get(curr, []):
                    if nxt["ts"] < t_last:
                        continue
                    if nxt["ts"] - t_first > timedelta(days=7):
                        continue
                    if nxt["amount"] < min_amt * 0.5:
                        continue
                    if nxt["dst"] in own_vpas and len(path) >= 2:
                        cyc_key = tuple(path + [nxt["dst"]])
                        if cyc_key not in seen_cycle_keys or len(detected_cycles) < 12:
                            seen_cycle_keys.add(cyc_key)
                            dt_hours = round((nxt["ts"] - t_first).total_seconds() / 3600.0, 2)
                            detected_cycles.append(
                                {
                                    "path": path + [nxt["dst"]],
                                    "amount_paise": min(min_amt, nxt["amount"]),
                                    "delta_hours": dt_hours,
                                    "started_at": t_first.isoformat(),
                                }
                            )
                    elif nxt["dst"] not in path and len(path) < 4:
                        stack.append(
                            (path + [nxt["dst"]], t_first, nxt["ts"], min(min_amt, nxt["amount"]))
                        )

    temporal_cycle_score = min(1.0, len(detected_cycles) * 0.18)

    # --- Algorithm 3: 1-2 Hop Neighborhood Aggregation (Weber et al., Elliptic KDD) ---
    # Aggregate counterparty risk: how many 1-hop / 2-hop counterparties participate in cycles or cash-stuffing
    cycle_vpas = {v for c in detected_cycles for v in c["path"] if v not in own_vpas}
    neighbor_risk_ratio = round(
        len(cycle_vpas) / max(len(inflow_counterparties | outflow_counterparties), 1), 3
    )
    neighborhood_score = min(1.0, len(cycle_vpas) * 0.3 + neighbor_risk_ratio * 0.5)

    # --- Algorithm 4: MAD Cash-Stuffing & Smurfing Z-Score ---
    cash_deps = [
        t
        for t in inflows_24h
        if t["channel"] in ("CASH_DEP_CDM", "CASH_DEP_AGENT")
    ]
    cdm_spikes = [
        t for t in cash_deps
        if t["channel"] == "CASH_DEP_CDM" and t["amount"] >= 1_000_000
    ]
    round_cash_deps = [
        t for t in cash_deps
        if (t["amount"] % 500_000 == 0 or (4_500_000 <= t["amount"] <= 4_999_900))
    ]
    all_in_amts = [t["amount"] for t in inflows_24h] or [0]
    med_in = statistics.median(all_in_amts)
    mad_in = statistics.median([abs(x - med_in) for x in all_in_amts]) or 1.0
    max_cash = max([t["amount"] for t in cash_deps], default=0)
    mad_z_score = round(0.6745 * (max_cash - med_in) / mad_in, 2) if cash_deps else 0.0
    cash_stuffing_score = min(
        1.0,
        len(cdm_spikes) * 0.1 + len(round_cash_deps) * 0.06 + (0.25 if mad_z_score > 3.5 else 0.0),
    )

    # --- Algorithm 5: Berg Digital Footprint Anomaly (Berg et al., RFS 2020) ---
    late_night_txns = [
        t for t in txns if 0 <= t["created_at"].hour <= 4
    ]
    late_night_ratio = round(len(late_night_txns) / max(len(txns), 1), 3)

    geo_txns = [t for t in txns if t.get("geo_lat") is not None and t.get("geo_lon") is not None]
    geo_jumps = 0
    for i in range(1, len(geo_txns)):
        prev_t, curr_t = geo_txns[i - 1], geo_txns[i]
        dt_h = max((curr_t["created_at"] - prev_t["created_at"]).total_seconds() / 3600.0, 0.1)
        dist_deg = math.hypot(
            curr_t["geo_lat"] - prev_t["geo_lat"],
            curr_t["geo_lon"] - prev_t["geo_lon"],
        )
        if dist_deg > 5.0 and dt_h < 24.0:
            geo_jumps += 1

    untrusted_devices = sum(1 for d in devices if not d.get("is_trusted", True))
    digital_footprint_score = min(
        1.0,
        (0.35 if shared_device_person_count > 1 else 0.0)
        + untrusted_devices * 0.25
        + min(0.3, geo_jumps * 0.08)
        + (0.2 if late_night_ratio > 0.15 else 0.0),
    )

    # Combined Layer-1 Fraud Risk (0..1)
    composite_fraud_risk = round(
        min(
            1.0,
            0.25 * flowscope_score
            + 0.28 * temporal_cycle_score
            + 0.15 * neighborhood_score
            + 0.18 * cash_stuffing_score
            + 0.14 * digital_footprint_score,
        ),
        3,
    )

    return {
        "composite_fraud_risk": composite_fraud_risk,
        "fraud_verdict": (
            "HIGH_RISK_FRAUD"
            if composite_fraud_risk >= 0.55
            else "REVIEW"
            if composite_fraud_risk >= 0.25
            else "CLEAN"
        ),
        "algo_1_flowscope": {
            "name": "FlowScope Pass-Through & Fan-In/Out (Li et al., AAAI-20)",
            "score": round(flowscope_score, 3),
            "pass_through_count": len(pass_through_events),
            "overall_outflow_inflow_ratio": overall_out_in_ratio,
            "inflow_counterparties": len(inflow_counterparties),
            "outflow_counterparties": len(outflow_counterparties),
            "samples": pass_through_events[:5],
        },
        "algo_2_temporal_cycles": {
            "name": "Temporal Graph Cycles <=5 hops, dt<=7d (Kim et al., 2024)",
            "score": round(temporal_cycle_score, 3),
            "cycle_count": len(detected_cycles),
            "samples": detected_cycles[:6],
        },
        "algo_3_neighborhood_gcn": {
            "name": "1-2 Hop Neighborhood Risk Aggregation (Weber et al., Elliptic)",
            "score": round(neighborhood_score, 3),
            "suspect_neighbor_vpas": sorted(cycle_vpas),
            "neighbor_risk_ratio": neighbor_risk_ratio,
        },
        "algo_4_mad_cash_stuffing": {
            "name": "MAD Cash-Stuffing & Smurfing Z-Score",
            "score": round(cash_stuffing_score, 3),
            "cdm_spike_count": len(cdm_spikes),
            "round_cash_count": len(round_cash_deps),
            "mad_z_score": mad_z_score,
        },
        "algo_5_berg_digital_footprint": {
            "name": "Digital Footprint Anomaly (Berg et al., RFS 2020)",
            "score": round(digital_footprint_score, 3),
            "shared_device_persons": shared_device_person_count,
            "untrusted_devices": untrusted_devices,
            "geo_jump_count": geo_jumps,
            "late_night_ratio": late_night_ratio,
        },
    }
