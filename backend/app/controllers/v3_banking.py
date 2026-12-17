from fastapi import APIRouter, Query
from sqlalchemy import select

from app.controllers.banking import ID
from app.core.config_loader import get_config
from app.dependencies.auth import DB, Current
from app.models import (
    AaConsent,
    BusinessProfile,
    CustomerConfirmation,
    FixedDeposit,
    Household,
    IdentityDocument,
    Instrument,
    Investment,
    Loan,
    LoanApplication,
    LoanSchedule,
    PersonLink,
    SelfDeclaredCash,
    ShgGroup,
    Wallet,
)
from app.services import v3_aa_evidence as aa_svc
from app.services import v3_foundations as found_svc
from app.services import v3_identity as id_svc
from app.services import v3_income_loans as inc_svc
from app.services import v3_rails as rail_svc
from app.services.banking import Rejected, owned
from app.services.clock import clock
from app.views.v3 import (
    AaConsentCreate,
    BusinessProfileCreate,
    CashOpCreate,
    ChequeDeposit,
    ChequeIssue,
    CircleCreate,
    CirclePay,
    ConfirmationCreate,
    DepositOpen,
    HouseholdCreate,
    IdentityDocCreate,
    InvestmentTrade,
    LoanApply,
    PersonInfo,
    PersonLinkCreate,
    PersonUpdate,
    SelfDeclaredCashCreate,
    ShgGroupCreate,
    UpiLiteAccount,
    UpiLiteAmount,
    UpiLitePay,
    WalletCreate,
    WalletMove,
)

router = APIRouter(tags=["sandbox-v3"])


# --- Person, Household, Links ---
@router.get("/persons/me", response_model=PersonInfo)
async def get_my_person(current: Current, db: DB):
    person = await found_svc.get_or_create_person(db, current.username)
    await db.commit()
    return person


@router.patch("/persons/me", response_model=PersonInfo)
async def update_my_person(body: PersonUpdate, current: Current, db: DB):
    person = await found_svc.get_or_create_person(db, current.username)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(person, k, v)
    await db.commit()
    await db.refresh(person)
    return person


@router.post("/households", status_code=201)
async def create_household(body: HouseholdCreate, current: Current, db: DB):
    person = await found_svc.get_or_create_person(db, current.username)
    hid = found_svc.deterministic_id("hh", f"{person.id}:{clock.now().isoformat()}")
    hh = Household(id=hid, name=body.name or f"{person.full_name} Household", head_person_id=person.id)
    db.add(hh)
    person.household_id = hid
    await db.commit()
    return {"id": hh.id, "name": hh.name, "head_person_id": hh.head_person_id}


@router.post("/persons/links", status_code=201)
async def create_person_link(body: PersonLinkCreate, current: Current, db: DB):
    person = await found_svc.get_or_create_person(db, current.username)
    lid = found_svc.deterministic_id("lnk", f"{person.id}:{body.target_person_id}:{body.relation}")
    link = PersonLink(
        id=lid,
        person_a_id=person.id,
        person_b_id=body.target_person_id,
        relation=body.relation,
        scope=body.scope,
        status="pending",
    )
    db.add(link)
    await db.commit()
    return {"id": link.id, "status": link.status, "relation": link.relation}


@router.post("/persons/links/{link_id}/approve")
async def approve_person_link(link_id: str, current: Current, db: DB):
    person = await found_svc.get_or_create_person(db, current.username)
    link = await db.get(PersonLink, link_id)
    if not link or link.person_b_id != person.id:
        raise Rejected(404, "Person link not found")
    link.status = "active"
    link.responded_at = clock.now()
    await db.commit()
    return {"id": link.id, "status": link.status}


# --- Account freeze / unfreeze / summary ---
@router.post("/accounts/{id}/freeze")
async def freeze_account(id: ID, current: Current, db: DB):
    acc = await found_svc.freeze_account(db, current.username, id, freeze=True)
    return {"id": acc.id, "status": acc.status}


@router.post("/accounts/{id}/unfreeze")
async def unfreeze_account(id: ID, current: Current, db: DB):
    acc = await found_svc.freeze_account(db, current.username, id, freeze=False)
    return {"id": acc.id, "status": acc.status}


