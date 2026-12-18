"""Training & evaluasi: model ML (scikit-learn) + model DL (PyTorch MLP) + ensemble."""
from __future__ import annotations

import hashlib

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app.core import config
from app.ml.dl_model import DLClassifier
from app.ml.evaluation import baseline_majority, evaluate
from app.ml.features import build_features, encode_target

_COLUMNS = [config.ID_COL, *config.RAW_FEATURES, config.TARGET]


def load_training_data() -> tuple[pd.DataFrame, list[str]]:
    """Gabungkan data mentah + semua batch data baru yang sudah diterima."""
    sources = [config.RAW_DATA.name]
    frames = [pd.read_csv(config.RAW_DATA)]
    for f in sorted(config.INCOMING_DIR.glob("*.csv")):
        frames.append(pd.read_csv(f))
        sources.append(f.name)
    df = pd.concat(frames, ignore_index=True)
    return df[[c for c in _COLUMNS if c in df.columns]], sources


def known_project_ids() -> set[str]:
    """Project_ID yang sudah dipakai data training (untuk menolak ID ganda pada batch baru)."""
    df, _ = load_training_data()
    return set(df[config.ID_COL].astype(str))


def data_fingerprint(df: pd.DataFrame) -> str:
    return hashlib.sha256(pd.util.hash_pandas_object(df, index=False).values.tobytes()).hexdigest()[:16]


def holdout_mask(project_ids: pd.Series) -> np.ndarray:
    """Baris uji deterministik: hash(Project_ID) % 5 == 0.

    Stabil antar-run dan antar-versi data, sehingga model production tidak pernah dilatih
    pada baris holdout dan champion vs challenger dinilai pada baris yang sama.
    """
    return np.array([int(hashlib.md5(str(pid).encode()).hexdigest(), 16) % config.HOLDOUT_MODULO == 0
                     for pid in project_ids])


def ml_candidates() -> dict:
    s = config.RANDOM_SEED
    return {
        "logistic_regression": make_pipeline(
            SimpleImputer(strategy="median"), StandardScaler(),
            LogisticRegression(max_iter=3000, class_weight="balanced", random_state=s),
        ),
        "random_forest": make_pipeline(
            SimpleImputer(strategy="median"),
            RandomForestClassifier(n_estimators=300, min_samples_leaf=2, max_features="sqrt",
                                   class_weight="balanced", random_state=s, n_jobs=-1),
        ),
        "hist_gradient_boosting": HistGradientBoostingClassifier(
            max_depth=3, learning_rate=0.05, max_iter=300, class_weight="balanced", random_state=s,
        ),
    }


def train_all(df: pd.DataFrame, log=print) -> dict:
    df = df.reset_index(drop=True)
    X = build_features(df)
    y = encode_target(df[config.TARGET])
    feat_names = list(X.columns)

    # Holdout deterministik (berdasarkan Project_ID); sisanya dibagi train/val secara acak terstratifikasi.
    is_test = holdout_mask(df[config.ID_COL])
    X_test, y_test = X[is_test], y[is_test]
    X_rest, y_rest = X[~is_test], y[~is_test]
    X_train, X_val, y_train, y_val = train_test_split(
        X_rest, y_rest, test_size=config.VAL_SIZE, stratify=y_rest, random_state=config.RANDOM_SEED)
    log(f"Split: train={len(X_train)}, val={len(X_val)}, holdout={len(X_test)}")

    baseline = baseline_majority(y_train, y_test)

    # ---- ML: model selection dengan 5-fold CV (roc_auc_ovr) pada data train ----
    cv = StratifiedKFold(config.CV_FOLDS, shuffle=True, random_state=config.RANDOM_SEED)
    cv_scores = {}
    for name, est in ml_candidates().items():
        s = cross_val_score(est, X_train, y_train, cv=cv, scoring="roc_auc_ovr")
        cv_scores[name] = {"mean": round(float(s.mean()), 4), "std": round(float(s.std()), 4)}
        log(f"CV {name}: AUC-OvR {s.mean():.4f} ± {s.std():.4f}")
    best_ml = max(cv_scores, key=lambda k: cv_scores[k]["mean"])
    ml_model = ml_candidates()[best_ml].fit(X_train, y_train)
    log(f"Model ML terpilih: {best_ml}")

    # ---- DL: MLP PyTorch dengan early stopping pada macro AUC validation ----
    dl_model = DLClassifier(config.DL_PARAMS, config.CLASSES, seed=config.RANDOM_SEED).fit(
        X_train.to_numpy(), y_train, X_val.to_numpy(), y_val)
    log(f"DL MLP selesai: best_epoch={dl_model.best_epoch}, epochs={len(dl_model.history)}")

    # ---- Evaluasi akhir di holdout (tidak pernah dilihat saat training) ----
    p_ml = ml_model.predict_proba(X_test)
    p_dl = dl_model.predict_proba(X_test.to_numpy())
    test_metrics = {
        "baseline_majority": baseline,
        "ml": evaluate(y_test, p_ml),
        "dl": evaluate(y_test, p_dl),
        "ensemble": evaluate(y_test, (p_ml + p_dl) / 2),
    }
    for k in ("ml", "dl", "ensemble"):
        m = test_metrics[k]
        log(f"Holdout {k}: AUC-OvR={m['roc_auc_ovr']}, F1-macro={m['f1_macro']}, acc={m['accuracy']}")

    return {
        "ml_model": ml_model,
        "ml_name": best_ml,
        "dl_model": dl_model,
        "cv_scores": cv_scores,
        "test_metrics": test_metrics,
        "feature_names": feat_names,
        "split_sizes": {"train": len(X_train), "val": len(X_val), "test": len(X_test)},
        "dl_history": dl_model.history,
        "train_raw": df.loc[X_train.index],
        "test_raw": df[is_test],
        "y_test": y_test,
    }
