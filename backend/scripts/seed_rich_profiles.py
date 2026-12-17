"""Seed 3 rich, realistic full-featured customers (Good, Medium, Fraud) with
registered companies, intermediate/counterparty accounts, and ~450-600+ txns each,
aligned with all 12 research algorithms (FlowScope, Temporal Cycles, MAD,
Empirical Bayes, CQR, FinRegLab Cash-Flow Scorecard, Berg Digital Footprint,
Lee Grocery Regularity, Oskarsdottir Social Network).
"""

import asyncio
import random
import secrets
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, func, select

from app.core.security import passwords
from app.database.session import Session
from app.models import (
    AaConsent,
    Account,
    BureauEnquiry,
    BureauTradeline,
    BusinessProfile,
    BusinessRegistration,
    BusinessRole,
    Card,
    CardStatement,
    CircleDelegation,
    Counterparty,
    CustomerConfirmation,
    Device,
    Entry,
    FixedDeposit,
    Household,
    IdentityConflict,
    IdentityDocument,
    Institution,
    Investment,
    KycRecord,
    LiteBalance,
    Loan,
    LoanSchedule,
    LoginSession,
    Merchant,
    MerchantSettlement,
    NachMandate,
    Person,
    PersonLink,
    PersonTruth,
    PlatformEarning,
    RefreshToken,
    SelfDeclaredCash,
    ShgGroup,
    ShgMember,
    SimCompanyRegistry,
    SimGstRegistry,
    SimPanRegistry,
    SimUdyamRegistry,
    TxnLabel,
    UpiHandle,
    User,
    Wallet,
)
from app.services.v3_foundations import (
    deterministic_id,
    get_or_create_counterparty,
    reconcile_ledger,
    seed_institutions_and_points,
)
from app.services.v3_identity import (
    gstin_check_char,
    hash_identifier,
    verhoeff_check_digit,
)

DEMO_PASSWORD = "KamaDemo@123"
DEMO_RUN_ID = "rich_demo_v3"

DEMO_USERNAMES = [
    "arjun_enterprise",
    "metro_wholesale",
    "arjun_staff_ravi",
    "meera_hybrid",
    "shg_member_lakshmi",
    "shg_member_kavitha",
    "kabir_fraud",
    "ring_helper_a",
    "ring_helper_b",
]


def _aadhaar(seed11: str) -> str:
    return seed11 + verhoeff_check_digit(seed11)


def _gstin(pan: str, state: str = "29") -> str:
    p14 = f"{state}{pan}1Z"
    return p14 + gstin_check_char(p14)


async def _cleanup_demo_data(db) -> None:
    """Remove only previously seeded rich-demo records so re-seeding is clean."""
    await db.execute(delete(TxnLabel).where(TxnLabel.run_id == DEMO_RUN_ID))
    await db.execute(delete(PersonTruth).where(PersonTruth.run_id == DEMO_RUN_ID))

    acc_ids = list(
        (
            await db.scalars(
                select(Account.id).where(Account.owner.in_(DEMO_USERNAMES))
            )
        ).all()
    )
    person_ids = list(
        (
            await db.scalars(
                select(Person.id).where(Person.user_id.in_(DEMO_USERNAMES))
            )
        ).all()
    )
    if acc_ids:
        await db.execute(delete(Entry).where(Entry.account_id.in_(acc_ids)))
        await db.execute(
            delete(MerchantSettlement).where(
                MerchantSettlement.settlement_account_id.in_(acc_ids)
            )
        )
        await db.execute(delete(Merchant).where(Merchant.settlement_account_id.in_(acc_ids)))
        await db.execute(delete(NachMandate).where(NachMandate.account_id.in_(acc_ids)))
        await db.execute(delete(CircleDelegation).where(CircleDelegation.primary_account_id.in_(acc_ids)))
        await db.execute(delete(LiteBalance).where(LiteBalance.account_id.in_(acc_ids)))
        await db.execute(delete(Wallet).where(Wallet.linked_bank_account_id.in_(acc_ids)))
        await db.execute(delete(FixedDeposit).where(FixedDeposit.deposit_account_id.in_(acc_ids)))
        await db.execute(delete(Investment).where(Investment.account_id.in_(acc_ids)))
        await db.execute(delete(UpiHandle).where(UpiHandle.account_id.in_(acc_ids)))
        card_ids = list(
            (await db.scalars(select(Card.id).where(Card.account_id.in_(acc_ids)))).all()
        )
        if card_ids:
            await db.execute(delete(CardStatement).where(CardStatement.card_id.in_(card_ids)))
            await db.execute(delete(Card).where(Card.id.in_(card_ids)))

    if person_ids:
        biz_ids = list(
            (
                await db.scalars(
                    select(BusinessProfile.id).where(
                        BusinessProfile.owner_person_id.in_(person_ids)
                    )
                )
            ).all()
        )
        if biz_ids:
            await db.execute(delete(IdentityConflict).where(IdentityConflict.subject_id.in_(biz_ids)))
            await db.execute(delete(BusinessRegistration).where(BusinessRegistration.business_id.in_(biz_ids)))
            await db.execute(delete(BusinessRole).where(BusinessRole.business_id.in_(biz_ids)))
        loan_ids = list(
            (await db.scalars(select(Loan.id).where(Loan.person_id.in_(person_ids)))).all()
        )
        if loan_ids:
            await db.execute(delete(LoanSchedule).where(LoanSchedule.loan_id.in_(loan_ids)))
            await db.execute(delete(BureauTradeline).where(BureauTradeline.loan_id.in_(loan_ids)))
            await db.execute(delete(Loan).where(Loan.id.in_(loan_ids)))
        await db.execute(delete(ShgMember).where(ShgMember.person_id.in_(person_ids)))
        if acc_ids:
            await db.execute(delete(ShgGroup).where(ShgGroup.group_account_id.in_(acc_ids)))
        await db.execute(delete(PlatformEarning).where(PlatformEarning.person_id.in_(person_ids)))
        await db.execute(delete(CustomerConfirmation).where(CustomerConfirmation.payee_person_id.in_(person_ids)))
        await db.execute(delete(SelfDeclaredCash).where(SelfDeclaredCash.person_id.in_(person_ids)))
        await db.execute(delete(BureauEnquiry).where(BureauEnquiry.person_id.in_(person_ids)))
        await db.execute(delete(AaConsent).where(AaConsent.person_id.in_(person_ids)))
        await db.execute(delete(PersonLink).where(PersonLink.person_a_id.in_(person_ids)))
        await db.execute(delete(PersonLink).where(PersonLink.person_b_id.in_(person_ids)))
        await db.execute(delete(Device).where(Device.person_id.in_(person_ids)))
        await db.execute(delete(KycRecord).where(KycRecord.person_id.in_(person_ids)))
        await db.execute(delete(IdentityDocument).where(IdentityDocument.person_id.in_(person_ids)))

    if acc_ids:
        await db.execute(delete(Account).where(Account.id.in_(acc_ids)))
    if person_ids:
        await db.execute(delete(BusinessProfile).where(BusinessProfile.owner_person_id.in_(person_ids)))
        await db.execute(delete(Person).where(Person.id.in_(person_ids)))
    await db.execute(delete(RefreshToken).where(RefreshToken.session_id.in_(select(LoginSession.id).where(LoginSession.username.in_(DEMO_USERNAMES)))))
    await db.execute(delete(LoginSession).where(LoginSession.username.in_(DEMO_USERNAMES)))
    await db.execute(delete(User).where(User.username.in_(DEMO_USERNAMES)))
    await db.flush()


async def _ensure_user(
    db, *, username: str, email: str, full_name: str, phone: str, pw_hash: str
) -> User:
    u = User(
        username=username,
        email=email,
        password_hash=pw_hash,
        full_name=full_name,
        phone_number=phone,
    )
    db.add(u)
    await db.flush()
    return u


async def _ensure_person(
    db,
    *,
    pid: str,
    username: str,
    full_name: str,
    dob: date,
    state: str,
    district: str,
    pin_code: str,
    occupation_tag: str,
    income_pattern: str,
    kyc_level: str,
    aadhaar11: str,
    pan: str,
    household_id: str | None = None,
    dependants_count: int = 2,
    household_size: int = 4,
) -> Person:
    p = Person(
        id=pid,
        user_id=username,
        household_id=household_id,
        full_name=full_name,
        dob=dob,
        state=state,
        district=district,
        pin_code=pin_code,
        language="en",
        occupation_tag=occupation_tag,
        income_pattern=income_pattern,
        dependants_count=dependants_count,
        household_size=household_size,
        kyc_level=kyc_level,
        kyc_verified_at=datetime.now(UTC) if kyc_level == "full" else None,
    )
    db.add(p)
    await db.flush()

    aad = _aadhaar(aadhaar11)
    pan_hash = hash_identifier(pan)
    db.add_all(
        [
            IdentityDocument(
                id=deterministic_id("doc", f"{pid}:aad"),
                person_id=pid,
                doc_type="aadhaar_type_id",
                number_last4=aad[-4:],
                number_hash=hash_identifier(aad),
                issuer_state=state,
                name_on_document=full_name,
                dob_on_document=dob,
                verification_status="simulated_verified" if kyc_level == "full" else "pending",
                is_primary_proof=True,
                is_synthetic=True,
            ),
            IdentityDocument(
                id=deterministic_id("doc", f"{pid}:pan"),
                person_id=pid,
                doc_type="pan",
                number_last4=pan[-4:],
                number_hash=pan_hash,
                issuer_state=state,
                name_on_document=full_name,
                dob_on_document=dob,
                verification_status="simulated_verified" if kyc_level == "full" else "pending",
                is_primary_proof=False,
                is_synthetic=True,
            ),
            KycRecord(
                id=deterministic_id("kyc", pid),
                person_id=pid,
                level=kyc_level,
                pan_masked=f"XXXXXX{pan[-4:]}",
                aadhaar_masked=f"XXXX-XXXX-{aad[-4:]}",
                status="verified" if kyc_level == "full" else "pending",
                verified_at=datetime.now(UTC) if kyc_level == "full" else None,
            ),
        ]
    )
    if not await db.get(SimPanRegistry, pan_hash):
        db.add(SimPanRegistry(pan_hash=pan_hash, registered_name=full_name, holder_type="P", status="active"))
    return p


