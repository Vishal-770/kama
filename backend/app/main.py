from fastapi import FastAPI

from app.controllers.health import router as health_router

app = FastAPI(title="Kama")
app.include_router(health_router)
