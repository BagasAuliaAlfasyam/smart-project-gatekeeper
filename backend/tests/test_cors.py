"""CORS hanya aktif untuk origin yang didaftarkan di CORS_ORIGINS (frontend terpisah, mis. Vercel)."""
from fastapi.testclient import TestClient

from app import main
from app.core import config


def _client(monkeypatch, origins):
    monkeypatch.setattr(config, "CORS_ORIGINS", origins)
    return TestClient(main.create_app())


def test_cors_allows_registered_origin(monkeypatch):
    c = _client(monkeypatch, ["https://gatekeeper.vercel.app"])
    r = c.options("/api/health", headers={"Origin": "https://gatekeeper.vercel.app",
                                           "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") == "https://gatekeeper.vercel.app"


def test_cors_rejects_unknown_origin(monkeypatch):
    c = _client(monkeypatch, ["https://gatekeeper.vercel.app"])
    r = c.options("/api/health", headers={"Origin": "https://evil.example",
                                           "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in r.headers


def test_no_cors_headers_by_default(monkeypatch):
    c = _client(monkeypatch, [])
    r = c.get("/api/health", headers={"Origin": "https://gatekeeper.vercel.app"})
    assert "access-control-allow-origin" not in r.headers
