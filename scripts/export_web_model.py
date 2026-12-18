"""Ekspor model production (ML + DL + ensemble) ke JSON agar inferensi bisa jalan di browser.

Menghasilkan:
  web/data/model.json   semua parameter inferensi (fitur, preprocessing, LR, MLP, referensi tipikal)
  web/data/schema.json  keluaran persis GET /api/meta/schema

Pemakaian (dari root repo):
  cd backend && PYTHONPATH=. ../.venv/bin/python ../scripts/export_web_model.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.core import config  # noqa: E402
from app.ml import predictor as predictor_mod  # noqa: E402
from app.ml.features import ENGINEERED_FEATURES, FEATURE_LABELS, feature_names  # noqa: E402
from app.mlops import registry  # noqa: E402
from app.mlops.serving import model_server  # noqa: E402
from app.services import system_service  # noqa: E402

OUT_DIR = ROOT / "web" / "data"


def f64(a):
    """float64 apa adanya (repr terpendek yang round-trip, presisi penuh)."""
    return np.asarray(a, dtype=np.float64).tolist()


def f32(a):
    """float32: 9 digit signifikan cukup untuk round-trip eksak."""
    arr = np.asarray(a, dtype=np.float32)
    return json.loads(json.dumps([float(f"{x:.9g}") for x in arr.ravel()])) if arr.ndim == 1 else \
        [f32(row) for row in arr]


def main() -> None:
    version = registry.production_version()
    assert version == "v001", f"production = {version}, diharapkan v001"
    art = registry.load_artifacts(version)
    ml, dl, ref, card = art["ml_model"], art["dl_model"], art["reference"], art["card"]

    imputer, scaler, lr = (s for _, s in ml.steps)
    names = feature_names()
    assert names == card["feature_names"] and len(names) == 61
    assert lr.coef_.shape == (4, 61) and list(lr.classes_) == [0, 1, 2, 3]
    assert not np.isnan(imputer.statistics_).any()

    # ---- MLP: urutan layer dari state_dict ----
    seq = dl.model.net
    layers = []
    for m in seq:
        kind = type(m).__name__
        if kind == "Linear":
            layers.append({"type": "linear", "W": f32(m.weight.detach().numpy()), "b": f32(m.bias.detach().numpy())})
        elif kind == "BatchNorm1d":
            layers.append({"type": "batchnorm", "eps": float(m.eps),
                           "mean": f32(m.running_mean.numpy()), "var": f32(m.running_var.numpy()),
                           "gamma": f32(m.weight.detach().numpy()), "beta": f32(m.bias.detach().numpy())})
        elif kind == "ReLU":
            layers.append({"type": "relu"})
        elif kind == "Dropout":
            pass   # identitas saat inferensi
        else:
            raise ValueError(f"layer tidak dikenal: {kind}")

    typical = {c: ref["numeric"][c]["median"] for c in config.NUMERIC_FEATURES}
    typical |= {c: ref["categorical"][c]["mode"] for c in [*config.ORDINAL_FEATURES, *config.NOMINAL_FEATURES]}

    pred = predictor_mod.Predictor(art)
    model = {
        "model_version": version,
        "ml_algorithm": card["ml_algorithm"],
        "ml_display_name": pred._ml_display_name(),
        "dl_algorithm": predictor_mod.DL_ALGORITHM,
        "classes": card["classes"],
        "decision_map": card["decision_map"],
        "decision_labels": config.DECISION_LABELS,
        "risk_classes": config.RISK_CLASSES,          # skor risiko = jumlah P(kelas-kelas ini)
        "missing_label": config.MISSING_LABEL,
        "feature_labels": FEATURE_LABELS,
        "features": {
            "raw_features": config.RAW_FEATURES,
            "numeric": list(config.NUMERIC_FEATURES),
            "ordinal": config.ORDINAL_FEATURES,       # level -> kode 0..n-1; tak dikenal/kosong -> NaN
            "nominal": config.NOMINAL_FEATURES,       # one-hot; nama kolom "<col>__<level>"
            "nullable_ordinals": config.NULLABLE_ORDINALS,   # tambah kolom "<col>_Missing" (1 jika NaN)
            "fillable_optional": config.FILLABLE_OPTIONAL,
            "engineered": [
                {"name": "Budget_per_Month", "op": "div", "a": "Project_Budget_USD", "b": "Estimated_Timeline_Months"},
                {"name": "Budget_per_Member", "op": "div", "a": "Project_Budget_USD", "b": "Team_Size"},
                {"name": "Total_Dependencies", "op": "add", "a": "External_Dependencies_Count",
                 "b": "Cross_Functional_Dependencies"},
            ],
            "engineered_note": "div: a/b, hasil inf/-inf dijadikan NaN; semua NaN diimputasi oleh imputer ML / fill DL.",
            "column_order": names,                    # 61 kolom, urutan masuk ke ML dan DL
        },
        "ml": {
            "algorithm": "logistic_regression",
            "pipeline": ["median_imputer", "standard_scaler", "logistic_regression"],
            "imputer_median": f64(imputer.statistics_),
            "scaler_mean": f64(scaler.mean_),
            "scaler_scale": f64(scaler.scale_),
            "coef": f64(lr.coef_),
            "intercept": f64(lr.intercept_),
            "proba": "softmax(X_scaled @ coef.T + intercept)  (multinomial, bukan OvR)",
            "precision": "float64",
        },
        "dl": {
            "algorithm": predictor_mod.DL_ALGORITHM,
            "input_prep": "NaN -> fill; (x - mean) / std; lalu float32",
            "fill": f64(dl.fill_),
            "mean": f64(dl.mean_),
            "std": f64(dl.std_),
            "layers": layers,
            "output": "softmax(logits)",
            "precision": "float32",
        },
        "explain": {
            "method": "occlusion: ganti satu fitur mentah dengan nilai tipikal, ukur penurunan skor risiko ensemble",
            "top_k": predictor_mod._DRIVERS_TOP_K,
            "perturbed_features": config.RAW_FEATURES,
            "typical": typical,                       # median numerik / modus kategorikal (presisi penuh)
            "increase_label": "menaikkan risiko",
            "decrease_label": "menurunkan risiko",
        },
        "reference": {
            "numeric_median": {c: ref["numeric"][c]["median"] for c in config.NUMERIC_FEATURES},
            "categorical_mode": {c: ref["categorical"][c]["mode"]
                                 for c in [*config.ORDINAL_FEATURES, *config.NOMINAL_FEATURES]},
            "n_rows": ref.get("n_rows"),
        },
        "card_metrics": {"test_metrics": card.get("test_metrics"), "n_rows": card.get("n_rows"),
                         "split_sizes": card.get("split_sizes")},
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "model.json").write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")))

    model_server.reload()
    assert model_server.version == version
    schema = system_service.form_schema()
    (OUT_DIR / "schema.json").write_text(json.dumps(schema, ensure_ascii=False, indent=1))

    for n in ("model.json", "schema.json"):
        print(f"{n}: {(OUT_DIR / n).stat().st_size / 1024:.1f} KiB")


if __name__ == "__main__":
    main()
