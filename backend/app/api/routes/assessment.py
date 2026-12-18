"""Endpoint asesmen risiko dan prediksi."""
from fastapi import APIRouter

from app.schemas.assessment import (
    AssessRequest, AssessResponse, CompleteRequest, CompleteResponse, ExtractRequest, ExtractResponse,
    MemoRequest, PredictRequest, PredictResponse, Prediction, Recommendation, SingleModelPrediction,
    StageRequest,
)
from app.services import assessment_service

router = APIRouter(tags=["assessment"])


@router.post("/assess", response_model=AssessResponse)
def assess(body: AssessRequest):
    features = body.features.model_dump() if body.features else None
    return assessment_service.assess(features, body.report_text, body.use_llm)


@router.post("/predict", response_model=PredictResponse)
def predict(body: PredictRequest):
    return assessment_service.predict([r.model_dump() for r in body.records])


# ---- Tahapan terpisah (dipanggil berurutan oleh frontend) ----

@router.post("/genai/extract", response_model=ExtractResponse)
def genai_extract(body: ExtractRequest):
    """GenAI tahap 1 (mode dokumen): LLM mengekstrak atribut proyek dari teks dokumen."""
    return assessment_service.extract_document(body.report_text)


@router.post("/features/complete", response_model=CompleteResponse)
def features_complete(body: CompleteRequest):
    """Tahap 1 (mode form): lengkapi field opsional dengan nilai tipikal."""
    return assessment_service.complete_features(body.features.model_dump())


@router.post("/ml/predict", response_model=SingleModelPrediction)
def ml_predict(body: StageRequest):
    """Prediksi model ML (scikit-learn) saja; tidak dicatat ke monitoring."""
    return assessment_service.predict_single(body.features.model_dump(), "ml")


@router.post("/dl/predict", response_model=SingleModelPrediction)
def dl_predict(body: StageRequest):
    """Prediksi model DL (PyTorch MLP) saja; tidak dicatat ke monitoring."""
    return assessment_service.predict_single(body.features.model_dump(), "dl")


@router.post("/ensemble/decide", response_model=Prediction)
def ensemble_decide(body: StageRequest):
    """Keputusan gate. ML dan DL dihitung ulang di server dari `features` (hasil tahap ML/DL dari
    browser tidak dipercaya) sehingga keputusan tidak dapat dimanipulasi klien. Dicatat ke monitoring."""
    return assessment_service.decide(body.features.model_dump())


@router.post("/genai/memo", response_model=Recommendation)
def genai_memo(body: MemoRequest):
    """Memo gate GenAI (RAG). Prediksi dihitung ulang di server tanpa logging."""
    return assessment_service.memo(body.features.model_dump(), body.assumed_fields, body.use_llm)
