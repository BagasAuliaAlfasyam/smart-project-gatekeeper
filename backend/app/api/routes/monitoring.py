"""Endpoint monitoring: statistik prediksi, drift, event, dan simulasi trafik."""
from fastapi import APIRouter, Query

from app.schemas.mlops import SimulateRequest
from app.services import monitoring_service

router = APIRouter(prefix="/monitoring", tags=["monitoring"])


@router.get("/stats")
def stats():
    return monitoring_service.stats()


@router.get("/drift")
def drift():
    return monitoring_service.drift()


@router.post("/simulate")
def simulate(body: SimulateRequest):
    return monitoring_service.simulate(body.n, body.scenario)


@router.get("/events")
def events(limit: int = Query(30, ge=1, le=200)):
    return monitoring_service.events(limit)
