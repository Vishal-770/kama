from fastapi import Header, HTTPException

from app.core.security import settings
from app.dependencies.auth import Current


async def require_sim_admin(
    current: Current,
    admin_key: str | None = Header(default=None, alias="X-Simulator-Admin"),
) -> str:
    if not admin_key or admin_key != settings.simulator_admin_key:
        raise HTTPException(403, "Simulator admin access required")
    return current.username