@router.get("/accounts/{id}/summary")
async def account_summary(id: ID, current: Current, db: DB):
    from sqlalchemy import func
    from app.models import Entry

    acc = await owned(db, current.username, id)
    types_cfg = get_config("account_types")["types"]
    type_meta = types_cfg.get(acc.account_code, {})

    agg = (
        await db.execute(
            select(
                func.coalesce(
                    func.sum(Entry.amount).filter(Entry.amount > 0), 0
                ),
                func.coalesce(
                    func.sum(-Entry.amount).filter(Entry.amount < 0), 0
                ),
                func.count(Entry.id),
            ).where(Entry.account_id == acc.id)
        )
    ).one()

    kyc_docs = []
    if acc.person_id:
        docs = list(
            await db.scalars(
                select(IdentityDocument).where(
                    IdentityDocument.person_id == acc.person_id
                )
            )
        )
        kyc_docs = [
            {
                "id": d.id,
                "doc_type": d.doc_type,
                "number_last4": d.number_last4,
                "verification_status": d.verification_status,
                "is_primary_proof": d.is_primary_proof,
            }
            for d in docs
        ]

    biz_profile = None
    if acc.business_id:
        biz = await db.get(BusinessProfile, acc.business_id)
        if biz:
            biz_profile = {
                "id": biz.id,
                "legal_name": biz.legal_name,
                "trade_name": biz.trade_name,
                "constitution": biz.constitution,
                "gstin": biz.gstin,
                "cin": biz.cin,
                "udyam_number": biz.udyam_number,
                "entity_pan_masked": biz.entity_pan_masked,
                "primary_mcc": biz.primary_mcc,
                "declared_monthly_sales_paise": biz.declared_monthly_sales_paise,
            }

    return {
        "id": acc.id,
        "account_code": acc.account_code,
        "product_type": acc.product_type,
        "holder_type": acc.holder_type,
        "kyc_level": acc.kyc_level,
        "status": acc.status,
        "balance": acc.balance,
        "overdraft_limit": acc.overdraft_limit,
        "ifsc": acc.ifsc,
        "bank_name": acc.bank_name,
        "total_credits": int(agg[0] or 0),
        "total_debits": int(agg[1] or 0),
        "transaction_count": int(agg[2] or 0),
        "common": {
            "account_number": str(acc.account_number),
            "bank_name": acc.bank_name,
            "branch": acc.branch,
            "ifsc": acc.ifsc,
            "holder_type": acc.holder_type,
            "kyc_level": acc.kyc_level,
            "status": acc.status,
            "opened_on": acc.opened_on.isoformat() if acc.opened_on else None,
            "min_balance_rule": acc.min_balance_rule,
            "overdraft_limit": acc.overdraft_limit,
            "kyc_documents": kyc_docs,
        },
        "type_specific": {
            "account_code": acc.account_code,
            "product_type": acc.product_type,
            "type_name": type_meta.get("name"),
            "rules": {
                "balance_cap_paise": type_meta.get("balance_cap_paise"),
                "monthly_debit_limit": type_meta.get("monthly_debit_limit"),
                "cash_deposit_cap_paise": type_meta.get("cash_deposit_cap_paise"),
                "freeze_mode": type_meta.get("freeze_mode"),
                "interest_rate_bps": type_meta.get("interest_rate_bps"),
            },
            "business_profile": biz_profile,
        },
    }


# --- UPI Lite & Circle ---
@router.post("/upi/lite/topup", status_code=201)
async def lite_topup(body: UpiLiteAmount, current: Current, db: DB):
    return await rail_svc.upi_lite_topup(db, current.username, body.account_id, body.amount)


@router.post("/upi/lite/pay", status_code=201)
async def lite_pay(body: UpiLitePay, current: Current, db: DB):
    return await rail_svc.upi_lite_pay(db, current.username, body.account_id, body.vpa, body.amount)


@router.post("/upi/lite/refund")
async def lite_refund(body: UpiLiteAccount, current: Current, db: DB):
    return await rail_svc.upi_lite_refund(db, current.username, body.account_id)


