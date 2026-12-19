"""Langkah training pipeline: preprocessing -> ML -> DL -> ensemble, lalu evaluasi di holdout.

Setiap proses punya modul dan config sendiri (app.ml, app.dl, app.ensemble); modul ini hanya
menyambungkan urutannya.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.dl import predict as dl_predict
from app.dl import train as dl_train
from app.ensemble.combine import combine
from app.evaluation.metrics import baseline_majority, evaluate
from app.ml import predict as ml_predict
from app.ml import train as ml_train
from app.core import config
from app.preprocessing import balancing, dataset


def balancing_summary(y_train) -> dict:
    """Metode penyeimbangan dan jumlah baris latih per kelas sebelum/sesudah (holdout dan validasi tidak berubah)."""
    before = np.bincount(y_train, minlength=len(config.CLASSES))
    after = before.copy()
    if balancing.is_resampling():
        for cls, n in balancing.target_counts(np.asarray(y_train), config.BALANCING_RATIO).items():
            after[cls] = n
    return {
        "method": config.BALANCING,
        "ratio": config.BALANCING_RATIO if balancing.is_resampling() else None,
        "train_rows_before": int(before.sum()), "train_rows_after": int(after.sum()),
        "per_class_before": dict(zip(config.CLASSES, map(int, before))),
        "per_class_after": dict(zip(config.CLASSES, map(int, after))),
    }


def train_all(df: pd.DataFrame, log=print) -> dict:
    d = dataset.split(df)
    X_train, y_train, X_test, y_test = d["X_train"], d["y_train"], d["X_test"], d["y_test"]
    log(f"Split: train={len(X_train)}, val={len(d['X_val'])}, holdout={len(X_test)}")

    baseline = baseline_majority(y_train, y_test)
    bal = balancing_summary(y_train)
    log(f"Penyeimbangan kelas: {bal['method']}, baris latih {bal['train_rows_before']} -> {bal['train_rows_after']}")

    # ---- ML: seleksi kandidat dengan cross-validation ----
    ml = ml_train.train(X_train, y_train, log=log)

    # ---- DL: MLP dengan early stopping pada data validasi ----
    dl_model = dl_train.train(X_train, y_train, d["X_val"], d["y_val"], log=log)

    # ---- Evaluasi akhir di holdout (tidak pernah dilihat saat training) ----
    p_ml = ml_predict.predict_proba(ml["model"], X_test)
    p_dl = dl_predict.predict_proba(dl_model, X_test)
    test_metrics = {
        "baseline_majority": baseline,
        "ml": evaluate(y_test, p_ml),
        "dl": evaluate(y_test, p_dl),
        "ensemble": evaluate(y_test, combine(p_ml, p_dl)),
    }
    for k in ("ml", "dl", "ensemble"):
        m = test_metrics[k]
        log(f"Holdout {k}: AUC-OvR={m['roc_auc_ovr']}, F1-macro={m['f1_macro']}, acc={m['accuracy']}")

    df = d["df"]
    return {
        "ml_model": ml["model"],
        "ml_name": ml["name"],
        "dl_model": dl_model,
        "cv_scores": ml["cv_scores"],
        "test_metrics": test_metrics,
        "feature_names": d["feature_names"],
        "split_sizes": {"train": len(X_train), "val": len(d["X_val"]), "test": len(X_test)},
        "balancing": bal,
        "dl_history": dl_model.history,
        "train_raw": df.loc[X_train.index],
        "test_raw": df[d["is_test"]],
        "y_test": y_test,
    }
