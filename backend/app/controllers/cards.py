from fastapi import APIRouter

from app.controllers.banking import ID, Key
from app.dependencies.auth import DB, Current
from app.services import cards as service
from app.views.banking import Transaction
from app.views.cards import CardCreate, CardInfo, CardLimitsUpdate, CardPurchase

router = APIRouter(prefix="/cards", tags=["cards"])


@router.post("", response_model=CardInfo, status_code=201)
async def create_card(body: CardCreate, current: Current, db: DB):
    return await service.create_card(db, current.username, body)


@router.get("", response_model=list[CardInfo])
async def list_cards(current: Current, db: DB):
    return await service.list_cards(db, current.username)


@router.post("/{id}/freeze", response_model=CardInfo)
async def freeze_card(id: ID, current: Current, db: DB):
    return await service.transition_card(db, current.username, id, "frozen")


@router.post("/{id}/unfreeze", response_model=CardInfo)
async def unfreeze_card(id: ID, current: Current, db: DB):
    return await service.transition_card(db, current.username, id, "active")


@router.post("/{id}/close", response_model=CardInfo)
async def close_card(id: ID, current: Current, db: DB):
    return await service.transition_card(db, current.username, id, "closed")


@router.patch("/{id}/limits", response_model=CardInfo)
async def update_limits(
    id: ID, body: CardLimitsUpdate, current: Current, db: DB
):
    return await service.update_card_limits(db, current.username, id, body)


@router.post("/{id}/purchases", response_model=Transaction, status_code=201)
async def purchase(id: ID, body: CardPurchase, key: Key, current: Current, db: DB):
    return await service.purchase_with_card(db, current.username, id, key, body)
