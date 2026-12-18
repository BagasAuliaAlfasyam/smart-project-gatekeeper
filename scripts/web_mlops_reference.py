"""Keluaran acuan pipeline Python untuk uji kesetaraan MLOps browser (web/js/mlops/).

Isi: ID baris latih/validasi/uji dari dataset.split, probabilitas Logistic Regression v001 di data uji,
satu batch drift deterministik (presisi penuh) beserta PSI-nya menurut monitoring.py.

Pemakaian (dari root repo):
  cd backend && LLM_ENABLED=false PYTHONPATH=. ../.venv/bin/python ../scripts/web_mlops_reference.py <out.json>
lalu: node scripts/check_web_mlops.mjs <out.json>
"""
import json
import sys

import numpy as np
import pandas as pd

from app.core import config
from app.mlops import monitoring, registry
from app.preprocessing import dataset
from app.services import synthetic_data


def _plain(v):
    """Nilai JSON presisi penuh: NaN jadi null, skalar numpy jadi Python."""
    if isinstance(v, float) and v != v:
        return None
    return v.item() if hasattr(v, "item") else v


def main(out_path: str) -> None:
    df, _ = dataset.load_training_data()
    d = dataset.split(df)
    rows = d["df"]
    ids = lambda idx: rows.loc[idx, config.ID_COL].astype(str).tolist()  # noqa: E731
    art = registry.load_artifacts("v001")
    proba_ml = art["ml_model"].predict_proba(d["X_test"])

    # Batch berlabel deterministik untuk uji PSI. Ditulis dengan float presisi penuh: pembulatan to_json
    # (10 digit) cukup untuk menggeser nilai melewati batas bin dan mengubah PSI.
    rng = np.random.default_rng(7)
    batch = synthetic_data.apply_drift(synthetic_data.sample_raw(150, rng), rng)
    batch[config.ID_COL] = [f"T{i:03d}" for i in range(150)]
    ref = art["reference"]
    psi = {col: monitoring._numeric_psi(r, pd.to_numeric(batch[col]).to_numpy()) for col, r in ref["numeric"].items()}
    for col, r in ref["categorical"].items():
        psi[col] = monitoring._categorical_psi(r, batch[col].fillna(config.MISSING_LABEL).astype(str))

    records = batch[[config.ID_COL, *config.RAW_FEATURES, config.TARGET]].to_dict(orient="records")
    out = {
        "train_ids": ids(d["X_train"].index), "val_ids": ids(d["X_val"].index), "test_ids": ids(d["X_test"].index),
        "proba_ml_test": proba_ml.tolist(),
        "drift_batch": [{k: _plain(v) for k, v in r.items()} for r in records],
        "psi": psi,
    }
    with open(out_path, "w") as f:
        json.dump(out, f)
    print(f"latih {len(out['train_ids'])} · validasi {len(out['val_ids'])} · uji {len(out['test_ids'])} -> {out_path}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("pemakaian: web_mlops_reference.py <out.json>")
    main(sys.argv[1])
