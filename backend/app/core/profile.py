"""Profil konfigurasi: satu dokumen JSON yang memuat config semua proses.

Bentuknya sama dengan file hasil "Ekspor JSON" di dashboard web (halaman Modeling, panel
Konfigurasi per proses). Setiap proses punya bagian sendiri:

  inference  dipakai saat inferensi; di web berlaku langsung
  training   dipakai saat training ulang (pipeline MLOps)
  backend    pengaturan yang hanya berjalan di backend lokal (GenAI, MLOps)

Pemakaian: set env CONFIG_PROFILE=/path/profil.json sebelum menjalankan backend atau pipeline.
Nilai profil menimpa nilai config.py tiap proses saat paket `app` dimuat (app/__init__.py),
sebelum modul lain membaca config. Tanpa env ini, config.py dipakai apa adanya.

SPEC (tipe dan rentang tiap parameter) ikut diekspor ke web/data/model/*.json, sehingga validasi
di browser memakai aturan yang sama dengan validasi di sini.
"""
from __future__ import annotations

import copy
import json
import math
import os
from pathlib import Path

from app.core import config
from app.dl import config as dl_config
from app.ensemble import config as ens_config
from app.genai import config as genai_config
from app.ml import config as ml_config
from app.mlops import config as mlops_config
from app.preprocessing import balancing

SCHEMA_ID = "smart-project-gatekeeper/config@1"
PROCESSES = ["preprocessing", "ml", "dl", "ensemble", "genai", "mlops"]

# Profil yang sedang dipakai (None = config.py apa adanya). Dicatat di model card saat training.
ACTIVE: dict | None = None


def _int(lo: int, hi: int) -> dict:
    return {"type": "int", "min": lo, "max": hi}


def _num(lo: float, hi: float) -> dict:
    return {"type": "num", "min": lo, "max": hi}


_BOOL = {"type": "bool"}


def _optional(spec: dict) -> dict:
    """Kunci yang boleh tidak ada di profil (ditambahkan setelah profil lama dibuat); bila tidak ada,
    nilai bawaan config.py yang dipakai."""
    return {**spec, "optional": True}


SPEC: dict[str, dict[str, dict[str, dict]]] = {
    "preprocessing": {
        "inference": {"fill_optional": _BOOL},
        "training": {
            "random_seed": _int(0, 2**31 - 1),
            "holdout_modulo": _int(2, 20),
            "val_size": _num(0.05, 0.5),
            # penyeimbangan kelas, hanya data latih (preprocessing/balancing.py)
            "balancing": _optional({"type": "enum", "options": list(balancing.METHODS)}),
            "balancing_ratio": _optional(_num(0.1, 1.0)),
            "smote_k": _optional(_int(1, 20)),
            "noise_scale": _optional(_num(0.0, 1.0)),
        },
    },
    "ml": {
        "inference": {"enabled": _BOOL},
        "training": {
            "cv_folds": _int(2, 20),
            "cv_scoring": {"type": "enum", "options": ["roc_auc_ovr", "f1_macro", "balanced_accuracy", "accuracy"]},
            # semua kandidat wajib ada (ml/model.py membangun ketiganya); random_state diatur dari random_seed
            "candidates": {"type": "candidates", "keys": list(ml_config.CANDIDATES), "reserved": ["random_state"]},
        },
    },
    "dl": {
        "inference": {"enabled": _BOOL},
        "training": {
            "hidden_layers": {"type": "int_list", "min": 4, "max": 1024, "min_len": 1, "max_len": 5},
            "dropout": _num(0, 0.9),
            "lr": _num(1e-6, 1),
            "weight_decay": _num(0, 1),
            "batch_size": _int(8, 4096),
            "max_epochs": _int(1, 5000),
            "patience": _int(1, 5000),
        },
    },
    "ensemble": {
        "inference": {
            "w_ml": _num(0, 1),
            "decision_map": {"type": "decision_map", "keys": config.CLASSES, "options": list(ens_config.DECISION_LABELS)},
            "risk_classes": {"type": "subset", "options": config.CLASSES, "min_len": 1},
            "top_k": _int(1, 10),
        },
    },
    "genai": {
        "backend": {
            "rag_top_k": _int(1, 20),
            "rag_gate_top_k": _int(0, 10),
            "usd_idr_rate": _num(1, 1_000_000),
            "llm_timeout_s": _num(1, 3600),
            "llm_max_calls_per_hour": _int(0, 100_000),
        },
    },
    "mlops": {
        "backend": {
            "gate_min_roc_auc": _num(0, 1),
            "gate_min_f1": _num(0, 1),
            "gate_max_regression": _num(0, 1),
            "drift_min_samples": _int(1, 100_000),
            "drift_window": _int(1, 100_000),
            "psi_warn": _num(0, 10),
            "psi_alert": _num(0, 10),
            "drift_alert_feature_ratio": _num(0, 1),
            "auto_retrain_on_drift": _BOOL,
            "retrain_interval_hours": _num(0, 8760),
        },
    },
}


