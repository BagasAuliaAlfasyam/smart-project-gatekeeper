"""Orkestrator pipeline ML otomatis (MLOps Level 1 / Continuous Training).

Tahapan:
  1. Ingestion         — gabung data mentah + batch baru, hitung fingerprint data
  2. Validation        — cek kontrak data; gagal = pipeline berhenti
  3. Training          — model ML (seleksi via CV) + model DL (MLP, early stopping)
  4. Evaluation        — metrik di holdout deterministik, baseline, champion vs challenger
  5. Model validation  — gate: ambang minimum & tidak lebih buruk dari production
  6. Registration      — simpan artefak + model card ke registry
  7. Deployment        — auto-promote ke production jika lolos gate, hot-reload serving

Trigger: manual (UI/API/CLI), data baru diunggah, drift terdeteksi, atau jadwal.
"""
from __future__ import annotations

import threading
import traceback
from typing import Callable

from app.core import config, profile
from app.mlops import config as mlops_config
from app.ensemble import config as ens_config
from app.dl import config as dl_config
from app.evaluation.metrics import roc_auc_ovr
from app.ensemble.predictor import Predictor
from app.mlops.training import train_all
from app.preprocessing.dataset import data_fingerprint, load_training_data
from app.preprocessing.validation import validate_dataframe
from app.mlops import metadata_store, registry
from app.mlops.monitoring import build_reference

STEPS = ["ingestion", "validation", "training", "evaluation", "model_validation", "registration", "deployment"]

_run_lock = threading.Lock()
status: dict = {"running": False, "run_id": None, "step": None, "trigger": None}
on_promoted: list[Callable[[str], object]] = []   # callback, mis. hot-reload model server


def is_running() -> bool:
    return status["running"]


def run_in_background(trigger: str, force: bool = False) -> dict:
    if is_running():
        return {"status": "busy", "run_id": status["run_id"]}
    threading.Thread(target=run_pipeline, args=(trigger, force), daemon=True).start()
    return {"status": "started", "trigger": trigger}


def run_pipeline(trigger: str = "manual", force: bool = False) -> dict:
    if not _run_lock.acquire(blocking=False):
        return {"status": "busy", "run_id": status["run_id"]}

    run_id = metadata_store.start_run(trigger)
    status.update(running=True, run_id=run_id, step=None, trigger=trigger)
    logs: list[str] = []

    def log(msg: str) -> None:
        logs.append(f"[{metadata_store.now_iso()}] {msg}")
        print(f"[pipeline #{run_id}] {msg}", flush=True)

    def enter(step: str) -> None:
        status["step"] = step
        log(f"== {step.upper()} ==")

    def finish(state: str, **fields) -> dict:
        metadata_store.update_run(run_id, status=state, finished_at=metadata_store.now_iso(), logs=logs, **fields)
        return {"status": state, "run_id": run_id}

    try:
        # 1. Ingestion
        enter("ingestion")
        df, sources = load_training_data()
        data_hash = data_fingerprint(df)
        log(f"{len(df)} baris dari {len(sources)} sumber, hash={data_hash}")
        metadata_store.update_run(run_id, data_hash=data_hash, data_sources=sources, n_rows=len(df))

        champion = registry.production_version()
        if champion and not force and registry.get_card(champion).get("data_hash") == data_hash:
            log(f"Data identik dengan model production {champion}; retraining dilewati")
            return {**finish("skipped"), "reason": "tidak ada data baru"}

        # 2. Validation
        enter("validation")
        report = validate_dataframe(df, require_target=True, complete_target=True)
        for w in report.warnings:
            log(f"WARNING: {w}")
        metadata_store.update_run(run_id, validation=report.to_dict())
        if not report.passed:
            for e in report.errors:
                log(f"ERROR: {e}")
            return {**finish("failed_validation"), "errors": report.errors}

        # 3. Training
        enter("training")
        result = train_all(df, log=log)

        # 4. Evaluation (champion vs challenger pada holdout deterministik yang sama)
        enter("evaluation")
        test_metrics = result["test_metrics"]
        champion_auc = _champion_roc_auc(champion, result["test_raw"], result["y_test"]) if champion else None
        if champion_auc is not None:
            log(f"Champion {champion} di holdout yang sama: roc_auc_ovr={champion_auc}")

        # 5. Model validation gate
        enter("model_validation")
        gate = _validation_gate(test_metrics, champion, champion_auc)
        log(f"Gate {'LOLOS' if gate['passed'] else 'GAGAL'}: {gate['checks']}")

        # 6. Registration
        enter("registration")
        version = registry.next_version()
        registry.save_version(
            version, result["ml_model"], result["dl_model"],
            reference=build_reference(result["train_raw"]),
            card=_model_card(run_id, trigger, data_hash, sources, df, result, gate),
            status="staging" if gate["passed"] else "rejected",
        )
        log(f"Model terdaftar sebagai {version}")

        # 7. Deployment
        enter("deployment")
        if gate["passed"]:
            registry.promote(version, reason=f"auto ({trigger})")
            for callback in on_promoted:
                callback(version)
            log(f"{version} dipromosikan ke production")
        else:
            log(f"{version} tidak dipromosikan; production tetap {champion}")

        state = "succeeded" if gate["passed"] else "rejected_by_gate"
        return {**finish(state, metrics=test_metrics, gate=gate, model_version=version),
                "model_version": version, "gate": gate}
    except Exception as exc:  # noqa: BLE001 — semua kegagalan dicatat ke metadata store
        log(f"ERROR: {exc}")
        return {**finish("error", error=traceback.format_exc()), "error": str(exc)}
    finally:
        status.update(running=False, step=None)
        _run_lock.release()


