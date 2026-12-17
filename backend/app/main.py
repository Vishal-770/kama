from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.controllers.admin import router as admin_router
from app.controllers.assistant import router as assistant_router
from app.controllers.auth import router as auth_router
from app.controllers.banking import router as banking_router
from app.controllers.beneficiaries import router as beneficiaries_router
from app.controllers.bill_payments import router as bill_payments_router
from app.controllers.cards import router as cards_router
from app.controllers.dashboard import router as dashboard_router
from app.controllers.disputes import router as disputes_router
from app.controllers.external_transfers import router as external_transfers_router
from app.controllers.health import router as health_router
from app.controllers.income import router as income_router
from app.controllers.mandates import router as mandates_router
from app.controllers.notifications import router as notifications_router
from app.controllers.payment_requests import router as payment_requests_router
from app.controllers.security_challenges import router as security_challenges_router
from app.controllers.statements import router as statements_router
from app.controllers.upi import router as upi_router
from app.controllers.users import router as users_router
from app.controllers.v3_banking import router as v3_banking_router
from app.controllers.v3_sim import router as v3_sim_router
from app.core.security import settings
from app.services.banking import Rejected

app = FastAPI(title="Kama")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.web_origin,
        "http://localhost:1420",
        "http://localhost:5173",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ],
    allow_credentials=True,
    expose_headers=["Content-Disposition"],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Client-Type",
        "Idempotency-Key",
        "ngrok-skip-browser-warning",
    ],
)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    if request.url.path.startswith("/auth/"):
        # Never echo password or refresh token inputs in validation errors.
        return JSONResponse(
            status_code=422,
            content={
                "detail": [
                    {"loc": error["loc"], "msg": error["msg"]} for error in exc.errors()
                ]
            },
        )
    return await request_validation_exception_handler(request, exc)


app.include_router(health_router)
app.include_router(auth_router)
app.include_router(security_challenges_router)
app.include_router(banking_router)
app.include_router(upi_router)
app.include_router(mandates_router)
app.include_router(payment_requests_router)
app.include_router(cards_router)
app.include_router(bill_payments_router)
app.include_router(external_transfers_router)
app.include_router(disputes_router)
app.include_router(statements_router)
app.include_router(notifications_router)
app.include_router(dashboard_router)
app.include_router(beneficiaries_router)
app.include_router(users_router)
app.include_router(income_router)
app.include_router(assistant_router)
app.include_router(v3_banking_router)
app.include_router(v3_sim_router)
app.include_router(admin_router)


@app.exception_handler(Rejected)
async def banking_error(request: Request, exc: Rejected):
    return JSONResponse(status_code=exc.status, content={"detail": exc.detail})
