"""Konfigurasi proses ensemble: penggabungan ML + DL dan pemetaan ke keputusan gate."""
from __future__ import annotations

# Bobot rata-rata probabilitas. Jumlah bobot harus 1.
WEIGHTS = {"ml": 0.5, "dl": 0.5}
assert abs(sum(WEIGHTS.values()) - 1) < 1e-12

# Kelas risiko hasil ensemble -> keputusan gate.
DECISION_MAP = {
    "Low": "GO",
    "Medium": "GO_BERSYARAT",
    "High": "NO_GO",
    "Critical": "NO_GO",
}
DECISION_LABELS = {"GO": "GO", "GO_BERSYARAT": "GO Bersyarat", "NO_GO": "NO-GO"}

# Penjelasan lokal (occlusion): jumlah faktor penentu yang ditampilkan.
DRIVERS_TOP_K = 6