@router.post("/upi/circle", status_code=201)
async def create_circle(body: CircleCreate, current: Current, db: DB):
    d = await rail_svc.create_circle_delegation(
        db, current.username, body.account_id, body.secondary_username, body.per_tx_limit, body.total_limit, body.expires_hours
    )
    return {"id": d.id, "status": d.status, "per_tx_limit": d.per_tx_limit, "total_limit": d.total_limit}


@router.post("/upi/circle/{delegation_id}/pay", status_code=201)
async def pay_circle(delegation_id: str, body: CirclePay, current: Current, db: DB):
    e = await rail_svc.pay_with_circle(db, current.username, delegation_id, body.vpa, body.amount)
    return {"entry_id": e.id, "amount": e.amount, "channel": e.channel}


# --- Cash, Cheques, Wallets ---
@router.post("/cash/deposit", status_code=201)
async def cash_dep(body: CashOpCreate, current: Current, db: DB):
    e = await rail_svc.cash_operation(
        db, current.username, account_id=body.account_id, amount=body.amount, direction="deposit", channel_app=body.channel_app, point_code=body.point_code
    )
    return {"entry_id": e.id, "channel": e.channel, "balance_after": e.balance_after}


@router.post("/cash/withdraw", status_code=201)
async def cash_wd(body: CashOpCreate, current: Current, db: DB):
    e = await rail_svc.cash_operation(
        db, current.username, account_id=body.account_id, amount=body.amount, direction="withdraw", channel_app=body.channel_app, point_code=body.point_code
    )
    return {"entry_id": e.id, "channel": e.channel, "balance_after": e.balance_after}


@router.post("/cheques/issue", status_code=201)
async def chq_issue(body: ChequeIssue, current: Current, db: DB):
    inst = await rail_svc.issue_cheque(db, current.username, body.issuer_account_id, body.cheque_no, body.amount)
    return {"id": inst.id, "cheque_no": inst.cheque_no, "status": inst.status}


@router.post("/cheques/deposit")
async def chq_deposit(body: ChequeDeposit, current: Current, db: DB):
    inst = await rail_svc.deposit_cheque(db, current.username, body.payee_account_id, body.cheque_no)
    return {"id": inst.id, "cheque_no": inst.cheque_no, "status": inst.status}


@router.get("/cheques")
async def chq_list(current: Current, db: DB):
    rows = list(await db.scalars(select(Instrument).order_by(Instrument.issued_at.desc()).limit(50)))
    return [{"id": r.id, "cheque_no": r.cheque_no, "amount": r.amount, "status": r.status, "bounce_reason": r.bounce_reason} for r in rows]


@router.post("/wallets", status_code=201)
async def create_wallet(body: WalletCreate, current: Current, db: DB):
    w = await rail_svc.create_wallet(db, current.username, body.account_id, body.provider)
    return {"id": w.id, "provider": w.provider, "balance": w.balance, "kyc_tier": w.kyc_tier}


@router.get("/wallets")
async def list_wallets(current: Current, db: DB):
    p = await found_svc.get_or_create_person(db, current.username)
    rows = list(await db.scalars(select(Wallet).where(Wallet.person_id == p.id)))
    return [{"id": w.id, "provider": w.provider, "balance": w.balance, "kyc_tier": w.kyc_tier} for w in rows]


@router.post("/wallets/{wallet_id}/load")
async def load_wallet(wallet_id: str, body: WalletMove, current: Current, db: DB):
    w = await rail_svc.load_wallet(db, current.username, wallet_id, body.amount)
    return {"id": w.id, "balance": w.balance}


@router.post("/wallets/{wallet_id}/to-bank")
async def wallet_to_bank(wallet_id: str, body: WalletMove, current: Current, db: DB):
    w = await rail_svc.wallet_to_bank(db, current.username, wallet_id, body.amount, body.source_tag)
    return {"id": w.id, "balance": w.balance}


