"""Use case sistem: health check dan skema form untuk frontend."""
from __future__ import annotations

from app.core import config
from app.ensemble import config as ens_config
from app.genai.llm_client import llm_client
from app.preprocessing.features import FEATURE_LABELS
from app.mlops import pipeline
from app.mlops.serving import model_server


def health() -> dict:
    return {
        "status": "ok",
        "model_version": model_server.version,
        "llm_enabled": llm_client.enabled,
        "llm_model": llm_client.model,
        "pipeline_running": pipeline.is_running(),
    }


def form_schema() -> dict:
    """Rentang, level, label, dan nilai tipikal tiap field; tipikal = statistik data training model production."""
    reference = model_server.predictor.reference if model_server.version else None

    def typical(group: str, col: str, stat: str):
        return reference[group][col][stat] if reference else None

    def meta(col: str) -> dict:
        return {"required": col not in config.OPTIONAL_FEATURES, "source": config.FIELD_SOURCES[col]}

    return {
        "numeric": {
            col: {"min": lo, "max": hi, "label": FEATURE_LABELS[col], "typical": typical("numeric", col, "median"),
                  **meta(col)}
            for col, (lo, hi) in config.NUMERIC_FEATURES.items()
        },
        "ordinal": {
            col: {"levels": levels, "label": FEATURE_LABELS[col], "typical": typical("categorical", col, "mode"),
                  "nullable": col in config.NULLABLE_ORDINALS, **meta(col)}
            for col, levels in config.ORDINAL_FEATURES.items()
        },
        "nominal": {
            col: {"levels": levels, "label": FEATURE_LABELS[col], "typical": typical("categorical", col, "mode"),
                  **meta(col)}
            for col, levels in config.NOMINAL_FEATURES.items()
        },
        "groups": [{"title": title, "fields": fields} for title, fields in config.FORM_GROUPS],
        "optional_features": config.OPTIONAL_FEATURES,
        "classes": config.CLASSES,
        "decision_map": ens_config.DECISION_MAP,
        "decision_labels": ens_config.DECISION_LABELS,
    }
