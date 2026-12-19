"""Penyeimbangan kelas pada data latih: bobot kelas, oversampling acak, SMOTE, atau augmentasi derau.

Hanya data latih yang diubah. Data validasi (early stopping DL) dan holdout uji tidak pernah disentuh,
dan pada cross-validation ML penambahan data dilakukan di dalam tiap fold (lihat app/ml/train.py),
sehingga baris duplikat atau sintetis tidak ikut menilai model.

Metode (config.BALANCING):
  class_weight       bawaan: data tidak ditambah; ML memakai class_weight kandidat, DL memakai loss berbobot
  none               tanpa penyeimbangan: data tidak ditambah, class_weight ML dan bobot loss DL dimatikan
  random_oversample  gandakan baris acak kelas minoritas
  smote              baris sintetis di antara satu baris minoritas dan salah satu dari k tetangga sekelasnya
  augment_noise      salinan baris minoritas ditambah derau Gaussian kecil pada kolom kontinu

Tiga metode terakhir menambah baris tiap kelas sampai ceil(config.BALANCING_RATIO x jumlah kelas terbesar),
lalu mematikan class_weight dan bobot loss karena data latih sudah seimbang.
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

from app.core import config

METHODS = ["class_weight", "none", "random_oversample", "smote", "augment_noise"]
RESAMPLING = {"random_oversample", "smote", "augment_noise"}


def uses_class_weight() -> bool:
    """ML memakai class_weight kandidat dan DL memakai loss berbobot hanya pada mode class_weight."""
    return config.BALANCING == "class_weight"


def is_resampling() -> bool:
    return config.BALANCING in RESAMPLING


def target_counts(y: np.ndarray, ratio: float) -> dict[int, int]:
    """Jumlah baris tiap kelas setelah penyeimbangan; kelas yang sudah cukup tidak diubah."""
    labels, counts = np.unique(y, return_counts=True)
    goal = math.ceil(ratio * counts.max())
    return {int(c): max(int(n), goal) for c, n in zip(labels, counts)}


def _column_kinds(Xf: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(biner, bilangan bulat) per kolom, dilihat dari nilai data latih."""
    binary = np.all(np.isin(Xf, (0.0, 1.0)), axis=0)
    integer = np.all(np.isclose(Xf, np.round(Xf)), axis=0) & ~binary
    return binary, integer


def resample(X, y, method: str | None = None, ratio: float | None = None, k_neighbors: int | None = None,
             noise_scale: float | None = None, seed: int | None = None):
    """Data latih yang sudah diseimbangkan. Tanpa metode resampling, X dan y dikembalikan apa adanya.

    X: DataFrame atau array (NaN = kosong), y: label bilangan bulat. Baris asli tidak diubah dan selalu
    berada di depan; baris tambahan di belakang. Baris tambahan tidak punya NaN: nilai kosong diisi median
    data latih, sama dengan imputasi yang dilakukan model sendiri.
    """
    method = config.BALANCING if method is None else method
    if method not in RESAMPLING:
        return X, y
    ratio = config.BALANCING_RATIO if ratio is None else ratio
    k_neighbors = config.SMOTE_K if k_neighbors is None else k_neighbors
    noise_scale = config.NOISE_SCALE if noise_scale is None else noise_scale
    rng = np.random.default_rng(config.RANDOM_SEED if seed is None else seed)

    is_df = isinstance(X, pd.DataFrame)
    A = X.to_numpy(dtype=float) if is_df else np.asarray(X, dtype=float)
    y = np.asarray(y)
    med = np.nanmedian(A, axis=0)
    med = np.where(np.isnan(med), 0.0, med)
    Xf = np.where(np.isnan(A), med, A)
    binary, integer = _column_kinds(Xf)
    std = Xf.std(axis=0)

    new_X, new_y = [], []
    for cls, goal in target_counts(y, ratio).items():
        idx = np.flatnonzero(y == cls)
        need = goal - len(idx)
        if need <= 0:
            continue
        if method == "random_oversample" or (method == "smote" and len(idx) < 2):
            rows = A[rng.choice(idx, need, replace=True)]
        elif method == "augment_noise":
            base = Xf[rng.choice(idx, need, replace=True)]
            noise = rng.normal(0.0, 1.0, base.shape) * (noise_scale * std)
            rows = base + noise * ~(binary | integer)
        else:   # smote
            rows = _smote(Xf[idx], need, min(k_neighbors, len(idx) - 1), binary, integer, std, rng)
        new_X.append(rows)
        new_y.append(np.full(need, cls, dtype=y.dtype))

    if not new_X:
        return X, y
    A_out = np.vstack([A, *new_X])
    y_out = np.concatenate([y, *new_y])
    if is_df:
        return pd.DataFrame(A_out, columns=X.columns), y_out
    return A_out, y_out


def _smote(Xc: np.ndarray, need: int, k: int, binary: np.ndarray, integer: np.ndarray,
           std: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """SMOTE untuk satu kelas. Jarak dihitung pada fitur terstandardisasi (skala tiap kolom setara).

    Kolom kontinu: interpolasi x + u(tetangga - x), u ~ U(0,1). Kolom biner (one-hot, indikator): diambil dari
    salah satu induk secara acak, agar tetap 0/1. Kolom bilangan bulat (ordinal): hasil interpolasi dibulatkan.
    """
    Z = Xc / np.where(std > 0, std, 1.0)
    sq = (Z * Z).sum(axis=1)
    dist = sq[:, None] + sq[None, :] - 2.0 * Z @ Z.T
    np.fill_diagonal(dist, np.inf)
    nn = np.argsort(dist, axis=1)[:, :k]

    base = rng.integers(0, len(Xc), need)
    other = nn[base, rng.integers(0, k, need)]
    u = rng.random((need, 1))
    rows = Xc[base] + u * (Xc[other] - Xc[base])
    pick_other = rng.random(rows.shape) < 0.5
    rows = np.where(binary & pick_other, Xc[other], np.where(binary, Xc[base], rows))
    rows[:, integer] = np.round(rows[:, integer])
    return rows
