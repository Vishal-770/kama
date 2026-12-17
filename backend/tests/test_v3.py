from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import delete, select

from app.core.security import settings
from app.database.session import Session
from app.models import (
    AaConsent,
    Account,
    AuditLog,
    BureauEnquiry,
    BureauTradeline,
    BusinessProfile,
    CircleDelegation,
    CustomerConfirmation,
    DatasetRun,
    Entry,
    FixedDeposit,
    Household,
    IdentityConflict,
    IdentityDocument,
    Instrument,
    Investment,
    Job,
    Loan,
    LoanSchedule,
    NoiseLog,
    Person,
    PersonLink,
    PersonTruth,
    ShgGroup,
    TxnLabel,
    Wallet,
)
from app.services.v3_identity import gstin_check_char, verhoeff_check_digit

pytestmark = pytest.mark.anyio

SIM_HEADERS = {"X-Simulator-Admin": settings.simulator_admin_key}


def valid_aadhaar(prefix11: str = "23456789012") -> str:
    return prefix11 + str(verhoeff_check_digit(prefix11))


def valid_gstin(prefix14: str = "27ABCDE1234F1Z") -> str:
    return prefix14 + gstin_check_char(prefix14)


async def test_v3_foundations_multi_accounts_and_freeze(clients):
    a, b, _ = clients
    # Default B/regular_savings works
    b_acc = await a.open_account()
    assert b_acc["account_code"] == "B"
    assert b_acc["product_type"] == "regular_savings"

    # Same user can open A/bsbda and C/current
    r_a = await a.post(
        "/accounts",
        json={"account_code": "A", "product_type": "bsbda", "nickname": "JanDhan"},
    )
    assert r_a.status_code == 201, r_a.text
    r_c = await a.post(
        "/accounts",
        json={"account_code": "C", "product_type": "current", "nickname": "Shop"},
    )
    assert r_c.status_code == 201, r_c.text

    # Invalid account_code/product_type rejected
    r_bad = await a.post(
        "/accounts",
        json={"account_code": "A", "product_type": "current"},
    )
    assert r_bad.status_code == 422

    # Per-type data model rules: minor cannot open Code C, business_id rejected on Code A,
    # and min_balance_rule rejected on Code A via PATCH
    r_minor_c = await a.post(
        "/accounts",
        json={"account_code": "C", "product_type": "business_current", "holder_type": "minor"},
    )
    assert r_minor_c.status_code == 422
    r_biz_a = await a.post(
        "/accounts",
        json={"account_code": "A", "product_type": "jan_dhan", "business_id": "biz_fake"},
    )
    assert r_biz_a.status_code == 422
    r_min_a = await a.patch(
        f"/accounts/{r_a.json()['id']}",
        json={"min_balance_rule": 50000},
    )
    assert r_min_a.status_code == 422
    r_w = await a.post(
        "/accounts",
        json={"account_code": "W", "product_type": "wallet_min_kyc"},
    )
    assert r_w.status_code == 201
    assert r_w.json()["ifsc"] == "N/A"

    # Person, Household, Link
    p_a = (await a.get("/persons/me")).json()
    p_b = (await b.get("/persons/me")).json()
    assert p_a["id"].startswith("per_")

    up = await a.patch("/persons/me", json={"full_name": "Ravi Kumar", "state": "KA"})
    assert up.status_code == 200
    assert up.json()["full_name"] == "Ravi Kumar"

    hh = await a.post("/households", json={"name": "Ravi Family"})
    assert hh.status_code == 201

    lnk = await a.post(
        "/persons/links",
        json={"target_person_id": p_b["id"], "relation": "spouse"},
    )
    assert lnk.status_code == 201
    link_id = lnk.json()["id"]
    app_lnk = await b.post(f"/persons/links/{link_id}/approve")
    assert app_lnk.status_code == 200
    assert app_lnk.json()["status"] == "active"

    # Freeze & unfreeze
    fr = await a.post(f"/accounts/{b_acc['id']}/freeze")
    assert fr.status_code == 200
    assert fr.json()["status"] == "frozen"
    summ = await a.get(f"/accounts/{b_acc['id']}/summary")
    assert summ.status_code == 200
    assert summ.json()["status"] == "frozen"
    assert "common" in summ.json() and "type_specific" in summ.json()
    unfr = await a.post(f"/accounts/{b_acc['id']}/unfreeze")
    assert unfr.status_code == 200
    assert unfr.json()["status"] == "active"

    # Cleanup v3 rows for these users
    async with Session.begin() as db:
        await db.execute(delete(PersonLink).where(PersonLink.id == link_id))
        await db.execute(delete(Household).where(Household.id == hh.json()["id"]))


