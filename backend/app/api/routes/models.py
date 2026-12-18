"""Endpoint model registry: daftar versi, model card, promote, rollback."""
from fastapi import APIRouter

from app.services import mlops_service

router = APIRouter(prefix="/models", tags=["models"])


@router.get("")
def list_models():
    return mlops_service.list_models()


@router.post("/rollback")
def rollback():
    return mlops_service.rollback()


@router.get("/{version}")
def model_card(version: str):
    return mlops_service.model_card(version)


@router.post("/{version}/promote")
def promote(version: str):
    return mlops_service.promote(version)
