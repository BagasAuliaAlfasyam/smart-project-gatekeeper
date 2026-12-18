"""Metrik evaluasi multikelas + skor risiko biner (P(High) + P(Critical))."""
from __future__ import annotations

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
    roc_auc_score,
)

from app.core import config

_N = len(config.CLASSES)
_RISK_IDX = [config.CLASSES.index(c) for c in config.RISK_CLASSES]


def risk_score(proba: np.ndarray) -> np.ndarray:
    """Skor risiko = jumlah probabilitas kelas High dan Critical."""
    return proba[:, _RISK_IDX].sum(axis=1)


def roc_auc_ovr(y_true: np.ndarray, proba: np.ndarray) -> float:
    return float(roc_auc_score(y_true, proba, multi_class="ovr", average="macro", labels=range(_N)))


def evaluate(y_true: np.ndarray, proba: np.ndarray) -> dict:
    """Metrik satu model pada satu himpunan data; prediksi kelas = argmax probabilitas."""
    pred = proba.argmax(axis=1)
    prec, rec, f1, support = precision_recall_fscore_support(
        y_true, pred, labels=range(_N), average=None, zero_division=0)
    return {
        "roc_auc_ovr": round(roc_auc_ovr(y_true, proba), 4),
        "f1_macro": round(float(f1_score(y_true, pred, average="macro", zero_division=0)), 4),
        "accuracy": round(float(accuracy_score(y_true, pred)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_true, pred)), 4),
        "risk_auc": round(float(roc_auc_score(np.isin(y_true, _RISK_IDX), risk_score(proba))), 4),
        "per_class": {
            cls: {"precision": round(float(prec[i]), 4), "recall": round(float(rec[i]), 4),
                  "f1": round(float(f1[i]), 4), "support": int(support[i])}
            for i, cls in enumerate(config.CLASSES)
        },
        "confusion_matrix": {
            "labels": list(config.CLASSES),
            "matrix": confusion_matrix(y_true, pred, labels=range(_N)).tolist(),
        },
    }


def baseline_majority(y_train: np.ndarray, y_test: np.ndarray) -> dict:
    """Pembanding: selalu menebak kelas mayoritas data training."""
    majority = int(np.bincount(y_train, minlength=_N).argmax())
    pred = np.full(len(y_test), majority)
    return {
        "majority_class": config.CLASSES[majority],
        "accuracy": round(float(accuracy_score(y_test, pred)), 4),
        "f1_macro": round(float(f1_score(y_test, pred, average="macro", zero_division=0)), 4),
        "roc_auc_ovr": 0.5,
    }
