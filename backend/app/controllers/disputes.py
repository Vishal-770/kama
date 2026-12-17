from fastapi import APIRouter

from app.controllers.banking import ID
from app.dependencies.auth import DB, Current
from app.services import disputes as service
from app.views.disputes import DisputeCreate, DisputeInfo, DisputeResolve

router = APIRouter(prefix="/disputes", tags=["disputes"])


@router.post("", response_model=DisputeInfo, status_code=201)
async def create_dispute(body: DisputeCreate, current: Current, db: DB):
    return await service.create_dispute(db, current.username, body)


@router.get("", response_model=list[DisputeInfo])
async def list_disputes(current: Current, db: DB):
    return await service.list_disputes(db, current.username)


@router.post("/{id}/resolve", response_model=DisputeInfo)
async def resolve_dispute(
    id: ID, body: DisputeResolve, current: Current, db: DB
):
    return await service.resolve_dispute(db, current.username, id, body)
