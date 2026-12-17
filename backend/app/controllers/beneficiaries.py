from fastapi import APIRouter, HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from app.controllers.banking import ID
from app.dependencies.auth import DB, Current
from app.models import Account, Beneficiary
from app.views.banking import Rename
from app.views.beneficiaries import SavedRecipient, SaveRecipient

router = APIRouter(prefix="/beneficiaries", tags=["beneficiaries"])


def saved(actor):
    return (
        select(Beneficiary, Account)
        .join(Account)
        .where(Beneficiary.owner == actor, Account.currency == "INR")
    )


def public(link, account):
    return SavedRecipient(
        id=link.id,
        recipient_account_id=account.id,
        username=account.owner,
        masked_account_number="****" + account.account_number.hex[-4:],
        nickname=link.nickname,
        status=account.status,
        created_at=link.created_at,
    )


async def lookup(db, actor, id):
    row = (await db.execute(saved(actor).where(Beneficiary.id == id))).first()
    if not row:
        raise HTTPException(404, "Beneficiary not found")
    return public(*row)


@router.post("", status_code=201, response_model=SavedRecipient)
async def save(body: SaveRecipient, current: Current, db: DB):
    target = await db.scalar(
        select(Account)
        .where(
            Account.id == body.recipient_account_id,
            Account.owner == body.username.lower(),
            Account.owner != current.username,
            Account.currency == "INR",
            Account.status == "active",
        )
        .with_for_update()
    )
    if not target:
        raise HTTPException(404, "Recipient unavailable")
    link = await db.scalar(
        insert(Beneficiary)
        .values(
            owner=current.username,
            recipient_account_id=target.id,
            nickname=body.nickname,
        )
        .on_conflict_do_nothing()
        .returning(Beneficiary)
    )
    if not link:
        raise HTTPException(409, "Recipient already saved")
    await db.commit()
    return public(link, target)


@router.get("", response_model=list[SavedRecipient])
async def beneficiaries(current: Current, db: DB):
    rows = await db.execute(saved(current.username).order_by(Beneficiary.id.desc()))
    return [public(*row) for row in rows]


@router.get("/{id}", response_model=SavedRecipient)
async def beneficiary(id: ID, current: Current, db: DB):
    return await lookup(db, current.username, id)


@router.patch("/{id}", response_model=SavedRecipient)
async def rename(id: ID, body: Rename, current: Current, db: DB):
    await db.execute(
        update(Beneficiary)
        .where(Beneficiary.id == id, Beneficiary.owner == current.username)
        .values(nickname=body.nickname)
    )
    result = await lookup(db, current.username, id)
    await db.commit()
    return result


@router.delete("/{id}", status_code=204)
async def remove(id: ID, current: Current, db: DB):
    removed = await db.scalar(
        delete(Beneficiary)
        .where(Beneficiary.id == id, Beneficiary.owner == current.username)
        .returning(Beneficiary.id)
    )
    if removed is None:
        raise HTTPException(404, "Beneficiary not found")
    await db.commit()
