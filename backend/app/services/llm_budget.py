"""Pengaman biaya: batas panggilan LLM per jam (jendela bergulir, seluruh pengguna)."""
from __future__ import annotations

import threading
import time
from collections import deque

from app.core import config
from app.genai import config as genai_config

_WINDOW_SECONDS = 3600
_lock = threading.Lock()
_calls: deque[float] = deque()


def try_acquire() -> bool:
    """Catat satu panggilan LLM jika kuota masih ada. False jika kuota per jam habis."""
    limit = genai_config.LLM_MAX_CALLS_PER_HOUR
    if limit <= 0:   # 0 = tanpa batas
        return True
    now = time.monotonic()
    with _lock:
        while _calls and now - _calls[0] >= _WINDOW_SECONDS:
            _calls.popleft()
        if len(_calls) >= limit:
            return False
        _calls.append(now)
        return True


def reset() -> None:
    with _lock:
        _calls.clear()
