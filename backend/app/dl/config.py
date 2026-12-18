"""Konfigurasi proses DL (PyTorch MLP untuk data tabular)."""
from __future__ import annotations

from app.core.config import RANDOM_SEED

SEED = RANDOM_SEED
ALGORITHM = "MLP (PyTorch)"

# Arsitektur dan training. Early stopping memakai macro AUC OvR pada data validasi.
PARAMS = {
    "hidden_layers": [64, 32],
    "dropout": 0.2,
    "lr": 1e-3,
    "weight_decay": 1e-4,
    "batch_size": 64,
    "max_epochs": 300,
    "patience": 25,
}

ARTIFACT_FILE = "dl_model.pt"
