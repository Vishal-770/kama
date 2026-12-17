from typing import Literal

from fastapi import APIRouter, Query

from app.controllers.banking import ID, Key
from app.dependencies.auth import DB, Current
from app.services import payment_requests as service
from app.views.payment_requests import (
    PaymentRequestCreate,
    PaymentRequestInfo,
    PaymentRequestPay,
)

router = APIRouter(prefix="/payment-requests", tags=["payment-requests"])


@router.post("", response_model=PaymentRequestInfo, status_code=201)
async def create_request(body: PaymentRequestCreate, current: Current, db: DB):
    return await service.create_payment_request(db, current.username, body)


@router.get("", response_model=list[PaymentRequestInfo])
async def list_requests(
    current: Current,
    db: DB,
    role: Literal["requester", "payer"] | None = Query(default=None),
    status: str | None = Query(default=None, max_length=16),
):
    return await service.list_payment_requests(
        db, current.username, role=role, status=status
    )


@router.post("/{id}/pay", response_model=PaymentRequestInfo)
async def pay_request(
    id: ID, body: PaymentRequestPay, key: Key, current: Current, db: DB
):
    return await service.pay_payment_request(db, current.username, id, key, body)


@router.post("/{id}/decline", response_model=PaymentRequestInfo)
async def decline_request(id: ID, current: Current, db: DB):
    return await service.decline_payment_request(db, current.username, id)


@router.post("/{id}/cancel", response_model=PaymentRequestInfo)
async def cancel_request(id: ID, current: Current, db: DB):
    return await service.cancel_payment_request(db, current.username, id)
