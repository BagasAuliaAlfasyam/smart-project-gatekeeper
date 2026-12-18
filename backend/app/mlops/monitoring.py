"""Monitoring model di production: data drift (PSI) dan statistik prediksi.

Reference = distribusi data training versi production (disimpan di registry).
Current   = fitur dari N prediksi terakhir (dicatat di metadata store).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.core import config
from app.mlops import config as mlops_config
from app.ensemble import config as ens_config
from app.mlops import metadata_store as metadata


def build_reference(train_raw: pd.DataFrame) -> dict:
    """Statistik data training: bin kuantil untuk PSI + median/modus untuk explainability.

    Kategorikal (ordinal + nominal) memakai nilai kosong sebagai kategori tersendiri."""
    ref = {"numeric": {}, "categorical": {}}
    for col in config.NUMERIC_FEATURES:
        vals = train_raw[col].astype(float).to_numpy()
        edges = np.unique(np.quantile(vals, np.linspace(0, 1, 11)))
        counts, _ = np.histogram(vals, bins=edges)
        ref["numeric"][col] = {
            "edges": edges.tolist(),
            "proportions": (counts / counts.sum()).tolist(),
            "median": float(np.median(vals)),
            "mean": float(vals.mean()),
            "std": float(vals.std()),
            "p05": float(np.quantile(vals, 0.05)),
            "p95": float(np.quantile(vals, 0.95)),
        }
    for col in [*config.ORDINAL_FEATURES, *config.NOMINAL_FEATURES]:
        dist = train_raw[col].fillna(config.MISSING_LABEL).value_counts(normalize=True)
        ref["categorical"][col] = {
            "proportions": {k: float(v) for k, v in dist.items()},
            "mode": str(train_raw[col].dropna().value_counts().idxmax()),   # modus nilai terisi
        }
    ref["n_rows"] = int(len(train_raw))
    return ref


def psi(ref_props: np.ndarray, cur_props: np.ndarray) -> float:
    eps = 1e-4
    r = np.clip(ref_props, eps, None)
    c = np.clip(cur_props, eps, None)
    return float(np.sum((c - r) * np.log(c / r)))


def _numeric_psi(ref: dict, values: np.ndarray) -> float:
    edges = np.array(ref["edges"], dtype=float)
    inner = edges[1:-1]   # bin pertama & terakhir dibuat terbuka ke -inf/+inf
    idx = np.searchsorted(inner, values, side="right")
    counts = np.bincount(idx, minlength=len(ref["proportions"]))[: len(ref["proportions"])]
    return psi(np.array(ref["proportions"]), counts / max(counts.sum(), 1))


def _categorical_psi(ref: dict, values: pd.Series) -> float:
    cats = sorted(set(ref["proportions"]) | set(values.unique()))
    r = np.array([ref["proportions"].get(k, 0.0) for k in cats])
    cur = values.value_counts(normalize=True)
    c = np.array([cur.get(k, 0.0) for k in cats])
    return psi(r, c)


def level(v: float) -> str:
    return "alert" if v >= mlops_config.PSI_ALERT else "warning" if v >= mlops_config.PSI_WARN else "ok"


def drift_report(reference: dict, model_version: str | None = None) -> dict:
    preds = metadata.recent_predictions(mlops_config.DRIFT_WINDOW)
    if model_version:
        preds = [p for p in preds if p["model_version"] == model_version]
    n = len(preds)
    if n < mlops_config.DRIFT_MIN_SAMPLES:
        return {"status": "insufficient_data", "n_samples": n, "min_samples": mlops_config.DRIFT_MIN_SAMPLES, "features": []}

    cur = pd.DataFrame([p["features"] for p in preds])
    features = []
    for col, r in reference["numeric"].items():
        vals = pd.to_numeric(cur[col], errors="coerce").dropna().to_numpy()
        v = _numeric_psi(r, vals)
        features.append({"feature": col, "type": "numeric", "psi": round(v, 4), "level": level(v),
                         "ref_mean": round(r["mean"], 2), "cur_mean": round(float(vals.mean()), 2)})
    for col, r in reference["categorical"].items():
        values = cur[col].fillna(config.MISSING_LABEL).astype(str)
        v = _categorical_psi(r, values)
        features.append({"feature": col, "type": "categorical", "psi": round(v, 4), "level": level(v),
                         "ref_mode": max(r["proportions"], key=r["proportions"].get),
                         "cur_mode": str(values.mode().iat[0])})
    features.sort(key=lambda f: f["psi"], reverse=True)

    n_alert = sum(f["level"] == "alert" for f in features)
    ratio = n_alert / len(features)
    status = "drift_detected" if ratio >= mlops_config.DRIFT_ALERT_FEATURE_RATIO else (
        "warning" if any(f["level"] != "ok" for f in features) else "ok")

    risk = np.array([p["prob_ensemble"] for p in preds])
    decisions = pd.Series([p["decision"] for p in preds]).value_counts(normalize=True)
    return {
        "status": status,
        "n_samples": n,
        "n_alert_features": n_alert,
        "alert_ratio": round(ratio, 3),
        "thresholds": {"psi_warn": mlops_config.PSI_WARN, "psi_alert": mlops_config.PSI_ALERT,
                       "alert_feature_ratio": mlops_config.DRIFT_ALERT_FEATURE_RATIO},
        "prediction_drift": {
            "current_mean_risk_score": round(float(risk.mean()), 3),
            "current_decision_rates": {d: round(float(decisions.get(d, 0.0)), 3) for d in ens_config.DECISION_LABELS},
        },
        "features": features,
    }