def _champion_roc_auc(version: str, test_raw, y_test) -> float:
    """roc_auc_ovr ensemble model production pada holdout (baris yang tidak pernah dilatihkan ke champion)."""
    predictor = Predictor(registry.load_artifacts(version))
    proba = predictor.probabilities(test_raw[config.RAW_FEATURES])["ensemble"]
    return round(roc_auc_ovr(y_test, proba), 4)


def _validation_gate(test_metrics: dict, champion: str | None, champion_auc: float | None) -> dict:
    ens, base = test_metrics["ensemble"], test_metrics["baseline_majority"]
    checks = {
        f"roc_auc_ovr >= {mlops_config.GATE_MIN_ROC_AUC}": ens["roc_auc_ovr"] >= mlops_config.GATE_MIN_ROC_AUC,
        f"f1_macro >= {mlops_config.GATE_MIN_F1}": ens["f1_macro"] >= mlops_config.GATE_MIN_F1,
        "lebih baik dari baseline": (ens["roc_auc_ovr"] > base["roc_auc_ovr"]
                                     and ens["f1_macro"] > base["f1_macro"]),
    }
    if champion_auc is not None:
        checks[f"roc_auc_ovr >= champion - {mlops_config.GATE_MAX_REGRESSION}"] = (
            ens["roc_auc_ovr"] >= champion_auc - mlops_config.GATE_MAX_REGRESSION)
    return {"passed": all(checks.values()), "checks": checks, "champion_version": champion,
            "champion_roc_auc_ovr": champion_auc, "challenger_roc_auc_ovr": ens["roc_auc_ovr"]}


def _model_card(run_id, trigger, data_hash, sources, df, result, gate) -> dict:
    return {
        "run_id": run_id,
        "trigger": trigger,
        "data_hash": data_hash,
        "data_sources": sources,
        "n_rows": len(df),
        "split_sizes": result["split_sizes"],
        "balancing": result["balancing"],
        "ml_algorithm": result["ml_name"],
        "ml_cv_scores": result["cv_scores"],
        "dl_architecture": {"type": dl_config.ALGORITHM, **dl_config.PARAMS, "best_epoch": result["dl_model"].best_epoch},
        "dl_history": result["dl_history"],
        "classes": config.CLASSES,
        "decision_map": ens_config.DECISION_MAP,
        "test_metrics": result["test_metrics"],
        "feature_names": result["feature_names"],
        "gate": gate,
        "seed": config.RANDOM_SEED,
        "config": profile.current(),            # config semua proses saat model ini dilatih
        "config_profile": profile.ACTIVE,       # profil dari env CONFIG_PROFILE, None = config.py apa adanya
    }
