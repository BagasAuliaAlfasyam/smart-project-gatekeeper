"""Use case monitoring: drift, statistik prediksi, audit event, dan simulasi trafik."""
from __future__ import annotations

import numpy as np

from app.core import config
from app.ensemble import config as ens_config
from app.mlops import metadata_store, triggers
from app.mlops.serving import model_server
from app.services import synthetic_data
from app.services.model_access import require_predictor


def drift() -> dict:
    return triggers.check_drift()


def stats() -> dict:
    return metadata_store.prediction_stats()


def events(limit: int) -> list[dict]:
    return metadata_store.list_events(limit)


def simulate(n: int, scenario: str) -> dict:
    """Kirim n prediksi sintetis (dicatat sebagai source='simulation') untuk demo monitoring."""
    require_predictor()
    rng = np.random.default_rng()
    traffic = synthetic_data.sample_raw(n, rng)
    if scenario == "drift":
        traffic = synthetic_data.apply_drift(traffic, rng)
    records = traffic[config.RAW_FEATURES].to_dict(orient="records")
    results = model_server.predict(records, source="simulation")
    decisions = [r["decision"] for r in results]
    return {
        "logged": len(results),
        "scenario": scenario,
        "decision_rates": {d: round(decisions.count(d) / len(decisions), 3) for d in ens_config.DECISION_LABELS},
        "mean_risk_score": round(float(np.mean([r["risk_score"]["ensemble"] for r in results])), 3),
    }
