"""Pengaman biaya: batas panggilan LLM per jam."""
import pytest

from app.core import config
from app.genai import config as genai_config
from app.genai.llm_client import llm_client
from app.services import llm_budget


@pytest.fixture(autouse=True)
def _clean_budget():
    llm_budget.reset()
    yield
    llm_budget.reset()


def test_budget_blocks_after_limit_and_zero_means_unlimited(monkeypatch):
    monkeypatch.setattr(genai_config, "LLM_MAX_CALLS_PER_HOUR", 2)
    assert llm_budget.try_acquire() and llm_budget.try_acquire()
    assert not llm_budget.try_acquire()
    monkeypatch.setattr(genai_config, "LLM_MAX_CALLS_PER_HOUR", 0)
    assert all(llm_budget.try_acquire() for _ in range(5))


def test_assess_form_falls_back_to_template_when_quota_exhausted(client, project, monkeypatch):
    monkeypatch.setattr(llm_client, "enabled", True)
    monkeypatch.setattr(genai_config, "LLM_MAX_CALLS_PER_HOUR", 1)
    assert llm_budget.try_acquire()   # kuota habis
    res = client.post("/api/assess", json={"features": project, "use_llm": True})
    assert res.status_code == 200
    rec = res.json()["recommendation"]
    assert rec["generated_by"] == "template"
    assert "Kuota panggilan LLM" in rec["report"]["caveats"][0]


def test_assess_document_returns_429_when_quota_exhausted(client, monkeypatch):
    monkeypatch.setattr(llm_client, "enabled", True)
    monkeypatch.setattr(genai_config, "LLM_MAX_CALLS_PER_HOUR", 1)
    assert llm_budget.try_acquire()
    res = client.post("/api/assess", json={"report_text": "BOQ proyek contoh", "use_llm": True})
    assert res.status_code == 429
    assert "Kuota" in res.json()["detail"]


def test_disabled_llm_does_not_consume_quota(client, project, monkeypatch):
    monkeypatch.setattr(genai_config, "LLM_MAX_CALLS_PER_HOUR", 1)
    assert llm_client.enabled is False
    for _ in range(3):
        assert client.post("/api/assess", json={"features": project}).status_code == 200
    assert llm_budget.try_acquire()   # kuota masih utuh
