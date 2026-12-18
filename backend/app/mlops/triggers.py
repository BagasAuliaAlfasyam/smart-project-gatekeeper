"""Pemicu Continuous Training: data baru, drift, dan jadwal berkala."""
from __future__ import annotations

import asyncio
import io
from datetime import datetime

import pandas as pd

from app.core import config
from app.mlops import config as mlops_config
from app.preprocessing.dataset import known_project_ids
from app.preprocessing.validation import validate_dataframe
from app.mlops import metadata_store, monitoring, pipeline
from app.mlops.serving import model_server


def ingest_new_batch(content: bytes, filename: str) -> dict:
    """Validasi batch data berlabel baru; jika lolos, simpan dan picu retraining."""
    df = pd.read_csv(io.BytesIO(content))
    report = validate_dataframe(df, require_target=True, existing_ids=known_project_ids())
    if not report.passed:
        metadata_store.log_event("data_rejected", {"file": filename, "errors": report.errors})
        return {"accepted": False, "validation": report.to_dict()}

    config.INCOMING_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    target = config.INCOMING_DIR / f"batch_{stamp}.csv"
    df.to_csv(target, index=False)
    metadata_store.log_event("data_accepted", {"file": filename, "stored_as": target.name, "rows": len(df)})
    run = pipeline.run_in_background(trigger="new_data")
    return {"accepted": True, "stored_as": target.name, "rows": len(df), "validation": report.to_dict(),
            "pipeline": run}


def check_drift() -> dict:
    """Hitung drift; jika terdeteksi, catat alert dan (opsional) picu retraining."""
    if not model_server.version:
        return {"status": "no_model"}
    report = monitoring.drift_report(model_server.predictor.reference, model_server.version)
    if report["status"] == "drift_detected":
        metadata_store.log_event("drift_alert", {"model_version": model_server.version,
                                                 "alert_ratio": report["alert_ratio"]})
        if mlops_config.AUTO_RETRAIN_ON_DRIFT:
            report["retrain"] = pipeline.run_in_background(trigger="drift")
    return report


async def scheduled_retraining() -> None:
    """Retraining terjadwal (aktif bila RETRAIN_INTERVAL_HOURS > 0)."""
    interval = mlops_config.RETRAIN_INTERVAL_HOURS * 3600
    while True:
        await asyncio.sleep(interval)
        await asyncio.to_thread(pipeline.run_pipeline, "schedule")
