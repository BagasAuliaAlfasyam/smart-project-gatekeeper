"""Konfigurasi proses GenAI: LLM untuk ekstraksi dokumen dan memo (RAG)."""
from __future__ import annotations

import os

from app.core.config import ROOT

# Provider LLM: "anthropic" (Claude API, default) atau "openai" (server kompatibel OpenAI,
# mis. LLM lokal RustingStrata/llama.cpp/Ollama/vLLM di LLM_BASE_URL).
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "anthropic").lower()
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "")
LLM_MODEL = os.getenv("LLM_MODEL", "claude-opus-5-5")
LLM_TIMEOUT_S = float(os.getenv("LLM_TIMEOUT_S", "300"))

# Pengaman biaya: batas panggilan LLM per jam (jendela bergulir, seluruh pengguna). 0 = tanpa batas.
# Setelah terlampaui, memo memakai template dan mode dokumen ditolak dengan HTTP 429.
LLM_MAX_CALLS_PER_HOUR = int(os.getenv("LLM_MAX_CALLS_PER_HOUR", "60"))

# RAG: dokumen sumber dan jumlah potongan yang diambil per memo:
# RAG_TOP_K untuk faktor risiko utama + RAG_GATE_TOP_K untuk kriteria keputusan gate (tanpa duplikat).
KNOWLEDGE_BASE_DIR = ROOT / "knowledge_base"
RAG_TOP_K = 4
RAG_GATE_TOP_K = 2

# Ekstraksi: kurs untuk mengonversi nilai kontrak/BoQ dalam Rupiah ke USD (kolom budget memakai USD).
USD_IDR_RATE = float(os.getenv("USD_IDR_RATE", "16000"))
