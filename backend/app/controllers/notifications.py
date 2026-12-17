from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select, update

from app.controllers.banking import ID, Pagination, paginate
from app.dependencies.auth import DB, Current
from app.models import Notification
from app.views.banking import Page
from app.views.notifications import Alert, Unread

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=Page[Alert])
async def alerts(filters: Annotated[Pagination, Query()], current: Current, db: DB):
    query = select(Notification).where(Notification.recipient == current.username)
    return await paginate(db, query, Notification, filters)


@router.get("/unread-count", response_model=Unread)
async def unread(current: Current, db: DB):
    count = await db.scalar(
        select(func.count())
        .select_from(Notification)
        .where(
            Notification.recipient == current.username, Notification.read_at.is_(None)
        )
    )
    return Unread(count=count)


@router.patch("/{id}/read", response_model=Alert)
async def mark_read(id: ID, current: Current, db: DB):
    alert = await db.scalar(
        update(Notification)
        .where(Notification.id == id, Notification.recipient == current.username)
        .values(read_at=func.coalesce(Notification.read_at, func.now()))
        .returning(Notification)
    )
    if not alert:
        raise HTTPException(404, "Notification not found")
    await db.commit()
    return alert


@router.post("/read-all", status_code=204)
async def read_all(current: Current, db: DB):
    await db.execute(
        update(Notification)
        .where(
            Notification.recipient == current.username, Notification.read_at.is_(None)
        )
        .values(read_at=func.now())
    )
    await db.commit()
