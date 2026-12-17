from fastapi import APIRouter, Query

from app.controllers.banking import ID, Key
from app.dependencies.auth import DB, Current
from app.services import mandates as service
from app.views.mandates import MandateCreate, MandateExecute, MandateInfo

router = APIRouter(prefix="/mandates", tags=["mandates"])


@router.post("", response_model=MandateInfo, status_code=201)
async def create_mandate(body: MandateCreate, current: Current, db: DB):
    return await service.create_mandate(db, current.username, body)


@router.get("", response_model=list[MandateInfo])
async def list_mandates(
    current: Current,
    db: DB,
    status: str | None = Query(default=None, max_length=16),
):
    return await service.list_mandates(db, current.username, status=status)


@router.post("/{id}/pause", response_model=MandateInfo)
async def pause_mandate(id: ID, current: Current, db: DB):
    return await service.transition_mandate(db, current.username, id, "paused")


@router.post("/{id}/resume", response_model=MandateInfo)
async def resume_mandate(id: ID, current: Current, db: DB):
    return await service.transition_mandate(db, current.username, id, "active")


@router.post("/{id}/revoke", response_model=MandateInfo)
async def revoke_mandate(id: ID, current: Current, db: DB):
    return await service.transition_mandate(db, current.username, id, "revoked")


@router.post("/{id}/execute", response_model=MandateInfo)
async def execute_mandate(
    id: ID, body: MandateExecute, key: Key, current: Current, db: DB
):
    return await service.execute_mandate(db, current.username, id, key, body)