# --- Loans, Deposits, Investments, Groups ---
@router.post("/loans/apply", status_code=201)
async def apply_loan(body: LoanApply, current: Current, db: DB):
    loan = await inc_svc.apply_loan(
        db,
        current.username,
        disbursal_account_id=body.disbursal_account_id,
        lender_code=body.lender_code,
        loan_type=body.loan_type,
        principal=body.principal,
        tenure_months=body.tenure_months,
        rate_bps=body.rate_bps,
    )
    return {"id": loan.id, "loan_account_id": loan.loan_account_id, "emi_amount": loan.emi_amount, "outstanding": loan.outstanding, "status": loan.status}


@router.post("/loans/requests", status_code=201)
async def create_loan_request(body: LoanApply, current: Current, db: DB):
    """Submit a loan request from mobile app for Bank Manager review & 12-algo underwriting."""
    p = await found_svc.get_or_create_person(db, current.username)
    await owned(db, current.username, body.disbursal_account_id)
    now = clock.now()
    app_id = found_svc.deterministic_id("lreq", f"{p.id}:{now.timestamp()}:{body.principal}")
    req = LoanApplication(
        id=app_id,
        person_id=p.id,
        username=current.username,
        disbursal_account_id=body.disbursal_account_id,
        loan_type=body.loan_type,
        requested_amount_paise=body.principal,
        tenure_months=body.tenure_months,
        purpose=f"{body.loan_type.replace('_', ' ').title()} request",
        status="pending",
    )
    db.add(req)
    await db.commit()
    return {
        "id": req.id,
        "status": req.status,
        "loan_type": req.loan_type,
        "requested_amount_paise": req.requested_amount_paise,
        "tenure_months": req.tenure_months,
        "created_at": req.created_at,
    }