async def test_v3_rails_upi_lite_circle_cash_cheque_wallet(funded):
    a, b, _ = funded
    # UPI Lite topup, pay, refund
    top = await a.post("/upi/lite/topup", json={"account_id": a.account, "amount": 50000})
    assert top.status_code == 201, top.text
    assert top.json()["lite_balance"] == 50000

    pay = await a.post(
        "/upi/lite/pay",
        json={"account_id": a.account, "vpa": "chai@okaxis", "amount": 2500},
    )
    assert pay.status_code == 201
    assert pay.json()["lite_balance"] == 47500

    ref = await a.post("/upi/lite/refund", json={"account_id": a.account})
    assert ref.status_code == 200
    assert ref.json()["refunded"] == 47500

    # UPI Circle delegation & pay
    circ = await a.post(
        "/upi/circle",
        json={
            "account_id": a.account,
            "secondary_username": b.username,
            "per_tx_limit": 10000,
            "total_limit": 20000,
        },
    )
    assert circ.status_code == 201, circ.text
    delegation_id = circ.json()["id"]
    cpay = await b.post(
        f"/upi/circle/{delegation_id}/pay",
        json={"vpa": "grocer@okicici", "amount": 5000},
    )
    assert cpay.status_code == 201, cpay.text
    assert cpay.json()["channel"] == "UPI_CIRCLE"

    # Cash deposit & branch withdrawal
    cdep = await a.post(
        "/cash/deposit",
        json={"account_id": a.account, "amount": 10000, "channel_app": "branch"},
    )
    assert cdep.status_code == 201
    cwdr = await a.post(
        "/cash/withdraw",
        json={"account_id": a.account, "amount": 5000, "channel_app": "branch"},
    )
    assert cwdr.status_code == 201

    # Cheque issue, deposit, and clock-driven clearing
    chq_no = "CHQ" + uuid4().hex[:6]
    ciss = await a.post(
        "/cheques/issue",
        json={"issuer_account_id": a.account, "cheque_no": chq_no, "amount": 15000},
    )
    assert ciss.status_code == 201
    cdep2 = await b.post(
        "/cheques/deposit",
        json={"payee_account_id": b.account, "cheque_no": chq_no},
    )
    assert cdep2.status_code == 200
    assert cdep2.json()["status"] == "deposited"

    # Advance simulated clock by 2 days to clear cheque
    adv = await a.post("/sim/clock/advance", json={"days": 2}, headers=SIM_HEADERS)
    assert adv.status_code == 200
    chqs = await a.get("/cheques")
    assert any(c["cheque_no"] == chq_no and c["status"] == "cleared" for c in chqs.json())
    await a.post("/sim/clock/reset", headers=SIM_HEADERS)

    # Wallet create, load, to-bank
    wal = await a.post("/wallets", json={"account_id": a.account, "provider": "KamaPay"})
    assert wal.status_code == 201
    wid = wal.json()["id"]
    wload = await a.post(f"/wallets/{wid}/load", json={"amount": 10000, "source_tag": "own_money"})
    assert wload.status_code == 200
    assert wload.json()["balance"] == 10000
    wback = await a.post(f"/wallets/{wid}/to-bank", json={"amount": 4000, "source_tag": "customer_money"})
    assert wback.status_code == 200
    assert wback.json()["balance"] == 6000

    # History filter by channel
    hist = await a.get("/transactions?channel=UPI_LITE")
    assert hist.status_code == 200
    assert len(hist.json()["items"]) >= 1

    async with Session.begin() as db:
        await db.execute(delete(CircleDelegation).where(CircleDelegation.id == delegation_id))
        await db.execute(delete(Instrument).where(Instrument.cheque_no == chq_no))
        await db.execute(delete(Wallet).where(Wallet.id == wid))
        await db.execute(delete(Job))


