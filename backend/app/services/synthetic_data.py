"""Pembangkit data sintetis dari dataset mentah: batch retraining dan simulasi trafik."""
from __future__ import annotations

from datetime import datetime

import numpy as np
import pandas as pd

from app.core import config

# Pergeseran distribusi untuk skenario drift: proyek yang masuk ke gate makin berisiko.
_DRIFT_CATEGORY_SHIFTS = {
    "Technology_Familiarity": ("New", 0.45),
    "Requirement_Stability": ("Volatile", 0.40),
    "Client_Experience_Level": ("First-time", 0.40),
    "Executive_Sponsorship": ("Weak", 0.35),
    "Documentation_Quality": ("Poor", 0.35),
    "Stakeholder_Engagement_Level": ("Poor", 0.30),
}
_DRIFT_NUMERIC_SHIFTS = {
    "Complexity_Score": 2.0,
    "Integration_Complexity": 2.0,
    "Vendor_Reliability_Score": -0.2,
    "Previous_Delivery_Success_Rate": -0.15,
    "Resource_Availability": -0.15,
}


def sample_raw(n: int, rng: np.random.Generator) -> pd.DataFrame:
    """Ambil n baris acak (dengan pengembalian jika n > jumlah baris) dari data mentah."""
    raw = pd.read_csv(config.RAW_DATA)
    return raw.sample(n=n, replace=n > len(raw), random_state=rng.integers(2**32)).reset_index(drop=True)


def add_noise(df: pd.DataFrame, rng: np.random.Generator, scale: float = 0.05) -> pd.DataFrame:
    """Beri derau multiplikatif kecil pada kolom numerik; tipe integer tetap integer."""
    out = df.copy()
    for col in config.NUMERIC_FEATURES:
        noisy = out[col].astype(float) * (1 + rng.normal(0, scale, len(out)))
        out[col] = noisy.round().astype(int) if pd.api.types.is_integer_dtype(df[col]) else noisy.round(2)
    return enforce_constraints(out)


def apply_drift(df: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    """Geser distribusi fitur gate kunci agar terdeteksi sebagai data drift."""
    out = df.copy()
    for col, (level, share) in _DRIFT_CATEGORY_SHIFTS.items():
        out.loc[rng.random(len(out)) < share, col] = level
    for col, delta in _DRIFT_NUMERIC_SHIFTS.items():
        out[col] = out[col] + delta
    return enforce_constraints(out)


def enforce_constraints(df: pd.DataFrame) -> pd.DataFrame:
    """Potong kolom numerik ke rentang config."""
    out = df.copy()
    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        out[col] = out[col].clip(lo, hi)
    return out


def labeled_batch(n: int, rng: np.random.Generator) -> pd.DataFrame:
    """Batch berlabel dari data mentah + derau kecil, dengan Project_ID baru yang unik."""
    batch = add_noise(sample_raw(n, rng), rng)
    stamp = datetime.now().strftime("%Y%m%d%H%M%S%f")
    batch[config.ID_COL] = [f"NEW_{stamp}_{i:03d}" for i in range(1, n + 1)]
    return batch[[config.ID_COL, *config.RAW_FEATURES, config.TARGET]]
