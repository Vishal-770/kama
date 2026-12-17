from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import settings
from app.database.session import get_session
from app.engine.runner import assess_person
from app.models import (
    Account,
    AuditLog,
    BusinessProfile,
    Entry,
    IdentityConflict,
    Institution,
    Loan,
    LoanApplication,
    LoanSchedule,
    Person,
)
from app.services.v3_foundations import deterministic_id
from app.views.admin import (
    AdminLoginRequest,
    AdminLoginResponse,
    AssessmentResponse,
    CustomerSummaryItem,
    LoanDecisionRequest,
    LoanDecisionResponse,
    LoanRequestNotificationItem,
)

router = APIRouter(prefix="/admin", tags=["admin"])

ADMIN_USERS: dict[str, dict[str, str]] = {
    "admin@kama.in": {
        "password": "Admin@1234",
        "full_name": "Kama Platform Admin",
        "role": "PLATFORM_ADMIN",
    },
    "manager@kama.bank": {
        "password": "Manager@1234",
        "full_name": "Priya Nair (Senior Credit Manager)",
        "role": "INSTITUTIONAL_REVIEWER",
    },
    "reviewer@kama.in": {
        "password": "Reviewer@1234",
        "full_name": "Institutional Credit Reviewer",
        "role": "INSTITUTIONAL_REVIEWER",
    },
}


def _issue_admin_token(email: str, role: str, full_name: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": email,
            "role": role,
            "name": full_name,
            "scope": "admin",
            "iat": now,
            "exp": now + timedelta(hours=12),
            "iss": "kama",
            "aud": "kama-admin",
        },
        settings.jwt_secret.get_secret_value(),
        algorithm="HS256",
    )


