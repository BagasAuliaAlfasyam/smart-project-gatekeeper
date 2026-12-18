"""Tahapan terpisah: ekstraksi -> ML -> DL -> ensemble -> memo (endpoint dipanggil berurutan oleh frontend)."""
from app.core import config
from app.mlops import metadata_store


def _required_only(project: dict) -> dict:
    return {k: v for k, v in project.items() if k in config.REQUIRED_FEATURES}


def _total_predictions() -> int:
    return metadata_store.prediction_stats()["total"]


def test_features_complete_fills_optional_fields(client, project):
    res = client.post("/api/features/complete", json={"features": _required_only(project)})
    assert res.status_code == 200
    body = res.json()
    assert set(body["extraction"]["assumed_fields"]) == set(config.FILLABLE_OPTIONAL)
    assert body["extraction"]["project_name"] is None
    assert all(body["features"][c] is not None for c in config.FILLABLE_OPTIONAL)
    assert body["extraction"]["not_stated_fields"] == [c for c in config.NULLABLE_ORDINALS if body["features"][c] is None]


def test_features_complete_full_form_has_no_assumed(client, project):
    full = {**project, **{c: body_value for c, body_value in client.post(
        "/api/features/complete", json={"features": _required_only(project)}).json()["features"].items()
        if c in config.FILLABLE_OPTIONAL}}
    body = client.post("/api/features/complete", json={"features": full}).json()
    assert body["extraction"]["assumed_fields"] == []


def test_features_complete_missing_required_returns_422(client, project):
    feats = _required_only(project)
    feats.pop("Team_Size")
    res = client.post("/api/features/complete", json={"features": feats})
    assert res.status_code == 422
    assert "Data wajib belum diisi" in str(res.json())


def test_genai_extract_without_llm_returns_503(client):
    res = client.post("/api/genai/extract", json={"report_text": "BOQ proyek aplikasi senilai Rp 2 miliar."})
    assert res.status_code == 503
    assert "LLM" in res.json()["detail"] and "Claude API" not in res.json()["detail"]


def test_genai_extract_rejects_empty_text(client):
    assert client.post("/api/genai/extract", json={"report_text": ""}).status_code == 422


def test_ml_and_dl_predict_shape_and_no_logging(client, project):
    before = _total_predictions()
    ml = client.post("/api/ml/predict", json={"features": project})
    dl = client.post("/api/dl/predict", json={"features": project})
    assert ml.status_code == 200 and dl.status_code == 200
    for res, algo in ((ml.json(), None), (dl.json(), "MLP (PyTorch)")):
        assert set(res["proba"]) == {"Low", "Medium", "High", "Critical"}
        assert abs(sum(res["proba"].values()) - 1) < 0.01
        assert res["label"] == max(res["proba"], key=res["proba"].get)
        assert abs(res["risk_score"] - (res["proba"]["High"] + res["proba"]["Critical"])) < 0.001
        if algo:
            assert res["algorithm"] == algo
    assert ml.json()["algorithm"] == "Logistic Regression"
    assert _total_predictions() == before


def test_ml_predict_matches_ensemble_block_and_validates(client, project):
    full = client.post("/api/ensemble/decide", json={"features": project}).json()
    ml = client.post("/api/ml/predict", json={"features": project}).json()
    dl = client.post("/api/dl/predict", json={"features": project}).json()
    assert ml["proba"] == full["proba"]["ml"] and dl["proba"] == full["proba"]["dl"]
    assert ml["label"] == full["label_ml"] and dl["label"] == full["label_dl"]
    assert client.post("/api/ml/predict", json={"features": {**project, "Team_Size": -1}}).status_code == 422
    assert client.post("/api/dl/predict", json={"features": {}}).status_code == 422


def test_ensemble_decide_logs_once_and_matches_assess(client, project):
    before = _total_predictions()
    res = client.post("/api/ensemble/decide", json={"features": project})
    assert res.status_code == 200
    body = res.json()
    assert body["decision"] in {"GO", "GO_BERSYARAT", "NO_GO"} and body["drivers"]
    assert _total_predictions() == before + 1
    assessed = client.post("/api/assess", json={"features": project, "use_llm": False}).json()["prediction"]
    assert assessed == body


def test_genai_memo_template_without_logging(client, project):
    before = _total_predictions()
    res = client.post("/api/genai/memo", json={"features": project, "assumed_fields": ["Team_Size"], "use_llm": True})
    assert res.status_code == 200
    rec = res.json()
    assert rec["generated_by"] == "template" and rec["retrieved"] and rec["report"]["executive_summary"]
    assert any("LLM tidak tersedia" in c for c in rec["report"]["caveats"])
    assert _total_predictions() == before


def test_genai_memo_and_stage_endpoints_validate_input(client, project):
    assert client.post("/api/genai/memo", json={"features": {}}).status_code == 422
    assert client.post("/api/ensemble/decide", json={}).status_code == 422
