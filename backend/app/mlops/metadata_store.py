"""Metadata store (SQLite) — pengganti tracking server seperti MLflow.

Tabel:
- pipeline_runs : setiap eksekusi pipeline (trigger, hash data, hasil validasi, metrik, gate, versi model)
- predictions   : log setiap prediksi di production (untuk monitoring & drift);
                  prob_ml/prob_dl/prob_ensemble berisi skor risiko P(High)+P(Critical),
                  label = kelas risiko, decision = GO / GO_BERSYARAT / NO_GO
- events        : jejak audit (promote, rollback, upload data, drift alert)
"""
from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone

from app.core import config

_lock = threading.Lock()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def connect():
    config.METADATA_DB.parent.mkdir(parents=True, exist_ok=True)
    with _lock:
        conn = sqlite3.connect(config.METADATA_DB)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()


def init_db() -> None:
    with connect() as c:
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS pipeline_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                started_at TEXT, finished_at TEXT, trigger TEXT, status TEXT,
                data_hash TEXT, data_sources TEXT, n_rows INTEGER,
                validation TEXT, metrics TEXT, gate TEXT, model_version TEXT,
                logs TEXT, error TEXT
            );
            CREATE TABLE IF NOT EXISTS predictions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts TEXT, model_version TEXT, source TEXT,
                features TEXT, prob_ml REAL, prob_dl REAL, prob_ensemble REAL, label TEXT, decision TEXT
            );
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts TEXT, type TEXT, detail TEXT
            );
            """
        )


def _dump(v):
    return json.dumps(v, default=str) if v is not None else None


def start_run(trigger: str) -> int:
    with connect() as c:
        cur = c.execute("INSERT INTO pipeline_runs (started_at, trigger, status) VALUES (?, ?, ?)",
                        (now_iso(), trigger, "running"))
        return cur.lastrowid


def update_run(run_id: int, **fields) -> None:
    if not fields:
        return
    cols = ", ".join(f"{k} = ?" for k in fields)
    vals = [(_dump(v) if isinstance(v, (dict, list)) else v) for v in fields.values()]
    with connect() as c:
        c.execute(f"UPDATE pipeline_runs SET {cols} WHERE id = ?", (*vals, run_id))


def _row_to_dict(row: sqlite3.Row) -> dict:
    d = dict(row)
    for k in ("validation", "metrics", "gate", "data_sources", "logs", "features"):
        if d.get(k):
            try:
                d[k] = json.loads(d[k])
            except (TypeError, json.JSONDecodeError):
                pass
    return d


def list_runs(limit: int = 50) -> list[dict]:
    with connect() as c:
        rows = c.execute("SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [_row_to_dict(r) for r in rows]


def get_run(run_id: int) -> dict | None:
    with connect() as c:
        row = c.execute("SELECT * FROM pipeline_runs WHERE id = ?", (run_id,)).fetchone()
    return _row_to_dict(row) if row else None


def log_prediction(model_version: str, source: str, features: dict, risk_ml: float, risk_dl: float,
                   risk_ens: float, label: str, decision: str) -> None:
    with connect() as c:
        c.execute(
            "INSERT INTO predictions (ts, model_version, source, features, prob_ml, prob_dl, prob_ensemble, "
            "label, decision) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (now_iso(), model_version, source, _dump(features), risk_ml, risk_dl, risk_ens, label, decision),
        )


def recent_predictions(limit: int) -> list[dict]:
    with connect() as c:
        rows = c.execute("SELECT * FROM predictions ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [_row_to_dict(r) for r in rows]


def prediction_stats() -> dict:
    with connect() as c:
        total = c.execute("SELECT COUNT(*) FROM predictions").fetchone()[0]
        by_label = c.execute("SELECT label, COUNT(*) n FROM predictions GROUP BY label").fetchall()
        by_decision = c.execute("SELECT decision, COUNT(*) n FROM predictions GROUP BY decision").fetchall()
        by_ver = c.execute(
            "SELECT model_version, COUNT(*) n, AVG(prob_ensemble) avg_risk_score FROM predictions "
            "GROUP BY model_version ORDER BY model_version"
        ).fetchall()
    return {
        "total": total,
        "by_label": {r["label"]: r["n"] for r in by_label},
        "by_decision": {r["decision"]: r["n"] for r in by_decision},
        "by_model_version": [{**dict(r), "avg_risk_score": round(r["avg_risk_score"], 4)} for r in by_ver],
    }


def log_event(event_type: str, detail: dict) -> None:
    with connect() as c:
        c.execute("INSERT INTO events (ts, type, detail) VALUES (?, ?, ?)", (now_iso(), event_type, _dump(detail)))


def list_events(limit: int = 50) -> list[dict]:
    with connect() as c:
        rows = c.execute("SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["detail"] = json.loads(d["detail"]) if d["detail"] else None
        out.append(d)
    return out
