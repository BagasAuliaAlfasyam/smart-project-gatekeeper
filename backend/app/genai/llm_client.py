"""Klien LLM (Claude API) dengan structured output dan penanganan error terpusat.

Jika LLM tidak tersedia (tanpa kredensial, jaringan, dsb.), method melempar
LLMUnavailable agar pemanggil bisa memakai fallback non-LLM.
"""
from __future__ import annotations

import json
import os

import anthropic

from app.core import config


class LLMUnavailable(RuntimeError):
    pass


class LLMClient:
    def __init__(self, model: str = config.LLM_MODEL):
        self.model = model
        self.enabled = os.getenv("LLM_ENABLED", "true").lower() != "false"
        self._client: anthropic.Anthropic | None = None

    def _get_client(self) -> anthropic.Anthropic:
        if not self.enabled:
            raise LLMUnavailable("LLM dinonaktifkan (LLM_ENABLED=false)")
        if self._client is None:
            try:
                self._client = anthropic.Anthropic()   # kredensial dari env / `ant auth login`
            except Exception as exc:  # noqa: BLE001
                raise LLMUnavailable(f"Kredensial Claude API tidak ditemukan: {exc}") from exc
        return self._client

    def generate_json(self, system: str, prompt: str, schema: dict, effort: str = "medium",
                      max_tokens: int = 16000) -> dict:
        """Panggil Claude dan kembalikan objek JSON yang dijamin sesuai `schema`."""
        client = self._get_client()
        try:
            response = client.beta.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                system=system,
                messages=[{"role": "user", "content": prompt}],
                output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
            )
        except anthropic.AuthenticationError as exc:
            raise LLMUnavailable("API key Claude tidak valid atau belum diatur") from exc
        except anthropic.RateLimitError as exc:
            raise LLMUnavailable("Rate limit Claude API tercapai, coba lagi nanti") from exc
        except anthropic.APIStatusError as exc:
            raise LLMUnavailable(f"Claude API error {exc.status_code}: {exc.message}") from exc
        except anthropic.APIConnectionError as exc:
            raise LLMUnavailable("Tidak dapat terhubung ke Claude API") from exc

        if response.stop_reason == "refusal":
            raise LLMUnavailable("Permintaan ditolak oleh model")
        if response.stop_reason == "max_tokens":
            raise LLMUnavailable("Output LLM terpotong (max_tokens)")
        text = next((b.text for b in response.content if b.type == "text"), None)
        if text is None:
            raise LLMUnavailable("Respons LLM tidak berisi teks")
        return json.loads(text)


llm_client = LLMClient()
