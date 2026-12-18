"""Error domain: dilempar oleh service, dipetakan ke kode HTTP oleh lapisan API."""
from __future__ import annotations


class ServiceError(Exception):
    """Basis semua error domain; pesan ditampilkan langsung ke pengguna."""


class InvalidRequest(ServiceError):
    """Permintaan tidak dapat diproses (HTTP 400)."""


class NotFound(ServiceError):
    """Sumber daya tidak ditemukan (HTTP 404)."""


class ServiceUnavailable(ServiceError):
    """Layanan belum siap, mis. belum ada model atau LLM tidak tersedia (HTTP 503)."""


class RateLimited(ServiceError):
    """Kuota panggilan LLM per jam habis (HTTP 429)."""
