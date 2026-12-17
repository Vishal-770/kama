from fastapi import APIRouter

from app.controllers.banking import Key
from app.dependencies.auth import DB, Current
from app.services import external_transfers as service
from app.views.external_transfers import (
    ExternalTransferCreate,
    ExternalTransferInfo,
    IfscDetails,
)

router = APIRouter(tags=["external-transfers"])


@router.get("/external-banks/ifsc/{code}", response_model=IfscDetails)
async def get_ifsc(code: str, current: Current):
    return service.lookup_ifsc(code)


@router.post(
    "/external-transfers", response_model=ExternalTransferInfo, status_code=201
)
async def send_external(
    body: ExternalTransferCreate, key: Key, current: Current, db: DB
):
    return await service.create_external_transfer(db, current.username, key, body)


@router.get("/external-transfers", response_model=list[ExternalTransferInfo])
async def list_external(current: Current, db: DB):
    return await service.list_external_transfers(db, current.username)
