"""Definisi kandidat model ML (scikit-learn) dari ml/config.py."""
from __future__ import annotations

from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app.ml import config as ml_config
from app.preprocessing import balancing


def _params() -> dict:
    """Hyperparameter kandidat. class_weight hanya dipakai pada mode penyeimbangan class_weight:
    pada mode lain data latih sudah diseimbangkan (atau penyeimbangan sengaja dimatikan)."""
    p = {k: dict(v) for k, v in ml_config.CANDIDATES.items()}
    if not balancing.uses_class_weight():
        for v in p.values():
            v.pop("class_weight", None)
    return p


def candidates() -> dict:
    """Kandidat baru (belum dilatih). Imputasi dan scaling menjadi bagian pipeline ML sendiri."""
    s, p = ml_config.SEED, _params()
    return {
        "logistic_regression": make_pipeline(
            SimpleImputer(strategy="median"), StandardScaler(),
            LogisticRegression(random_state=s, **p["logistic_regression"]),
        ),
        "random_forest": make_pipeline(
            SimpleImputer(strategy="median"),
            RandomForestClassifier(random_state=s, **p["random_forest"]),
        ),
        "hist_gradient_boosting": HistGradientBoostingClassifier(random_state=s, **p["hist_gradient_boosting"]),
    }
