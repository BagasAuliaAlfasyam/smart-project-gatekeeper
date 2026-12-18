"""Profil konfigurasi (app/core/profile.py): validasi, penerapan ke config tiap proses, dan kesesuaian dengan web."""
import copy
import json

import pytest

from app.core import config, profile
from app.dl import config as dl_config
from app.ensemble import config as ens_config
from app.genai import config as genai_config
from app.ml import config as ml_config
from app.mlops import config as mlops_config

WEB_MODEL = config.ROOT / "web" / "data" / "model"


@pytest.fixture
def restore():
    """Kembalikan config semua proses setelah tes yang menerapkan profil."""
    snapshot = profile.current()
    yield snapshot
    profile.apply(snapshot)
    profile.ACTIVE = None


def test_current_config_is_valid_and_round_trips(restore):
    assert profile.validate(restore) == []
    profile.apply(copy.deepcopy(restore))
    assert profile.current() == restore


def test_apply_overrides_every_process(restore):
    cfg = copy.deepcopy(restore)
    cfg["preprocessing"]["inference"]["fill_optional"] = False
    cfg["preprocessing"]["training"]["val_size"] = 0.25
    cfg["ml"]["training"]["cv_folds"] = 3
    cfg["ml"]["training"]["candidates"]["logistic_regression"]["C"] = 0.5
    cfg["dl"]["training"]["hidden_layers"] = [32, 16]
    cfg["dl"]["training"]["lr"] = 0.0005
    cfg["ensemble"]["inference"]["w_ml"] = 0.7
    cfg["ensemble"]["inference"]["decision_map"]["Medium"] = "NO_GO"
    cfg["ensemble"]["inference"]["risk_classes"] = ["Critical", "High", "Medium"]
    cfg["ensemble"]["inference"]["top_k"] = 3
    cfg["genai"]["backend"]["rag_top_k"] = 3
    cfg["mlops"]["backend"]["psi_alert"] = 0.3
    profile.apply(cfg)

    assert config.FILL_OPTIONAL is False
    assert config.VAL_SIZE == 0.25
    assert ml_config.CV_FOLDS == 3
    assert ml_config.CANDIDATES["logistic_regression"]["C"] == 0.5
    assert dl_config.PARAMS["hidden_layers"] == [32, 16]
    assert dl_config.PARAMS["lr"] == 0.0005
    assert ens_config.WEIGHTS == pytest.approx({"ml": 0.7, "dl": 0.3})
    assert ens_config.DECISION_MAP["Medium"] == "NO_GO"
    assert ens_config.DRIVERS_TOP_K == 3
    assert config.RISK_CLASSES == ["Medium", "High", "Critical"]     # urutan mengikuti config.CLASSES
    assert genai_config.RAG_TOP_K == 3
    assert mlops_config.PSI_ALERT == 0.3


def test_disabling_one_model_gives_the_other_full_weight(restore):
    cfg = copy.deepcopy(restore)
    cfg["ml"]["inference"]["enabled"] = False
    profile.apply(cfg)
    assert ens_config.WEIGHTS == {"ml": 0.0, "dl": 1.0}


def _broken(edit):
    cfg = profile.current()
    edit(cfg)
    return cfg


@pytest.mark.parametrize("edit, expected", [
    (lambda c: c["dl"]["training"].update(dropout=1.5), "dl.training.dropout"),
    (lambda c: c["dl"]["training"].update(batch_size=True), "dl.training.batch_size"),
    (lambda c: c["dl"]["training"].update(hidden_layers=[]), "dl.training.hidden_layers"),
    (lambda c: c["dl"]["training"].update(patience=400), "patience"),
    (lambda c: c["ml"]["training"].update(cv_scoring="r2"), "ml.training.cv_scoring"),
    (lambda c: c["ml"]["training"]["candidates"].pop("random_forest"), "ml.training.candidates"),
    (lambda c: c["ml"]["training"]["candidates"]["logistic_regression"].update(random_state=1), "random_state"),
    (lambda c: c["ensemble"]["inference"]["decision_map"].update(Low="MAYBE"), "decision_map.Low"),
    (lambda c: c["ensemble"]["inference"].update(risk_classes=[]), "risk_classes"),
    (lambda c: c["ensemble"]["inference"].update(extra=1), "ensemble.inference.extra: kunci tidak dikenal"),
    (lambda c: c["genai"]["backend"].pop("rag_top_k"), "genai.backend.rag_top_k: kunci wajib tidak ada"),
    (lambda c: c.pop("mlops"), "mlops: bagian proses ini tidak ada"),
    (lambda c: (c["ml"]["inference"].update(enabled=False), c["dl"]["inference"].update(enabled=False)),
     "tidak boleh keduanya false"),
    (lambda c: c["mlops"]["backend"].update(psi_alert=0.05), "psi_alert"),
])
def test_validate_rejects_invalid_profiles(edit, expected, restore):
    cfg = _broken(edit)
    errs = profile.validate(cfg)
    assert any(expected in e for e in errs), errs
    with pytest.raises(ValueError, match="tidak valid"):
        profile.apply(cfg)
    assert profile.current() == restore      # profil yang ditolak tidak mengubah apa pun


def test_apply_from_env_reads_web_export(tmp_path, monkeypatch, restore):
    cfg = copy.deepcopy(restore)
    cfg["ensemble"]["inference"]["top_k"] = 4
    path = tmp_path / "profil.json"
    path.write_text(json.dumps({"schema": profile.SCHEMA_ID, "name": "Uji", "config": cfg}))
    monkeypatch.setenv("CONFIG_PROFILE", str(path))
    profile.apply_from_env()
    assert ens_config.DRIVERS_TOP_K == 4
    assert profile.ACTIVE == {"file": "profil.json", "name": "Uji"}


def test_apply_from_env_rejects_unknown_schema(tmp_path, monkeypatch, restore):
    path = tmp_path / "profil.json"
    path.write_text(json.dumps({"schema": "lain@9", "config": restore}))
    monkeypatch.setenv("CONFIG_PROFILE", str(path))
    with pytest.raises(ValueError, match="schema"):
        profile.apply_from_env()


@pytest.mark.parametrize("proc", profile.PROCESSES)
def test_web_files_carry_current_config_and_spec(proc):
    """web/data/model/<proses>.json harus diekspor ulang setiap kali config.py berubah."""
    body = json.loads((WEB_MODEL / f"{proc}.json").read_text(encoding="utf-8"))
    assert body["config"] == profile.current()[proc]
    assert body["config_spec"] == profile.SPEC[proc]


def test_fill_optional_off_leaves_fields_empty_and_models_impute(client, project, monkeypatch):
    from pydantic import create_model

    from app.schemas import assessment
    from app.services import assessment_service

    monkeypatch.setattr(config, "FILL_OPTIONAL", False)
    # seperti hasil skema AssessFeatures: semua kolom ada, field opsional None
    form = {c: (project[c] if c in config.REQUIRED_FEATURES else None) for c in config.RAW_FEATURES}
    out = assessment_service.complete_features(form)
    assert out["extraction"]["assumed_fields"] == []
    assert all(out["features"][c] is None for c in config.FILLABLE_OPTIONAL)
    # skema fitur lengkap (dibangun saat modul dimuat) mengikuti flag ini
    assert assessment.complete_optional() == frozenset(config.FILLABLE_OPTIONAL)
    create_model("Cek", **assessment._feature_fields(assessment.complete_optional()))(**out["features"])
    assert assessment_service.decide(out["features"])["decision"] in {"GO", "GO_BERSYARAT", "NO_GO"}
