"""Endpoint asesmen risiko dan prediksi."""
from fastapi import APIRouter

from app.schemas.assessment import AssessRequest, AssessResponse, PredictRequest, PredictResponse
from app.services import assessment_service

router = APIRouter(tags=["assessment"])


@router.post("/assess", response_model=AssessResponse)
def assess(body: AssessRequest):
    features = body.features.model_dump() if body.features else None
    return assessment_service.assess(features, body.report_text, body.use_llm)


@router.post("/predict", response_model=PredictResponse)
def predict(body: PredictRequest):
    return assessment_service.predict([r.model_dump() for r in body.records])
