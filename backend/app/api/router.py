"""Menggabungkan semua router API di bawah prefix /api."""
from fastapi import APIRouter

from app.api.routes import assessment, data, models, monitoring, pipeline, system

api_router = APIRouter(prefix="/api")
for module in (system, assessment, models, pipeline, data, monitoring):
    api_router.include_router(module.router)