def current() -> dict:
    """Config yang sedang berlaku, dalam bentuk profil."""
    w = ens_config.WEIGHTS
    return {
        "preprocessing": {
            "inference": {"fill_optional": config.FILL_OPTIONAL},
            "training": {"random_seed": config.RANDOM_SEED, "holdout_modulo": config.HOLDOUT_MODULO,
                         "val_size": config.VAL_SIZE, "balancing": config.BALANCING,
                         "balancing_ratio": config.BALANCING_RATIO, "smote_k": config.SMOTE_K,
                         "noise_scale": config.NOISE_SCALE},
        },
        "ml": {
            "inference": {"enabled": w["ml"] > 0},
            "training": {"cv_folds": ml_config.CV_FOLDS, "cv_scoring": ml_config.CV_SCORING,
                         "candidates": copy.deepcopy(ml_config.CANDIDATES)},
        },
        "dl": {
            "inference": {"enabled": w["dl"] > 0},
            "training": copy.deepcopy(dl_config.PARAMS),
        },
        "ensemble": {
            "inference": {"w_ml": w["ml"], "decision_map": dict(ens_config.DECISION_MAP),
                          "risk_classes": list(config.RISK_CLASSES), "top_k": ens_config.DRIVERS_TOP_K},
        },
        "genai": {
            "backend": {"rag_top_k": genai_config.RAG_TOP_K, "rag_gate_top_k": genai_config.RAG_GATE_TOP_K,
                        "usd_idr_rate": genai_config.USD_IDR_RATE, "llm_timeout_s": genai_config.LLM_TIMEOUT_S,
                        "llm_max_calls_per_hour": genai_config.LLM_MAX_CALLS_PER_HOUR},
        },
        "mlops": {
            "backend": {"gate_min_roc_auc": mlops_config.GATE_MIN_ROC_AUC, "gate_min_f1": mlops_config.GATE_MIN_F1,
                        "gate_max_regression": mlops_config.GATE_MAX_REGRESSION,
                        "drift_min_samples": mlops_config.DRIFT_MIN_SAMPLES, "drift_window": mlops_config.DRIFT_WINDOW,
                        "psi_warn": mlops_config.PSI_WARN, "psi_alert": mlops_config.PSI_ALERT,
                        "drift_alert_feature_ratio": mlops_config.DRIFT_ALERT_FEATURE_RATIO,
                        "auto_retrain_on_drift": mlops_config.AUTO_RETRAIN_ON_DRIFT,
                        "retrain_interval_hours": mlops_config.RETRAIN_INTERVAL_HOURS},
        },
    }


# ---------------------------------------------------------------------------
# Validasi
# ---------------------------------------------------------------------------
def _is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _is_num(v) -> bool:
    return (isinstance(v, (int, float)) and not isinstance(v, bool)) and math.isfinite(v)