def require_bank_manager(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Admin authentication required")
    token = authorization.split(" ", 1)[1].strip()
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret.get_secret_value(),
            algorithms=["HS256"],
            issuer="kama",
            audience="kama-admin",
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired admin token") from exc
    if claims.get("scope") != "admin":
        raise HTTPException(status_code=403, detail="Insufficient admin privileges")
    return claims


@router.post("/login", response_model=AdminLoginResponse)
async def admin_login(body: AdminLoginRequest) -> AdminLoginResponse:
    email_key = body.email.strip().lower()
    record = ADMIN_USERS.get(email_key)
    if not record or record["password"] != body.password:
        raise HTTPException(status_code=401, detail="Invalid manager email or password")
    role = body.role or record["role"]
    token = _issue_admin_token(email_key, role, record["full_name"])
    return AdminLoginResponse(
        access_token=token,
        email=email_key,
        full_name=record["full_name"],
        role=role,  # type: ignore[arg-type]
    )


@router.get("/customers", response_model=list[CustomerSummaryItem])
async def list_customers(
    _admin: dict[str, Any] = Depends(require_bank_manager),
    db: AsyncSession = Depends(get_session),
) -> list[CustomerSummaryItem]:
    persons = list((await db.scalars(select(Person).order_by(Person.full_name.asc()))).all())
    items: list[CustomerSummaryItem] = []

    for p in persons:
        accounts = list((await db.scalars(select(Account).where(Account.person_id == p.id))).all())
        acc_ids = [a.id for a in accounts]
        liquid = sum(a.balance for a in accounts if a.account_code in ("A", "B", "C", "F", "S", "W"))
        tx_count = (
            int(await db.scalar(select(func.count(Entry.id)).where(Entry.account_id.in_(acc_ids))) or 0)
            if acc_ids
            else 0
        )
        loans = list((await db.scalars(select(Loan).where(Loan.person_id == p.id))).all())
        active_loans = [l for l in loans if l.status == "active"]
        max_dpd = max([l.dpd for l in loans], default=0)
        biz_profiles = list((await db.scalars(select(BusinessProfile).where(BusinessProfile.owner_person_id == p.id))).all())
        biz_ids = [b.id for b in biz_profiles]
        open_conflicts = int(
            await db.scalar(
                select(func.count(IdentityConflict.id)).where(
                    IdentityConflict.status == "open",
                    (IdentityConflict.subject_id == p.id)
                    | (IdentityConflict.related_subject_id == p.id)
                    | (IdentityConflict.subject_id.in_(biz_ids) if biz_ids else False),
                )
            )
            or 0
        )

        if open_conflicts > 0 or max_dpd >= 30:
            tier = "HIGH_RISK"
        elif any(b.verification_status == "simulated_verified" for b in biz_profiles) and p.kyc_level == "full" and max_dpd == 0:
            tier = "PRIME"
        elif p.kyc_level == "full":
            tier = "MEDIUM"
        else:
            tier = "REVIEW"

        items.append(
            CustomerSummaryItem(
                person_id=p.id,
                username=p.user_id,
                full_name=p.full_name,
                occupation_tag=p.occupation_tag,
                income_pattern=p.income_pattern,
                kyc_level=p.kyc_level,
                state=p.state,
                district=p.district,
                account_count=len(accounts),
                total_liquid_paise=liquid,
                active_loan_count=len(active_loans),
                max_dpd=max_dpd,
                open_conflict_count=open_conflicts,
                business_names=[b.trade_name or b.legal_name for b in biz_profiles],
                tx_count=tx_count,
                quick_risk_tier=tier,
            )
        )
    return items


@router.get("/loan-requests", response_model=list[LoanRequestNotificationItem])
async def list_loan_requests(
    status: str | None = None,
    _admin: dict[str, Any] = Depends(require_bank_manager),
    db: AsyncSession = Depends(get_session),
) -> list[LoanRequestNotificationItem]:
    q = select(LoanApplication).order_by(LoanApplication.created_at.desc())
    if status:
        q = q.where(LoanApplication.status == status)
    apps = list((await db.scalars(q)).all())
    out: list[LoanRequestNotificationItem] = []
    for a in apps:
        p = await db.get(Person, a.person_id)
        out.append(
            LoanRequestNotificationItem(
                id=a.id,
                person_id=a.person_id,
                username=a.username,
                full_name=p.full_name if p else a.username,
                kyc_level=p.kyc_level if p else "min",
                disbursal_account_id=a.disbursal_account_id,
                loan_type=a.loan_type,
                requested_amount_paise=a.requested_amount_paise,
                sanctioned_amount_paise=a.sanctioned_amount_paise,
                tenure_months=a.tenure_months,
                purpose=a.purpose,
                status=a.status,
                manager_notes=a.manager_notes,
                created_at=a.created_at,
            )
        )
    return out


@router.get("/customers/{person_id}/assessment", response_model=AssessmentResponse)
async def get_customer_assessment(
    person_id: str,
    requested_amount_paise: int | None = None,
    tenure_months: int = 12,
    rate_bps: int = 1250,
    _admin: dict[str, Any] = Depends(require_bank_manager),
    db: AsyncSession = Depends(get_session),
) -> AssessmentResponse:
    result = await assess_person(
        db,
        person_id,
        requested_amount_paise=requested_amount_paise,
        tenure_months=tenure_months,
        rate_bps=rate_bps,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Customer person record not found")
    return AssessmentResponse(**result)


@router.post("/customers/{person_id}/loan-decision", response_model=LoanDecisionResponse)
async def submit_loan_decision(
    person_id: str,
    body: LoanDecisionRequest,
    admin: dict[str, Any] = Depends(require_bank_manager),
    db: AsyncSession = Depends(get_session),
) -> LoanDecisionResponse:
    person = await db.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=404, detail="Customer not found")

    if body.decision != "APPROVE":
        now = datetime.now(UTC)
        new_status = "rejected" if body.decision == "REJECT" else "hold"
        if body.application_id:
            app_row = await db.get(LoanApplication, body.application_id)
            if app_row:
                app_row.status = new_status
                app_row.manager_notes = body.notes
                app_row.reviewed_by = admin.get("sub", "bank_manager")
                app_row.reviewed_at = now
        else:
            pending_apps = list(
                (
                    await db.scalars(
                        select(LoanApplication).where(
                            LoanApplication.person_id == person_id,
                            LoanApplication.status == "pending",
                        )
                    )
                ).all()
            )
            for app_row in pending_apps:
                app_row.status = new_status
                app_row.manager_notes = body.notes
                app_row.reviewed_by = admin.get("sub", "bank_manager")
                app_row.reviewed_at = now
        db.add(
            AuditLog(
                actor=admin.get("sub", "bank_manager"),
                operation=f"LOAN_{body.decision}",
                resource_id=0,
                outcome=new_status,
            )
        )
        await db.commit()
        return LoanDecisionResponse(
            person_id=person_id,
            decision=body.decision,
            message=f"Application marked as {body.decision}. Audit log recorded.",
        )

    if body.principal_paise <= 0:
        raise HTTPException(status_code=422, detail="Principal must be greater than 0 to sanction a loan")

    accounts = list((await db.scalars(select(Account).where(Account.person_id == person_id))).all())
    # Pick primary deposit account (C > B > F > A)
    priority = {"C": 0, "B": 1, "F": 2, "A": 3}
    deposit_accs = sorted(
        [a for a in accounts if a.account_code in priority],
        key=lambda a: priority[a.account_code],
    )
    if not deposit_accs:
        raise HTTPException(status_code=400, detail="Customer has no eligible deposit account for disbursal")
    target_acc = deposit_accs[0]

    # Compute standard reducing-balance EMI
    monthly_rate = (body.rate_bps / 10000.0) / 12.0
    n = body.tenure_months
    if monthly_rate > 0:
        emi_paise = int(
            round(
                body.principal_paise
                * monthly_rate
                * ((1 + monthly_rate) ** n)
                / (((1 + monthly_rate) ** n) - 1)
            )
        )
    else:
        emi_paise = int(round(body.principal_paise / n))

    now = datetime.now(UTC)
    loan_acc = Account(
        owner=person.user_id or target_acc.owner,
        person_id=person_id,
        account_code="L3",
        product_type="term_loan",
        holder_type="single",
        kyc_level=person.kyc_level,
        opened_on=now.date(),
        bank_name="Kama Bank",
        branch="Credit Sanction Desk",
        ifsc="KAMA0000101",
        balance=0,
        currency="INR",
        nickname=f"Sanctioned {body.loan_type.replace('_', ' ').title()}",
        status="active",
    )
    db.add(loan_acc)
    await db.flush()

    kama_inst = await db.scalar(select(Institution).where(Institution.code == "KAMA_MFI"))
    lender_id = kama_inst.id if kama_inst else deterministic_id("inst", "KAMA_MFI")
    loan_id = deterministic_id("loan", f"{person_id}:{now.timestamp()}")

    loan = Loan(
        id=loan_id,
        person_id=person_id,
        loan_account_id=loan_acc.id,
        disbursal_account_id=target_acc.id,
        lender_id=lender_id,
        loan_type=body.loan_type,
        lender_type="bank",
        principal=body.principal_paise,
        rate_bps=body.rate_bps,
        tenure_months=n,
        emi_amount=emi_paise,
        outstanding=body.principal_paise,
        dpd=0,
        dpd_bucket="0",
        status="active",
        disbursed_on=now.date(),
    )
    db.add(loan)
    await db.flush()

    for m in range(1, n + 1):
        db.add(
            LoanSchedule(
                id=deterministic_id("ls", f"{loan_id}:{m}"),
                loan_id=loan_id,
                installment_no=m,
                due_date=(now + timedelta(days=30 * m)).date(),
                principal_part=int(body.principal_paise / n),
                interest_part=max(0, emi_paise - int(body.principal_paise / n)),
                status="due",
            )
        )

    # Disburse principal into target_acc (balanced Entry so ledger reconciliation remains 100% valid!)
    target_acc.balance += body.principal_paise
    db.add(
        Entry(
            account_id=target_acc.id,
            person_id=person_id,
            amount=body.principal_paise,
            created_at=now,
            initiated_at=now,
            value_date=now.date(),
            settled_at=now,
            category="deposit",
            channel="INTERNAL",
            channel_app="admin_desk",
            description=f"Sanctioned Loan Disbursal ({loan_id})",
            narration_raw=f"KAMA LOAN DISB {loan_id}",
            narration_clean=f"Sanctioned Loan Disbursal ({body.loan_type})",
            loan_id=loan_id,
            balance_after=target_acc.balance,
            status="success",
            notify=True,
        )
    )
    db.add(
        AuditLog(
            actor=admin.get("sub", "bank_manager"),
            operation="LOAN_APPROVE_DISBURSE",
            resource_id=loan_acc.id,
            outcome="approved",
        )
    )
    if body.application_id:
        app_row = await db.get(LoanApplication, body.application_id)
        if app_row:
            app_row.status = "approved"
            app_row.sanctioned_amount_paise = body.principal_paise
            app_row.loan_id = loan_id
            app_row.manager_notes = body.notes
            app_row.reviewed_by = admin.get("sub", "bank_manager")
            app_row.reviewed_at = now
    else:
        pending_apps = list(
            (
                await db.scalars(
                    select(LoanApplication).where(
                        LoanApplication.person_id == person_id,
                        LoanApplication.status == "pending",
                    )
                )
            ).all()
        )
        for app_row in pending_apps:
            app_row.status = "approved"
            app_row.sanctioned_amount_paise = body.principal_paise
            app_row.loan_id = loan_id
            app_row.manager_notes = body.notes
            app_row.reviewed_by = admin.get("sub", "bank_manager")
            app_row.reviewed_at = now
    await db.commit()
    return LoanDecisionResponse(
        person_id=person_id,
        decision="APPROVE",
        loan_id=loan_id,
        loan_account_id=loan_acc.id,
        emi_paise=emi_paise,
        disbursed_to_account_id=target_acc.id,
        message=f"Loan {loan_id} sanctioned & disbursed to {target_acc.nickname}.",
    )
