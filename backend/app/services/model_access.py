"""Akses ke model production yang aman untuk dipakai use case."""
from __future__ import annotations

from app.ensemble.predictor import Predictor
from app.mlops.serving import model_server
from app.services.errors import ServiceUnavailable


def require_predictor() -> Predictor:
    if model_server.version is None:
        raise ServiceUnavailable(
            "Belum ada model production. Jalankan pipeline training terlebih dahulu "
            "(menu MLOps -> Jalankan Pipeline)."
        )
    return model_server.predictor
