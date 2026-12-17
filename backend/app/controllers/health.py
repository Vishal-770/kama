from fastapi import APIRouter

from app.models.health import Health
from app.views.health import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
async def health() -> Health:
    return Health()
