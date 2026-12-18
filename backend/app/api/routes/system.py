"""Endpoint sistem: health check dan skema form."""
from fastapi import APIRouter

from app.schemas.mlops import HealthResponse
from app.services import system_service

router = APIRouter(tags=["system"])


@router.get("/health", response_model=HealthResponse)
def health():
    return system_service.health()


@router.get("/meta/schema")
def form_schema():
    return system_service.form_schema()
