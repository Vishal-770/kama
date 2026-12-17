from fastapi import APIRouter, Query

from app.controllers.banking import ID, Key
from app.dependencies.auth import DB, Current
from app.services import upi as service
from app.views.banking import TransferInfo
from app.views.upi import (
    UpiHandleCreate,
    UpiHandleInfo,
    UpiPay,
    UpiQrCreate,
    UpiQrParsed,
    UpiQrParseRequest,
    UpiQrPayload,
    UpiResolution,
)

router = APIRouter(prefix="/upi", tags=["upi"])


@router.post("/handles", response_model=UpiHandleInfo, status_code=201)
async def create_handle(body: UpiHandleCreate, current: Current, db: DB):
    return await service.register_handle(db, current.username, body)


@router.get("/handles", response_model=list[UpiHandleInfo])
async def list_handles(current: Current, db: DB):
    return await service.list_handles(db, current.username)


@router.patch("/handles/{id}/primary", response_model=UpiHandleInfo)
async def set_primary(id: ID, current: Current, db: DB):
    return await service.set_primary_handle(db, current.username, id)


@router.delete("/handles/{id}", status_code=204)
async def delete_handle(id: ID, current: Current, db: DB):
    await service.delete_handle(db, current.username, id)


@router.get("/resolve", response_model=UpiResolution)
async def resolve_vpa(current: Current, db: DB, vpa: str = Query(min_length=7, max_length=80)):
    return await service.resolve_vpa(db, vpa)


@router.post("/qr", response_model=UpiQrPayload)
async def generate_qr(body: UpiQrCreate, current: Current, db: DB):
    return await service.generate_qr(db, current.username, body)


@router.post("/qr/parse", response_model=UpiQrParsed)
async def parse_qr(body: UpiQrParseRequest, current: Current, db: DB):
    return await service.parse_qr(db, body.uri)


@router.post("/pay", response_model=TransferInfo, status_code=201)
async def pay_upi(body: UpiPay, key: Key, current: Current, db: DB):
    return await service.pay_upi(db, current.username, key, body)
