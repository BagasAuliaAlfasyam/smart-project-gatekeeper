"""Data latih: pemuatan, fingerprint, dan pembagian train / validasi / holdout uji."""
from __future__ import annotations

import hashlib

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split

from app.core import config
from app.preprocessing.features import build_features, encode_target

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


def split(df: pd.DataFrame) -> dict:
    """Fitur + target, lalu holdout deterministik (Project_ID); sisanya train/val acak terstratifikasi."""
    df = df.reset_index(drop=True)
    X = build_features(df)
    y = encode_target(df[config.TARGET])
    is_test = holdout_mask(df[config.ID_COL])
    X_rest, y_rest = X[~is_test], y[~is_test]
    X_train, X_val, y_train, y_val = train_test_split(
        X_rest, y_rest, test_size=config.VAL_SIZE, stratify=y_rest, random_state=config.RANDOM_SEED)
    return {
        "df": df, "feature_names": list(X.columns), "is_test": is_test,
        "X_train": X_train, "y_train": y_train, "X_val": X_val, "y_val": y_val,
        "X_test": X[is_test], "y_test": y[is_test],
    }