def _check(path: str, v, spec: dict) -> list[str]:
    t = spec["type"]
    rng = f"{spec.get('min')} sampai {spec.get('max')}"
    if t == "bool":
        return [] if isinstance(v, bool) else [f"{path}: harus true atau false"]
    if t == "int":
        if not _is_int(v) or not spec["min"] <= v <= spec["max"]:
            return [f"{path}: harus bilangan bulat {rng}"]
        return []
    if t == "num":
        if not _is_num(v) or not spec["min"] <= v <= spec["max"]:
            return [f"{path}: harus angka {rng}"]
        return []
    if t == "enum":
        return [] if v in spec["options"] else [f"{path}: harus salah satu dari {', '.join(spec['options'])}"]
    if t == "int_list":
        ok = (isinstance(v, list) and spec["min_len"] <= len(v) <= spec["max_len"]
              and all(_is_int(x) and spec["min"] <= x <= spec["max"] for x in v))
        return [] if ok else [f"{path}: harus daftar {spec['min_len']} sampai {spec['max_len']} bilangan bulat {rng}"]
    if t == "decision_map":
        if not isinstance(v, dict) or sorted(v) != sorted(spec["keys"]):
            return [f"{path}: harus berisi tepat kelas {', '.join(spec['keys'])}"]
        return [f"{path}.{k}: harus salah satu dari {', '.join(spec['options'])}" for k in spec["keys"]
                if v[k] not in spec["options"]]
    if t == "subset":
        ok = (isinstance(v, list) and len(v) >= spec["min_len"] and len(set(v)) == len(v)
              and all(x in spec["options"] for x in v))
        return [] if ok else [f"{path}: harus daftar minimal {spec['min_len']} kelas dari {', '.join(spec['options'])}, tanpa duplikat"]
    if t == "candidates":
        if not isinstance(v, dict) or sorted(v) != sorted(spec["keys"]):
            return [f"{path}: harus berisi tepat kandidat {', '.join(spec['keys'])}"]
        errs = []
        for name, params in v.items():
            if not isinstance(params, dict):
                errs.append(f"{path}.{name}: harus objek hyperparameter")
                continue
            for k, x in params.items():
                if k in spec["reserved"]:
                    errs.append(f"{path}.{name}.{k}: diatur otomatis dari preprocessing.training.random_seed")
                elif not (x is None or isinstance(x, (bool, str)) or _is_num(x)):
                    errs.append(f"{path}.{name}.{k}: harus angka, teks, true/false, atau null")
        return errs
    raise ValueError(f"tipe spec tidak dikenal: {t}")


def validate(cfg) -> list[str]:
    """Daftar kesalahan (kosong = valid). Semua proses dan kunci wajib ada; kunci lain ditolak."""
    if not isinstance(cfg, dict):
        return ["profil harus objek JSON"]
    errs = [f"{p}: proses tidak dikenal" for p in cfg if p not in SPEC]
    for proc, sections in SPEC.items():
        part = cfg.get(proc)
        if not isinstance(part, dict):
            errs.append(f"{proc}: bagian proses ini tidak ada")
            continue
        errs += [f"{proc}.{s}: bagian tidak dikenal" for s in part if s not in sections]
        for sec, keys in sections.items():
            body = part.get(sec)
            if not isinstance(body, dict):
                errs.append(f"{proc}.{sec}: bagian ini tidak ada")
                continue
            errs += [f"{proc}.{sec}.{k}: kunci tidak dikenal" for k in body if k not in keys]
            for k, spec in keys.items():
                if k not in body:
                    if not spec.get("optional"):
                        errs.append(f"{proc}.{sec}.{k}: kunci wajib tidak ada")
                else:
                    errs += _check(f"{proc}.{sec}.{k}", body[k], spec)
    if errs:
        return errs
    # aturan antar-kunci
    if not cfg["ml"]["inference"]["enabled"] and not cfg["dl"]["inference"]["enabled"]:
        errs.append("ml.inference.enabled dan dl.inference.enabled tidak boleh keduanya false")
    dl = cfg["dl"]["training"]
    if dl["patience"] > dl["max_epochs"]:
        errs.append("dl.training.patience tidak boleh lebih besar dari max_epochs")
    ops = cfg["mlops"]["backend"]
    if ops["psi_alert"] <= ops["psi_warn"]:
        errs.append("mlops.backend.psi_alert harus lebih besar dari psi_warn")
    if ops["drift_window"] < ops["drift_min_samples"]:
        errs.append("mlops.backend.drift_window tidak boleh lebih kecil dari drift_min_samples")
    return errs


def config_of(doc: dict) -> dict:
    """Bagian config dari file ekspor web ({schema, name, config}) atau profil polos."""
    if isinstance(doc, dict) and "config" in doc and "schema" in doc:
        if doc["schema"] != SCHEMA_ID:
            raise ValueError(f"schema profil {doc['schema']!r} tidak didukung, harus {SCHEMA_ID!r}")
        return doc["config"]
    return doc


