"""Training DL: MLP dengan early stopping pada data validasi.

Penyeimbangan kelas (app/preprocessing/balancing.py) hanya diterapkan pada data latih; data validasi
untuk early stopping tetap baris asli. Loss berbobot kelas hanya dipakai pada mode class_weight.
"""
from __future__ import annotations

import numpy as np

from app.core import config
from app.dl import config as dl_config
from app.dl.model import DLClassifier
from app.preprocessing import balancing


def train(X_train, y_train, X_val, y_val, log=print) -> DLClassifier:
    X_fit, y_fit = balancing.resample(X_train, y_train)
    model = DLClassifier(dl_config.PARAMS, config.CLASSES, seed=dl_config.SEED,
                         class_weight=balancing.uses_class_weight()).fit(
        np.asarray(X_fit, dtype=float), y_fit, X_val.to_numpy(), y_val)
    log(f"DL MLP selesai: best_epoch={model.best_epoch}, epochs={len(model.history)}")
    return model
