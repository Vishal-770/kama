import logging
import secrets
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from app.core import security
from app.dependencies.auth import DB, Current, unauthorized
from app.models import LoginSession, RefreshToken, User
from app.views.auth import (
    Client,
    Login,
    PasswordChange,
    Profile,
    Refresh,
    Register,
    SessionInfo,
    Tokens,
)

logger = logging.getLogger("kama.auth")
COOKIE = "__Host-kama_refresh"


ALLOWED_ORIGINS = {
    "http://localhost:1420",
    "http://localhost:5173",
    "http://tauri.localhost",
    "https://tauri.localhost",
}


async def protect(request: Request, response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    origin = request.headers.get("origin")
    if origin and origin not in {
        security.settings.web_origin,
        str(request.base_url).rstrip("/"),
        *ALLOWED_ORIGINS,
    }:
        raise HTTPException(403, "Origin not allowed")


router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(protect)])
ClientHeader = Annotated[Client, Header(alias="X-Client-Type")]


async def limit(request: Request) -> None:
    if security.rate_limited(request.client.host if request.client else "unknown"):
        raise HTTPException(429, "Try again later", headers={"Retry-After": "60"})


def clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict")


async def issue(db: DB, session: LoginSession, response: Response) -> Tokens:
    token = secrets.token_urlsafe(48)
    db.add(RefreshToken(session_id=session.id, digest=security.digest(token)))
    access = security.access_token(session.username, session.id)
    await db.commit()
    if session.client == "web":
        remaining = int((session.expires_at - datetime.now(UTC)).total_seconds())
        response.set_cookie(
            COOKIE,
            token,
            max_age=remaining,
            secure=True,
            httponly=True,
            samesite="strict",
        )
    return Tokens(
        access_token=access,
        expires_in=security.ACCESS_SECONDS,
        refresh_token=token if session.client == "mobile" else None,
    )


@router.post(
    "/register", status_code=201, response_model=Profile, dependencies=[Depends(limit)]
)
async def register(body: Register, db: DB):
    user = User(
        username=body.username.lower(),
        email=body.email.lower(),
        password_hash=await run_in_threadpool(
            security.passwords.hash, body.password.get_secret_value()
        ),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        if getattr(exc.orig, "sqlstate", None) != "23505":
            raise
        raise HTTPException(409, "Username or email unavailable") from None
    logger.info("User registered: %s", user.username)
    return user


@router.post(
    "/login",
    response_model=Tokens,
    response_model_exclude_none=True,
    dependencies=[Depends(limit)],
)
async def login(
    body: Login, client: ClientHeader, request: Request, response: Response, db: DB
):
    identifier = body.identifier.strip().lower()
    field = User.email if "@" in identifier else User.username
    user = await db.scalar(select(User).where(field == identifier).with_for_update())
    valid = await run_in_threadpool(
        security.passwords.verify,
        body.password.get_secret_value(),
        user.password_hash if user else security.dummy_hash,
    )
    if not user or not valid:
        logger.warning("Login rejected")
        raise unauthorized()
    session = LoginSession(
        username=user.username,
        client=client,
        user_agent=request.headers.get("user-agent", "")[:512],
        client_ip=request.client.host if request.client else None,
        expires_at=datetime.now(UTC) + security.SESSION_LIFETIME,
    )
    db.add(session)
    await db.flush()
    result = await issue(db, session, response)
    logger.info("Login succeeded: %s (%s)", user.username, client)
    return result


@router.post("/refresh", response_model=Tokens, response_model_exclude_none=True)
async def refresh(
    client: ClientHeader,
    request: Request,
    response: Response,
    db: DB,
    body: Refresh | None = None,
):
    if client == "web":
        token = request.cookies.get(COOKIE)
    else:
        token = body.refresh_token.get_secret_value() if body else None
    if not token:
        raise unauthorized()
    # Serialize concurrent refreshes and keep consumed digests for replay detection.
    row = (
        await db.execute(
            select(RefreshToken, LoginSession)
            .join(LoginSession)
            .where(
                RefreshToken.digest == security.digest(token),
                LoginSession.client == client,
                LoginSession.is_revoked.is_(False),
                LoginSession.expires_at > func.now(),
            )
            .with_for_update()
        )
    ).one_or_none()
    if not row:
        raise unauthorized()
    previous, session = row
    if previous.used:
        session.is_revoked = True
        await db.commit()
        logger.warning("Refresh token reuse: %s", session.username)
        raise unauthorized()
    previous.used = True
    return await issue(db, session, response)


@router.get("/me", response_model=Profile)
async def me(current: Current, db: DB):
    return await db.get(User, current.username)


@router.get("/sessions", response_model=list[SessionInfo])
async def sessions(current: Current, db: DB):
    return (
        await db.scalars(
            select(LoginSession)
            .where(
                LoginSession.username == current.username,
                LoginSession.is_revoked.is_(False),
                LoginSession.expires_at > func.now(),
            )
            .order_by(LoginSession.created_at.desc())
        )
    ).all()


@router.delete("/sessions/{session_id}", status_code=204)
async def revoke(session_id: UUID, current: Current, db: DB, response: Response):
    result = await db.execute(
        update(LoginSession)
        .where(
            LoginSession.id == session_id,
            LoginSession.username == current.username,
        )
        .values(is_revoked=True)
    )
    if not result.rowcount:
        raise HTTPException(404, "Session not found")
    await db.commit()
    if session_id == current.id and current.client == "web":
        clear_cookie(response)
    logger.info("Session revoked: %s", current.username)


@router.post("/logout", status_code=204)
async def logout(current: Current, db: DB, response: Response):
    current.is_revoked = True
    await db.commit()
    if current.client == "web":
        clear_cookie(response)
    logger.info("Logout: %s", current.username)


async def revoke_all(db: DB, current: Current, response: Response) -> None:
    await db.execute(
        update(LoginSession)
        .where(LoginSession.username == current.username)
        .values(is_revoked=True)
    )
    await db.commit()
    if current.client == "web":
        clear_cookie(response)
    logger.info("All sessions revoked: %s", current.username)


@router.post("/logout-all", status_code=204)
async def logout_all(current: Current, db: DB, response: Response):
    await revoke_all(db, current, response)


@router.put("/password", status_code=204, dependencies=[Depends(limit)])
async def change_password(
    body: PasswordChange, current: Current, db: DB, response: Response
):
    user = await db.get(User, current.username, with_for_update=True)
    old = body.current_password.get_secret_value()
    new = body.new_password.get_secret_value()
    if not await run_in_threadpool(security.passwords.verify, old, user.password_hash):
        raise unauthorized()
    if old == new:
        raise HTTPException(400, "Choose a different password")
    user.password_hash = await run_in_threadpool(security.passwords.hash, new)
    user.password_changed_at = datetime.now(UTC)
    await revoke_all(db, current, response)
    logger.info("Password changed: %s", current.username)
