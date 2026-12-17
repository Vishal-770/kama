from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.controllers.banking import ID, Pagination, paginate
from app.dependencies.auth import DB, Current
from app.models import Account, Statement
from app.services.banking import owned
from app.services.statements import render_csv, render_pdf, snapshot
from app.views.banking import Page
from app.views.statements import RequestStatement, StatementInfo

router = APIRouter(tags=["statements"])


@router.post("/accounts/{id}/statements", status_code=201, response_model=StatementInfo)
async def generate(id: ID, body: RequestStatement, current: Current, db: DB):
    opening, entries, closing = await snapshot(db, current.username, id, body)
    render = render_pdf if body.format == "pdf" else render_csv
    content = await run_in_threadpool(render, id, body, opening, entries, closing)
    statement = Statement(
        account_id=id,
        **body.model_dump(),
        status="ready",
        content=content,
        opening_balance=opening,
        closing_balance=closing,
    )
    db.add(statement)
    await db.commit()
    return statement


@router.get("/accounts/{id}/statements", response_model=Page[StatementInfo])
async def statements(
    id: ID, filters: Annotated[Pagination, Query()], current: Current, db: DB
):
    await owned(db, current.username, id)
    return await paginate(
        db, select(Statement).where(Statement.account_id == id), Statement, filters
    )


@router.get(
    "/statements/{id}/download",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}, "text/csv": {}}}},
)
async def download(id: ID, current: Current, db: DB):
    row = (
        await db.execute(
            select(Statement.format, Statement.content)
            .join(Account)
            .where(
                Statement.id == id,
                Account.owner == current.username,
                Account.currency == "INR",
                Statement.status == "ready",
            )
        )
    ).first()
    if not row:
        raise HTTPException(404, "Statement not found")
    extension, content = row
    return Response(
        content,
        media_type="application/pdf" if extension == "pdf" else "text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="kama-{id}.{extension}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
