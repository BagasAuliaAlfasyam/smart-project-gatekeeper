"""Pipeline Continuous Training end-to-end pada direktori artefak sementara."""
import io
import time

import pandas as pd

from app.core import config
from app.mlops import config as mlops_config
from app.ensemble import config as ens_config
from app.preprocessing.dataset import holdout_mask
from app.mlops import metadata_store, pipeline, registry
from app.mlops.serving import model_server


def test_pipeline_trains_registers_and_promotes(trained_env):
    assert trained_env["status"] == "succeeded", trained_env
    assert trained_env["gate"]["passed"]
    assert registry.production_version() == trained_env["model_version"] == "v001"


def test_model_card_has_multiclass_metrics(trained_env):
    card = registry.get_card("v001")
    assert card["classes"] == config.CLASSES and card["decision_map"] == ens_config.DECISION_MAP
    assert set(card["test_metrics"]) >= {"baseline_majority", "ml", "dl", "ensemble"}
    for model in ("ml", "dl", "ensemble"):
        m = card["test_metrics"][model]
        assert set(m) >= {"roc_auc_ovr", "f1_macro", "accuracy", "balanced_accuracy", "risk_auc",
                          "per_class", "confusion_matrix"}
        assert set(m["per_class"]) == set(config.CLASSES)
        assert m["confusion_matrix"]["labels"] == config.CLASSES and len(m["confusion_matrix"]["matrix"]) == 4
    ens = card["test_metrics"]["ensemble"]
    assert ens["roc_auc_ovr"] >= mlops_config.GATE_MIN_ROC_AUC and ens["f1_macro"] >= mlops_config.GATE_MIN_F1
    assert card["test_metrics"]["baseline_majority"]["roc_auc_ovr"] == 0.5
    assert card["n_rows"] == 4000 and card["data_hash"] and card["dl_history"]
    assert card["ml_cv_scores"] and "thresholds" not in card
    assert (config.MODELS_DIR / "v001" / "dl_model.pt").exists()


def test_holdout_split_sizes_follow_project_id_hash(trained_env):
    raw = pd.read_csv(config.RAW_DATA)
    sizes = registry.get_card("v001")["split_sizes"]
    assert sizes["test"] == int(holdout_mask(raw[config.ID_COL]).sum())
    assert sum(sizes.values()) == len(raw)


def test_run_is_recorded_with_all_steps(trained_env):
    run = metadata_store.get_run(trained_env["run_id"])
    assert run["status"] == "succeeded" and run["model_version"] == "v001"
    assert run["gate"]["champion_roc_auc_ovr"] is None
    logged_steps = [line for line in run["logs"] if "==" in line]
    assert len(logged_steps) == len(pipeline.STEPS)


def test_unchanged_data_skips_retraining(trained_env):
    result = pipeline.run_pipeline(trigger="test", force=False)
    assert result["status"] == "skipped"
    assert registry.production_version() == "v001"


def test_new_batch_retraining_is_judged_against_champion_on_same_holdout(retrain_env, client):
    """Sample batch -> upload -> pipeline: challenger tidak ditolak karena kebocoran data champion."""
    csv = client.get("/api/data/sample-batch?n=80").content
    batch = pd.read_csv(io.BytesIO(csv))
    res = client.post("/api/data/upload", files={"file": ("batch.csv", csv, "text/csv")})
    assert res.status_code == 200 and res.json()["accepted"] is True, res.text

    for _ in range(300):   # tunggu run pipeline "new_data" di background selesai
        run = client.get("/api/pipeline/runs?limit=1").json()[0]
        if run["trigger"] == "new_data" and run["status"] != "running":
            break
        time.sleep(0.5)
    assert run["trigger"] == "new_data" and run["status"] == "succeeded", run
    gate = run["gate"]
    assert gate["passed"] and gate["champion_version"] == "v001"
    assert gate["challenger_roc_auc_ovr"] >= gate["champion_roc_auc_ovr"] - mlops_config.GATE_MAX_REGRESSION

    versions = client.get("/api/models").json()
    assert versions["production"] == "v002" and model_server.version == "v002"
    assert registry.get_card("v002")["n_rows"] == 4000 + len(batch)

    # Batch yang sama tidak boleh diunggah dua kali (Project_ID sudah ada di data training).
    again = client.post("/api/data/upload", files={"file": ("batch.csv", csv, "text/csv")}).json()
    assert again["accepted"] is False and any("sudah ada" in e for e in again["validation"]["errors"])
