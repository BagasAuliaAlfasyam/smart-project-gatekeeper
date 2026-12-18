"""Inferensi dan penyimpanan artefak model ML."""
from __future__ import annotations

from pathlib import Path

import joblib
import numpy as np

from app.ml import config as ml_config


def predict_proba(model, X) -> np.ndarray:
    """Probabilitas per kelas (n x 4) dari fitur hasil preprocessing."""
    return model.predict_proba(X)


def display_name(name: str) -> str:
    return ml_config.DISPLAY_NAMES.get(name, name.replace("_", " ").title())


def save(model, version_dir: Path) -> None:
    joblib.dump(model, version_dir / ml_config.ARTIFACT_FILE)


def load(version_dir: Path):
    return joblib.load(version_dir / ml_config.ARTIFACT_FILE)
