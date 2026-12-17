from __future__ import annotations

import hashlib
import re
from datetime import date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config_loader import get_config
from app.core.security import settings
from app.models import (
    Account,
    BusinessProfile,
    BusinessRegistration,
    BusinessRole,
    IdentityConflict,
    IdentityDocument,
    Person,
    SimCompanyRegistry,
    SimGstRegistry,
    SimIdRegistry,
    SimPanRegistry,
    SimUdyamRegistry,
)
from app.services.banking import Rejected, audit, owned
from app.services.clock import clock
from app.services.v3_foundations import deterministic_id, get_or_create_person

# Verhoeff tables for Aadhaar-type check digit validation
_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]
_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9]
_GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def verhoeff_check_digit(num_without_check: str) -> str:
    c = 0
    for i, ch in enumerate(reversed(num_without_check)):
        c = _D[c][_P[(i + 1) % 8][int(ch)]]
    return str(_INV[c])


def gstin_check_char(first_14: str) -> str:
    total = 0
    for idx, ch in enumerate(first_14):
        code = _GST_CHARS.index(ch)
        factor = 1 if idx % 2 == 0 else 2
        prod = code * factor
        total += (prod // 36) + (prod % 36)
    rem = total % 36
    return _GST_CHARS[(36 - rem) % 36]


def mask_identifier(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) <= 4:
        return "*" * len(cleaned)
    return "*" * (len(cleaned) - 4) + cleaned[-4:]


def hash_identifier(value: str) -> str:
    salt = settings.identifier_hash_salt
    return hashlib.sha256(f"{salt}:{value.strip().upper()}".encode()).hexdigest()


def validate_aadhaar_type(
    value: str | None, *, allow_synthetic_prefix: bool | None = None
) -> dict[str, Any]:
    if not value or not isinstance(value, str):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    norm = re.sub(r"\s+", "", value)
    if not re.fullmatch(r"\d{12}", norm):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    if allow_synthetic_prefix is None:
        allow_synthetic_prefix = bool(get_config("identity_requirements")["allow_synthetic_prefix"])
    if not allow_synthetic_prefix and norm[0] in ("0", "1"):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    if verhoeff_check_digit(norm[:-1]) != norm[-1]:
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    return {"valid": True, "reason_code": None, "normalized_value": norm}


def validate_pan(value: str | None) -> dict[str, Any]:
    if not value or not isinstance(value, str):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    norm = value.strip().upper()
    if not re.fullmatch(r"[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z]", norm):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    return {"valid": True, "reason_code": None, "normalized_value": norm}


def validate_gstin(value: str | None) -> dict[str, Any]:
    if not value or not isinstance(value, str):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    norm = value.strip().upper()
    if not re.fullmatch(r"(0[1-9]|[12]\d|3[0-8])[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]", norm):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    if gstin_check_char(norm[:14]) != norm[14]:
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    return {"valid": True, "reason_code": None, "normalized_value": norm}


def validate_udyam(value: str | None) -> dict[str, Any]:
    if not value or not isinstance(value, str):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    norm = value.strip().upper()
    if not re.fullmatch(r"UDYAM-[A-Z]{2}-\d{2}-\d{7}", norm):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    return {"valid": True, "reason_code": None, "normalized_value": norm}


def validate_cin(value: str | None) -> dict[str, Any]:
    if not value or not isinstance(value, str):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    norm = value.strip().upper()
    if not re.fullmatch(r"[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}", norm):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    return {"valid": True, "reason_code": None, "normalized_value": norm}


def validate_llpin(value: str | None) -> dict[str, Any]:
    if not value or not isinstance(value, str):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    norm = value.strip().upper()
    if not re.fullmatch(r"[A-Z]{3}-\d{4}", norm):
        return {"valid": False, "reason_code": "IDENTIFIER_FORMAT_INVALID", "normalized_value": None}
    return {"valid": True, "reason_code": None, "normalized_value": None}


async def add_identity_document(
    db: AsyncSession,
    actor: str,
    *,
    doc_type: str,
    number: str,
    name_on_document: str,
    dob_on_document: date | None = None,
    issuer_state: str | None = None,
    is_primary_proof: bool = False,
) -> IdentityDocument:
    if doc_type == "aadhaar_type_id":
        res = validate_aadhaar_type(number)
        if not res["valid"]:
            raise Rejected(422, "IDENTIFIER_FORMAT_INVALID: Invalid Aadhaar-type ID")
        norm = res["normalized_value"]
    elif doc_type == "pan":
        res = validate_pan(number)
        if not res["valid"]:
            raise Rejected(422, "IDENTIFIER_FORMAT_INVALID: Invalid PAN format")
        norm = res["normalized_value"]
    else:
        norm = number.strip()
        if len(norm) < 4:
            raise Rejected(422, "IDENTIFIER_FORMAT_INVALID")

    person = await get_or_create_person(db, actor)
    num_hash = hash_identifier(norm)

    # Check duplicate identity hash across other persons
    dup = await db.scalar(
        select(IdentityDocument).where(
            IdentityDocument.number_hash == num_hash,
            IdentityDocument.person_id != person.id,
        )
    )
    if dup:
        ctype = "DUPLICATE_PAN" if doc_type == "pan" else "DUPLICATE_ID_HASH"
        db.add(
            IdentityConflict(
                id=deterministic_id("conf", f"{ctype}:{person.id}:{dup.person_id}"),
                conflict_type=ctype,
                subject_id=person.id,
                related_subject_id=dup.person_id,
                details={"doc_type": doc_type},
                status="open",
                detected_at=clock.now(),
            )
        )

    doc = IdentityDocument(
        id=deterministic_id("doc", f"{person.id}:{doc_type}:{num_hash[:12]}"),
        person_id=person.id,
        doc_type=doc_type,
        number_last4=norm[-4:],
        number_hash=num_hash,
        issuer_state=issuer_state,
        name_on_document=name_on_document,
        dob_on_document=dob_on_document,
        verification_status="format_valid",
        is_primary_proof=is_primary_proof,
        is_synthetic=True,
    )
    db.add(doc)
    audit(db, actor, "identity_doc_add", 0)
    await db.commit()
    await db.refresh(doc)
    return doc


async def verify_identity_document(
    db: AsyncSession, actor: str, doc_id: str
) -> IdentityDocument:
    person = await get_or_create_person(db, actor)
    doc = await db.scalar(
        select(IdentityDocument).where(
            IdentityDocument.id == doc_id, IdentityDocument.person_id == person.id
        )
    )
    if not doc:
        raise Rejected(404, "Identity document not found")

    if doc.doc_type == "pan":
        reg = await db.get(SimPanRegistry, doc.number_hash)
    elif doc.doc_type == "aadhaar_type_id":
        reg = await db.get(SimIdRegistry, doc.number_hash)
    else:
        reg = None

    if not reg:
        doc.verification_status = "simulated_verified"
        doc.verified_at = clock.now()
        doc.verification_source = "simulated_registry"
    elif reg.status != "active":
        doc.verification_status = "rejected"
    else:
        reg_name = getattr(reg, "registered_name", getattr(reg, "name", "")).lower()
        doc.verification_status = (
            "simulated_verified"
            if reg_name == doc.name_on_document.strip().lower()
            else "mismatch"
        )
        doc.verified_at = clock.now()
        doc.verification_source = "simulated_registry"

    audit(db, actor, "identity_doc_verify", 0)
    await db.commit()
    await db.refresh(doc)
    return doc


async def create_business_profile(
    db: AsyncSession,
    actor: str,
    *,
    legal_name: str,
    trade_name: str | None,
    constitution: str,
    entity_pan: str | None = None,
    gstin: str | None = None,
    udyam_number: str | None = None,
    cin: str | None = None,
    state: str | None = None,
    primary_mcc: str | None = None,
    declared_monthly_sales_paise: int | None = None,
) -> BusinessProfile:
    person = await get_or_create_person(db, actor)
    pan_masked = None
    pan_hash = None
    pan_norm = None
    if entity_pan:
        p = validate_pan(entity_pan)
        if not p["valid"]:
            raise Rejected(422, "IDENTIFIER_FORMAT_INVALID: Invalid entity PAN")
        pan_norm = p["normalized_value"]
        pan_masked = mask_identifier(pan_norm)
        pan_hash = hash_identifier(pan_norm)

    gst_norm = None
    gst_state = None
    if gstin:
        g = validate_gstin(gstin)
        if not g["valid"]:
            raise Rejected(422, "IDENTIFIER_FORMAT_INVALID: Invalid GSTIN")
        gst_norm = g["normalized_value"]
        gst_state = gst_norm[:2]

    if udyam_number and not validate_udyam(udyam_number)["valid"]:
        raise Rejected(422, "IDENTIFIER_FORMAT_INVALID: Invalid Udyam number")
    if cin and not validate_cin(cin)["valid"]:
        raise Rejected(422, "IDENTIFIER_FORMAT_INVALID: Invalid CIN")

    now = clock.now()
    bid = deterministic_id("biz", f"{person.id}:{legal_name}:{now.isoformat()}")
    biz = BusinessProfile(
        id=bid,
        owner_person_id=person.id,
        legal_name=legal_name,
        trade_name=trade_name,
        constitution=constitution,
        entity_pan_masked=pan_masked,
        entity_pan_hash=pan_hash,
        gstin=gst_norm,
        gst_registration_type="regular" if gst_norm else "unregistered",
        gst_state_code=gst_state,
        gst_status="active" if gst_norm else None,
        udyam_number=udyam_number.upper() if udyam_number else None,
        cin=cin.upper() if cin else None,
        state=state,
        primary_mcc=primary_mcc,
        declared_monthly_sales_paise=declared_monthly_sales_paise,
        started_on=now.date(),
        verification_status="format_valid",
        is_synthetic=True,
        created_at=now,
    )
    db.add(biz)
    await db.flush()

    if gst_norm and pan_norm and gst_norm[2:12] != pan_norm:
        db.add(
            IdentityConflict(
                id=deterministic_id("conf", f"GSTIN_PAN_MISMATCH:{bid}"),
                conflict_type="GSTIN_PAN_MISMATCH",
                subject_id=bid,
                related_subject_id=person.id,
                details={"gstin_pan": gst_norm[2:12], "entity_pan_last4": pan_norm[-4:]},
                status="open",
                detected_at=now,
            )
        )

    db.add(
        BusinessRole(
            id=deterministic_id("role", f"{bid}:{person.id}"),
            business_id=bid,
            person_id=person.id,
            role="proprietor" if constitution in ("individual", "proprietorship") else "authorized_signatory",
            share_percent=100,
            appointed_on=now.date(),
        )
    )
    audit(db, actor, "business_create", 0)
    await db.commit()
    await db.refresh(biz)
    return biz
