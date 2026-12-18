"""Definisi kandidat model ML (scikit-learn) dari ml/config.py."""
from __future__ import annotations

from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app.ml import config as ml_config


def candidates() -> dict:
    """Kandidat baru (belum dilatih). Imputasi dan scaling menjadi bagian pipeline ML sendiri."""
    s, p = ml_config.SEED, ml_config.CANDIDATES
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
