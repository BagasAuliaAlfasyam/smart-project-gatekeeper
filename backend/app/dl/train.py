"""Training DL: MLP dengan early stopping pada data validasi."""
from __future__ import annotations

from app.core import config
from app.dl import config as dl_config
from app.dl.model import DLClassifier


def train(X_train, y_train, X_val, y_val, log=print) -> DLClassifier:
    model = DLClassifier(dl_config.PARAMS, config.CLASSES, seed=dl_config.SEED).fit(
        X_train.to_numpy(), y_train, X_val.to_numpy(), y_val)
    log(f"DL MLP selesai: best_epoch={model.best_epoch}, epochs={len(model.history)}")
    return model