# ---------------------------------------------------------------------------
# Penerapan
# ---------------------------------------------------------------------------
def apply(cfg: dict) -> None:
    """Timpa nilai config.py tiap proses dengan isi profil. Profil tidak valid ditolak seluruhnya."""
    errs = validate(cfg)
    if errs:
        raise ValueError("Profil konfigurasi tidak valid:\n- " + "\n- ".join(errs))
    pre, ml, dl, ens = (cfg[p] for p in ("preprocessing", "ml", "dl", "ensemble"))
    gen, ops = cfg["genai"]["backend"], cfg["mlops"]["backend"]

    config.FILL_OPTIONAL = pre["inference"]["fill_optional"]
    config.RANDOM_SEED = ml_config.SEED = dl_config.SEED = pre["training"]["random_seed"]
    config.HOLDOUT_MODULO = pre["training"]["holdout_modulo"]
    config.VAL_SIZE = float(pre["training"]["val_size"])
    t = pre["training"]   # kunci opsional: tidak ada = bawaan config.py tetap dipakai
    config.BALANCING = t.get("balancing", config.BALANCING)
    config.BALANCING_RATIO = float(t.get("balancing_ratio", config.BALANCING_RATIO))
    config.SMOTE_K = t.get("smote_k", config.SMOTE_K)
    config.NOISE_SCALE = float(t.get("noise_scale", config.NOISE_SCALE))

    ml_config.CV_FOLDS = ml["training"]["cv_folds"]
    ml_config.CV_SCORING = ml["training"]["cv_scoring"]
    ml_config.CANDIDATES = copy.deepcopy(ml["training"]["candidates"])
    dl_config.PARAMS = copy.deepcopy(dl["training"])

    use_ml, use_dl = ml["inference"]["enabled"], dl["inference"]["enabled"]
    w_ml = float(ens["inference"]["w_ml"]) if use_ml and use_dl else (1.0 if use_ml else 0.0)
    ens_config.WEIGHTS = {"ml": w_ml, "dl": 1.0 - w_ml}
    ens_config.DECISION_MAP = dict(ens["inference"]["decision_map"])
    config.RISK_CLASSES = [c for c in config.CLASSES if c in ens["inference"]["risk_classes"]]
    ens_config.DRIVERS_TOP_K = ens["inference"]["top_k"]

    genai_config.RAG_TOP_K = gen["rag_top_k"]
    genai_config.RAG_GATE_TOP_K = gen["rag_gate_top_k"]
    genai_config.USD_IDR_RATE = float(gen["usd_idr_rate"])
    genai_config.LLM_TIMEOUT_S = float(gen["llm_timeout_s"])
    genai_config.LLM_MAX_CALLS_PER_HOUR = gen["llm_max_calls_per_hour"]

    mlops_config.GATE_MIN_ROC_AUC = ops["gate_min_roc_auc"]
    mlops_config.GATE_MIN_F1 = ops["gate_min_f1"]
    mlops_config.GATE_MAX_REGRESSION = ops["gate_max_regression"]
    mlops_config.DRIFT_MIN_SAMPLES = ops["drift_min_samples"]
    mlops_config.DRIFT_WINDOW = ops["drift_window"]
    mlops_config.PSI_WARN = ops["psi_warn"]
    mlops_config.PSI_ALERT = ops["psi_alert"]
    mlops_config.DRIFT_ALERT_FEATURE_RATIO = ops["drift_alert_feature_ratio"]
    mlops_config.AUTO_RETRAIN_ON_DRIFT = ops["auto_retrain_on_drift"]
    mlops_config.RETRAIN_INTERVAL_HOURS = float(ops["retrain_interval_hours"])


def load(path: str | Path) -> tuple[dict, str | None]:
    """Baca file profil. Mengembalikan (config, nama profil)."""
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    return config_of(doc), (doc.get("name") if isinstance(doc, dict) else None)


def apply_from_env() -> None:
    """Terapkan profil dari env CONFIG_PROFILE (bila diset). Dipanggil sekali dari app/__init__.py."""
    global ACTIVE
    path = os.getenv("CONFIG_PROFILE", "").strip()
    if not path:
        return
    cfg, name = load(path)
    apply(cfg)
    ACTIVE = {"file": Path(path).name, "name": name}
