"""Pemetaan error domain (service) ke respons HTTP."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.services.errors import InvalidRequest, NotFound, RateLimited, ServiceError, ServiceUnavailable

_STATUS_BY_ERROR = {InvalidRequest: 400, NotFound: 404, ServiceUnavailable: 503, RateLimited: 429}


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(ServiceError)
    async def handle_service_error(_: Request, exc: ServiceError) -> JSONResponse:
        status = next((code for cls, code in _STATUS_BY_ERROR.items() if isinstance(exc, cls)), 500)
        return JSONResponse(status_code=status, content={"detail": str(exc)})
