"""Predictor ensemble: menggabungkan inferensi ML dan DL, memutuskan, dan menjelaskan.

Inferensi tiap model ada di app.ml.predict dan app.dl.predict; penggabungan di
app.ensemble.combine; pengaturan bobot, keputusan, dan penjelasan di app.ensemble.config.

Kelas ini murni (tanpa I/O): menerima artefak model yang sudah dimuat. Pemuatan
dari registry dan logging ditangani lapisan MLOps (app.mlops.serving).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.core import config
from app.dl import config as dl_config
from app.dl import predict as dl_predict
from app.ensemble import config as ens_config
from app.ensemble.combine import combine
from app.evaluation.metrics import risk_score
from app.ml import predict as ml_predict
from app.preprocessing.features import FEATURE_LABELS, build_features


class Predictor:
    def __init__(self, artifacts: dict):
        self.version: str = artifacts["version"]
        self.ml_model = artifacts["ml_model"]
        self.dl_model = artifacts["dl_model"]
        self.reference: dict = artifacts["reference"]
        self.card: dict = artifacts["card"]
        self.classes: list[str] = self.card["classes"]
        self.decision_map: dict[str, str] = self.card["decision_map"]

    def probabilities(self, raw: pd.DataFrame) -> dict[str, np.ndarray]:
        """Probabilitas per kelas (n x 4) dari model ML, DL, dan ensemble (rata-rata)."""
        X = build_features(raw)
        p_ml = ml_predict.predict_proba(self.ml_model, X)
        p_dl = dl_predict.predict_proba(self.dl_model, X)
        return {"ml": p_ml, "dl": p_dl, "ensemble": combine(p_ml, p_dl)}

    def predict_single_model(self, record: dict, model: str) -> dict:
        """Prediksi satu model saja ("ml" atau "dl") untuk satu record, tanpa ensemble, penjelasan, atau logging."""
        raw = pd.DataFrame([record])[config.RAW_FEATURES]
        p = self.probabilities(raw)[model]
        return {
            "model_version": self.version,
            "algorithm": self._ml_display_name() if model == "ml" else dl_config.ALGORITHM,
            "proba": {c: round(float(v), 4) for c, v in zip(self.classes, p[0])},
            "label": self.classes[int(p[0].argmax())],
            "risk_score": round(float(risk_score(p)[0]), 4),
        }

    def _ml_display_name(self) -> str:
        return ml_predict.display_name(self.card["ml_algorithm"])

    def predict(self, records: list[dict], explain: bool = True) -> list[dict]:
        raw = pd.DataFrame(records)[config.RAW_FEATURES]
        proba = self.probabilities(raw)
        risk = {name: risk_score(p) for name, p in proba.items()}
        drivers = self._explain(raw, risk["ensemble"]) if explain else [[] for _ in range(len(raw))]

        results = []
        for i in range(len(raw)):
            labels = {name: self.classes[int(p[i].argmax())] for name, p in proba.items()}
            decision = self.decision_map[labels["ensemble"]]
            results.append({
                "model_version": self.version,
                "ml_algorithm": self.card["ml_algorithm"],
                "classes": self.classes,
                "proba": {name: {c: round(float(v), 4) for c, v in zip(self.classes, p[i])}
                          for name, p in proba.items()},
                "label_ml": labels["ml"],
                "label_dl": labels["dl"],
                "label": labels["ensemble"],
                "confidence": round(float(proba["ensemble"][i].max()), 4),
                "risk_score": {name: round(float(r[i]), 4) for name, r in risk.items()},
                "decision": decision,
                "decision_label": ens_config.DECISION_LABELS[decision],
                "models_agree": labels["ml"] == labels["dl"],
                "drivers": drivers[i],
            })
        return results

    def _explain(self, raw: pd.DataFrame, base_risk: np.ndarray) -> list[list[dict]]:
        """Penjelasan lokal model-agnostik (occlusion): ganti satu fitur dengan nilai tipikal
        data training (median numerik, modus kategorikal), lalu ukur perubahan skor risiko ensemble.

        Seluruh varian untuk semua baris dihitung dalam satu pemanggilan model."""
        raw = raw.reset_index(drop=True)
        n = len(raw)
        typical = {c: self.reference["numeric"][c]["median"] for c in config.NUMERIC_FEATURES}
        typical |= {c: self.reference["categorical"][c]["mode"]
                    for c in [*config.ORDINAL_FEATURES, *config.NOMINAL_FEATURES]}

        variants = []
        for col in config.RAW_FEATURES:
            variant = raw.copy()
            variant[col] = typical[col]
            variants.append(variant)
        alt_risk = risk_score(self.probabilities(pd.concat(variants, ignore_index=True))["ensemble"])
        alt_risk = alt_risk.reshape(len(config.RAW_FEATURES), n)

        out: list[list[dict]] = []
        for i in range(n):
            drivers = []
            for j, col in enumerate(config.RAW_FEATURES):
                value = raw[col].iat[i]
                if not pd.isna(value) and value == typical[col]:
                    continue
                impact = float(base_risk[i] - alt_risk[j, i])
                drivers.append({
                    "feature": col,
                    "label": FEATURE_LABELS.get(col, col),
                    "value": _to_py(value),
                    "typical_value": _to_py(typical[col]),
                    "impact": round(impact, 4),
                    "direction": "menaikkan risiko" if impact > 0 else "menurunkan risiko",
                })
            drivers.sort(key=lambda d: abs(d["impact"]), reverse=True)
            out.append(drivers[:ens_config.DRIVERS_TOP_K])
        return out


def _to_py(v):
    if pd.isna(v):
        return config.MISSING_LABEL
    if isinstance(v, np.floating):
        return round(float(v), 2)
    if isinstance(v, np.integer):
        return int(v)
    return v
