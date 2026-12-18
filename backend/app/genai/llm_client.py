"""Klien LLM dengan structured output (JSON sesuai skema) dan penanganan error terpusat.

Dua provider didukung (pilih dengan env LLM_PROVIDER):
- "anthropic": Claude API lewat SDK resmi (default).
- "openai": server lokal/self-hosted yang kompatibel dengan OpenAI Chat Completions
  (mis. RustingStrata, llama.cpp server, Ollama, vLLM). Alamat dari LLM_BASE_URL.

Jika LLM tidak tersedia (kredensial, jaringan, server mati, dsb.), method melempar
LLMUnavailable agar pemanggil bisa memakai fallback non-LLM.
"""
from __future__ import annotations

import json
import os

import anthropic
import httpx

from app.core import config
from app.genai import config as genai_config


class LLMUnavailable(RuntimeError):
    pass


class LLMClient:
    def __init__(self, model: str = genai_config.LLM_MODEL, provider: str = genai_config.LLM_PROVIDER,
                 base_url: str = genai_config.LLM_BASE_URL):
        self.model = model
        self.provider = provider
        self.base_url = base_url.rstrip("/")
        self.enabled = os.getenv("LLM_ENABLED", "true").lower() != "false"
        self._client: anthropic.Anthropic | None = None

    # ------------------------------------------------------------------ publik
    def generate_json(self, system: str, prompt: str, schema: dict, effort: str = "medium",
                      max_tokens: int = 16000) -> dict:
        """Panggil LLM dan kembalikan objek JSON yang sesuai `schema`."""
        if not self.enabled:
            raise LLMUnavailable("LLM dinonaktifkan (LLM_ENABLED=false)")
        if self.provider == "openai":
            return self._openai_json(system, prompt, schema, max_tokens)
        return self._anthropic_json(system, prompt, schema, effort, max_tokens)

    # --------------------------------------------------------------- anthropic
    def _get_client(self) -> anthropic.Anthropic:
        if self._client is None:
            try:
                self._client = anthropic.Anthropic()   # kredensial dari env / `ant auth login`
            except Exception as exc:  # noqa: BLE001
                raise LLMUnavailable(f"Kredensial Claude API tidak ditemukan: {exc}") from exc
        return self._client

    def _anthropic_json(self, system: str, prompt: str, schema: dict, effort: str,
                        max_tokens: int) -> dict:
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

    # ------------------------------------------------------ openai-compatible
    def _openai_json(self, system: str, prompt: str, schema: dict, max_tokens: int) -> dict:
        if not self.base_url:
            raise LLMUnavailable("LLM_BASE_URL belum diatur untuk provider openai")
        headers = {"Content-Type": "application/json"}
        api_key = os.getenv("LLM_API_KEY", "")
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        body = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system + "\n\nJawab hanya dengan satu objek JSON yang "
                                                       "sesuai skema berikut:\n" + json.dumps(schema)},
                {"role": "user", "content": prompt},
            ],
            "response_format": {"type": "json_schema",
                                "json_schema": {"name": "output", "schema": schema, "strict": True}},
            "temperature": 0.2,
            "max_tokens": min(max_tokens, 8192),
        }
        try:
            r = httpx.post(f"{self.base_url}/chat/completions", json=body, headers=headers,
                           timeout=genai_config.LLM_TIMEOUT_S)
        except httpx.HTTPError as exc:
            raise LLMUnavailable(f"Tidak dapat terhubung ke server LLM ({self.base_url})") from exc
        if r.status_code != 200:
            raise LLMUnavailable(f"Server LLM error {r.status_code}: {r.text[:200]}")
        try:
            choice = r.json()["choices"][0]
            text = choice["message"].get("content") or ""
        except (ValueError, KeyError, IndexError) as exc:
            raise LLMUnavailable("Format respons server LLM tidak dikenali") from exc
        if choice.get("finish_reason") == "length":
            raise LLMUnavailable("Output LLM terpotong (max_tokens)")
        return _parse_json(text)


def _parse_json(text: str) -> dict:
    """Parse JSON dari teks model; toleran terhadap pagar ```json ... ```."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start < 0 or end <= start:
            raise LLMUnavailable("Respons LLM bukan JSON yang valid")
        try:
            data = json.loads(cleaned[start:end + 1])
        except json.JSONDecodeError as exc:
            raise LLMUnavailable("Respons LLM bukan JSON yang valid") from exc
    if not isinstance(data, dict):
        raise LLMUnavailable("Respons LLM bukan objek JSON")
    return data


llm_client = LLMClient()
