"""Endpoint pipeline training (Continuous Training)."""
from fastapi import APIRouter, Body, Query

from app.schemas.mlops import PipelineRunRequest
from app.services import mlops_service

router = APIRouter(prefix="/pipeline", tags=["pipeline"])


@router.post("/run")
def run_pipeline(body: PipelineRunRequest = Body(default_factory=PipelineRunRequest)):
    return mlops_service.run_pipeline(body.force)


@router.get("/status")
def pipeline_status():
    return mlops_service.pipeline_status()


@router.get("/runs")
def list_runs(limit: int = Query(20, ge=1, le=200)):
    return mlops_service.list_runs(limit)


@router.get("/runs/{run_id}")
def get_run(run_id: int):
    return mlops_service.get_run(run_id)
