"""Ekspor bahan MLOps untuk situs statis: data latih dasar, kontrak data, dan registry awal (v001).

Dengan bahan ini, siklus MLOps Level 1 berjalan di browser (web/js/mlops/): validasi batch data baru,
retraining ML + DL di Web Worker, validation gate, registry versi, promosi/rollback, dan monitoring drift.

Menghasilkan:
  web/data/mlops/train.csv               data latih dasar: Project_ID + 40 atribut gate + Risk_Level
  web/data/mlops/contract.json           kontrak data (rentang, kategori, kelas) + pergeseran simulasi drift
  web/data/mlops/registry.json           indeks registry awal: v001 production
  web/data/mlops/v001/model_card.json    model card v001 (dilatih pipeline Python)
  web/data/mlops/v001/reference.json     statistik data latih v001 (PSI drift, nilai tipikal)

Pemakaian (dari root repo, setelah pipeline Python menghasilkan v001):
  cd backend && PYTHONPATH=. ../.venv/bin/python ../scripts/export_web_mlops.py
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.core import config  # noqa: E402
from app.mlops import registry  # noqa: E402
from app.services import synthetic_data  # noqa: E402
from app.services.mlops_service import MAX_UPLOAD_BYTES  # noqa: E402

OUT = ROOT / "web" / "data" / "mlops"
COLUMNS = [config.ID_COL, *config.RAW_FEATURES, config.TARGET]


def main() -> None:
    version = registry.production_version()
    assert version == "v001", f"production = {version}, diharapkan v001"
    OUT.mkdir(parents=True, exist_ok=True)

    raw = pd.read_csv(config.RAW_DATA)
    df = raw[COLUMNS]
    csv_text = df.to_csv(index=False, lineterminator="\n")
    (OUT / "train.csv").write_text(csv_text, encoding="utf-8")
    # Sidik data versi browser: SHA-256 teks CSV (dihitung ulang identik oleh web/js/mlops/data.js).
    web_hash = hashlib.sha256(csv_text.encode("utf-8")).hexdigest()[:16]

    integer_cols = [c for c in config.NUMERIC_FEATURES if pd.api.types.is_integer_dtype(raw[c])]
    contract = {
        "id_col": config.ID_COL,
        "target": config.TARGET,
        "classes": config.CLASSES,
        "risk_classes": config.RISK_CLASSES,
        "raw_features": config.RAW_FEATURES,
        "numeric": {c: list(r) for c, r in config.NUMERIC_FEATURES.items()},
        "integer_cols": integer_cols,
        "ordinal": config.ORDINAL_FEATURES,
        "nominal": config.NOMINAL_FEATURES,
        "nullable_ordinals": config.NULLABLE_ORDINALS,
        "missing_label": config.MISSING_LABEL,
        "max_upload_bytes": MAX_UPLOAD_BYTES,
        # Skenario simulasi trafik drift (sama dengan app/services/synthetic_data.py)
        "drift": {
            "categorical": {c: {"level": lvl, "share": s} for c, (lvl, s) in synthetic_data._DRIFT_CATEGORY_SHIFTS.items()},
            "numeric": synthetic_data._DRIFT_NUMERIC_SHIFTS,
        },
        "base_data": {"file": "train.csv", "source": config.RAW_DATA.name, "rows": len(df), "data_hash": web_hash},
    }

    art = registry.load_artifacts(version)
    card = {**art["card"], "origin": "python", "web_data_hash": web_hash,
            "data_sources": [config.RAW_DATA.name]}
    entry = next(v for v in registry.list_versions()["versions"] if v["version"] == version)
    seed = {
        "production": version,
        "versions": [{**{k: entry[k] for k in ("version", "created_at", "run_id", "ml_algorithm",
                                               "test_roc_auc_ovr", "test_f1_macro")},
                      "status": "production", "origin": "python", "promoted_at": entry.get("promoted_at")}],
        "history": [{"ts": card["created_at"], "from": None, "to": version, "reason": "pipeline Python (awal)"}],
    }

    (OUT / version).mkdir(exist_ok=True)
    files = {
        OUT / "contract.json": contract,
        OUT / "registry.json": seed,
        OUT / version / "model_card.json": card,
        OUT / version / "reference.json": art["reference"],
    }
    for path, body in files.items():
        path.write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":"), default=str))
    for path in [OUT / "train.csv", *files]:
        print(f"{path.relative_to(OUT.parent)}: {path.stat().st_size / 1024:.1f} KiB")
    print(f"data_hash (web) = {web_hash}, baris = {len(df)}, kolom integer = {len(integer_cols)}")


if __name__ == "__main__":
    main()
