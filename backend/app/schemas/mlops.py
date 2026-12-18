"""Skema request/response untuk MLOps, monitoring, dan status sistem."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PipelineRunRequest(BaseModel):
    force: bool = True   # True = retraining walau data tidak berubah


class SimulateRequest(BaseModel):
    n: int = Field(60, ge=1, le=500)
    scenario: Literal["normal", "drift"] = "normal"


class HealthResponse(BaseModel):
    status: str
    model_version: str | None
    llm_enabled: bool
    llm_model: str
    pipeline_running: bool