@router.get("/loans/requests")
async def list_my_loan_requests(current: Current, db: DB):
    p = await found_svc.get_or_create_person(db, current.username)
    rows = list(
        await db.scalars(
            select(LoanApplication)
            .where(LoanApplication.person_id == p.id)
            .order_by(LoanApplication.created_at.desc())
        )
    )
    return [
        {
            "id": r.id,
            "loan_type": r.loan_type,
            "requested_amount_paise": r.requested_amount_paise,
            "sanctioned_amount_paise": r.sanctioned_amount_paise,
            "tenure_months": r.tenure_months,
            "status": r.status,
            "loan_id": r.loan_id,
            "manager_notes": r.manager_notes,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/loans")
async def list_loans(current: Current, db: DB):
    p = await found_svc.get_or_create_person(db, current.username)
    rows = list(await db.scalars(select(Loan).where(Loan.person_id == p.id)))
    return [{"id": r.id, "loan_type": r.loan_type, "principal": r.principal, "emi_amount": r.emi_amount, "outstanding": r.outstanding, "dpd_bucket": r.dpd_bucket, "status": r.status} for r in rows]


@router.get("/loans/{loan_id}/schedule")
async def loan_schedule(loan_id: str, current: Current, db: DB):
    rows = list(await db.scalars(select(LoanSchedule).where(LoanSchedule.loan_id == loan_id).order_by(LoanSchedule.installment_no.asc())))
    return [{"installment_no": r.installment_no, "due_date": r.due_date, "principal_part": r.principal_part, "interest_part": r.interest_part, "status": r.status} for r in rows]


@router.post("/loans/{loan_id}/emi")
async def pay_emi(loan_id: str, current: Current, db: DB):
    loan = await inc_svc.pay_loan_emi(db, current.username, loan_id)
    return {"id": loan.id, "outstanding": loan.outstanding, "status": loan.status}


@router.post("/deposits/fd", status_code=201)
async def open_fd(body: DepositOpen, current: Current, db: DB):
    fd = await inc_svc.open_fd_rd(db, current.username, funding_account_id=body.funding_account_id, deposit_type="fd", principal=body.principal, tenure_months=body.tenure_months)
    return {"id": fd.id, "deposit_account_id": fd.deposit_account_id, "principal": fd.principal, "maturity_date": fd.maturity_date, "status": fd.status}


@router.post("/deposits/rd", status_code=201)
async def open_rd(body: DepositOpen, current: Current, db: DB):
    fd = await inc_svc.open_fd_rd(db, current.username, funding_account_id=body.funding_account_id, deposit_type="rd", principal=body.principal, tenure_months=body.tenure_months)
    return {"id": fd.id, "deposit_account_id": fd.deposit_account_id, "principal": fd.principal, "maturity_date": fd.maturity_date, "status": fd.status}


@router.post("/deposits/fd/{fd_id}/break")
async def break_fd(fd_id: str, current: Current, db: DB):
    fd = await inc_svc.break_fd(db, current.username, fd_id)
    return {"id": fd.id, "status": fd.status, "premature_break": fd.premature_break}


@router.get("/deposits/list")
async def list_fds(current: Current, db: DB):
    rows = list(await db.scalars(select(FixedDeposit).order_by(FixedDeposit.created_at.desc()).limit(50)))
    return [{"id": r.id, "deposit_type": r.deposit_type, "principal": r.principal, "maturity_date": r.maturity_date, "status": r.status} for r in rows]


@router.post("/investments/buy", status_code=201)
async def inv_buy(body: InvestmentTrade, current: Current, db: DB):
    inv = await inc_svc.trade_investment(db, current.username, account_id=body.account_id, asset_type=body.asset_type, symbol=body.symbol, units_x1000=body.units_x1000, amount_paise=body.amount_paise, side="buy")
    return {"id": inv.id, "symbol": inv.symbol, "invested_paise": inv.invested_paise}


@router.post("/investments/sell", status_code=201)
async def inv_sell(body: InvestmentTrade, current: Current, db: DB):
    inv = await inc_svc.trade_investment(db, current.username, account_id=body.account_id, asset_type=body.asset_type, symbol=body.symbol, units_x1000=body.units_x1000, amount_paise=body.amount_paise, side="sell")
    return {"id": inv.id, "symbol": inv.symbol, "invested_paise": inv.invested_paise}


@router.get("/investments")
async def inv_list(current: Current, db: DB):
    rows = list(await db.scalars(select(Investment).order_by(Investment.created_at.desc()).limit(50)))
    return [{"id": r.id, "asset_type": r.asset_type, "symbol": r.symbol, "units_x1000": r.units_x1000, "invested_paise": r.invested_paise} for r in rows]


@router.post("/groups", status_code=201)
async def create_group(body: ShgGroupCreate, current: Current, db: DB):
    grp = await inc_svc.create_shg_group(db, current.username, group_type=body.group_type, name=body.name, contribution_amount=body.contribution_amount, frequency=body.frequency)
    return {"id": grp.id, "group_type": grp.group_type, "name": grp.name, "group_account_id": grp.group_account_id}


@router.get("/groups")
async def list_groups(current: Current, db: DB):
    rows = list(await db.scalars(select(ShgGroup).order_by(ShgGroup.created_at.desc())))
    return [{"id": r.id, "group_type": r.group_type, "name": r.name, "contribution_amount": r.contribution_amount, "status": r.status} for r in rows]


# --- Account Aggregator, Confirmations, Schemes (data-only) ---
@router.post("/aa/consents", status_code=201)
async def aa_create(body: AaConsentCreate, current: Current, db: DB):
    c = await aa_svc.create_aa_consent(db, current.username, purpose=body.purpose, fi_types=body.fi_types, fip_ids=body.fip_ids, date_from=body.date_from, date_to=body.date_to, expires_hours=body.expires_hours)
    return {"id": c.id, "status": c.status, "expires_at": c.expires_at}


@router.get("/aa/consents")
async def aa_list(current: Current, db: DB):
    p = await found_svc.get_or_create_person(db, current.username)
    rows = list(await db.scalars(select(AaConsent).where(AaConsent.person_id == p.id).order_by(AaConsent.created_at.desc())))
    return [{"id": r.id, "purpose": r.purpose, "status": r.status, "expires_at": r.expires_at} for r in rows]


@router.post("/aa/consents/{consent_id}/approve")
async def aa_approve(consent_id: str, current: Current, db: DB):
    c = await aa_svc.approve_aa_consent(db, current.username, consent_id, approve=True)
    return {"id": c.id, "status": c.status}


@router.post("/aa/consents/{consent_id}/revoke")
async def aa_revoke(consent_id: str, current: Current, db: DB):
    c = await aa_svc.approve_aa_consent(db, current.username, consent_id, approve=False)
    return {"id": c.id, "status": c.status}


@router.get("/aa/fi/fetch/{consent_id}")
async def aa_fetch(consent_id: str, current: Current, db: DB, mode: str = Query(default="aa_realistic")):
    return await aa_svc.fetch_aa_data(db, current.username, consent_id, mode=mode)


@router.post("/confirmations", status_code=201)
async def create_confirmation(body: ConfirmationCreate, current: Current, db: DB):
    c = await aa_svc.create_confirmation(db, current.username, payee_person_id=body.payee_person_id, amount=body.amount, paid_date=body.paid_date)
    return {"id": c.id, "matched_txn_id": c.matched_txn_id, "verifiability": c.verifiability}


@router.get("/schemes")
async def list_schemes():
    return get_config("schemes")["schemes"]


@router.get("/schemes/{scheme_id}")
async def get_scheme(scheme_id: str):
    for s in get_config("schemes")["schemes"]:
        if s["scheme_id"] == scheme_id:
            return s
    raise Rejected(404, "Scheme not found")


# --- Identity & Business ---
@router.get("/identity/documents")
async def list_identity_docs(current: Current, db: DB):
    p = await found_svc.get_or_create_person(db, current.username)
    rows = list(await db.scalars(select(IdentityDocument).where(IdentityDocument.person_id == p.id)))
    return [
        {
            "id": r.id,
            "doc_type": r.doc_type,
            "number_last4": r.number_last4,
            "name_on_document": r.name_on_document,
            "verification_status": r.verification_status,
            "is_primary_proof": r.is_primary_proof,
            "is_synthetic": r.is_synthetic,
        }
        for r in rows
    ]


@router.post("/identity/documents", status_code=201)
async def add_identity_doc(body: IdentityDocCreate, current: Current, db: DB):
    doc = await id_svc.add_identity_document(
        db,
        current.username,
        doc_type=body.doc_type,
        number=body.number,
        name_on_document=body.name_on_document,
        dob_on_document=body.dob_on_document,
        issuer_state=body.issuer_state,
        is_primary_proof=body.is_primary_proof,
    )
    return {"id": doc.id, "doc_type": doc.doc_type, "number_last4": doc.number_last4, "verification_status": doc.verification_status, "is_synthetic": doc.is_synthetic}


@router.post("/identity/documents/{doc_id}/verify")
async def verify_identity_doc(doc_id: str, current: Current, db: DB):
    doc = await id_svc.verify_identity_document(db, current.username, doc_id)
    return {"id": doc.id, "verification_status": doc.verification_status}


@router.post("/business/profiles", status_code=201)
async def create_business(body: BusinessProfileCreate, current: Current, db: DB):
    biz = await id_svc.create_business_profile(
        db,
        current.username,
        legal_name=body.legal_name,
        trade_name=body.trade_name,
        constitution=body.constitution,
        entity_pan=body.entity_pan,
        gstin=body.gstin,
        udyam_number=body.udyam_number,
        cin=body.cin,
        state=body.state,
        primary_mcc=body.primary_mcc,
        declared_monthly_sales_paise=body.declared_monthly_sales_paise,
    )
    return {
        "id": biz.id,
        "legal_name": biz.legal_name,
        "constitution": biz.constitution,
        "gstin_last4": biz.gstin[-4:] if biz.gstin else None,
        "entity_pan_masked": biz.entity_pan_masked,
        "verification_status": biz.verification_status,
        "is_synthetic": biz.is_synthetic,
    }


@router.get("/business/profiles")
async def list_businesses(current: Current, db: DB):
    p = await found_svc.get_or_create_person(db, current.username)
    rows = list(await db.scalars(select(BusinessProfile).where(BusinessProfile.owner_person_id == p.id)))
    return [
        {
            "id": b.id,
            "legal_name": b.legal_name,
            "trade_name": b.trade_name,
            "constitution": b.constitution,
            "gstin_last4": b.gstin[-4:] if b.gstin else None,
            "entity_pan_masked": b.entity_pan_masked,
            "verification_status": b.verification_status,
        }
        for b in rows
    ]
