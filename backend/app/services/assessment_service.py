"""Use case asesmen gate: prediksi ML + DL + keputusan, lalu memo gate GenAI (RAG)."""
from __future__ import annotations

from app.core import config
from app.genai.extractor import extract_features, typical_value
from app.genai.llm_client import LLMUnavailable, llm_client
from app.genai.recommender import recommend
from app.mlops.serving import model_server
from app.services import llm_budget
from app.services.errors import RateLimited, ServiceUnavailable
from app.services.model_access import require_predictor

_LLM_REQUIRED_MESSAGE = (
    "Mode dokumen membutuhkan Claude API, tetapi LLM tidak tersedia ({reason}). "
    "Gunakan mode form untuk mengisi data proyek secara manual, atau atur ANTHROPIC_API_KEY "
    "dan LLM_ENABLED=true di server."
)

_RATE_LIMIT_MESSAGE = (
    "Kuota panggilan Claude API per jam sudah habis (batas {limit}/jam). Coba lagi nanti, "
    "atau gunakan mode form untuk mengisi data proyek secara manual."
)
_RATE_LIMIT_CAVEAT = (
    "Kuota panggilan LLM per jam habis, sehingga memo dibuat dari template tanpa LLM."
)


def assess(features: dict | None, report_text: str | None, use_llm: bool) -> dict:
    """Asesmen gate satu proyek dari form (`features`) atau teks dokumen marketing (`report_text`)."""
    predictor = require_predictor()
    if report_text is not None:
        extracted = _extract(report_text, predictor.reference)
        features = _sanitize(extracted["features"])
        assumed, project_name = extracted["assumed_fields"], extracted["project_name"]
    else:
        features, assumed = _fill_optional(features, predictor.reference)
        project_name = None
    extraction = {
        "assumed_fields": assumed,
        "not_stated_fields": [c for c in config.NULLABLE_ORDINALS if features.get(c) is None],
        "project_name": project_name,
    }

    prediction = model_server.predict([features], source="assessment")[0]
    over_quota = use_llm and llm_client.enabled and not llm_budget.try_acquire()
    recommendation = recommend(features, prediction, assumed, use_llm and not over_quota)
    if over_quota:
        recommendation["report"]["caveats"].insert(0, _RATE_LIMIT_CAVEAT)
    return {
        "input_mode": "text" if report_text is not None else "form",
        "features": features,
        "extraction": extraction,
        "prediction": prediction,
        "recommendation": recommendation,
    }


def predict(records: list[dict]) -> dict:
    require_predictor()
    return {"predictions": model_server.predict(records, source="api")}


def _extract(report_text: str, reference: dict) -> dict:
    if llm_client.enabled and not llm_budget.try_acquire():
        raise RateLimited(_RATE_LIMIT_MESSAGE.format(limit=config.LLM_MAX_CALLS_PER_HOUR))
    try:
        return extract_features(report_text, reference)
    except LLMUnavailable as exc:
        raise ServiceUnavailable(_LLM_REQUIRED_MESSAGE.format(reason=exc)) from exc


def _sanitize(features: dict) -> dict:
    """Rapikan hasil ekstraksi LLM agar memenuhi rentang data."""
    clean = dict(features)
    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        clean[col] = min(max(float(clean[col]), lo), hi)
    return clean


def _fill_optional(features: dict, reference: dict) -> tuple[dict, list[str]]:
    """Isi field opsional yang kosong dengan nilai tipikal training (sama seperti ekstraksi dokumen).

    Mengembalikan (fitur lengkap, daftar field yang diasumsikan). Ordinal nullable tidak diisi.
    """
    filled, assumed = dict(features), []
    for col in config.FILLABLE_OPTIONAL:
        if filled.get(col) is None:
            filled[col] = typical_value(reference, col)
            assumed.append(col)
    return filled, assumed