async def test_v3_loans_deposits_investments_and_shg(funded):
    a, _, _ = funded
    # Loan apply, schedule, EMI pay
    loan_r = await a.post(
        "/loans/apply",
        json={
            "disbursal_account_id": a.account,
            "loan_type": "personal",
            "principal": 100000,
            "tenure_months": 6,
            "rate_bps": 1200,
        },
    )
    assert loan_r.status_code == 201, loan_r.text
    loan_id = loan_r.json()["id"]
    sched = await a.get(f"/loans/{loan_id}/schedule")
    assert sched.status_code == 200
    assert len(sched.json()) == 6

    emi = await a.post(f"/loans/{loan_id}/emi")
    assert emi.status_code == 200
    assert emi.json()["status"] == "active"
    assert emi.json()["outstanding"] < 100000

    # FD open & break
    fd = await a.post(
        "/deposits/fd",
        json={"funding_account_id": a.account, "principal": 20000, "tenure_months": 12},
    )
    assert fd.status_code == 201
    fd_id = fd.json()["id"]
    brk = await a.post(f"/deposits/fd/{fd_id}/break")
    assert brk.status_code == 200
    assert brk.json()["status"] == "broken"

    # Investment buy & sell
    buy = await a.post(
        "/investments/buy",
        json={
            "account_id": a.account,
            "asset_type": "mutual_fund",
            "symbol": "NIFTY50",
            "units_x1000": 1000,
            "amount_paise": 15000,
        },
    )
    assert buy.status_code == 201
    sell = await a.post(
        "/investments/sell",
        json={
            "account_id": a.account,
            "asset_type": "mutual_fund",
            "symbol": "NIFTY50",
            "units_x1000": 500,
            "amount_paise": 8000,
        },
    )
    assert sell.status_code == 201

    # SHG group
    shg = await a.post(
        "/groups",
        json={
            "group_type": "shg",
            "name": "Mahila Bachat",
            "contribution_amount": 50000,
            "frequency": "monthly",
        },
    )
    assert shg.status_code == 201

    async with Session.begin() as db:
        await db.execute(delete(LoanSchedule).where(LoanSchedule.loan_id == loan_id))
        await db.execute(delete(Loan).where(Loan.id == loan_id))
        await db.execute(delete(FixedDeposit).where(FixedDeposit.id == fd_id))
        await db.execute(delete(Investment).where(Investment.account_id == a.account))
        await db.execute(delete(ShgGroup).where(ShgGroup.id == shg.json()["id"]))


async def test_v3_aa_consent_confirmations_and_schemes(funded):
    a, b, _ = funded
    now = datetime.now(UTC)
    c_resp = await a.post(
        "/aa/consents",
        json={
            "purpose": "Income Verification",
            "fi_types": ["DEPOSIT"],
            "fip_ids": ["KAMA"],
            "date_from": (now - timedelta(days=90)).isoformat(),
            "date_to": now.isoformat(),
        },
    )
    assert c_resp.status_code == 201, c_resp.text
    cid = c_resp.json()["id"]

    # Fetch before approval fails
    pre = await a.get(f"/aa/fi/fetch/{cid}")
    assert pre.status_code == 403

    app = await a.post(f"/aa/consents/{cid}/approve")
    assert app.status_code == 200
    assert app.json()["status"] == "active"

    clean = await a.get(f"/aa/fi/fetch/{cid}?mode=clean")
    assert clean.status_code == 200
    assert clean.json()["mode"] == "clean"
    assert clean.json()["accounts"] >= 1

    noisy = await a.get(f"/aa/fi/fetch/{cid}?mode=aa_realistic&seed=42")
    assert noisy.status_code == 200
    assert noisy.json()["mode"] == "aa_realistic"

    rev = await a.post(f"/aa/consents/{cid}/revoke")
    assert rev.status_code == 200
    assert rev.json()["status"] == "revoked"

    # Customer confirmation
    p_b = (await b.get("/persons/me")).json()
    conf = await a.post(
        "/confirmations",
        json={
            "payee_person_id": p_b["id"],
            "amount": 12000,
            "paid_date": date.today().isoformat(),
        },
    )
    assert conf.status_code == 201

    # Schemes registry (data-only)
    sch = await a.get("/schemes")
    assert sch.status_code == 200
    assert len(sch.json()) >= 1
    first_id = sch.json()[0]["scheme_id"]
    sch_one = await a.get(f"/schemes/{first_id}")
    assert sch_one.status_code == 200

    async with Session.begin() as db:
        await db.execute(delete(AaConsent).where(AaConsent.id == cid))
        await db.execute(delete(CustomerConfirmation).where(CustomerConfirmation.id == conf.json()["id"]))


