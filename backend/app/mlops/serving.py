"""Model serving: memegang model production di memori dan mencatat setiap prediksi.

- Memuat versi production dari registry saat startup.
- Hot-reload otomatis ketika pipeline/registry mempromosikan versi baru.
- Setiap prediksi dicatat ke metadata store sebagai bahan monitoring drift.
"""
from __future__ import annotations

import threading

import pandas as pd

from app.core import config
from app.ensemble.predictor import Predictor
from app.mlops import metadata_store, registry


class ModelServer:
    def __init__(self):
        self._lock = threading.RLock()
        self._predictor: Predictor | None = None

    @property
    def version(self) -> str | None:
        return self._predictor.version if self._predictor else None

    @property
    def predictor(self) -> Predictor:
        with self._lock:
            if self._predictor is None:
                raise RuntimeError("Belum ada model production. Jalankan pipeline terlebih dahulu.")
            return self._predictor

    def reload(self, *_: object) -> str | None:
        version = registry.production_version()
        with self._lock:
            self._predictor = Predictor(registry.load_artifacts(version)) if version else None
        return version

    def predict(self, records: list[dict], source: str = "api", log: bool = True) -> list[dict]:
        predictor = self.predictor
        results = predictor.predict(records)
        if log:
            for rec, res in zip(records, results):
                metadata_store.log_prediction(
                    model_version=res["model_version"], source=source,
                    features={k: (None if pd.isna(rec[k]) else rec[k]) for k in config.RAW_FEATURES},
                    risk_ml=res["risk_score"]["ml"], risk_dl=res["risk_score"]["dl"],
                    risk_ens=res["risk_score"]["ensemble"], label=res["label"], decision=res["decision"],
                )
        return results


model_server = ModelServer()