async def _ensure_account(
    db,
    *,
    owner: str,
    person_id: str,
    code: str,
    product: str,
    nickname: str,
    holder_type: str = "single",
    kyc_level: str = "full",
    business_id: str | None = None,
    overdraft_limit: int = 0,
    min_balance_rule: int = 0,
    branch: str = "Bengaluru Main",
) -> Account:
    acc = Account(
        owner=owner,
        person_id=person_id,
        account_code=code,
        product_type=product,
        holder_type=holder_type,
        kyc_level=kyc_level,
        opened_on=(datetime.now(UTC) - timedelta(days=240)).date(),
        bank_name="Kama Wallet" if code == "W" else "Kama Bank",
        branch=None if code == "W" else branch,
        ifsc="N/A" if code == "W" else "KAMA0000101",
        min_balance_rule=min_balance_rule,
        overdraft_limit=overdraft_limit,
        business_id=business_id,
        balance=0,
        currency="INR",
        nickname=nickname,
        status="active",
    )
    db.add(acc)
    await db.flush()
    return acc


def _add_entry(
    db,
    acc: Account,
    *,
    amount: int,
    category: str,
    channel: str,
    channel_app: str,
    description: str,
    ts: datetime,
    counterparty_id: str | None = None,
    counterparty_type: str | None = None,
    counterparty_vpa: str | None = None,
    mcc: str | None = None,
    merchant_id: str | None = None,
    merchant_name: str | None = None,
    device_id: str | None = None,
    geo_lat: float | None = None,
    geo_lon: float | None = None,
    city: str | None = None,
    status: str = "success",
    failure_reason_code: str | None = None,
    source_tag: str | None = None,
) -> Entry:
    if status == "success":
        acc.balance += amount
    e = Entry(
        account_id=acc.id,
        person_id=acc.person_id,
        amount=amount,
        created_at=ts,
        initiated_at=ts,
        value_date=ts.date(),
        settled_at=ts if status == "success" else None,
        category=category,
        channel=channel,
        channel_app=channel_app,
        rail_reference=f"{channel[:4]}{secrets.token_hex(5).upper()}",
        counterparty_id=counterparty_id,
        counterparty_type=counterparty_type,
        counterparty_vpa=counterparty_vpa,
        mcc=mcc,
        merchant_id=merchant_id,
        merchant_name=merchant_name,
        device_id=device_id,
        geo_lat=geo_lat,
        geo_lon=geo_lon,
        city=city,
        balance_after=acc.balance,
        status=status,
        failure_reason_code=failure_reason_code,
        source_tag=source_tag,
        notify=False,
    )
    db.add(e)
    return e


