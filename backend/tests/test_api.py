"""Smoke test API (LLM dimatikan)."""
import io

import pandas as pd

from app.core import config
from app.mlops import config as mlops_config
from app.ensemble import config as ens_config


def test_health(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["model_version"] == "v001"
    assert body["llm_enabled"] is False
    assert body["pipeline_running"] is False


def test_meta_schema(client):
    body = client.get("/api/meta/schema").json()
    assert set(body["numeric"]) == set(config.NUMERIC_FEATURES)
    assert body["numeric"]["Team_Size"].keys() >= {"min", "max", "label", "typical"}
    assert body["numeric"]["Team_Size"]["typical"] is not None
    assert set(body["ordinal"]) == set(config.ORDINAL_FEATURES)
    assert body["ordinal"]["Requirement_Stability"]["levels"] == ["Volatile", "Moderate", "Stable"]
    assert body["ordinal"]["Requirement_Stability"]["nullable"] is False
    assert body["ordinal"]["Tech_Environment_Stability"]["nullable"] is True
    assert body["ordinal"]["Tech_Environment_Stability"]["typical"] in config.ORDINAL_FEATURES["Tech_Environment_Stability"]
    assert body["nominal"]["Contract_Type"]["levels"] == config.NOMINAL_FEATURES["Contract_Type"]
    assert body["nominal"]["Project_Type"]["typical"] in config.NOMINAL_FEATURES["Project_Type"]
    assert [g["title"] for g in body["groups"]][:2] == ["Profil Proyek", "Kontrak & Pendanaan"]
    fields = [f for g in body["groups"] for f in g["fields"]]
    assert sorted(fields) == sorted(config.RAW_FEATURES)
    assert body["classes"] == ["Low", "Medium", "High", "Critical"]
    assert body["decision_map"] == {"Low": "GO", "Medium": "GO_BERSYARAT", "High": "NO_GO", "Critical": "NO_GO"}


def test_predict_shape(client, project):
    res = client.post("/api/predict", json={"records": [project, project]})
    assert res.status_code == 200
    preds = res.json()["predictions"]
    assert len(preds) == 2
    p = preds[0]
    assert p["model_version"] == "v001" and p["classes"] == config.CLASSES
    for model in ("ml", "dl", "ensemble"):
        assert set(p["proba"][model]) == set(config.CLASSES)
        assert abs(sum(p["proba"][model].values()) - 1) < 1e-2
        assert 0 <= p["risk_score"][model] <= 1
    assert p["label"] in config.CLASSES and p["label_ml"] in config.CLASSES and p["label_dl"] in config.CLASSES
    assert p["confidence"] == max(p["proba"]["ensemble"].values())
    assert p["decision"] == ens_config.DECISION_MAP[p["label"]]
    assert p["decision_label"] == ens_config.DECISION_LABELS[p["decision"]]
    assert isinstance(p["models_agree"], bool)
    assert p["drivers"] and p["drivers"][0].keys() >= {"feature", "label", "value", "typical_value", "impact", "direction"}
    assert len(p["drivers"]) <= 6
    assert abs(p["risk_score"]["ensemble"] - (p["proba"]["ensemble"]["High"] + p["proba"]["ensemble"]["Critical"])) < 1e-3


def test_predict_accepts_missing_nullable_but_not_required(client, project):
    ok = {**project, "Tech_Environment_Stability": None, "Change_Control_Maturity": None,
          "Risk_Management_Maturity": None}
    assert client.post("/api/predict", json={"records": [ok]}).status_code == 200
    without_keys = {k: v for k, v in project.items() if k not in config.NULLABLE_ORDINALS}
    assert client.post("/api/predict", json={"records": [without_keys]}).status_code == 200
    assert client.post("/api/predict", json={"records": [{**project, "Technology_Familiarity": None}]}).status_code == 422


def test_predict_rejects_invalid_input(client, project):
    assert client.post("/api/predict", json={"records": [{**project, "Team_Size": -3}]}).status_code == 422
    assert client.post("/api/predict", json={"records": [{**project, "Vendor_Reliability_Score": 1.5}]}).status_code == 422
    assert client.post("/api/predict", json={"records": [{**project, "Project_Type": "Lain"}]}).status_code == 422
    assert client.post("/api/predict", json={"records": [{**project, "Executive_Sponsorship": "Super"}]}).status_code == 422
    assert client.post("/api/predict", json={"records": []}).status_code == 422


def test_assess_form_mode_falls_back_to_template(client, project):
    res = client.post("/api/assess", json={"features": project, "use_llm": True})
    assert res.status_code == 200
    body = res.json()
    assert body["input_mode"] == "form"
    assert body["extraction"]["assumed_fields"] == [] and body["extraction"]["project_name"] is None
    assert body["extraction"]["not_stated_fields"] == [c for c in config.NULLABLE_ORDINALS if project[c] is None]
    assert body["features"]["Team_Size"] == 12 and body["features"]["Tech_Environment_Stability"] is None
    assert body["prediction"]["decision"] in {"GO", "GO_BERSYARAT", "NO_GO"}
    rec = body["recommendation"]
    assert rec["generated_by"] == "template"
    assert any("LLM tidak tersedia" in c for c in rec["report"]["caveats"])
    assert rec["report"]["executive_summary"] and rec["retrieved"]
    assert any(c["id"].startswith("01_kriteria_keputusan_gate") for c in rec["retrieved"])
    if body["prediction"]["decision"] == "GO":
        assert rec["report"]["gate_conditions"] == []
    else:
        assert rec["report"]["gate_conditions"]


def test_meta_schema_required_and_source(client):
    body = client.get("/api/meta/schema").json()
    metas = {**body["numeric"], **body["ordinal"], **body["nominal"]}
    assert set(metas) == set(config.RAW_FEATURES)
    for col, m in metas.items():
        assert m["source"] == config.FIELD_SOURCES[col] and isinstance(m["source"], str) and m["source"]
        assert m["required"] is (col not in config.OPTIONAL_FEATURES)
    assert body["optional_features"] == config.OPTIONAL_FEATURES and len(body["optional_features"]) == 8
    assert sum(m["required"] for m in metas.values()) == 32
    assert metas["Project_Budget_USD"]["source"] == "Rincian biaya (BoQ)"


def _required_only(project: dict) -> dict:
    return {k: v for k, v in project.items() if k in config.REQUIRED_FEATURES}


def test_assess_form_with_only_required_fields(client, project):
    res = client.post("/api/assess", json={"features": _required_only(project), "use_llm": False})
    assert res.status_code == 200
    body = res.json()
    assert body["input_mode"] == "form"
    ex = body["extraction"]
    assert ex["assumed_fields"] == config.FILLABLE_OPTIONAL and ex["project_name"] is None
    assert ex["not_stated_fields"] == config.NULLABLE_ORDINALS
    for col in config.FILLABLE_OPTIONAL:                   # terisi nilai tipikal
        assert body["features"][col] is not None
    for col in config.NULLABLE_ORDINALS:                   # tetap kosong, bukan asumsi
        assert body["features"][col] is None and col not in ex["assumed_fields"]
    assert any("tipikal" in c and "Market_Volatility" in c for c in body["recommendation"]["report"]["caveats"])


def test_assess_form_full_has_no_assumed(client, project):
    full = {**project, "Tech_Environment_Stability": "Mixed", "Change_Control_Maturity": "Formal",
            "Risk_Management_Maturity": "Formal"}
    body = client.post("/api/assess", json={"features": full, "use_llm": False}).json()
    assert body["extraction"] == {"assumed_fields": [], "not_stated_fields": [], "project_name": None}


def test_assess_form_missing_required_returns_422_with_labels(client, project):
    from app.preprocessing.features import FEATURE_LABELS
    feats = _required_only(project)
    del feats["Team_Size"]
    feats["Contract_Type"] = None                          # null pada field wajib dianggap kosong
    res = client.post("/api/assess", json={"features": feats, "use_llm": False})
    assert res.status_code == 422
    msg = res.json()["detail"][0]["msg"]
    assert "Data wajib belum diisi" in msg and "2 field" in msg
    assert FEATURE_LABELS["Team_Size"] in msg and FEATURE_LABELS["Contract_Type"] in msg
    for col in config.OPTIONAL_FEATURES:                   # opsional tidak pernah disebut sebagai kurang
        assert FEATURE_LABELS[col] not in msg


def test_assess_form_optional_still_validated_when_given(client, project):
    bad = {**_required_only(project), "Market_Volatility": 3}
    assert client.post("/api/assess", json={"features": bad, "use_llm": False}).status_code == 422


def test_assess_requires_exactly_one_input(client, project):
    assert client.post("/api/assess", json={"use_llm": False}).status_code == 422
    both = {"features": project, "report_text": "proyek web"}
    assert client.post("/api/assess", json=both).status_code == 422


def test_assess_text_mode_without_llm_returns_503(client):
    res = client.post("/api/assess", json={"report_text": "BOQ proyek aplikasi senilai Rp 2 miliar, tim 10 orang."})
    assert res.status_code == 503
    assert "mode form" in res.json()["detail"]


def test_models_list_and_card(client):
    body = client.get("/api/models").json()
    assert body["production"] == "v001"
    assert body["versions"][0]["version"] == "v001" and body["versions"][0]["status"] == "production"
    assert body["versions"][0]["test_roc_auc_ovr"] >= mlops_config.GATE_MIN_ROC_AUC
    assert body["history"][0]["to"] == "v001"
    card = client.get("/api/models/v001").json()
    assert card["gate"]["passed"] and "ml" in card["test_metrics"] and card["classes"] == config.CLASSES
    assert client.get("/api/models/v999").status_code == 404


def test_promote_and_rollback_errors(client):
    assert client.post("/api/models/v999/promote").status_code == 400
    res = client.post("/api/models/rollback")
    assert res.status_code == 400 and res.json()["detail"]


def test_promote_current_version_keeps_serving(client):
    res = client.post("/api/models/v001/promote")
    assert res.status_code == 200 and res.json()["production"] == "v001"
    assert client.get("/api/health").json()["model_version"] == "v001"


def test_pipeline_status_and_runs(client):
    status = client.get("/api/pipeline/status").json()
    assert status["running"] is False and len(status["steps"]) == 7
    runs = client.get("/api/pipeline/runs?limit=5").json()
    assert runs[0]["status"] == "succeeded" and isinstance(runs[0]["logs"], list)
    assert client.get(f"/api/pipeline/runs/{runs[0]['id']}").json()["id"] == runs[0]["id"]
    assert client.get("/api/pipeline/runs/9999").status_code == 404


def test_sample_batch_download_is_valid_labeled_data(client):
    res = client.get("/api/data/sample-batch?n=40")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/csv")
    assert "attachment" in res.headers["content-disposition"]
    df = pd.read_csv(io.StringIO(res.text))
    assert len(df) == 40 and config.TARGET in df.columns
    assert df[config.ID_COL].is_unique and df[config.ID_COL].str.startswith("NEW_").all()


def test_upload_rejects_non_csv_and_broken_data(client):
    res = client.post("/api/data/upload", files={"file": ("data.txt", b"x", "text/plain")})
    assert res.status_code == 400
    broken = b"Team_Size,Risk_Level\n5,Low\n"
    res = client.post("/api/data/upload", files={"file": ("broken.csv", broken, "text/csv")})
    assert res.status_code == 200
    body = res.json()
    assert body["accepted"] is False and not body["validation"]["passed"]
    assert not list(config.INCOMING_DIR.glob("*.csv"))
