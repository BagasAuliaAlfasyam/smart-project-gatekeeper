"""Skema request/response untuk asesmen gate dan prediksi."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, create_model, model_validator
from pydantic_core import PydanticCustomError

from app.core import config
from app.preprocessing.features import FEATURE_LABELS

Decision = Literal["GO", "GO_BERSYARAT", "NO_GO"]


def _feature_fields(optional: frozenset[str] = frozenset()) -> dict:
    """Field fitur dihasilkan dari config agar satu sumber kebenaran dengan data validation.

    `optional` = kolom yang boleh kosong (default None); ordinal nullable selalu boleh kosong.
    """
    fields: dict = {}
    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        if col in optional:
            fields[col] = (float | None, Field(None, ge=lo, le=hi, description=FEATURE_LABELS[col]))
        else:
            fields[col] = (float, Field(..., ge=lo, le=hi, description=FEATURE_LABELS[col]))
    for col, levels in {**config.ORDINAL_FEATURES, **config.NOMINAL_FEATURES}.items():
        level_type = Literal[tuple(levels)]  # type: ignore[valid-type]
        if col in config.NULLABLE_ORDINALS or col in optional:
            fields[col] = (level_type | None, Field(None, description=FEATURE_LABELS[col]))
        else:
            fields[col] = (level_type, Field(..., description=FEATURE_LABELS[col]))
    return fields


def complete_optional() -> frozenset[str]:
    """Field yang boleh kosong setelah tahap lengkapi. Bila config.FILL_OPTIONAL dimatikan (lewat profil
    konfigurasi, diterapkan sebelum modul ini dimuat), field FILLABLE_OPTIONAL boleh kosong dan diimputasi tiap model."""
    return frozenset() if config.FILL_OPTIONAL else frozenset(config.FILLABLE_OPTIONAL)


ProjectFeatures = create_model(
    "ProjectFeatures",
    __doc__="Atribut proyek pada gate (nama field identik dengan kolom dataset).",
    **_feature_fields(complete_optional()),
)

# Input form /assess: field opsional boleh kosong (diisi nilai tipikal atau dibiarkan kosong di service).
AssessFeatures = create_model(
    "AssessFeatures",
    __doc__="Atribut proyek dari form: field wajib harus terisi, field opsional boleh kosong.",
    **_feature_fields(frozenset(config.OPTIONAL_FEATURES)),
)


def _check_required_present(data):
    """Tolak form yang field wajibnya kosong dengan satu pesan Indonesia yang menyebut label-labelnya."""
    feats = data.get("features") if isinstance(data, dict) else None
    if isinstance(feats, dict):
        missing = [FEATURE_LABELS[c] for c in config.REQUIRED_FEATURES if feats.get(c) is None]
        if missing:
            raise PydanticCustomError(
                "required_fields_missing",
                "Data wajib belum diisi ({count} field): {labels}",
                {"count": len(missing), "labels": ", ".join(missing)},
            )
    return data


class AssessRequest(BaseModel):
    features: AssessFeatures | None = None
    report_text: str | None = Field(None, min_length=1, max_length=40000)
    use_llm: bool = True

    @model_validator(mode="before")
    @classmethod
    def _required_fields_present(cls, data):
        return _check_required_present(data)

    @model_validator(mode="after")
    def _exactly_one_input(self):
        if (self.features is None) == (self.report_text is None):
            raise ValueError("Isi tepat salah satu: 'features' (form) atau 'report_text' (teks dokumen marketing: BOQ, berita acara, KAK, kontrak, proposal)")
        return self


class PredictRequest(BaseModel):
    records: list[ProjectFeatures] = Field(..., min_length=1, max_length=500)


class Driver(BaseModel):
    feature: str
    label: str
    value: float | str
    typical_value: float | str
    impact: float
    direction: str


class ModelProbabilities(BaseModel):
    ml: dict[str, float]
    dl: dict[str, float]
    ensemble: dict[str, float]


class RiskScores(BaseModel):
    ml: float
    dl: float
    ensemble: float


class Prediction(BaseModel):
    model_version: str
    ml_algorithm: str
    classes: list[str]
    proba: ModelProbabilities
    label_ml: str
    label_dl: str
    label: str
    confidence: float
    risk_score: RiskScores
    decision: Decision
    decision_label: str
    models_agree: bool
    drivers: list[Driver]


class PredictResponse(BaseModel):
    predictions: list[Prediction]


class Extraction(BaseModel):
    assumed_fields: list[str]           # diisi nilai tipikal karena kosong/tidak disebut
    not_stated_fields: list[str] = []   # ordinal nullable yang dibiarkan kosong (bukan asumsi)
    project_name: str | None = None


class KeyIssue(BaseModel):
    issue: str
    evidence: str


class Action(BaseModel):
    action: str
    priority: str
    owner: str
    timeframe: str
    rationale: str
    sources: list[str]


class Report(BaseModel):
    executive_summary: str
    key_issues: list[KeyIssue]
    gate_conditions: list[str]
    recommendations: list[Action]
    kpis_to_monitor: list[str]
    caveats: list[str]


class RetrievedChunk(BaseModel):
    id: str
    source: str
    title: str
    section: str
    text: str
    score: float


class Recommendation(BaseModel):
    generated_by: Literal["llm", "template"]
    model: str | None = None
    report: Report
    retrieved: list[RetrievedChunk]


class AssessResponse(BaseModel):
    input_mode: Literal["form", "text"]
    features: ProjectFeatures
    extraction: Extraction | None
    prediction: Prediction
    recommendation: Recommendation


# ---- Tahapan terpisah (ekstraksi -> ML -> DL -> ensemble -> memo) ----

class ExtractRequest(BaseModel):
    report_text: str = Field(..., min_length=1, max_length=40000)


class ExtractResponse(BaseModel):
    features: ProjectFeatures
    extraction: Extraction
    model: str | None = None   # nama model LLM yang dipakai


class CompleteRequest(BaseModel):
    features: AssessFeatures

    @model_validator(mode="before")
    @classmethod
    def _required_fields_present(cls, data):
        return _check_required_present(data)


class CompleteResponse(BaseModel):
    features: ProjectFeatures
    extraction: Extraction


class StageRequest(BaseModel):
    features: ProjectFeatures


class SingleModelPrediction(BaseModel):
    model_version: str
    algorithm: str
    proba: dict[str, float]
    label: str
    risk_score: float


class MemoRequest(BaseModel):
    features: ProjectFeatures
    assumed_fields: list[str] = []
    use_llm: bool = True
