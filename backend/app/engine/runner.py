"""Unified 12-Algorithm Engine Runner against PostgreSQL ledgers."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.engine.layer1_fraud import run_layer1_fraud
from app.engine.layer2_income import run_layer2_income
from app.engine.layer3_underwriting import run_layer3_underwriting
from app.models import (
    Account,
    BureauEnquiry,
    BusinessProfile,
    Card,
    CardStatement,
    CircleDelegation,
    CustomerConfirmation,
    Device,
    Entry,
    IdentityConflict,
    Loan,
    MerchantSettlement,
    NachMandate,
    Person,
    PersonLink,
    PlatformEarning,
    SelfDeclaredCash,
    ShgMember,
    UpiHandle,
)


async def assess_person(
    db: AsyncSession,
    person_id: str,
    *,
    requested_amount_paise: int | None = None,
    tenure_months: int = 12,
    rate_bps: int = 1250,
) -> dict[str, Any] | None:
    """Load all multi-rail evidence for `person_id` and run the 12-algorithm pipeline."""
    person = await db.get(Person, person_id)
    if not person:
        return None

    now = datetime.now(UTC)

    accounts = list(
        (await db.scalars(select(Account).where(Account.person_id == person_id))).all()
    )
    acc_ids = {a.id for a in accounts}

    entries = (
        list(
            (
                await db.scalars(
                    select(Entry)
                    .where(Entry.account_id.in_(acc_ids))
                    .order_by(Entry.created_at.asc())
                )
            ).all()
        )
        if acc_ids
        else []
    )

    own_vpas = set(
        (
            await db.scalars(
                select(UpiHandle.vpa).where(UpiHandle.account_id.in_(acc_ids))
            )
        ).all()
    ) if acc_ids else set()

    # Load recent VPA-tagged entries across the bank (last 60 days) for Temporal Graph Cycles
    recent_cutoff = now - timedelta(days=60)
    vpa_map_rows = (
        await db.execute(select(UpiHandle.account_id, UpiHandle.vpa, UpiHandle.owner))
    ).all()
    acc_to_vpa = {r[0]: r[1] for r in vpa_map_rows}
    acc_to_owner = {r[0]: r[2] for r in vpa_map_rows}

    recent_graph_entries_raw = list(
        (
            await db.scalars(
                select(Entry).where(
                    Entry.created_at >= recent_cutoff,
                    Entry.counterparty_vpa.is_not(None),
                    Entry.amount < 0,
                    Entry.status == "success",
                )
            )
        ).all()
    )
    all_recent_entries = [
        {
            "id": e.id,
            "account_id": e.account_id,
            "owner_vpa": acc_to_vpa.get(e.account_id),
            "owner_username": acc_to_owner.get(e.account_id),
            "counterparty_vpa": e.counterparty_vpa,
            "amount": e.amount,
            "created_at": e.created_at,
            "status": e.status,
        }
        for e in recent_graph_entries_raw
        if acc_to_vpa.get(e.account_id)
    ]

    devices = list(
        (await db.scalars(select(Device).where(Device.person_id == person_id))).all()
    )
    dev_ids = [d.id for d in devices]
    dev_fps = [d.fingerprint_hash for d in devices]

    # Check if device_id or fingerprint_hash is shared across multiple persons
    shared_device_person_count = 1
    if dev_ids:
        entry_person_cnt = await db.scalar(
            select(func.count(func.distinct(Entry.person_id))).where(
                Entry.device_id.in_(dev_ids), Entry.person_id.is_not(None)
            )
        )
        shared_device_person_count = max(shared_device_person_count, int(entry_person_cnt or 1))
    if dev_fps:
        fp_person_cnt = await db.scalar(
            select(func.count(func.distinct(Device.person_id))).where(
                Device.fingerprint_hash.in_(dev_fps)
            )
        )
        shared_device_person_count = max(shared_device_person_count, int(fp_person_cnt or 1))

    biz_profiles = list(
        (
            await db.scalars(
                select(BusinessProfile).where(BusinessProfile.owner_person_id == person_id)
            )
        ).all()
    )
    biz_ids = [b.id for b in biz_profiles]
    id_conflicts = list(
        (
            await db.scalars(
                select(IdentityConflict).where(
                    (IdentityConflict.subject_id == person_id)
                    | (IdentityConflict.related_subject_id == person_id)
                    | (IdentityConflict.subject_id.in_(biz_ids) if biz_ids else False)
                )
            )
        ).all()
    )

    platform_earnings = list(
        (await db.scalars(select(PlatformEarning).where(PlatformEarning.person_id == person_id))).all()
    )
    merchant_settlements = (
        list(
            (
                await db.scalars(
                    select(MerchantSettlement).where(
                        MerchantSettlement.settlement_account_id.in_(acc_ids)
                    )
                )
            ).all()
        )
        if acc_ids
        else []
    )
    cust_confirmations = list(
        (
            await db.scalars(
                select(CustomerConfirmation).where(
                    CustomerConfirmation.payee_person_id == person_id
                )
            )
        ).all()
    )
    self_declared = list(
        (
            await db.scalars(
                select(SelfDeclaredCash).where(SelfDeclaredCash.person_id == person_id)
            )
        ).all()
    )
    loans = list((await db.scalars(select(Loan).where(Loan.person_id == person_id))).all())
    card_ids = (
        list((await db.scalars(select(Card.id).where(Card.account_id.in_(acc_ids)))).all())
        if acc_ids
        else []
    )
    card_statements = (
        list(
            (
                await db.scalars(
                    select(CardStatement).where(CardStatement.card_id.in_(card_ids))
                )
            ).all()
        )
        if card_ids
        else []
    )
    nach_mandates = (
        list(
            (
                await db.scalars(
                    select(NachMandate).where(NachMandate.account_id.in_(acc_ids))
                )
            ).all()
        )
        if acc_ids
        else []
    )
    shg_memberships = list(
        (await db.scalars(select(ShgMember).where(ShgMember.person_id == person_id))).all()
    )
    person_links = list(
        (
            await db.scalars(
                select(PersonLink).where(
                    (PersonLink.person_a_id == person_id)
                    | (PersonLink.person_b_id == person_id)
                )
            )
        ).all()
    )
    circle_delegations = (
        list(
            (
                await db.scalars(
                    select(CircleDelegation).where(
                        CircleDelegation.primary_account_id.in_(acc_ids)
                    )
                )
            ).all()
        )
        if acc_ids
        else []
    )
    bureau_enquiries = list(
        (await db.scalars(select(BureauEnquiry).where(BureauEnquiry.person_id == person_id))).all()
    )

    entry_dicts = [
        {
            "id": e.id,
            "account_id": e.account_id,
            "amount": e.amount,
            "created_at": e.created_at,
            "channel": e.channel,
            "counterparty_id": e.counterparty_id,
            "counterparty_vpa": e.counterparty_vpa,
            "mcc": e.mcc,
            "device_id": e.device_id,
            "geo_lat": e.geo_lat,
            "geo_lon": e.geo_lon,
            "city": e.city,
            "status": e.status,
            "source_tag": e.source_tag,
        }
        for e in entries
    ]

    vpa_to_acc = {r[1]: r[0] for r in vpa_map_rows}
    hop1_vpas = {
        e.counterparty_vpa
        for e in entries
        if e.counterparty_vpa and e.counterparty_vpa in vpa_to_acc and e.counterparty_vpa not in own_vpas
    }
    hop1_internal_acc_ids = {vpa_to_acc[v] for v in hop1_vpas}
    hop2_entries = [
        row for row in all_recent_entries if row["account_id"] in hop1_internal_acc_ids
    ]

    layer1 = run_layer1_fraud(
        person_id=person_id,
        own_account_ids=acc_ids,
        own_vpas=own_vpas,
        entries=entry_dicts,
        all_recent_entries=all_recent_entries,
        devices=[{"id": d.id, "is_trusted": d.is_trusted} for d in devices],
        shared_device_person_count=shared_device_person_count,
        now=now,
        hop2_entries=hop2_entries,
    )

    fraud_txn_ids = {s["txn_id"] for s in layer1["algo_1_flowscope"]["samples"]}

    layer2 = run_layer2_income(
        occupation_tag=person.occupation_tag,
        income_pattern=person.income_pattern,
        entries=entry_dicts,
        platform_earnings=[{"id": p.id} for p in platform_earnings],
        merchant_settlements=[{"id": m.id} for m in merchant_settlements],
        customer_confirmations=[
            {"amount": c.amount, "matched_txn_id": c.matched_txn_id}
            for c in cust_confirmations
        ],
        self_declared_cash=[{"amount": s.amount} for s in self_declared],
        fraud_txn_ids=fraud_txn_ids,
        now=now,
    )

    person_dict = {
        "id": person.id,
        "user_id": person.user_id,
        "full_name": person.full_name,
        "dob": person.dob,
        "state": person.state,
        "district": person.district,
        "occupation_tag": person.occupation_tag,
        "income_pattern": person.income_pattern,
        "kyc_level": person.kyc_level,
    }
    account_dicts = [
        {
            "id": a.id,
            "account_code": a.account_code,
            "product_type": a.product_type,
            "nickname": a.nickname,
            "balance": a.balance,
            "status": a.status,
        }
        for a in accounts
    ]
    biz_dicts = [
        {
            "id": b.id,
            "legal_name": b.legal_name,
            "trade_name": b.trade_name,
            "constitution": b.constitution,
            "gstin": b.gstin,
            "gst_status": b.gst_status,
            "cin": b.cin,
            "udyam_number": b.udyam_number,
            "verification_status": b.verification_status,
            "declared_monthly_sales_paise": b.declared_monthly_sales_paise,
        }
        for b in biz_profiles
    ]
    conflict_dicts = [
        {
            "id": c.id,
            "conflict_type": c.conflict_type,
            "status": c.status,
            "details": c.details,
        }
        for c in id_conflicts
    ]

    layer3 = run_layer3_underwriting(
        person=person_dict,
        accounts=account_dicts,
        entries=entry_dicts,
        loans=[
            {
                "id": l.id,
                "loan_type": l.loan_type,
                "principal": l.principal,
                "emi_amount": l.emi_amount,
                "outstanding": l.outstanding,
                "dpd": l.dpd,
                "status": l.status,
            }
            for l in loans
        ],
        card_statements=[
            {"min_due": cs.min_due, "total_due": cs.total_due, "status": cs.status}
            for cs in card_statements
        ],
        nach_mandates=[{"id": n.id, "status": n.status} for n in nach_mandates],
        shg_memberships=[{"id": s.id, "status": s.status} for s in shg_memberships],
        person_links=[{"id": pl.id, "status": pl.status} for pl in person_links],
        circle_delegations=[{"id": cd.id, "status": cd.status} for cd in circle_delegations],
        identity_conflicts=conflict_dicts,
        business_profiles=biz_dicts,
        bureau_enquiries=[{"id": be.id} for be in bureau_enquiries],
        layer1=layer1,
        layer2=layer2,
        requested_amount_paise=requested_amount_paise,
        tenure_months=tenure_months,
        rate_bps=rate_bps,
    )

    # Build dynamic Obsidian-style knowledge & transaction graph
    nodes: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []
    node_ids: set[str] = set()

    def _add_node(nid: str, label: str, ntype: str, meta: str = "", risk: str = "normal") -> None:
        if nid not in node_ids:
            node_ids.add(nid)
            nodes.append({"id": nid, "label": label, "type": ntype, "meta": meta, "risk": risk})

    root_id = f"person:{person.id}"
    _add_node(
        root_id,
        person.full_name,
        "person",
        f"KYC: {person.kyc_level.upper()} · Grade {layer3['risk_grade']}",
        "high" if layer3["decision"] == "REJECT" else "prime" if layer3["decision"] == "APPROVE" else "medium",
    )

    for a in account_dicts:
        aid = f"acc:{a['id']}"
        _add_node(aid, f"{a['account_code']} · {a['nickname']}", "account", f"₹{a['balance'] // 100:,}")
        edges.append({"id": f"e:{root_id}:{aid}", "source": root_id, "target": aid, "label": a["product_type"], "amount_paise": a["balance"], "kind": "owns", "is_fraud": False})

    for b in biz_dicts:
        bid = f"biz:{b['id']}"
        is_bad = b["verification_status"] == "mismatch" or b["gst_status"] == "suspended"
        _add_node(bid, b["trade_name"] or b["legal_name"], "business", f"GST: {b['gst_status'] or 'none'}", "high" if is_bad else "prime")
        edges.append({"id": f"e:{root_id}:{bid}", "source": root_id, "target": bid, "label": "owns entity", "amount_paise": 0, "kind": "owns", "is_fraud": is_bad})

    for d in devices:
        did = f"dev:{d.id}"
        is_shared = shared_device_person_count > 1 or not d.is_trusted
        _add_node(did, f"Device ({d.os})", "device", f"Shared: {shared_device_person_count} users" if is_shared else "Trusted", "high" if is_shared else "normal")
        edges.append({"id": f"e:{root_id}:{did}", "source": root_id, "target": did, "label": "device", "amount_paise": 0, "kind": "device", "is_fraud": is_shared})

    for l in loans:
        lid = f"loan:{l.id}"
        _add_node(lid, f"Loan ({l.loan_type})", "loan", f"DPD: {l.dpd}", "high" if l.dpd >= 30 else "normal")
        edges.append({"id": f"e:{root_id}:{lid}", "source": root_id, "target": lid, "label": f"EMI ₹{l.emi_amount // 100:,}", "amount_paise": l.outstanding, "kind": "loan", "is_fraud": l.dpd >= 30})

    if shg_memberships:
        shg_nid = f"shg:{person.id}"
        _add_node(shg_nid, "SHG / Peer Group", "shg", f"{len(shg_memberships)} group(s)", "prime")
        edges.append({"id": f"e:{root_id}:{shg_nid}", "source": root_id, "target": shg_nid, "label": "SHG member", "amount_paise": 0, "kind": "shg", "is_fraud": False})

    # Top aggregated counterparty flows
    cp_agg: dict[tuple[str, str, str], int] = {}
    for e in entry_dicts:
        cp_label = e.get("counterparty_vpa") or e.get("counterparty_id") or e.get("channel")
        if not cp_label or e.get("source_tag") == "own_money":
            continue
        direction = "in" if e["amount"] > 0 else "out"
        key = (f"acc:{e['account_id']}", str(cp_label), direction)
        cp_agg[key] = cp_agg.get(key, 0) + abs(e["amount"])

    suspect_vpas = set(layer1["algo_3_neighborhood_gcn"]["suspect_neighbor_vpas"])
    # Include ALL counterparties (no top-10 truncation) AND every individual transaction node
    for (acc_nid, cp_label, direction), total_paise in cp_agg.items():
        cp_nid = f"cp:{cp_label}"
        is_sus = cp_label in suspect_vpas
        _add_node(cp_nid, cp_label, "counterparty", "Suspect Ring Node" if is_sus else "Counterparty", "high" if is_sus else "normal")
        src, dst = (cp_nid, acc_nid) if direction == "in" else (acc_nid, cp_nid)
        edges.append({
            "id": f"e:{src}:{dst}:{direction}",
            "source": src,
            "target": dst,
            "label": f"₹{total_paise // 100:,}",
            "amount_paise": total_paise,
            "kind": f"flow_{direction}",
            "is_fraud": is_sus,
        })

    for e in entry_dicts:
        tid = f"txn:{e['id']}"
        acc_nid = f"acc:{e['account_id']}"
        cp_label = e.get("counterparty_vpa") or e.get("counterparty_id") or e.get("channel")
        is_txn_fraud = (
            e["id"] in fraud_txn_ids
            or (cp_label in suspect_vpas)
            or (e["channel"] == "CASH_DEP_CDM" and e["amount"] >= 1_000_000)
        )
        amt_str = f"{'+' if e['amount'] >= 0 else '-'}₹{abs(e['amount']) // 100:,}"
        _add_node(
            tid,
            f"{e['channel']} {amt_str}",
            "transaction",
            f"{e['created_at'].strftime('%d %b')} · {e['status']}",
            "high" if is_txn_fraud else "normal",
        )
        edges.append({
            "id": f"et:{acc_nid}:{tid}",
            "source": acc_nid if e["amount"] < 0 else tid,
            "target": tid if e["amount"] < 0 else acc_nid,
            "label": amt_str,
            "amount_paise": abs(e["amount"]),
            "kind": "txn",
            "is_fraud": is_txn_fraud,
        })
        if cp_label and e.get("source_tag") != "own_money":
            cp_nid = f"cp:{cp_label}"
            _add_node(cp_nid, str(cp_label), "counterparty", "Counterparty", "high" if cp_label in suspect_vpas else "normal")
            edges.append({
                "id": f"ecp:{tid}:{cp_nid}",
                "source": cp_nid if e["amount"] > 0 else tid,
                "target": tid if e["amount"] > 0 else cp_nid,
                "label": e["channel"],
                "amount_paise": abs(e["amount"]),
                "kind": "txn_cp",
                "is_fraud": is_txn_fraud,
            })

    # Add Level-2 (2nd-hop) counterparty flows (Applicant -> Counterparty B -> Destination C)
    hop2_agg: dict[tuple[str, str], int] = {}
    for h2 in hop2_entries:
        b_vpa = h2.get("owner_vpa")
        c_vpa = h2.get("counterparty_vpa")
        if b_vpa and c_vpa:
            hop2_agg[(b_vpa, c_vpa)] = hop2_agg.get((b_vpa, c_vpa), 0) + abs(h2["amount"])

    for (b_vpa, c_vpa), total_paise in hop2_agg.items():
        b_nid = f"cp:{b_vpa}"
        c_nid = root_id if c_vpa in own_vpas else f"cp2:{c_vpa}"
        is_l2_fraud = (b_vpa in suspect_vpas) or (c_vpa in suspect_vpas)
        _add_node(b_nid, b_vpa, "counterparty", "Level-1 Internal Kama Node", "high" if b_vpa in suspect_vpas else "normal")
        if c_nid != root_id:
            _add_node(c_nid, c_vpa, "hop2_counterparty", "Level-2 Destination (2-Hop)", "high" if is_l2_fraud else "normal")
        edges.append({
            "id": f"e2:{b_nid}:{c_nid}",
            "source": b_nid,
            "target": c_nid,
            "label": f"2-Hop ₹{total_paise // 100:,}",
            "amount_paise": total_paise,
            "kind": "hop2_flow",
            "is_fraud": is_l2_fraud,
        })

    # Add cycle edges explicitly for ring visualization
    for idx, cyc in enumerate(layer1["algo_2_temporal_cycles"]["samples"]):
        path = cyc["path"]
        for i in range(len(path) - 1):
            u_vpa, v_vpa = path[i], path[i + 1]
            u_nid = root_id if u_vpa in own_vpas else f"cp:{u_vpa}"
            v_nid = root_id if v_vpa in own_vpas else f"cp:{v_vpa}"
            _add_node(u_nid, u_vpa, "counterparty", "Cycle Node", "high")
            _add_node(v_nid, v_vpa, "counterparty", "Cycle Node", "high")
            edges.append({
                "id": f"cyc:{idx}:{i}:{u_nid}:{v_nid}",
                "source": u_nid,
                "target": v_nid,
                "label": f"Cycle ₹{cyc['amount_paise'] // 100:,} ({cyc['delta_hours']}h)",
                "amount_paise": cyc["amount_paise"],
                "kind": "cycle",
                "is_fraud": True,
            })

    return {
        "person": {
            **person_dict,
            "dob": person.dob.isoformat() if person.dob else None,
        },
        "accounts": account_dicts,
        "businesses": biz_dicts,
        "identity_conflicts": conflict_dicts,
        "loans": [
            {
                "id": l.id,
                "loan_type": l.loan_type,
                "principal_paise": l.principal,
                "emi_paise": l.emi_amount,
                "outstanding_paise": l.outstanding,
                "dpd": l.dpd,
                "status": l.status,
            }
            for l in loans
        ],
        "transaction_count": len(entries),
        "graph_data": {"nodes": nodes, "edges": edges},
        "layer1_fraud": layer1,
        "layer2_income": layer2,
        "layer3_underwriting": layer3,
    }
