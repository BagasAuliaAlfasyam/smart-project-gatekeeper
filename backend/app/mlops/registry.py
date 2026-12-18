"""Model registry berbasis file (tanpa MLflow).

Struktur:
registry/
  registry.json              -> indeks semua versi + pointer production
  models/v001/
    ml_model.joblib          -> model ML (scikit-learn), ditulis/dibaca oleh app.ml.predict
    dl_model.pt              -> model DL (PyTorch MLP), ditulis/dibaca oleh app.dl.predict
    reference.json           -> statistik data training (untuk drift & explainability)
    model_card.json          -> metadata lengkap: metrik, parameter, hash data, gate

Status versi: staging -> production -> archived, atau rejected (gagal gate).
"""
from __future__ import annotations

import json
import threading

from app.core import config
from app.dl import predict as dl_predict
from app.dl.model import DLClassifier
from app.ml import predict as ml_predict
from app.mlops.metadata_store import log_event, now_iso

_lock = threading.Lock()


def _read_index() -> dict:
    if config.REGISTRY_INDEX.exists():
        return json.loads(config.REGISTRY_INDEX.read_text())
    return {"production": None, "versions": []}


def _write_index(idx: dict) -> None:
    config.REGISTRY_DIR.mkdir(parents=True, exist_ok=True)
    tmp = config.REGISTRY_INDEX.with_suffix(".tmp")
    tmp.write_text(json.dumps(idx, indent=2))
    tmp.replace(config.REGISTRY_INDEX)   # atomic write


def next_version() -> str:
    idx = _read_index()
    return f"v{len(idx['versions']) + 1:03d}"


def save_version(version: str, ml_model, dl_model: DLClassifier, reference: dict, card: dict, status: str) -> None:
    vdir = config.MODELS_DIR / version
    vdir.mkdir(parents=True, exist_ok=True)
    ml_predict.save(ml_model, vdir)
    dl_predict.save(dl_model, vdir)
    (vdir / "reference.json").write_text(json.dumps(reference, indent=2))
    card = {**card, "version": version, "created_at": now_iso()}
    (vdir / "model_card.json").write_text(json.dumps(card, indent=2, default=str))
    with _lock:
        idx = _read_index()
        idx["versions"].append({
            "version": version, "status": status, "created_at": card["created_at"],
            "run_id": card.get("run_id"), "ml_algorithm": card.get("ml_algorithm"),
            "test_roc_auc_ovr": card["test_metrics"]["ensemble"]["roc_auc_ovr"],
            "test_f1_macro": card["test_metrics"]["ensemble"]["f1_macro"],
        })
        _write_index(idx)


def list_versions() -> dict:
    return _read_index()


def production_version() -> str | None:
    return _read_index()["production"]


def get_card(version: str) -> dict:
    return json.loads((config.MODELS_DIR / version / "model_card.json").read_text())


def load_artifacts(version: str) -> dict:
    vdir = config.MODELS_DIR / version
    return {
        "version": version,
        "ml_model": ml_predict.load(vdir),
        "dl_model": dl_predict.load(vdir),
        "reference": json.loads((vdir / "reference.json").read_text()),
        "card": json.loads((vdir / "model_card.json").read_text()),
    }


def promote(version: str, reason: str = "manual") -> dict:
    with _lock:
        idx = _read_index()
        if version not in {v["version"] for v in idx["versions"]}:
            raise ValueError(f"Versi {version} tidak ditemukan")
        target = next(v for v in idx["versions"] if v["version"] == version)
        if target["status"] == "rejected" and reason != "force":
            raise ValueError(f"Versi {version} gagal validation gate; tidak bisa dipromosikan")
        previous = idx["production"]
        for v in idx["versions"]:
            if v["version"] == previous:
                v["status"] = "archived"
        target["status"] = "production"
        target["promoted_at"] = now_iso()
        idx["production"] = version
        idx.setdefault("history", []).append({"ts": now_iso(), "from": previous, "to": version, "reason": reason})
        _write_index(idx)
    log_event("promote", {"from": previous, "to": version, "reason": reason})
    return {"previous": previous, "production": version}


def rollback() -> dict:
    """Kembali ke versi production sebelumnya (berdasarkan riwayat promosi)."""
    idx = _read_index()
    history = idx.get("history", [])
    current = idx["production"]
    for h in reversed(history):
        if h["to"] == current and h["from"]:
            return promote(h["from"], reason="rollback")
    raise ValueError("Tidak ada versi sebelumnya untuk rollback")
