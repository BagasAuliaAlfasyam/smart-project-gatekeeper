"""Provider LLM kompatibel OpenAI (LLM lokal): request, parsing JSON, dan error -> LLMUnavailable."""
import httpx
import pytest

from app.genai import llm_client as mod
from app.genai.llm_client import LLMClient, LLMUnavailable

SCHEMA = {"type": "object", "properties": {"a": {"type": "integer"}}, "required": ["a"]}


class _Resp:
    def __init__(self, status=200, payload=None, text=""):
        self.status_code, self._payload, self.text = status, payload, text

    def json(self):
        return self._payload


def _client(monkeypatch, resp=None, exc=None, captured=None):
    monkeypatch.setenv("LLM_ENABLED", "true")

    def fake_post(url, json=None, headers=None, timeout=None):
        if captured is not None:
            captured.update(url=url, body=json, headers=headers)
        if exc:
            raise exc
        return resp

    monkeypatch.setattr(mod.httpx, "post", fake_post)
    return LLMClient(model="qwen-lokal", provider="openai", base_url="http://llm.local/v1/")


def _ok(content, finish="stop"):
    return _Resp(payload={"choices": [{"message": {"content": content}, "finish_reason": finish}]})


def test_openai_provider_sends_json_schema_and_parses(monkeypatch):
    cap = {}
    c = _client(monkeypatch, resp=_ok('{"a": 7}'), captured=cap)
    assert c.generate_json("sys", "prompt", SCHEMA) == {"a": 7}
    assert cap["url"] == "http://llm.local/v1/chat/completions"
    assert cap["body"]["model"] == "qwen-lokal"
    assert cap["body"]["response_format"]["json_schema"]["schema"] == SCHEMA
    assert "Authorization" not in cap["headers"]


def test_openai_provider_tolerates_code_fences(monkeypatch):
    c = _client(monkeypatch, resp=_ok('```json\n{"a": 3}\n```'))
    assert c.generate_json("s", "p", SCHEMA) == {"a": 3}


def test_openai_provider_uses_bearer_when_key_set(monkeypatch):
    cap = {}
    c = _client(monkeypatch, resp=_ok('{"a": 1}'), captured=cap)
    monkeypatch.setenv("LLM_API_KEY", "rahasia")
    c.generate_json("s", "p", SCHEMA)
    assert cap["headers"]["Authorization"] == "Bearer rahasia"


@pytest.mark.parametrize("resp,exc", [
    (_Resp(status=500, payload={}, text="boom"), None),
    (_ok('{"a": 1', finish="length"), None),
    (_ok("bukan json"), None),
    (None, httpx.ConnectError("down")),
])
def test_openai_provider_errors_become_llm_unavailable(monkeypatch, resp, exc):
    c = _client(monkeypatch, resp=resp, exc=exc)
    with pytest.raises(LLMUnavailable):
        c.generate_json("s", "p", SCHEMA)


def test_disabled_client_never_calls_server(monkeypatch):
    c = _client(monkeypatch, exc=AssertionError("tidak boleh dipanggil"))
    c.enabled = False
    with pytest.raises(LLMUnavailable):
        c.generate_json("s", "p", SCHEMA)
