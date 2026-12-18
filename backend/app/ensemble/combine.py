"""Penggabungan probabilitas ML dan DL menjadi probabilitas ensemble."""
from __future__ import annotations

import numpy as np

from app.ensemble import config as ens_config


def combine(p_ml: np.ndarray, p_dl: np.ndarray) -> np.ndarray:
    w = ens_config.WEIGHTS
    return w["ml"] * p_ml + w["dl"] * p_dl
