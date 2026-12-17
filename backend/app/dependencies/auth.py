from typing import Annotated

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access
from app.database.session import get_session
from app.models import LoginSession

DB = Annotated[AsyncSession, Depends(get_session)]


def unauthorized() -> HTTPException:
    return HTTPException(
        401, "Invalid or expired credentials", headers={"WWW-Authenticate": "Bearer"}
    )


async def current_session(
    db: DB, credentials: Annotated[HTTPAuthorizationCredentials, Depends(HTTPBearer())]
) -> LoginSession:
    try:
        username, sid = decode_access(credentials.credentials)
    except jwt.InvalidTokenError, ValueError:
        raise unauthorized()
    session = await db.scalar(
        select(LoginSession).where(
            LoginSession.id == sid,
            LoginSession.username == username,
            LoginSession.is_revoked.is_(False),
            LoginSession.expires_at > func.now(),
        )
    )
    if not session:
        raise unauthorized()
    return session


Current = Annotated[LoginSession, Depends(current_session)]
