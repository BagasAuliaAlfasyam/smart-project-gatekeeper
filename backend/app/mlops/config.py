"""Konfigurasi proses MLOps: validation gate, monitoring drift, dan pemicu retraining."""
from __future__ import annotations

import os

# Model validation gate (syarat model boleh dipromosikan ke production)
GATE_MIN_ROC_AUC = 0.80      # roc_auc_ovr (macro) ensemble
GATE_MIN_F1 = 0.55           # f1_macro ensemble
GATE_MAX_REGRESSION = 0.01   # roc_auc_ovr model baru boleh turun maks 0.01 dari production

# Monitoring
DRIFT_MIN_SAMPLES = 30          # minimal jumlah prediksi sebelum drift dihitung
DRIFT_WINDOW = 200              # jumlah prediksi terakhir yang dibandingkan
PSI_WARN = 0.10
PSI_ALERT = 0.25
DRIFT_ALERT_FEATURE_RATIO = 0.20   # alert jika >=20% fitur ber-PSI >= PSI_ALERT

# Pemicu retraining
AUTO_RETRAIN_ON_DRIFT = os.getenv("AUTO_RETRAIN_ON_DRIFT", "false").lower() == "true"
RETRAIN_INTERVAL_HOURS = float(os.getenv("RETRAIN_INTERVAL_HOURS", "0"))   # 0 = scheduler mati
