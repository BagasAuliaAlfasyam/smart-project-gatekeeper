"""Inferensi dan penyimpanan artefak model DL."""
from __future__ import annotations

from pathlib import Path

import numpy as np

from app.dl import config as dl_config
from app.dl.model import DLClassifier


def predict_proba(model: DLClassifier, X) -> np.ndarray:
    """Probabilitas per kelas (n x 4) dari fitur hasil preprocessing."""
    return model.predict_proba(X.to_numpy())


def save(model: DLClassifier, version_dir: Path) -> None:
    model.save(version_dir / dl_config.ARTIFACT_FILE)


def load(version_dir: Path) -> DLClassifier:
    return DLClassifier.load(version_dir / dl_config.ARTIFACT_FILE)
