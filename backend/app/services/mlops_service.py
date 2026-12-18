"""Use case MLOps: registry model, pipeline training, dan ingestion data baru."""
from __future__ import annotations

import io

import numpy as np
import pandas as pd

from app.mlops import metadata_store, pipeline, registry, triggers
from app.mlops.serving import model_server
from app.services import synthetic_data
from app.services.errors import InvalidRequest, NotFound

MAX_UPLOAD_BYTES = 5_000_000


# --- Model registry ---------------------------------------------------------
def list_models() -> dict:
    index = registry.list_versions()
    return {"production": index["production"], "versions": index["versions"],
            "history": index.get("history", [])}


def model_card(version: str) -> dict:
    if version not in {v["version"] for v in registry.list_versions()["versions"]}:
        raise NotFound(f"Versi model {version} tidak ditemukan")
    return registry.get_card(version)


def promote(version: str) -> dict:
    return _switch_production(lambda: registry.promote(version, reason="manual"))


def rollback() -> dict:
    return _switch_production(registry.rollback)


def _switch_production(action) -> dict:
    """Ubah versi production di registry, lalu muat ulang model yang dilayani."""
    try:
        result = action()
    except ValueError as exc:
        raise InvalidRequest(str(exc)) from exc
    model_server.reload()
    return result


# --- Pipeline ---------------------------------------------------------------
def run_pipeline(force: bool) -> dict:
    return pipeline.run_in_background("manual", force=force)


def pipeline_status() -> dict:
    return {**pipeline.status, "steps": pipeline.STEPS}


def list_runs(limit: int) -> list[dict]:
    return metadata_store.list_runs(limit)


def get_run(run_id: int) -> dict:
    run = metadata_store.get_run(run_id)
    if run is None:
        raise NotFound(f"Run pipeline #{run_id} tidak ditemukan")
    return run


# --- Data -------------------------------------------------------------------
def upload_batch(content: bytes, filename: str) -> dict:
    if not filename.lower().endswith(".csv"):
        raise InvalidRequest("Berkas harus berformat .csv")
    if len(content) > MAX_UPLOAD_BYTES:
        raise InvalidRequest(f"Ukuran berkas melebihi {MAX_UPLOAD_BYTES // 1_000_000} MB")
    try:
        pd.read_csv(io.BytesIO(content), nrows=0)
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError) as exc:
        raise InvalidRequest(f"Berkas CSV tidak dapat dibaca: {exc}") from exc
    return triggers.ingest_new_batch(content, filename)


def sample_batch_csv(n: int) -> str:
    """Batch berlabel dari data mentah + derau kecil dengan Project_ID baru; lolos validasi dan mengubah hash data."""
    return synthetic_data.labeled_batch(n, np.random.default_rng()).to_csv(index=False)
