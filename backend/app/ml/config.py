"""Konfigurasi proses ML (scikit-learn).

Beberapa kandidat model dibandingkan dengan cross-validation pada data latih;
kandidat dengan skor rata-rata tertinggi dilatih ulang pada seluruh data latih.
"""
from __future__ import annotations

from app.core.config import RANDOM_SEED

SEED = RANDOM_SEED
CV_FOLDS = 5
CV_SCORING = "roc_auc_ovr"

# Hyperparameter tiap kandidat (urutan menentukan urutan evaluasi CV).
CANDIDATES: dict[str, dict] = {
    "logistic_regression": {"max_iter": 3000, "class_weight": "balanced"},
    "random_forest": {"n_estimators": 300, "min_samples_leaf": 2, "max_features": "sqrt",
                      "class_weight": "balanced", "n_jobs": -1},
    "hist_gradient_boosting": {"max_depth": 3, "learning_rate": 0.05, "max_iter": 300,
                               "class_weight": "balanced"},
}

DISPLAY_NAMES = {
    "logistic_regression": "Logistic Regression",
    "random_forest": "Random Forest",
    "hist_gradient_boosting": "Hist Gradient Boosting",
}

ARTIFACT_FILE = "ml_model.joblib"
