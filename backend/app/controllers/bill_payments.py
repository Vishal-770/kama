from typing import Literal

from fastapi import APIRouter, Query

from app.controllers.banking import Key
from app.dependencies.auth import DB, Current
from app.services import bill_payments as service
from app.views.bill_payments import BillPayCreate, BillPaymentInfo, BillerInfo

router = APIRouter(prefix="/bills", tags=["bills"])


@router.get("/billers", response_model=list[BillerInfo])
async def list_billers(
    current: Current,
    category: Literal["electricity", "mobile", "broadband", "dth", "gas", "water"]
    | None = Query(default=None),
):
    return service.list_billers(category)


@router.post("/pay", response_model=BillPaymentInfo, status_code=201)
async def pay_bill(body: BillPayCreate, key: Key, current: Current, db: DB):
    return await service.pay_bill(db, current.username, key, body)


@router.get("/payments", response_model=list[BillPaymentInfo])
async def list_payments(current: Current, db: DB):
    return await service.list_bill_payments(db, current.username)
