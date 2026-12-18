"""Data halaman "Alur Modelling" situs statis (web/data/modelling.json).

Semua angka dihitung dari dataset mentah dan model card v001; tidak ada angka yang diketik tangan.
Pemakaian (dari root repo):
  cd backend && PYTHONPATH=. ../.venv/bin/python ../scripts/build_web_data.py
"""
import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.core import config  # noqa: E402
from app.mlops import config as mlops_config  # noqa: E402
from app.preprocessing.features import FEATURE_LABELS  # noqa: E402
from app.mlops import registry  # noqa: E402


def main() -> None:
    df = pd.read_csv(ROOT / "data/raw/project_risk_raw_dataset.csv")
    card = registry.load_artifacts("v001")["card"]
    classes = config.CLASSES
    runtime = [c for c in df.columns if c not in config.RAW_FEATURES and c not in (config.ID_COL, config.TARGET)]
    missing = {c: round(float(df[c].isna().mean()), 4) for c in df.columns if df[c].isna().any()}

    def share_by(col: str, order: list[str]) -> list[dict]:
        rows = []
        for lvl in order:
            sub = df[df[col] == lvl][config.TARGET]
            rows.append({"level": lvl, "n": int(len(sub)),
                         "share": {c: round(float((sub == c).mean()), 4) for c in classes}})
        return rows

    n_onehot = sum(len(v) for v in config.NOMINAL_FEATURES.values())
    data = {
        "source": "Kaggle: Project Management Risk (raw), CDLA-Permissive-1.0. Data simulasi, bukan data proyek Neuronworks.",
        "eda": {
            "n_rows": int(len(df)), "n_cols": int(df.shape[1]), "target": config.TARGET,
            "class_counts": {c: int((df[config.TARGET] == c).sum()) for c in classes},
            "missing": dict(sorted(missing.items(), key=lambda kv: -kv[1])),
            "runtime_excluded": runtime,
            "n_gate_features": len(config.RAW_FEATURES),
            "by_tech_familiarity": share_by("Technology_Familiarity", config.ORDINAL_FEATURES["Technology_Familiarity"]),
            "by_contract": share_by("Contract_Type", config.NOMINAL_FEATURES["Contract_Type"]),
            "median_by_class": {col: {"label": FEATURE_LABELS.get(col, col),
                                      "values": {c: round(float(df[df[config.TARGET] == c][col].median()), 3) for c in classes}}
                                for col in ["Complexity_Score", "Previous_Delivery_Success_Rate", "Resource_Availability"]},
        },
        "preprocessing": {
            "groups": [
                {"name": "Numerik", "n": len(config.NUMERIC_FEATURES), "how": "apa adanya; kosong diisi median"},
                {"name": "Ordinal", "n": len(config.ORDINAL_FEATURES), "how": "dikodekan 0..n-1 sesuai urutan level"},
                {"name": "Indikator kosong", "n": len(config.NULLABLE_ORDINALS), "how": "1 bila ordinal nullable tidak disebutkan"},
                {"name": "One-hot", "n": n_onehot, "how": f"{len(config.NOMINAL_FEATURES)} kolom kategori nominal"},
                {"name": "Fitur turunan", "n": 3, "how": "anggaran per bulan, anggaran per anggota tim, total dependency"},
            ],
            "n_raw": len(config.RAW_FEATURES), "n_features": len(card["feature_names"]),
            "scaling": "Median imputer lalu StandardScaler (ML); isi nilai lalu standardisasi z-score (DL)",
            "split_rule": f"Holdout deterministik: md5(Project_ID) % {config.HOLDOUT_MODULO} == 0; sisanya dibagi train/validasi {int((1 - config.VAL_SIZE) * 100)}:{int(config.VAL_SIZE * 100)}",
            "split_sizes": card["split_sizes"],
            "nullable": config.NULLABLE_ORDINALS,
        },
        "modeling": {
            "cv_metric": "ROC AUC OvR (macro), 5-fold cross-validation pada data train",
            "cv_scores": card["ml_cv_scores"], "ml_chosen": card["ml_algorithm"],
            "dl": card["dl_architecture"], "dl_history": card["dl_history"],
            "ensemble": "Rata-rata probabilitas ML dan DL; kelas tertinggi dipetakan ke keputusan gate",
            "decision_map": card["decision_map"], "seed": card["seed"],
        },
        "evaluation": {
            "n_test": card["split_sizes"]["test"],
            "metrics": {k: {m: v for m, v in card["test_metrics"][k].items() if not isinstance(v, (dict, list))}
                        for k in ("ml", "dl", "ensemble", "baseline_majority")},
            "per_class": card["test_metrics"]["ensemble"]["per_class"],
            "confusion": card["test_metrics"]["ensemble"]["confusion_matrix"],
            "confusion_by_model": {k: card["test_metrics"][k]["confusion_matrix"] for k in ("ml", "dl", "ensemble")
                                   if "confusion_matrix" in card["test_metrics"][k]},
            "per_class_by_model": {k: card["test_metrics"][k]["per_class"] for k in ("ml", "dl", "ensemble")
                                   if "per_class" in card["test_metrics"][k]},
            "gate": {"checks": card["gate"]["checks"], "passed": card["gate"]["passed"],
                     "thresholds": {"min_roc_auc": mlops_config.GATE_MIN_ROC_AUC, "min_f1": mlops_config.GATE_MIN_F1,
                                    "max_regression": mlops_config.GATE_MAX_REGRESSION}},
        },
        "model_version": card["version"], "created_at": card["created_at"],
    }
    out = ROOT / "web/data/modelling.json"
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(out, f"{out.stat().st_size / 1024:.1f} KiB", "runtime excluded:", len(runtime))


if __name__ == "__main__":
    main()
