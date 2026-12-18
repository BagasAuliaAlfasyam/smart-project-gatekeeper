"""Monitoring: urutan tes disengaja (drift tidak cukup data -> simulasi -> drift)."""


def test_drift_has_insufficient_data_at_start(client):
    body = client.get("/api/monitoring/drift").json()
    assert body["status"] == "insufficient_data"
    assert body["n_samples"] < body["min_samples"]


def test_simulate_normal_traffic_is_not_flagged(client):
    res = client.post("/api/monitoring/simulate", json={"n": 120, "scenario": "normal"})
    assert res.status_code == 200
    body = res.json()
    assert body["logged"] == 120 and set(body["decision_rates"]) == {"GO", "GO_BERSYARAT", "NO_GO"}
    assert client.get("/api/monitoring/drift").json()["status"] in {"ok", "warning"}


def test_simulate_drift_is_detected(client):
    res = client.post("/api/monitoring/simulate", json={"n": 200, "scenario": "drift"})
    assert res.status_code == 200
    assert res.json()["logged"] == 200 and res.json()["scenario"] == "drift"
    drift = client.get("/api/monitoring/drift").json()
    assert drift["status"] == "drift_detected"
    assert drift["features"][0]["psi"] >= 0.25
    top = {f["feature"] for f in drift["features"][:8]}
    assert top & {"Complexity_Score", "Technology_Familiarity", "Requirement_Stability"}
    assert set(drift["prediction_drift"]) == {"current_mean_risk_score", "current_decision_rates"}


def test_stats_and_events(client):
    stats = client.get("/api/monitoring/stats").json()
    assert stats["total"] >= 320
    assert set(stats["by_label"]) <= {"Low", "Medium", "High", "Critical"}
    assert set(stats["by_decision"]) <= {"GO", "GO_BERSYARAT", "NO_GO"}
    assert sum(stats["by_decision"].values()) == stats["total"]
    version = stats["by_model_version"][0]
    assert version["model_version"] == "v001" and 0 <= version["avg_risk_score"] <= 1
    events = client.get("/api/monitoring/events?limit=10").json()
    assert isinstance(events, list)


def test_simulate_validates_input(client):
    assert client.post("/api/monitoring/simulate", json={"n": 0}).status_code == 422
    assert client.post("/api/monitoring/simulate", json={"scenario": "chaos"}).status_code == 422
