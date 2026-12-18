"""Ekspor model production ke JSON agar inferensi bisa jalan di browser, satu file per proses.

Menghasilkan:
  web/data/model/preprocessing.json  kontrak fitur, label, nilai tipikal (dibaca web/js/model/preprocessing.js)
  web/data/model/ml.json             Logistic Regression: imputer, scaler, koefisien (web/js/model/ml.js)
  web/data/model/dl.json             MLP: normalisasi input dan bobot tiap layer (web/js/model/dl.js)
  web/data/model/ensemble.json       bobot ensemble, keputusan gate, penjelasan (web/js/model/ensemble.js)
  web/data/model/genai.json          pengaturan GenAI (tidak berjalan di browser; situs memakai rekaman)
  web/data/model/mlops.json          pengaturan MLOps (hanya backend lokal)
Setiap file juga memuat `config` (nilai config.py proses itu dalam bentuk profil) dan `config_spec`
(tipe dan rentang tiap parameter) dari app/core/profile.py; dibaca web/js/config.js untuk panel konfigurasi.
  web/data/schema.json               keluaran persis GET /api/meta/schema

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
from app.ensemble import config as ens_config  # noqa: E402
from app.dl import config as dl_config  # noqa: E402
from app.ml import config as ml_config  # noqa: E402
from app.genai import config as genai_config  # noqa: E402
from app.core import profile  # noqa: E402
from app.ensemble.predictor import Predictor  # noqa: E402
from app.preprocessing.features import ENGINEERED_FEATURES, FEATURE_LABELS, feature_names  # noqa: E402
from app.mlops import registry  # noqa: E402
from app.mlops.serving import model_server  # noqa: E402
from app.services import system_service  # noqa: E402

OUT_DIR = ROOT / "web" / "data"
MODEL_DIR = OUT_DIR / "model"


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

    pred = Predictor(art)
    engineered = [
        {"name": "Budget_per_Month", "op": "div", "a": "Project_Budget_USD", "b": "Estimated_Timeline_Months"},
        {"name": "Budget_per_Member", "op": "div", "a": "Project_Budget_USD", "b": "Team_Size"},
        {"name": "Total_Dependencies", "op": "add", "a": "External_Dependencies_Count",
         "b": "Cross_Functional_Dependencies"},
    ]
    assert [e["name"] for e in engineered] == ENGINEERED_FEATURES

    files = {
        # ---- Preprocessing: dipakai bersama oleh ML dan DL ----
        "preprocessing.json": {
            "model_version": version,
            "features": {
                "raw_features": config.RAW_FEATURES,
                "numeric": list(config.NUMERIC_FEATURES),
                "ordinal": config.ORDINAL_FEATURES,       # level -> kode 0..n-1; tak dikenal/kosong -> NaN
                "nominal": config.NOMINAL_FEATURES,       # one-hot; nama kolom "<col>__<level>"
                "nullable_ordinals": config.NULLABLE_ORDINALS,   # tambah kolom "<col>_Missing" (1 jika NaN)
                "fillable_optional": config.FILLABLE_OPTIONAL,
                "engineered": engineered,
                "engineered_note": "div: a/b, hasil inf/-inf dijadikan NaN; semua NaN diimputasi oleh imputer ML / fill DL.",
                "column_order": names,                    # 61 kolom, urutan masuk ke ML dan DL
            },
            "feature_labels": FEATURE_LABELS,
            "missing_label": config.MISSING_LABEL,
            "typical": typical,                           # median numerik / modus kategorikal (presisi penuh)
            "reference": {"n_rows": ref.get("n_rows")},
        },
        # ---- ML: Logistic Regression (scikit-learn) ----
        "ml.json": {
            "model_version": version,
            "algorithm": card["ml_algorithm"],
            "display_name": pred._ml_display_name(),
            "pipeline": ["median_imputer", "standard_scaler", "logistic_regression"],
            "params": ml_config.CANDIDATES[card["ml_algorithm"]],   # hyperparameter dari ml/config.py
            "imputer_median": f64(imputer.statistics_),
            "scaler_mean": f64(scaler.mean_),
            "scaler_scale": f64(scaler.scale_),
            "coef": f64(lr.coef_),
            "intercept": f64(lr.intercept_),
            "proba": "softmax(X_scaled @ coef.T + intercept)  (multinomial, bukan OvR)",
            "precision": "float64",
        },
        # ---- DL: MLP (PyTorch) ----
        "dl.json": {
            "model_version": version,
            "algorithm": dl_config.ALGORITHM,
            "input_prep": "NaN -> fill; (x - mean) / std; lalu float32",
            "fill": f64(dl.fill_),
            "mean": f64(dl.mean_),
            "std": f64(dl.std_),
            "layers": layers,
            "output": "softmax(logits)",
            "precision": "float32",
        },
        # ---- Ensemble: gabungan ML + DL, keputusan gate, penjelasan ----
        "ensemble.json": {
            "model_version": version,
            "weights": ens_config.WEIGHTS,
            "classes": card["classes"],
            "risk_classes": config.RISK_CLASSES,          # skor risiko = jumlah P(kelas-kelas ini)
            "decision_map": card["decision_map"],
            "decision_labels": ens_config.DECISION_LABELS,
            "explain": {
                "method": "occlusion: ganti satu fitur mentah dengan nilai tipikal, ukur penurunan skor risiko ensemble",
                "top_k": ens_config.DRIVERS_TOP_K,
                "perturbed_features": config.RAW_FEATURES,
                "increase_label": "menaikkan risiko",
                "decrease_label": "menurunkan risiko",
            },
            "card_metrics": {"test_metrics": card.get("test_metrics"), "n_rows": card.get("n_rows"),
                             "split_sizes": card.get("split_sizes")},
        },
        # ---- GenAI: tidak dijalankan di browser; situs memakai rekaman dari LLM lokal ----
        "genai.json": {
            "tasks": ["Ekstraksi dokumen proyek menjadi 40 isian", "Memo rekomendasi gate dengan RAG"],
            "retriever": "TF-IDF + cosine similarity, potongan per bagian '## '",
            "rag_top_k": genai_config.RAG_TOP_K,
            "rag_gate_top_k": genai_config.RAG_GATE_TOP_K,
            "knowledge_base": [
                {"file": f.name, "title": next((ln[2:].strip() for ln in f.read_text(encoding="utf-8").splitlines()
                                                if ln.startswith("# ")), f.stem)}
                for f in sorted(genai_config.KNOWLEDGE_BASE_DIR.glob("*.md"))
            ],
            "usd_idr_rate": genai_config.USD_IDR_RATE,
            "llm_timeout_s": genai_config.LLM_TIMEOUT_S,
            "llm_max_calls_per_hour": genai_config.LLM_MAX_CALLS_PER_HOUR,
            "recordings": "data/demo/<id>.json",
        },
    }

    # ---- MLOps: hanya backend lokal ----
    files["mlops.json"] = {
        "tasks": ["Validation gate sebelum promosi model", "Monitoring drift (PSI)", "Pemicu retraining"],
    }
    # ---- config tiap proses (bentuk profil) + aturan validasinya ----
    cur = profile.current()
    for proc in profile.PROCESSES:
        files[f"{proc}.json"] |= {"config": cur[proc], "config_spec": profile.SPEC[proc]}

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    for name, body in files.items():
        (MODEL_DIR / name).write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")))

    model_server.reload()
    assert model_server.version == version
    schema = system_service.form_schema()
    (OUT_DIR / "schema.json").write_text(json.dumps(schema, ensure_ascii=False, indent=1))

    for path in [*(MODEL_DIR / n for n in files), OUT_DIR / "schema.json"]:
        print(f"{path.relative_to(OUT_DIR)}: {path.stat().st_size / 1024:.1f} KiB")


if __name__ == "__main__":
    main()
