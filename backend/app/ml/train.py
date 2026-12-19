"""Training ML: seleksi kandidat dengan cross-validation, lalu fit kandidat terbaik.

Bila penyeimbangan kelas menambah data (config.BALANCING = random_oversample | smote | augment_noise),
penambahan dilakukan di dalam tiap fold CV, hanya pada bagian latih fold itu; bagian penilaian fold
tetap baris asli. Model akhir dilatih pada seluruh data latih yang sudah diseimbangkan.
"""
from __future__ import annotations

import numpy as np
from sklearn.base import clone
from sklearn.metrics import get_scorer
from sklearn.model_selection import StratifiedKFold, cross_val_score

from app.ml import config as ml_config
from app.ml.model import candidates
from app.preprocessing import balancing


def _cv_with_resampling(est, X, y, cv) -> np.ndarray:
    scorer = get_scorer(ml_config.CV_SCORING)
    y = np.asarray(y)
    scores = []
    for tr, te in cv.split(X, y):
        X_fit, y_fit = balancing.resample(X.iloc[tr], y[tr])
        model = clone(est).fit(X_fit, y_fit)
        scores.append(scorer(model, X.iloc[te], y[te]))
    return np.array(scores)


def train(X_train, y_train, log=print) -> dict:
    cv = StratifiedKFold(ml_config.CV_FOLDS, shuffle=True, random_state=ml_config.SEED)
    resampling = balancing.is_resampling()
    cv_scores = {}
    for name, est in candidates().items():
        if resampling:
            s = _cv_with_resampling(est, X_train, y_train, cv)
        else:
            s = cross_val_score(est, X_train, y_train, cv=cv, scoring=ml_config.CV_SCORING)
        cv_scores[name] = {"mean": round(float(s.mean()), 4), "std": round(float(s.std()), 4)}
        log(f"CV {name}: {ml_config.CV_SCORING} {s.mean():.4f} ± {s.std():.4f}")
    best = max(cv_scores, key=lambda k: cv_scores[k]["mean"])
    X_fit, y_fit = balancing.resample(X_train, y_train)
    model = candidates()[best].fit(X_fit, y_fit)
    log(f"Model ML terpilih: {best}")
    return {"model": model, "name": best, "cv_scores": cv_scores}
