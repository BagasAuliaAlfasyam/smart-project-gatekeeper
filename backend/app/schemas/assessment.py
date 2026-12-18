"""Skema request/response untuk asesmen gate dan prediksi."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, create_model, model_validator

from app.core import config
from app.ml.features import FEATURE_LABELS

Decision = Literal["GO", "GO_BERSYARAT", "NO_GO"]


def _feature_fields() -> dict:
    """Field ProjectFeatures dihasilkan dari config agar satu sumber kebenaran dengan data validation."""
    fields: dict = {}
    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        fields[col] = (float, Field(..., ge=lo, le=hi, description=FEATURE_LABELS[col]))
    for col, levels in {**config.ORDINAL_FEATURES, **config.NOMINAL_FEATURES}.items():
        level_type = Literal[tuple(levels)]  # type: ignore[valid-type]
        if col in config.NULLABLE_ORDINALS:
            fields[col] = (level_type | None, Field(None, description=FEATURE_LABELS[col]))
        else:
            fields[col] = (level_type, Field(..., description=FEATURE_LABELS[col]))
    return fields


ProjectFeatures = create_model(
    "ProjectFeatures",
    __doc__="Atribut proyek pada gate (nama field identik dengan kolom dataset).",
    **_feature_fields(),
)


class AssessRequest(BaseModel):
    features: ProjectFeatures | None = None
    report_text: str | None = Field(None, min_length=1, max_length=40000)
    use_llm: bool = True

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
    assumed_fields: list[str]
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
