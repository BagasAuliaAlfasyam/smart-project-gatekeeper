"""Data validation — gerbang pertama pipeline.

Memeriksa kontrak data (skema, tipe, domain kategori, rentang nilai, null, Project_ID,
duplikat, distribusi label). Jika ada error, pipeline berhenti dan model tidak dilatih
ulang dengan data rusak.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field

import pandas as pd

from app.core import config


@dataclass
class ValidationReport:
    passed: bool = True
    n_rows: int = 0
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    stats: dict = field(default_factory=dict)

    def error(self, msg: str) -> None:
        self.passed = False
        self.errors.append(msg)

    def to_dict(self) -> dict:
        return asdict(self)


def validate_dataframe(df: pd.DataFrame, require_target: bool = True, existing_ids: set[str] | None = None,
                       complete_target: bool = False) -> ValidationReport:
    """Validasi data berlabel.

    existing_ids    : Project_ID yang sudah ada di data training (batch baru tidak boleh menimpanya).
    complete_target : wajib memuat seluruh kelas target (diperiksa pada data gabungan, bukan per batch).
    """
    rep = ValidationReport(n_rows=len(df))

    required = [config.ID_COL, *config.RAW_FEATURES] + ([config.TARGET] if require_target else [])
    missing = [c for c in required if c not in df.columns]
    if missing:
        rep.error(f"Kolom wajib tidak ada: {missing}")
        return rep
    if len(df) == 0:
        rep.error("Dataset kosong")
        return rep

    ids = df[config.ID_COL]
    if ids.isna().any():
        rep.error(f"Kolom {config.ID_COL} memiliki {int(ids.isna().sum())} nilai kosong")
    n_dup = int(ids.dropna().duplicated().sum())
    if n_dup:
        rep.error(f"{config.ID_COL} harus unik: {n_dup} nilai duplikat")
    if existing_ids:
        clash = set(ids.dropna().astype(str)) & existing_ids
        if clash:
            rep.error(f"{len(clash)} {config.ID_COL} sudah ada di data training, mis. {sorted(clash)[:3]}")

    # Kosong hanya boleh pada ordinal yang nullable.
    must_be_filled = [c for c in required if c not in config.NULLABLE_ORDINALS and c != config.ID_COL]
    nulls = df[must_be_filled].isna().sum()
    for col, n in nulls[nulls > 0].items():
        rep.error(f"Kolom {col} memiliki {n} nilai kosong")

    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        values = pd.to_numeric(df[col], errors="coerce")
        n_bad_type = int(values.isna().sum() - df[col].isna().sum())
        if n_bad_type:
            rep.error(f"Kolom {col}: {n_bad_type} nilai bukan angka")
        out = int(((values < lo) | (values > hi)).sum())
        if out:
            rep.error(f"Kolom {col}: {out} nilai di luar rentang [{lo}, {hi}]")

    for col, levels in {**config.ORDINAL_FEATURES, **config.NOMINAL_FEATURES}.items():
        bad = set(df[col].dropna().unique()) - set(levels)
        if bad:
            rep.error(f"Kolom {col}: kategori tidak dikenal {sorted(bad)}")

    n_dup_rows = int(df.duplicated(subset=config.RAW_FEATURES).sum())
    if n_dup_rows:
        rep.warnings.append(f"{n_dup_rows} baris fitur duplikat")

    if require_target:
        bad_lbl = set(df[config.TARGET].dropna().unique()) - set(config.CLASSES)
        if bad_lbl:
            rep.error(f"Label target tidak dikenal: {sorted(bad_lbl)}")
        dist = df[config.TARGET].value_counts(normalize=True).round(3).to_dict()
        rep.stats["label_distribution"] = dist
        absent = [c for c in config.CLASSES if c not in dist]
        if complete_target and absent:
            rep.error(f"Target harus memuat seluruh kelas {config.CLASSES}; tidak ada: {absent}")
        elif dist and min(dist.values()) < 0.05:
            rep.warnings.append(f"Kelas sangat tidak seimbang: {dist}")

    rep.stats["n_rows"] = len(df)
    return rep
