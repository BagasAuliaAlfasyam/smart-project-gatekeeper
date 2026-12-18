"""Backend Smart Project Gatekeeper.

Bila env CONFIG_PROFILE diset, profil konfigurasi (hasil Ekspor JSON di dashboard web) diterapkan di sini,
sebelum modul lain membaca config tiap proses. Lihat app/core/profile.py.
"""
from app.core.profile import apply_from_env

apply_from_env()