async def test_v3_identity_gst_and_conflicts(clients):
    a, b, _ = clients
    # Invalid Aadhaar Verhoeff fails
    bad_aad = await a.post(
        "/identity/documents",
        json={
            "doc_type": "aadhaar_type_id",
            "number": "234567890120" if valid_aadhaar()[-1] != "0" else "234567890121",
            "name_on_document": "Test User",
        },
    )
    assert bad_aad.status_code == 422

    # Valid Aadhaar succeeds & masks number
    aad_num = valid_aadhaar("23456789012")
    good_aad = await a.post(
        "/identity/documents",
        json={
            "doc_type": "aadhaar_type_id",
            "number": aad_num,
            "name_on_document": "Ravi Kumar",
            "is_primary_proof": True,
        },
    )
    assert good_aad.status_code == 201, good_aad.text
    assert good_aad.json()["number_last4"] == aad_num[-4:]
    doc_id = good_aad.json()["id"]

    ver = await a.post(f"/identity/documents/{doc_id}/verify")
    assert ver.status_code == 200
    assert ver.json()["verification_status"] == "simulated_verified"

    # Invalid GSTIN check digit fails
    good_g = valid_gstin("27ABCDE1234F1Z")
    bad_g = good_g[:-1] + ("A" if good_g[-1] != "A" else "B")
    r_bad_g = await a.post(
        "/business/profiles",
        json={
            "legal_name": "Ravi Kirana",
            "constitution": "proprietorship",
            "gstin": bad_g,
        },
    )
    assert r_bad_g.status_code == 422

    # Valid GSTIN succeeds, and mismatched entity_pan triggers GSTIN_PAN_MISMATCH conflict
    r_g1 = await a.post(
        "/business/profiles",
        json={
            "legal_name": "Ravi Kirana",
            "constitution": "proprietorship",
            "gstin": good_g,
        },
    )
    assert r_g1.status_code == 201, r_g1.text
    r_g2 = await b.post(
        "/business/profiles",
        json={
            "legal_name": "Other Kirana",
            "constitution": "proprietorship",
            "entity_pan": "AABCP9999F",
            "gstin": good_g,
        },
    )
    assert r_g2.status_code == 201

    conflicts = await a.get("/sim/identity/conflicts", headers=SIM_HEADERS)
    assert conflicts.status_code == 200
    assert len(conflicts.json()) >= 1

    async with Session.begin() as db:
        await db.execute(delete(IdentityConflict))
        await db.execute(delete(BusinessProfile))
        await db.execute(delete(IdentityDocument))


async def test_v3_simulator_admin_gating_population_and_reconcile(clients):
    a, _, _ = clients
    # Missing admin header -> 403
    unauth = await a.get("/sim/reconcile")
    assert unauth.status_code == 403

    seed_r = await a.post("/sim/seed-institutions", headers=SIM_HEADERS)
    assert seed_r.status_code == 200

    async with Session.begin() as db:
        await db.execute(delete(NoiseLog))
        await db.execute(delete(TxnLabel))
        await db.execute(delete(PersonTruth))
        await db.execute(delete(BureauEnquiry))
        await db.execute(delete(BureauTradeline))
        await db.execute(delete(DatasetRun))
        await db.execute(delete(Entry).where(Entry.account_id.in_(select(Account.id).where(Account.owner.is_(None)))))
        await db.execute(delete(Account).where(Account.owner.is_(None)))
        await db.execute(delete(Person).where(Person.user_id.is_(None)))

    try:
        # Generate 2 personas in training run
        pop = await a.post(
            "/sim/population/generate",
            json={"persona_mix": {"daily_wage_worker": 1.0}, "count": 2, "seed": 101, "dataset_role": "train", "months": 1},
            headers=SIM_HEADERS,
        )
        assert pop.status_code == 201, pop.text

        # Holdout seed rule: reusing train seed 101 on holdout role rejected
        bad_hold = await a.post(
            "/sim/population/generate",
            json={"persona_mix": {"daily_wage_worker": 1.0}, "count": 1, "seed": 101, "dataset_role": "holdout", "months": 1},
            headers=SIM_HEADERS,
        )
        assert bad_hold.status_code == 422
        data = pop.json()
        assert data["population_size"] == 2
        assert data["reconciliation_passed"] is True
        assert data["data_only_lint_passed"] is True

        # Data-only lint endpoint
        lint = await a.get("/sim/data-only-lint", headers=SIM_HEADERS)
        assert lint.status_code == 200
        assert lint.json()["passed"] is True
    finally:
        # Clean up generated simulator rows
        async with Session.begin() as db:
            await db.execute(delete(NoiseLog))
            await db.execute(delete(TxnLabel))
            await db.execute(delete(PersonTruth))
            await db.execute(delete(BureauEnquiry))
            await db.execute(delete(BureauTradeline))
            await db.execute(delete(DatasetRun))
            await db.execute(delete(Entry).where(Entry.account_id.in_(select(Account.id).where(Account.owner.is_(None)))))
            await db.execute(delete(Account).where(Account.owner.is_(None)))
            await db.execute(delete(Person).where(Person.user_id.is_(None)))
