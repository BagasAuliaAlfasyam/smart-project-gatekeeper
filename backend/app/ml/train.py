"""Training ML: seleksi kandidat dengan cross-validation, lalu fit kandidat terbaik."""
from __future__ import annotations

from sklearn.model_selection import StratifiedKFold, cross_val_score

from app.ml import config as ml_config
from app.ml.model import candidates


def train(X_train, y_train, log=print) -> dict:
    cv = StratifiedKFold(ml_config.CV_FOLDS, shuffle=True, random_state=ml_config.SEED)
    cv_scores = {}
    for name, est in candidates().items():
        s = cross_val_score(est, X_train, y_train, cv=cv, scoring=ml_config.CV_SCORING)
        cv_scores[name] = {"mean": round(float(s.mean()), 4), "std": round(float(s.std()), 4)}
        log(f"CV {name}: AUC-OvR {s.mean():.4f} ± {s.std():.4f}")
    best = max(cv_scores, key=lambda k: cv_scores[k]["mean"])
    model = candidates()[best].fit(X_train, y_train)
    log(f"Model ML terpilih: {best}")
    return {"model": model, "name": best, "cv_scores": cv_scores}
