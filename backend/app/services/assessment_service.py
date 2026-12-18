"""Use case asesmen gate: prediksi ML + DL + keputusan, lalu memo gate GenAI (RAG)."""
from __future__ import annotations

from app.core import config
from app.genai import config as genai_config
from app.genai.extractor import extract_features, typical_value
from app.genai.llm_client import LLMUnavailable, llm_client
from app.genai.recommender import recommend
from app.mlops.serving import model_server
from app.services import llm_budget
from app.services.errors import RateLimited, ServiceUnavailable
from app.services.model_access import require_predictor

_LLM_REQUIRED_MESSAGE = (
    "Mode dokumen membutuhkan LLM, tetapi LLM tidak tersedia ({reason}). "
    "Gunakan mode form untuk mengisi data proyek secara manual, atau atur LLM_ENABLED=true "
    "dan konfigurasi LLM di server."
)

_RATE_LIMIT_MESSAGE = (
    "Kuota panggilan LLM per jam sudah habis (batas {limit}/jam). Coba lagi nanti, "
    "atau gunakan mode form untuk mengisi data proyek secara manual."
)
_RATE_LIMIT_CAVEAT = (
    "Kuota panggilan LLM per jam habis, sehingga memo dibuat dari template tanpa LLM."
)


def assess(features: dict | None, report_text: str | None, use_llm: bool) -> dict:
    """Asesmen gate satu proyek dari form (`features`) atau teks dokumen marketing (`report_text`).

    Satu panggilan yang menjalankan seluruh tahapan; memakai fungsi tahapan yang sama dengan endpoint terpisah.
    """
    if report_text is not None:
        staged = extract_document(report_text)
    else:
        staged = complete_features(features)
    features, extraction = staged["features"], staged["extraction"]
    prediction = decide(features)
    recommendation = memo(features, extraction["assumed_fields"], use_llm, prediction)
    return {
        "input_mode": "text" if report_text is not None else "form",
        "features": features,
        "extraction": extraction,
        "prediction": prediction,
        "recommendation": recommendation,
    }


# ---- Tahapan terpisah: dipanggil berurutan oleh frontend ----

def extract_document(report_text: str) -> dict:
    """GenAI tahap 1 (mode dokumen): LLM mengekstrak 40 atribut proyek dari teks dokumen."""
    predictor = require_predictor()
    extracted = _extract(report_text, predictor.reference)
    features = _sanitize(extracted["features"])
    return {
        "features": features,
        "extraction": _extraction_block(features, extracted["assumed_fields"], extracted["project_name"]),
        "model": genai_config.LLM_MODEL,
    }


def complete_features(features: dict) -> dict:
    """Tahap 1 (mode form): isi field opsional yang kosong dengan nilai tipikal training."""
    predictor = require_predictor()
    filled, assumed = _fill_optional(features, predictor.reference)
    return {"features": filled, "extraction": _extraction_block(filled, assumed, None)}


def predict_single(features: dict, model: str) -> dict:
    """Tahap ML ("ml") atau DL ("dl"): hanya satu model, tidak dicatat ke monitoring."""
    return require_predictor().predict_single_model(features, model)


def decide(features: dict) -> dict:
    """Tahap ensemble: hitung ulang ML + DL di server lalu putuskan GO / GO_BERSYARAT / NO_GO.

    Satu-satunya tahap yang mencatat prediksi ke monitoring.
    """
    require_predictor()
    return model_server.predict([features], source="assessment")[0]


def memo(features: dict, assumed: list[str], use_llm: bool, prediction: dict | None = None) -> dict:
    """Tahap GenAI memo gate (RAG). Tanpa `prediction`, prediksi dihitung ulang di server tanpa logging."""
    require_predictor()
    if prediction is None:
        prediction = model_server.predict([features], log=False)[0]
    over_quota = use_llm and llm_client.enabled and not llm_budget.try_acquire()
    recommendation = recommend(features, prediction, assumed, use_llm and not over_quota)
    if over_quota:
        recommendation["report"]["caveats"].insert(0, _RATE_LIMIT_CAVEAT)
    return recommendation


def _extraction_block(features: dict, assumed: list[str], project_name: str | None) -> dict:
    return {
        "assumed_fields": assumed,
        "not_stated_fields": [c for c in config.NULLABLE_ORDINALS if features.get(c) is None],
        "project_name": project_name,
    }


def predict(records: list[dict]) -> dict:
    require_predictor()
    return {"predictions": model_server.predict(records, source="api")}


def _extract(report_text: str, reference: dict) -> dict:
    if llm_client.enabled and not llm_budget.try_acquire():
        raise RateLimited(_RATE_LIMIT_MESSAGE.format(limit=genai_config.LLM_MAX_CALLS_PER_HOUR))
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
    Bila config.FILL_OPTIONAL False, field kosong dibiarkan None dan diimputasi oleh tiap model.
    """
    filled, assumed = dict(features), []
    for col in config.FILLABLE_OPTIONAL:
        if filled.get(col) is None:
            if config.FILL_OPTIONAL:
                filled[col] = typical_value(reference, col)
                assumed.append(col)
            else:
                filled[col] = None
    return filled, assumed
