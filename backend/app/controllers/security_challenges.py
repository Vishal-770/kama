from uuid import UUID

from fastapi import APIRouter

from app.dependencies.auth import DB, Current
from app.services import security_challenges as service
from app.views.security_challenges import (
    ChallengeCreate,
    ChallengeInfo,
    ChallengeVerify,
    PinSet,
    PinStatus,
)

router = APIRouter(prefix="/auth", tags=["security"])


@router.get("/transaction-pin", response_model=PinStatus)
async def pin_status(current: Current, db: DB):
    return await service.get_pin_status(db, current.username)


@router.put("/transaction-pin", response_model=PinStatus)
async def set_pin(body: PinSet, current: Current, db: DB):
    return await service.set_transaction_pin(db, current.username, body)


@router.post("/challenges", response_model=ChallengeInfo, status_code=201)
async def create_challenge(body: ChallengeCreate, current: Current, db: DB):
    return await service.create_challenge(db, current.username, body)


@router.post("/challenges/{id}/verify", response_model=ChallengeInfo)
async def verify_challenge(id: UUID, body: ChallengeVerify, current: Current, db: DB):
    return await service.verify_challenge(db, current.username, id, body)