async def seed_good_profile(db, pw_hash: str) -> dict:
    """GOOD tier: Arjun Mehta + Arjun Agro & Retail Pvt Ltd + Metro Wholesale + Staff Ravi."""
    now = datetime.now(UTC)
    rng = random.Random(1001)

    # 1. Intermediate Company: Metro Wholesale Agro Pvt Ltd (Supplier)
    sup_user = "metro_wholesale"
    await _ensure_user(db, username=sup_user, email="metro@kama.demo", full_name="Metro Wholesale Agro Pvt Ltd", phone="9845100011", pw_hash=pw_hash)
    sup_pid = "per_rich_metro_sup"
    await _ensure_person(
        db, pid=sup_pid, username=sup_user, full_name="Vikram Sethi (Metro Wholesale)",
        dob=date(1982, 4, 18), state="Karnataka", district="Bengaluru", pin_code="560002",
        occupation_tag="small_shop_owner", income_pattern="steady", kyc_level="full",
        aadhaar11="31245678911", pan="AABCM9001A",
    )
    sup_biz_id = deterministic_id("biz", f"{sup_pid}:metro")
    sup_pan = "AABCM9001B"
    sup_gst = _gstin(sup_pan, "29")
    db.add(BusinessProfile(
        id=sup_biz_id, owner_person_id=sup_pid, legal_name="Metro Wholesale Agro Pvt Ltd",
        trade_name="Metro Agro Hub", constitution="private_limited",
        entity_pan_masked="XXXXXX001B", entity_pan_hash=hash_identifier(sup_pan),
        gstin=sup_gst, gst_state_code="29", gst_status="active",
        cin="U51220KA2018PTC112233", state="Karnataka", primary_mcc="5411",
        declared_monthly_sales_paise=95_000_000, verification_status="simulated_verified", is_synthetic=True,
    ))
    if not await db.get(SimGstRegistry, sup_gst):
        db.add(SimGstRegistry(gstin=sup_gst, legal_name="Metro Wholesale Agro Pvt Ltd", state_code="29", constitution="private_limited", status="active"))
    if not await db.get(SimCompanyRegistry, "U51220KA2018PTC112233"):
        db.add(SimCompanyRegistry(reg_number="U51220KA2018PTC112233", name="Metro Wholesale Agro Pvt Ltd", status="active"))
    sup_acc_c = await _ensure_account(db, owner=sup_user, person_id=sup_pid, code="C", product="business_current", nickname="Metro Wholesale Current", business_id=sup_biz_id)
    db.add(UpiHandle(owner=sup_user, account_id=sup_acc_c.id, vpa="metrowholesale@kama", is_primary=True, status="active"))

    # 2. Intermediate Staff Account: Ravi Kumar (Store Manager receiving salary & UPI Circle)
    staff_user = "arjun_staff_ravi"
    await _ensure_user(db, username=staff_user, email="ravi.staff@kama.demo", full_name="Ravi Kumar", phone="9845100012", pw_hash=pw_hash)
    staff_pid = "per_rich_ravi_staff"
    await _ensure_person(
        db, pid=staff_pid, username=staff_user, full_name="Ravi Kumar",
        dob=date(1996, 7, 12), state="Karnataka", district="Bengaluru", pin_code="560034",
        occupation_tag="salaried_low_wage", income_pattern="monthly_salaried", kyc_level="full",
        aadhaar11="31245678912", pan="AABCR2233C",
    )
    staff_acc_b = await _ensure_account(db, owner=staff_user, person_id=staff_pid, code="B", product="regular_savings", nickname="Ravi Salary Savings")
    db.add(UpiHandle(owner=staff_user, account_id=staff_acc_b.id, vpa="ravi_staff@kama", is_primary=True, status="active"))

    # 3. Main GOOD Customer: Arjun Mehta
    username = "arjun_enterprise"
    await _ensure_user(db, username=username, email="arjun@kama.demo", full_name="Arjun Mehta", phone="9845100001", pw_hash=pw_hash)
    pid = "per_rich_arjun_01"
    await _ensure_person(
        db, pid=pid, username=username, full_name="Arjun Mehta", dob=date(1990, 5, 14),
        state="Karnataka", district="Bengaluru", pin_code="560034",
        occupation_tag="small_shop_owner", income_pattern="steady", kyc_level="full",
        aadhaar11="31245678901", pan="AABCA4321K",
    )
    dev_arjun = deterministic_id("dev", f"{pid}:primary")
    db.add(Device(id=dev_arjun, person_id=pid, fingerprint_hash=hash_identifier("arjun-pixel7-blr"), os="android", is_trusted=True))

    biz_id = deterministic_id("biz", f"{pid}:arjun_agro")
    biz_pan = "AABCA9876M"
    biz_gst = _gstin(biz_pan, "29")
    biz_cin = "U51909KA2021PTC145678"
    biz_udyam = "UDYAM-KR-03-0041234"
    db.add(BusinessProfile(
        id=biz_id, owner_person_id=pid, legal_name="Arjun Agro & Retail Pvt Ltd",
        trade_name="Arjun Fresh Mart", constitution="private_limited",
        entity_pan_masked="XXXXXX876M", entity_pan_hash=hash_identifier(biz_pan),
        gstin=biz_gst, gst_state_code="29", gst_status="active",
        udyam_number=biz_udyam, cin=biz_cin, state="Karnataka", primary_mcc="5411",
        declared_monthly_sales_paise=18_500_000, started_on=date(2021, 6, 15),
        verification_status="simulated_verified", is_synthetic=True,
    ))
    db.add(BusinessRole(id=deterministic_id("brole", pid), business_id=biz_id, person_id=pid, role="director", share_percent=100, appointed_on=date(2021, 6, 15)))
    db.add(BusinessRegistration(id=deterministic_id("breg", f"{pid}:fssai"), business_id=biz_id, reg_type="fssai", number="11221334000912", state="Karnataka", issue_date=date(2022, 1, 10), verification_status="simulated_verified"))
    if not await db.get(SimGstRegistry, biz_gst):
        db.add(SimGstRegistry(gstin=biz_gst, legal_name="Arjun Agro & Retail Pvt Ltd", state_code="29", constitution="private_limited", status="active"))
    if not await db.get(SimCompanyRegistry, biz_cin):
        db.add(SimCompanyRegistry(reg_number=biz_cin, name="Arjun Agro & Retail Pvt Ltd", status="active"))
    if not await db.get(SimUdyamRegistry, biz_udyam):
        db.add(SimUdyamRegistry(udyam_number=biz_udyam, name="Arjun Fresh Mart", category="small", state_code="29"))

    acc_b = await _ensure_account(db, owner=username, person_id=pid, code="B", product="regular_savings", nickname="Arjun Personal Savings", min_balance_rule=500000, overdraft_limit=5000000)
    acc_c = await _ensure_account(db, owner=username, person_id=pid, code="C", product="business_current", nickname="Arjun Fresh Mart Current", business_id=biz_id, overdraft_limit=20000000)
    acc_s = await _ensure_account(db, owner=username, person_id=pid, code="S", product="fd", nickname="Arjun Reserve FD")
    acc_w = await _ensure_account(db, owner=username, person_id=pid, code="W", product="wallet_full_kyc", nickname="Arjun KamaPay Wallet")
    acc_l3 = await _ensure_account(db, owner=username, person_id=pid, code="L3", product="term_loan", nickname="Working Capital Loan")

    db.add(UpiHandle(owner=username, account_id=acc_c.id, vpa="arjunmart@kama", is_primary=True, status="active"))
    db.add(UpiHandle(owner=username, account_id=acc_b.id, vpa="arjun_enterprise@kama", is_primary=False, status="active"))
    card_arjun = Card(account_id=acc_b.id, owner=username, label="Arjun Platinum", last4="8842", network="VISA", expiry_month=8, expiry_year=2029, status="active", per_tx_limit=5000000, daily_limit=15000000)
    db.add(card_arjun)
    db.add(Wallet(id=deterministic_id("wal", pid), person_id=pid, linked_bank_account_id=acc_b.id, provider="KamaPay", kyc_tier="full", balance=0))
    db.add(CircleDelegation(id=deterministic_id("circ", pid), primary_account_id=acc_c.id, primary_owner=username, secondary_username=staff_user, per_tx_limit=200000, total_limit=1000000, spent_total=320000, status="active", expires_at=now + timedelta(days=90)))

    merch_arjun = Merchant(id=deterministic_id("merch", pid), name="Arjun Fresh Mart POS", mcc="5411", category="retail_grocery", city="Bengaluru", gateway="razorpay", settlement_cycle_days=1, mdr_bps=120, settlement_account_id=acc_c.id)
    db.add(merch_arjun)
    await db.flush()

    cp_customer = await get_or_create_counterparty(db, counterparty_type="person", name="Retail Walk-in UPI", vpa="retail@okicici")
    cp_supplier = await get_or_create_counterparty(db, counterparty_type="merchant", name="Metro Wholesale Agro Pvt Ltd", vpa="metrowholesale@kama", mcc="5411")
    cp_staff = await get_or_create_counterparty(db, counterparty_type="person", name="Ravi Kumar (Store Manager)", vpa="ravi_staff@kama")
    cp_util = await get_or_create_counterparty(db, counterparty_type="merchant", name="BESCOM / Airtel BBPS", mcc="4900")
    cp_groc = await get_or_create_counterparty(db, counterparty_type="merchant", name="BigBasket / Household", mcc="5411")
    cp_pharma = await get_or_create_counterparty(db, counterparty_type="merchant", name="Apollo Pharmacy", mcc="5912")
    cp_fuel = await get_or_create_counterparty(db, counterparty_type="merchant", name="IndianOil Fuel", mcc="5541")
    cp_gst_portal = await get_or_create_counterparty(db, counterparty_type="merchant", name="GSTN Tax Challan", mcc="9311")

    tx_count = 0
    # 180 days of rich business + personal transactions (~550+ txns on arjun_enterprise)
    for day_offset in range(180, 0, -1):
        ts = now - timedelta(days=day_offset, hours=rng.randint(9, 19))
        # 1) Morning QR/UPI customer batch + Evening POS Merchant Settlement
        qr_amt = rng.randint(220000, 480000)
        _add_entry(
            db, acc_c, amount=qr_amt, category="deposit", channel="UPI", channel_app="gpay",
            description="Store QR morning collections", ts=ts,
            counterparty_id=cp_customer.id, counterparty_type="person", counterparty_vpa="retail@okicici",
            mcc="5411", merchant_id=merch_arjun.id, merchant_name="Arjun Fresh Mart",
            device_id=dev_arjun, geo_lat=12.9716, geo_lon=77.5946, city="Bengaluru",
        )
        tx_count += 1

        pos_gross = rng.randint(280000, 560000)
        mdr_fee = int(pos_gross * 0.012)
        pos_net = pos_gross - mdr_fee
        _add_entry(
            db, acc_c, amount=pos_net, category="deposit", channel="MERCHANT_SETTLEMENT", channel_app="razorpay",
            description="Daily POS & Razorpay settlement", ts=ts + timedelta(hours=3),
            counterparty_id=cp_customer.id, counterparty_type="person", mcc="5411",
            merchant_id=merch_arjun.id, merchant_name="Arjun Fresh Mart POS",
            device_id=dev_arjun, geo_lat=12.9716, geo_lon=77.5946, city="Bengaluru",
        )
        tx_count += 1
        if day_offset % 3 == 0:
            db.add(MerchantSettlement(
                id=deterministic_id("mset", f"{pid}:{day_offset}"), merchant_id=merch_arjun.id,
                settlement_account_id=acc_c.id, gross_amount=pos_gross, mdr_fee=mdr_fee,
                refunds_deducted=0, net_amount=pos_net, period_end=ts + timedelta(hours=3),
            ))

        # 2) Every 2 days: Supplier payment to Metro Wholesale (mirrored on Metro Wholesale's account!)
        if day_offset % 2 == 0:
            sup_amt = rng.randint(350000, 680000)
            if acc_c.balance > sup_amt + 200000:
                _add_entry(
                    db, acc_c, amount=-sup_amt, category="withdrawal", channel="IMPS", channel_app="app",
                    description="Metro Wholesale inventory restock", ts=ts + timedelta(hours=2),
                    counterparty_id=cp_supplier.id, counterparty_type="merchant", counterparty_vpa="metrowholesale@kama",
                    mcc="5411", device_id=dev_arjun, geo_lat=12.9716, geo_lon=77.5946, city="Bengaluru",
                )
                _add_entry(
                    db, sup_acc_c, amount=sup_amt, category="deposit", channel="IMPS", channel_app="app",
                    description="B2B invoice payment from Arjun Fresh Mart", ts=ts + timedelta(hours=2),
                    counterparty_vpa="arjunmart@kama", mcc="5411",
                )
                # Level-2 B2B supplier payments from Metro Wholesale (3-6 days later, normal commercial flow)
                if day_offset % 6 == 0 and sup_acc_c.balance > 450000:
                    l2_vpas = [
                        ("itc_agri@okhdfc", "ITC Agri Wholesale"),
                        ("adani_wilmar@okicici", "Adani Wilmar Distributors"),
                        ("cold_storage@okaxis", "Bengaluru Cold Storage"),
                        ("kaveri_logistics@okicici", "Kaveri Freight Logistics"),
                    ]
                    vpa_c, desc_c = l2_vpas[(day_offset // 6) % len(l2_vpas)]
                    _add_entry(
                        db, sup_acc_c, amount=-rng.randint(250000, 420000), category="withdrawal", channel="NEFT",
                        channel_app="app", description=f"B2B payment to {desc_c}",
                        ts=ts + timedelta(days=4), counterparty_vpa=vpa_c, mcc="5411",
                    )
                tx_count += 1

        # 3) Wallet petty spend & retail fuel/pharmacy (regular household consumption -> Lee et al.)
        if day_offset % 3 == 0 and acc_b.balance > 250000:
            _add_entry(
                db, acc_b, amount=-rng.randint(55000, 145000), category="withdrawal", channel="CARD", channel_app="pos",
                description="Household groceries & fresh produce", ts=ts + timedelta(hours=4),
                counterparty_id=cp_groc.id, counterparty_type="merchant", mcc="5411",
                device_id=dev_arjun, geo_lat=12.9716, geo_lon=77.5946, city="Bengaluru",
            )
            tx_count += 1

        if day_offset % 6 == 0 and acc_b.balance > 150000:
            _add_entry(
                db, acc_b, amount=-rng.randint(35000, 95000), category="withdrawal", channel="UPI", channel_app="gpay",
                description="Apollo Pharmacy / Fuel", ts=ts + timedelta(hours=5),
                counterparty_id=cp_pharma.id if day_offset % 12 == 0 else cp_fuel.id,
                counterparty_type="merchant", mcc="5912" if day_offset % 12 == 0 else "5541",
                device_id=dev_arjun, geo_lat=12.9716, geo_lon=77.5946, city="Bengaluru",
            )
            tx_count += 1

        # 4) Weekly owner draw C -> B
        if day_offset % 7 == 0:
            draw = 1200000
            if acc_c.balance > draw + 500000:
                _add_entry(db, acc_c, amount=-draw, category="transfer", channel="NEFT", channel_app="app", description="Owner weekly draw", ts=ts + timedelta(hours=3), source_tag="own_money")
                _add_entry(db, acc_b, amount=draw, category="transfer", channel="NEFT", channel_app="app", description="Draw from Arjun Fresh Mart", ts=ts + timedelta(hours=3), source_tag="own_money")
                tx_count += 2

        # 5) Monthly Payroll to Staff Ravi + BBPS + GST Challan + Mutual Fund SIP
        if day_offset % 30 == 1:
            if acc_c.balance > 2500000:
                _add_entry(
                    db, acc_c, amount=-1800000, category="withdrawal", channel="NEFT", channel_app="app",
                    description="Monthly salary - Ravi Kumar", ts=ts + timedelta(hours=1),
                    counterparty_id=cp_staff.id, counterparty_type="person", counterparty_vpa="ravi_staff@kama",
                )
                _add_entry(
                    db, staff_acc_b, amount=1800000, category="deposit", channel="NEFT", channel_app="app",
                    description="Salary from Arjun Agro & Retail Pvt Ltd", ts=ts + timedelta(hours=1),
                    counterparty_vpa="arjunmart@kama",
                )
                # Level-2 household expenses from Staff Ravi (3-8 days after salary)
                if staff_acc_b.balance > 1100000:
                    _add_entry(db, staff_acc_b, amount=-650000, category="withdrawal", channel="UPI", channel_app="gpay", description="Monthly house rent", ts=ts + timedelta(days=3), counterparty_vpa="landlord_blr@okicici", mcc="6513")
                    _add_entry(db, staff_acc_b, amount=-280000, category="withdrawal", channel="UPI", channel_app="gpay", description="HSR Kirana & provisions", ts=ts + timedelta(days=6), counterparty_vpa="kirana_hsr@okicici", mcc="5411")
                _add_entry(
                    db, acc_c, amount=-950000, category="withdrawal", channel="BBPS", channel_app="app",
                    description="Monthly GST-3B Tax Challan", ts=ts + timedelta(hours=2),
                    counterparty_id=cp_gst_portal.id, counterparty_type="merchant", mcc="9311",
                )
                tx_count += 2
            if acc_b.balance > 500000:
                _add_entry(
                    db, acc_b, amount=-240000, category="withdrawal", channel="BBPS", channel_app="app",
                    description="BESCOM Electricity & Fiber", ts=ts + timedelta(hours=4),
                    counterparty_id=cp_util.id, counterparty_type="merchant", mcc="4900",
                )
                tx_count += 1

    # Level-2 Rich Ecosystem Expansion (last 60 days): ~150 legitimate B2B + payroll household txns
    sup_l2_vpas = [
        ("itc_agri@okhdfc", "ITC Agri Wholesale", "5411"),
        ("adani_wilmar@okicici", "Adani Wilmar Distributors", "5411"),
        ("cold_storage@okaxis", "Bengaluru Cold Storage", "4225"),
        ("kaveri_logistics@okicici", "Kaveri Freight Logistics", "4214"),
        ("nestle_b2b@okhdfc", "Nestle B2B Supply", "5411"),
        ("britannia_dist@okicici", "Britannia Regional Dist", "5411"),
        ("amul_dairy@okaxis", "Amul Dairy Federation", "5451"),
        ("tata_consumer@oksbi", "Tata Consumer Bulk", "5411"),
    ]
    for i in range(90):
        ts_l2 = now - timedelta(days=59 - (i % 55), hours=rng.randint(9, 17), minutes=rng.randint(0, 59))
        vpa_c, desc_c, mcc_c = sup_l2_vpas[i % len(sup_l2_vpas)]
        if i % 3 == 0:
            _add_entry(db, sup_acc_c, amount=1200000, category="deposit", channel="NEFT", channel_app="app", description="External retailer wholesale settlement", ts=ts_l2 - timedelta(days=4), counterparty_vpa="retail_partner_blr@okhdfc")
        amt_out = -rng.randint(180000, 360000)
        if sup_acc_c.balance > abs(amt_out) + 100000:
            _add_entry(db, sup_acc_c, amount=amt_out, category="withdrawal", channel="NEFT", channel_app="app", description=f"B2B invoice #{4100 + i} - {desc_c}", ts=ts_l2, counterparty_vpa=vpa_c, mcc=mcc_c)

    staff_l2_vpas = [
        ("landlord_blr@okicici", "Monthly house rent", "6513"),
        ("kirana_hsr@okicici", "HSR Kirana & provisions", "5411"),
        ("bescom_pay@okaxis", "BESCOM Electricity bill", "4900"),
        ("airtel_fiber@okhdfc", "Airtel Fiber broadband", "4814"),
        ("swiggy_blr@okicici", "Swiggy Instamart order", "5812"),
        ("bmtc_pass@oksbi", "BMTC Monthly Metro Pass", "4111"),
    ]
    for i in range(60):
        ts_s2 = now - timedelta(days=58 - (i % 54), hours=rng.randint(8, 20), minutes=rng.randint(0, 59))
        vpa_s, desc_s, mcc_s = staff_l2_vpas[i % len(staff_l2_vpas)]
        if i % 10 == 0:
            _add_entry(db, staff_acc_b, amount=650000, category="deposit", channel="NEFT", channel_app="app", description="Family remittance / allowance", ts=ts_s2 - timedelta(days=5), counterparty_vpa="family_hub@okicici")
        amt_s = -rng.randint(25000, 95000)
        if staff_acc_b.balance > abs(amt_s) + 50000:
            _add_entry(db, staff_acc_b, amount=amt_s, category="withdrawal", channel="UPI", channel_app="gpay", description=desc_s, ts=ts_s2, counterparty_vpa=vpa_s, mcc=mcc_s)

    # Wallet top-up & spends
    if acc_b.balance > 300000:
        _add_entry(db, acc_b, amount=-200000, category="transfer", channel="UPI", channel_app="app", description="Load KamaPay Wallet", ts=now - timedelta(days=10), source_tag="own_money")
        _add_entry(db, acc_w, amount=200000, category="deposit", channel="UPI", channel_app="app", description="Wallet load from Savings", ts=now - timedelta(days=10), source_tag="own_money")
        tx_count += 2

    # Active Loan (0 DPD, 6 paid EMIs) + NACH Mandate + CardStatements + FD + Mutual Fund
    kama_mfi = await db.scalar(select(Institution).where(Institution.code == "KAMA_MFI"))
    lender_id = kama_mfi.id if kama_mfi else deterministic_id("inst", "KAMA_MFI")
    loan_id = deterministic_id("loan", f"{pid}:wc")
    db.add(Loan(
        id=loan_id, person_id=pid, loan_account_id=acc_l3.id, disbursal_account_id=acc_c.id,
        lender_id=lender_id, loan_type="microfinance", lender_type="nbfc", principal=5000000,
        rate_bps=1150, tenure_months=12, emi_amount=443000, outstanding=2500000,
        dpd=0, dpd_bucket="0", status="active", disbursed_on=(now - timedelta(days=180)).date(),
    ))
    db.add(NachMandate(
        id=deterministic_id("nach", f"{pid}:emi"), account_id=acc_c.id, institution_id=lender_id,
        mandate_type="nach", purpose="loan_emi", amount_cap=500000, frequency="monthly",
        status="active", next_run_at=now + timedelta(days=15), failure_count=0,
    ))
    for m in range(1, 7):
        db.add(LoanSchedule(
            id=deterministic_id("ls", f"{loan_id}:{m}"), loan_id=loan_id, installment_no=m,
            due_date=(now - timedelta(days=30 * (7 - m))).date(),
            principal_part=395000, interest_part=48000, status="paid",
        ))
        if acc_c.balance > 500000:
            _add_entry(db, acc_c, amount=-443000, category="withdrawal", channel="NACH", channel_app="auto", description=f"Working Capital EMI #{m}", ts=now - timedelta(days=30 * (7 - m)))
            tx_count += 1
        db.add(CardStatement(
            id=deterministic_id("cstmt", f"{pid}:{m}"), card_id=card_arjun.id,
            cycle_date=(now - timedelta(days=30 * (7 - m))).date(),
            due_date=(now - timedelta(days=30 * (7 - m) - 15)).date(),
            total_due=320000, min_due=16000, paid_amount=320000, status="paid",
        ))

    db.add(FixedDeposit(id=deterministic_id("fd", pid), deposit_account_id=acc_s.id, funding_account_id=acc_b.id, deposit_type="fd", principal=5000000, rate_bps=700, tenure_months=12, status="active", maturity_date=(now + timedelta(days=185)).date()))
    _add_entry(db, acc_s, amount=5000000, category="deposit", channel="INTERNAL", channel_app="app", description="FD Principal Lock", ts=now - timedelta(days=180))
    tx_count += 1

    db.add(Investment(id=deterministic_id("inv", pid), account_id=acc_b.id, asset_type="mutual_fund", symbol="NIFTY50", units_x1000=2500, invested_paise=4500000))
    db.add(BureauTradeline(id=deterministic_id("bt", pid), person_id=pid, loan_id=loan_id, sanctioned_limit=5000000, current_balance=2500000, dpd_bucket="0"))
    db.add(AaConsent(id=deterministic_id("aa", pid), person_id=pid, purpose="Working Capital Credit", fi_types=["DEPOSIT"], fip_ids=["KAMA"], date_from=now - timedelta(days=180), date_to=now, status="active", expires_at=now + timedelta(days=30), approved_at=now))
    db.add(PersonTruth(person_id=pid, run_id=DEMO_RUN_ID, persona="small_shop_owner", true_monthly_income_series=[16500000] * 6, true_lean_month_floor_paise=14500000, true_obligations_paise=683000, will_default=False, months_simulated=6))

    await db.flush()
    return {"username": username, "tier": "GOOD", "txns": tx_count}


async def seed_medium_profile(db, pw_hash: str) -> dict:
    """MEDIUM tier: Meera Krishnan + Mahila Bachat SHG + 2 SHG peers + Swiggy payouts."""
    now = datetime.now(UTC)
    rng = random.Random(2002)

    hh_id = deterministic_id("hh", "meera_krishnan")
    if not await db.get(Household, hh_id):
        db.add(Household(id=hh_id, name="Krishnan Household", head_person_id="per_rich_meera_02"))
        await db.flush()

    username = "meera_hybrid"
    await _ensure_user(db, username=username, email="meera@kama.demo", full_name="Meera Krishnan", phone="9845200002", pw_hash=pw_hash)
    pid = "per_rich_meera_02"
    await _ensure_person(
        db, pid=pid, username=username, full_name="Meera Krishnan", dob=date(1994, 9, 22),
        state="Tamil Nadu", district="Chennai", pin_code="600040",
        occupation_tag="delivery_rider", income_pattern="per_task", kyc_level="full",
        aadhaar11="41245678902", pan="AABCM5678L", household_id=hh_id,
    )
    dev_meera = deterministic_id("dev", f"{pid}:primary")
    db.add(Device(id=dev_meera, person_id=pid, fingerprint_hash=hash_identifier("meera-redmi12-maa"), os="android", is_trusted=True))

    acc_f = await _ensure_account(db, owner=username, person_id=pid, code="F", product="platform_payout", nickname="Meera Swiggy/Urban Payout", branch="Chennai Anna Nagar")
    acc_a = await _ensure_account(db, owner=username, person_id=pid, code="A", product="jan_dhan", nickname="Meera Jan Dhan", branch="Chennai Anna Nagar")
    acc_d = await _ensure_account(db, owner=username, person_id=pid, code="D", product="shg", nickname="Mahila Bachat SHG", holder_type="group", branch="Chennai Anna Nagar")
    acc_l2 = await _ensure_account(db, owner=username, person_id=pid, code="L2", product="overdraft", nickname="Meera OD Line", overdraft_limit=1500000, branch="Chennai Anna Nagar")
    db.add(LiteBalance(account_id=acc_a.id, balance=125000))
    db.add(UpiHandle(owner=username, account_id=acc_f.id, vpa="meera_hybrid@kama", is_primary=True, status="active"))

    # 2 Fellow SHG Members (Oskarsdottir Social Network Graph!)
    shg_peers = []
    for idx, (uname, fname, pan, aad11) in enumerate([
        ("shg_member_lakshmi", "Lakshmi Sundaram", "AABCL3301D", "41245678921"),
        ("shg_member_kavitha", "Kavitha Balan", "AABCK3302E", "41245678922"),
    ], start=1):
        await _ensure_user(db, username=uname, email=f"{uname}@kama.demo", full_name=fname, phone=f"984520001{idx}", pw_hash=pw_hash)
        spid = f"per_rich_shg_{idx}"
        await _ensure_person(
            db, pid=spid, username=uname, full_name=fname, dob=date(1991 + idx, 3, 15),
            state="Tamil Nadu", district="Chennai", pin_code="600040",
            occupation_tag="small_shop_owner", income_pattern="steady", kyc_level="full",
            aadhaar11=aad11, pan=pan,
        )
        sacc = await _ensure_account(db, owner=uname, person_id=spid, code="A", product="jan_dhan", nickname=f"{fname.split()[0]} Jan Dhan", branch="Chennai Anna Nagar")
        db.add(UpiHandle(owner=uname, account_id=sacc.id, vpa=f"{uname}@kama", is_primary=True, status="active"))
        shg_peers.append((spid, sacc))

    shg_id = deterministic_id("shg", pid)
    db.add(ShgGroup(id=shg_id, group_type="shg", name="Mahila Bachat SHG", group_account_id=acc_d.id, contribution_amount=100000, frequency="monthly", status="active", cycle_index=6))
    db.add(ShgMember(id=deterministic_id("shgm", pid), group_id=shg_id, person_id=pid, account_id=acc_a.id, role="member", rotation_order=3))
    for idx, (spid, sacc) in enumerate(shg_peers, start=1):
        db.add(ShgMember(id=deterministic_id("shgm", spid), group_id=shg_id, person_id=spid, account_id=sacc.id, role="leader" if idx == 1 else "member", rotation_order=idx))
        db.add(PersonLink(id=deterministic_id("plink", f"{pid}:{spid}"), person_a_id=pid, person_b_id=spid, relation="shg_peer", scope="income_view", status="accepted", responded_at=now - timedelta(days=90)))

    cp_plat = await get_or_create_counterparty(db, counterparty_type="platform", name="Swiggy / Urban Payouts")
    cp_agent = await get_or_create_counterparty(db, counterparty_type="merchant", name="Kirana BC Agent", mcc="6011")
    cp_groc = await get_or_create_counterparty(db, counterparty_type="merchant", name="Saravana Provision Store", mcc="5411")
    cp_fuel = await get_or_create_counterparty(db, counterparty_type="merchant", name="HPCL Fuel Station", mcc="5541")
    cp_telecom = await get_or_create_counterparty(db, counterparty_type="merchant", name="Jio / Airtel Recharge", mcc="4814")

    plat_inst = await db.scalar(select(Institution).where(Institution.type == "platform"))
    if not plat_inst:
        plat_inst = Institution(id=deterministic_id("inst", "SWIGGY"), code="SWIGGY", type="platform", name="Swiggy")
        db.add(plat_inst)
        await db.flush()

    tx_count = 0
    # 180 days of volatile gig earnings + daily UPI/fuel/grocery + BC cash + SHG cycles (~460+ txns)
    for day_offset in range(180, 0, -1):
        ts = now - timedelta(days=day_offset, hours=rng.randint(9, 21))
        # Seasonal dip in days 60..115 (lean months), festival surge in last 35 days
        seasonal = 0.62 if 60 <= day_offset <= 115 else 1.28 if day_offset <= 35 else 1.0

        # Gig payouts every day (split morning/evening batches or daily settlements)
        gross = int(rng.randint(55000, 135000) * seasonal)
        _add_entry(
            db, acc_f, amount=gross, category="deposit", channel="PLATFORM_PAYOUT", channel_app="partner_api",
            description="Swiggy / Urban daily task settlement", ts=ts,
            counterparty_id=cp_plat.id, counterparty_type="platform",
            device_id=dev_meera, geo_lat=13.0827, geo_lon=80.2707, city="Chennai",
        )
        tx_count += 1
        if day_offset % 4 == 0:
            db.add(PlatformEarning(
                id=deterministic_id("pe", f"{pid}:{day_offset}"),
                platform_id=plat_inst.id, person_id=pid, account_id=acc_f.id,
                earning_date=ts.date(), order_count=rng.randint(18, 48),
                gross_paise=gross, incentive_paise=12000, tip_paise=3500,
                penalty_paise=2500 if day_offset in (75, 92) else 0, tds_paise=0, settled=True,
            ))

        # Daily fuel, tea/snacks, or Kirana groceries (Lee et al. consumption regularity)
        if acc_f.balance > 90000:
            _add_entry(
                db, acc_f, amount=-rng.randint(18000, 52000), category="withdrawal", channel="UPI", channel_app="gpay",
                description="Two-wheeler fuel / Kirana groceries", ts=ts + timedelta(hours=2),
                counterparty_id=cp_fuel.id if day_offset % 2 == 1 else cp_groc.id,
                counterparty_type="merchant", mcc="5541" if day_offset % 2 == 1 else "5411",
                device_id=dev_meera, geo_lat=13.0827, geo_lon=80.2707, city="Chennai",
            )
            tx_count += 1

        if day_offset % 10 == 0:
            _add_entry(
                db, acc_a, amount=140000, category="deposit", channel="CASH_DEP_AGENT", channel_app="agent",
                description="Cash tips deposited at Kirana BC", ts=ts + timedelta(hours=1),
                counterparty_id=cp_agent.id, counterparty_type="merchant", mcc="6011",
                geo_lat=13.0827, geo_lon=80.2707, city="Chennai",
            )
            tx_count += 1

        if day_offset % 15 == 0 and acc_f.balance > 40000:
            _add_entry(
                db, acc_f, amount=-29900, category="withdrawal", channel="BBPS", channel_app="app",
                description="Mobile data & recharge", ts=ts + timedelta(hours=3),
                counterparty_id=cp_telecom.id, counterparty_type="merchant", mcc="4814",
            )
            tx_count += 1

        # 2 failed NACH auto-debits in lean months (medium risk signal, amount=0 for ledger reconciliation)
        if day_offset in (82, 95):
            _add_entry(
                db, acc_f, amount=0, category="withdrawal", channel="NACH", channel_app="auto",
                description="Auto-debit Rs 1,500 failed (insufficient funds)", ts=ts + timedelta(hours=3),
                status="failed", failure_reason_code="INSUFFICIENT_FUNDS",
            )
            tx_count += 1

        # Monthly SHG contributions from Meera + 2 SHG peers
        if day_offset % 30 == 5 and acc_a.balance >= 100000:
            _add_entry(db, acc_a, amount=-100000, category="transfer", channel="UPI", channel_app="app", description="Monthly SHG contribution", ts=ts)
            _add_entry(db, acc_d, amount=100000, category="deposit", channel="UPI", channel_app="app", description="SHG contribution - Meera", ts=ts)
            # Peer-to-peer SHG settlement from Meera -> Lakshmi (who pays TN Handloom / Micro-Equip)
            if acc_f.balance >= 250000:
                _add_entry(db, acc_f, amount=-150000, category="withdrawal", channel="UPI", channel_app="gpay", description="SHG & Tailoring pool to Lakshmi", ts=ts + timedelta(hours=1), counterparty_vpa="shg_member_lakshmi@kama")
                _add_entry(db, shg_peers[0][1], amount=150000, category="deposit", channel="UPI", channel_app="gpay", description="Received from Meera", ts=ts + timedelta(hours=1), counterparty_vpa="meera_hybrid@kama")
                _add_entry(db, shg_peers[0][1], amount=-120000, category="withdrawal", channel="UPI", channel_app="app", description="TN Handloom Coop supplies", ts=ts + timedelta(days=4), counterparty_vpa="tn_handloom@okicici", mcc="5691")
            tx_count += 3
            for idx, (_, sacc) in enumerate(shg_peers, start=1):
                _add_entry(db, sacc, amount=150000, category="deposit", channel="CASH_DEP_AGENT", channel_app="agent", description="Peer cash deposit", ts=ts - timedelta(hours=2))
                _add_entry(db, sacc, amount=-100000, category="transfer", channel="UPI", channel_app="app", description="Monthly SHG contribution", ts=ts)
                _add_entry(db, acc_d, amount=100000, category="deposit", channel="UPI", channel_app="app", description=f"SHG contribution - Peer {idx}", ts=ts)
                tx_count += 1

    # Level-2 Rich Ecosystem Expansion (last 60 days): ~140 SHG peer transactions across Lakshmi & Kavitha
    for d_peer in (42, 22, 9):
        ts_p = now - timedelta(days=d_peer, hours=10)
        if acc_f.balance >= 200000:
            _add_entry(db, acc_f, amount=-125000, category="withdrawal", channel="UPI", channel_app="gpay", description="SHG chit & tailoring settlement to Kavitha", ts=ts_p, counterparty_vpa="shg_member_kavitha@kama")
            _add_entry(db, shg_peers[1][1], amount=125000, category="deposit", channel="UPI", channel_app="gpay", description="Received from Meera", ts=ts_p, counterparty_vpa="meera_hybrid@kama")
            tx_count += 1

    shg_l2_vpas = [
        ("tn_handloom@okicici", "TN Handloom Coop supplies", "5691"),
        ("chennai_equip@okaxis", "Chennai Micro-Equip spares", "5085"),
        ("aavin_booth@okicici", "Aavin Dairy Booth", "5451"),
        ("saravana_stores@okhdfc", "Saravana Stores household", "5311"),
        ("tneb_power@okaxis", "TNEB Electricity bill", "4900"),
        ("apollo_chennai@okicici", "Apollo Pharmacy Chennai", "5912"),
        ("madras_textiles@oksbi", "Madras Textiles yarn", "5691"),
        ("mylapore_grocer@okicici", "Mylapore Grocer", "5411"),
    ]
    for peer_idx, (_, sacc) in enumerate(shg_peers):
        for i in range(70):
            ts_shg = now - timedelta(days=58 - (i % 54), hours=rng.randint(8, 20), minutes=rng.randint(0, 59))
            vpa_shg, desc_shg, mcc_shg = shg_l2_vpas[(i + peer_idx * 3) % len(shg_l2_vpas)]
            if i % 4 == 0:
                _add_entry(db, sacc, amount=220000, category="deposit", channel="CASH_DEP_AGENT", channel_app="agent", description="Daily tailoring & SHG earnings", ts=ts_shg - timedelta(days=3))
            amt_shg = -rng.randint(18000, 65000)
            if sacc.balance > abs(amt_shg) + 25000:
                _add_entry(db, sacc, amount=amt_shg, category="withdrawal", channel="UPI", channel_app="gpay", description=desc_shg, ts=ts_shg, counterparty_vpa=vpa_shg, mcc=mcc_shg)

    # Occasional L2 OD draw & repayment
    _add_entry(db, acc_l2, amount=-500000, category="withdrawal", channel="INTERNAL", channel_app="app", description="Emergency OD draw in lean month", ts=now - timedelta(days=88))
    _add_entry(db, acc_l2, amount=500000, category="deposit", channel="UPI", channel_app="app", description="OD line repayment", ts=now - timedelta(days=52))
    tx_count += 2

    # Corroborated peer confirmations + self-declared cash
    db.add(CustomerConfirmation(id=deterministic_id("conf", f"{pid}:1"), payer_person_id="per_rich_arjun_01", payee_person_id=pid, amount=350000, paid_date=(now - timedelta(days=12)).date(), source_type="peer_confirmed", verifiability="corroborated"))
    db.add(CustomerConfirmation(id=deterministic_id("conf", f"{pid}:2"), payer_person_id="per_rich_shg_1", payee_person_id=pid, amount=220000, paid_date=(now - timedelta(days=24)).date(), source_type="peer_confirmed", verifiability="corroborated"))
    db.add(SelfDeclaredCash(id=deterministic_id("sdc", pid), person_id=pid, amount=250000, received_date=(now - timedelta(days=8)).date(), note="Cash delivery tips", source_type="self_declared", verifiability="unverified"))
    db.add(BureauEnquiry(id=deterministic_id("be", pid), person_id=pid, lender_id="KAMA_MFI", purpose="two_wheeler", amount_requested=4500000))
    db.add(AaConsent(id=deterministic_id("aa", pid), person_id=pid, purpose="Gig Income Verification", fi_types=["DEPOSIT"], fip_ids=["KAMA"], date_from=now - timedelta(days=180), date_to=now, status="active", expires_at=now + timedelta(days=30), approved_at=now))
    db.add(PersonTruth(person_id=pid, run_id=DEMO_RUN_ID, persona="delivery_rider", true_monthly_income_series=[1900000, 2100000, 1250000, 1300000, 2050000, 2400000], true_lean_month_floor_paise=1250000, true_obligations_paise=250000, will_default=False, months_simulated=6))
    await db.flush()
    return {"username": username, "tier": "MEDIUM", "txns": tx_count}


async def seed_fraud_profile(db, pw_hash: str) -> dict:
    """FRAUD tier: Kabir Malhotra + Shell Co + Mule Ring A & B + Circular/Mule/Cash-Stuffing."""
    now = datetime.now(UTC)
    rng = random.Random(3003)

    # 1. Intermediate Ring Mule Nodes A & B (full accounts + devices so FlowScope & Temporal Cycles work end-to-end)
    await _ensure_user(db, username="ring_helper_a", email="ring_helper_a@kama.demo", full_name="Suresh Verma (Mule A)", phone="9845900001", pw_hash=pw_hash)
    pid_r1 = "per_rich_ring_a"
    await _ensure_person(
        db, pid=pid_r1, username="ring_helper_a", full_name="Suresh Verma", dob=date(1992, 6, 11),
        state="Maharashtra", district="Mumbai", pin_code="400001",
        occupation_tag="small_shop_owner", income_pattern="mixed", kyc_level="min",
        aadhaar11="51245678911", pan="AABCV8801K",
    )
    biz_r1_id = deterministic_id("biz", f"{pid_r1}:shell")
    db.add(BusinessProfile(
        id=biz_r1_id, owner_person_id=pid_r1, legal_name="Verma Logistics Shell",
        constitution="proprietorship", entity_pan_masked="XXXXXX801K", entity_pan_hash=hash_identifier("AABCV8801K"),
        state="Maharashtra", primary_mcc="5999", declared_monthly_sales_paise=80_000_000,
        verification_status="unverified", is_synthetic=True,
    ))
    acc_r1 = await _ensure_account(db, owner="ring_helper_a", person_id=pid_r1, code="C", product="business_current", nickname="Verma Shell Current", business_id=biz_r1_id, kyc_level="min", branch="Mumbai Fort")
    db.add(UpiHandle(owner="ring_helper_a", account_id=acc_r1.id, vpa="ring_helper_a@kama", is_primary=True, status="active"))

    await _ensure_user(db, username="ring_helper_b", email="ring_helper_b@kama.demo", full_name="Neha Kapoor (Mule B)", phone="9845900002", pw_hash=pw_hash)
    pid_r2 = "per_rich_ring_b"
    await _ensure_person(
        db, pid=pid_r2, username="ring_helper_b", full_name="Neha Kapoor", dob=date(1993, 11, 2),
        state="Delhi", district="New Delhi", pin_code="110001",
        occupation_tag="small_shop_owner", income_pattern="mixed", kyc_level="min",
        aadhaar11="51245678912", pan="AABCK8802M",
    )
    acc_r2 = await _ensure_account(db, owner="ring_helper_b", person_id=pid_r2, code="B", product="regular_savings", nickname="Neha Mule Savings", kyc_level="min", branch="Delhi CP")
    db.add(UpiHandle(owner="ring_helper_b", account_id=acc_r2.id, vpa="ring_helper_b@kama", is_primary=True, status="active"))

    # 2. Main FRAUD Customer: Kabir Malhotra
    username = "kabir_fraud"
    await _ensure_user(db, username=username, email="kabir@kama.demo", full_name="Kabir Malhotra", phone="9845300003", pw_hash=pw_hash)
    pid = "per_rich_kabir_03"
    await _ensure_person(
        db, pid=pid, username=username, full_name="Kabir Malhotra", dob=date(1988, 3, 10),
        state="Maharashtra", district="Mumbai", pin_code="400001",
        occupation_tag="small_shop_owner", income_pattern="mixed", kyc_level="min",
        aadhaar11="51245678903", pan="AABCK1111P",
    )
    # Shared suspect device fingerprint between Kabir & Ring Helper A (digital footprint anomaly!)
    shared_dev = deterministic_id("dev", "shared_ring_device")
    db.add(Device(id=shared_dev, person_id=pid, fingerprint_hash=hash_identifier("shared-emu-mumbai"), os="android", is_trusted=False))

    biz_id = deterministic_id("biz", f"{pid}:kabir")
    mismatch_gst = _gstin("ZZZZZ9999Z", "27")
    db.add(BusinessProfile(
        id=biz_id, owner_person_id=pid, legal_name="Kabir Trading Co",
        constitution="proprietorship", entity_pan_masked="XXXXXX111P",
        entity_pan_hash=hash_identifier("AABCK1111P"), gstin=mismatch_gst,
        gst_state_code="27", gst_status="suspended", state="Maharashtra", primary_mcc="5999",
        declared_monthly_sales_paise=45_000_000, verification_status="mismatch", is_synthetic=True,
    ))
    if not await db.get(SimGstRegistry, mismatch_gst):
        db.add(SimGstRegistry(gstin=mismatch_gst, legal_name="Unrelated Shell Traders", state_code="27", constitution="proprietorship", status="suspended"))
    db.add(IdentityConflict(
        id=deterministic_id("conf_id", pid), conflict_type="GSTIN_PAN_MISMATCH",
        subject_id=biz_id, related_subject_id=pid,
        details={"gstin_pan": "ZZZZZ9999Z", "entity_pan_last4": "111P"},
        status="open", detected_at=now,
    ))

    acc_c = await _ensure_account(db, owner=username, person_id=pid, code="C", product="business_current", nickname="Kabir Trading Current", business_id=biz_id, kyc_level="min", branch="Mumbai Fort")
    acc_b = await _ensure_account(db, owner=username, person_id=pid, code="B", product="regular_savings", nickname="Kabir Savings", kyc_level="min", branch="Mumbai Fort")
    acc_l3 = await _ensure_account(db, owner=username, person_id=pid, code="L3", product="term_loan", nickname="Overdue MFI Loan", kyc_level="min", branch="Mumbai Fort")
    db.add(UpiHandle(owner=username, account_id=acc_c.id, vpa="kabir_fraud@kama", is_primary=True, status="active"))
    card_kabir = Card(account_id=acc_b.id, owner=username, label="Kabir Classic", last4="4419", network="RUPAY", expiry_month=5, expiry_year=2028, status="active", per_tx_limit=1500000, daily_limit=3000000)
    db.add(card_kabir)
    await db.flush()

    cp_r1 = await get_or_create_counterparty(db, counterparty_type="person", name="Suresh Verma (Verma Shell)", vpa="ring_helper_a@kama")
    cp_r2 = await get_or_create_counterparty(db, counterparty_type="person", name="Neha Kapoor (Mule B)", vpa="ring_helper_b@kama")
    cp_cdm = await get_or_create_counterparty(db, counterparty_type="merchant", name="CDM Mumbai / Andheri", mcc="6011")
    cp_retail = await get_or_create_counterparty(db, counterparty_type="person", name="Walk-in Cash/UPI", vpa="walkin@okaxis")

    tx_count = 0
    # 180 days of noisy baseline + late-night ATM/UPI + high outflow ratio (~430 baseline txns)
    for day_offset in range(180, 0, -1):
        ts = now - timedelta(days=day_offset, hours=rng.randint(10, 23))
        # Daily small UPI inflows + occasional nighttime spikes
        _add_entry(
            db, acc_c, amount=rng.randint(45000, 135000), category="deposit", channel="UPI", channel_app="app",
            description="Retail counter UPI", ts=ts,
            counterparty_id=cp_retail.id, counterparty_type="person", counterparty_vpa="walkin@okaxis",
            device_id=shared_dev, geo_lat=19.0760, geo_lon=72.8777, city="Mumbai",
        )
        tx_count += 1

        if day_offset % 2 == 0 and acc_c.balance > 90000:
            _add_entry(
                db, acc_c, amount=-rng.randint(40000, 85000), category="withdrawal", channel="ATM_WD", channel_app="atm",
                description="Late night ATM cash withdrawal", ts=ts + timedelta(hours=2),
                geo_lat=19.0760, geo_lon=72.8777, city="Mumbai",
            )
            tx_count += 1

        if day_offset % 3 == 0 and acc_b.balance > 70000:
            _add_entry(
                db, acc_b, amount=-rng.randint(25000, 60000), category="withdrawal", channel="CARD", channel_app="pos",
                description="Discretionary POS / Online spend", ts=ts + timedelta(hours=3),
                device_id=shared_dev, geo_lat=28.6139 if day_offset % 9 == 0 else 19.0760,
                geo_lon=77.2090 if day_offset % 9 == 0 else 72.8777,
                city="Delhi" if day_offset % 9 == 0 else "Mumbai",
            )
            tx_count += 1

        if day_offset % 2 == 0:
            _add_entry(
                db, acc_b, amount=rng.randint(30000, 80000), category="deposit", channel="UPI", channel_app="app",
                description="P2P inward credit", ts=ts,
                counterparty_id=cp_retail.id, counterparty_type="person",
            )
            tx_count += 1

    # Circular flow cycles in last 45 days (10 multi-hop cycles: Kabir -> Ring A -> Ring B -> Kabir within 3 hours!)
    for cyc in range(10):
        base_ts = now - timedelta(days=42 - cyc * 4, hours=2)
        amt_cycle = 5000000 + cyc * 100000
        e_in = _add_entry(
            db, acc_c, amount=amt_cycle, category="deposit", channel="UPI", channel_app="app",
            description="Circular inward from Ring B (Neha)", ts=base_ts,
            counterparty_id=cp_r2.id, counterparty_type="person", counterparty_vpa="ring_helper_b@kama",
            device_id=shared_dev, geo_lat=28.6139, geo_lon=77.2090, city="Delhi",
        )
        e_out = _add_entry(
            db, acc_c, amount=-(amt_cycle - 50000), category="withdrawal", channel="UPI", channel_app="app",
            description="Circular outward to Ring A (Verma Shell)", ts=base_ts + timedelta(hours=1),
            counterparty_id=cp_r1.id, counterparty_type="person", counterparty_vpa="ring_helper_a@kama",
            device_id=shared_dev, geo_lat=19.0760, geo_lon=72.8777, city="Mumbai",
        )
        # Mirror on intermediate mule accounts so full 3-node graph exists!
        _add_entry(db, acc_r1, amount=amt_cycle - 50000, category="deposit", channel="UPI", channel_app="app", description="Inward from Kabir Trading", ts=base_ts + timedelta(hours=1), counterparty_vpa="kabir_fraud@kama", device_id=shared_dev)
        _add_entry(db, acc_r1, amount=-(amt_cycle - 75000), category="withdrawal", channel="UPI", channel_app="app", description="Forwarding to Ring B", ts=base_ts + timedelta(hours=2), counterparty_vpa="ring_helper_b@kama", device_id=shared_dev)
        _add_entry(db, acc_r2, amount=amt_cycle - 75000, category="deposit", channel="UPI", channel_app="app", description="Inward from Ring A", ts=base_ts + timedelta(hours=2), counterparty_vpa="ring_helper_a@kama")
        _add_entry(db, acc_r2, amount=-(amt_cycle - 100000), category="withdrawal", channel="UPI", channel_app="app", description="Return leg to Kabir", ts=base_ts + timedelta(hours=3), counterparty_vpa="kabir_fraud@kama")
        await db.flush()
        db.add(TxnLabel(txn_id=e_in.id, run_id=DEMO_RUN_ID, true_class="fraud", true_subtype="circular_flow", is_fraud=True, fraud_pattern="circular_flow", fraud_group_id=f"ring_{cyc}"))
        db.add(TxnLabel(txn_id=e_out.id, run_id=DEMO_RUN_ID, true_class="fraud", true_subtype="circular_flow", is_fraud=True, fraud_pattern="circular_flow", fraud_group_id=f"ring_{cyc}"))
        tx_count += 2

    # Mule Pass-Through (FlowScope + Open Level-2 Layering: Kabir -> Ring A -> External Shell within 2h)
    for mp in range(6):
        ts_mp = now - timedelta(days=18 - mp * 3, hours=1)
        e_mp_in = _add_entry(db, acc_c, amount=3500000, category="deposit", channel="IMPS", channel_app="app", description="Bulk pass-through credit", ts=ts_mp, counterparty_id=cp_r2.id, counterparty_type="person", counterparty_vpa="ring_helper_b@kama")
        e_mp_out = _add_entry(db, acc_c, amount=-3400000, category="withdrawal", channel="IMPS", channel_app="app", description="Immediate mule sweep to Verma Shell", ts=ts_mp + timedelta(minutes=75), counterparty_id=cp_r1.id, counterparty_type="person", counterparty_vpa="ring_helper_a@kama")
        _add_entry(db, acc_r1, amount=3400000, category="deposit", channel="IMPS", channel_app="app", description="Inward sweep from Kabir Trading", ts=ts_mp + timedelta(minutes=75), counterparty_vpa="kabir_fraud@kama")
        _add_entry(db, acc_r1, amount=-3350000, category="withdrawal", channel="IMPS", channel_app="app", description="Open layering payout to Offshore Shell", ts=ts_mp + timedelta(minutes=110), counterparty_vpa="shell_exit_fx@okaxis" if mp % 2 == 0 else "hawala_hub@okicici")
        await db.flush()
        db.add(TxnLabel(txn_id=e_mp_in.id, run_id=DEMO_RUN_ID, true_class="fraud", true_subtype="mule_passthrough", is_fraud=True, fraud_pattern="mule_passthrough", fraud_group_id=f"mule_{mp}"))
        db.add(TxnLabel(txn_id=e_mp_out.id, run_id=DEMO_RUN_ID, true_class="fraud", true_subtype="mule_passthrough", is_fraud=True, fraud_pattern="mule_passthrough", fraud_group_id=f"mule_{mp}"))
        tx_count += 2

    # Level-2 Rich Fraud & Layering Expansion (last 60 days): ~150 txns across Ring A & Ring B
    for d_ring in (38, 26, 14, 5):
        ts_r = now - timedelta(days=d_ring, hours=2)
        if acc_c.balance > 2200000:
            e_r2_out = _add_entry(db, acc_c, amount=-1950000, category="withdrawal", channel="IMPS", channel_app="app", description="Rapid ring transfer to Ring Helper B", ts=ts_r, counterparty_id=cp_r2.id, counterparty_type="person", counterparty_vpa="ring_helper_b@kama")
            _add_entry(db, acc_r2, amount=1950000, category="deposit", channel="IMPS", channel_app="app", description="Inward sweep from Kabir Trading", ts=ts_r, counterparty_vpa="kabir_fraud@kama")
            await db.flush()
            db.add(TxnLabel(txn_id=e_r2_out.id, run_id=DEMO_RUN_ID, true_class="fraud", true_subtype="mule_passthrough", is_fraud=True, fraud_pattern="mule_passthrough", fraud_group_id=f"ring_b_{d_ring}"))
            tx_count += 1

    ring_exit_vpas = [
        ("shell_exit_fx@okaxis", "Offshore FX Settlement", "6012"),
        ("hawala_hub@okicici", "Hawala Clearing Desk", "6012"),
        ("dubai_remit@okaxis", "Cross-Border Remit Pool", "6051"),
        ("crypto_otc_desk@okhdfc", "OTC Digital Asset Desk", "6051"),
        ("mule_pool_north@okicici", "Mule Aggregator North", "6012"),
        ("usdt_desk@okhdfc", "USDT Peer Settlement", "6051"),
    ]
    ring_camo_vpas = [
        ("tea_stall_andheri@okicici", "Andheri Tea & Snacks", "5814"),
        ("jio_prepaid@okaxis", "Jio Mobile Recharge", "4814"),
    ]
    for r_idx, racc in enumerate((acc_r1, acc_r2)):
        for i in range(75):
            ts_l2r = now - timedelta(days=56 - (i % 52), hours=rng.randint(1, 22), minutes=rng.randint(0, 45))
            if i % 5 != 4:
                # Rapid mule split / layering burst (inflow followed within 35-95 mins by 88-96% outflow)
                in_amt = rng.randint(450000, 950000)
                _add_entry(db, racc, amount=in_amt, category="deposit", channel="IMPS", channel_app="app", description="Layering inbound tranche", ts=ts_l2r, counterparty_vpa="mule_feeder_west@okaxis")
                out_amt = -int(in_amt * rng.uniform(0.88, 0.96))
                vpa_e, desc_e, mcc_e = ring_exit_vpas[(i + r_idx * 2) % len(ring_exit_vpas)]
                _add_entry(db, racc, amount=out_amt, category="withdrawal", channel="IMPS", channel_app="app", description=f"{desc_e} #{i}", ts=ts_l2r + timedelta(minutes=rng.randint(35, 95)), counterparty_vpa=vpa_e, mcc=mcc_e)
            else:
                # Camouflage retail UPI spend
                vpa_c, desc_c, mcc_c = ring_camo_vpas[i % len(ring_camo_vpas)]
                if racc.balance > 25000:
                    _add_entry(db, racc, amount=-rng.randint(2500, 12000), category="withdrawal", channel="UPI", channel_app="gpay", description=desc_c, ts=ts_l2r, counterparty_vpa=vpa_c, mcc=mcc_c)

    # Pre-loan cash stuffing / smurfing in last 21 days (round-amount CDM deposits just below Rs 50k PAN threshold)
    for k in range(12):
        ts_c = now - timedelta(days=20 - k, hours=rng.randint(1, 4))
        amt_stuff = 4900000 if k % 2 == 0 else 2500000
        e_stuff = _add_entry(
            db, acc_b, amount=amt_stuff, category="deposit", channel="CASH_DEP_CDM", channel_app="cdm",
            description="Round-amount CDM cash deposit (smurfing)", ts=ts_c,
            counterparty_id=cp_cdm.id, counterparty_type="merchant", mcc="6011",
            geo_lat=19.0760, geo_lon=72.8777, city="Mumbai",
        )
        await db.flush()
        db.add(TxnLabel(txn_id=e_stuff.id, run_id=DEMO_RUN_ID, true_class="fraud", true_subtype="cash_stuffing", is_fraud=True, fraud_pattern="cash_stuffing"))
        tx_count += 1

    # Overdue loan (DPD 45) + Unpaid CardStatement + 6 Bureau Enquiries
    kama_mfi = await db.scalar(select(Institution).where(Institution.code == "KAMA_MFI"))
    lender_id = kama_mfi.id if kama_mfi else deterministic_id("inst", "KAMA_MFI")
    loan_id = deterministic_id("loan", f"{pid}:bad")
    db.add(Loan(
        id=loan_id, person_id=pid, loan_account_id=acc_l3.id, disbursal_account_id=acc_b.id,
        lender_id=lender_id, loan_type="personal", lender_type="nbfc",
        principal=3000000, rate_bps=1800, tenure_months=12, emi_amount=275000, outstanding=2400000,
        dpd=45, dpd_bucket="31-60", status="active", disbursed_on=(now - timedelta(days=150)).date(),
    ))
    db.add(CardStatement(
        id=deterministic_id("cstmt", f"{pid}:overdue"), card_id=card_kabir.id,
        cycle_date=(now - timedelta(days=35)).date(), due_date=(now - timedelta(days=15)).date(),
        total_due=1850000, min_due=92500, paid_amount=0, status="overdue",
    ))
    db.add(BureauTradeline(id=deterministic_id("bt", pid), person_id=pid, loan_id=loan_id, sanctioned_limit=3000000, current_balance=2400000, dpd_bucket="31-60"))
    for eq in range(6):
        db.add(BureauEnquiry(id=deterministic_id("be", f"{pid}:{eq}"), person_id=pid, lender_id="KAMA_MFI", purpose="personal", amount_requested=5000000))
    db.add(AaConsent(id=deterministic_id("aa", pid), person_id=pid, purpose="Loan Application", fi_types=["DEPOSIT"], fip_ids=["KAMA"], date_from=now - timedelta(days=180), date_to=now, status="active", expires_at=now + timedelta(days=30), approved_at=now))
    db.add(PersonTruth(person_id=pid, run_id=DEMO_RUN_ID, persona="small_shop_owner", true_monthly_income_series=[1400000] * 6, true_lean_month_floor_paise=900000, true_obligations_paise=367500, will_default=True, months_simulated=6))
    await db.flush()
    return {"username": username, "tier": "FRAUD", "txns": tx_count}


async def main() -> None:
    pw_hash = passwords.hash(DEMO_PASSWORD)
    async with Session() as db:
        await seed_institutions_and_points(db)
        await _cleanup_demo_data(db)
        res = [
            await seed_good_profile(db, pw_hash),
            await seed_medium_profile(db, pw_hash),
            await seed_fraud_profile(db, pw_hash),
        ]
        await db.commit()
        rec = await reconcile_ledger(db)
        print("Reconciliation:", rec)
        for row in res:
            print(f"Seeded {row['tier']}: username={row['username']} | txns={row['txns']}")


if __name__ == "__main__":
    asyncio.run(main())
