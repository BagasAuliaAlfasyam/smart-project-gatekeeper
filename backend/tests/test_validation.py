"""Data validation: data bagus lolos, data rusak ditolak dengan pesan jelas."""
import numpy as np
import pandas as pd
import pytest

from app.core import config
from app.preprocessing.validation import validate_dataframe


@pytest.fixture
def raw() -> pd.DataFrame:
    return pd.read_csv(config.RAW_DATA)


def test_raw_dataset_passes(raw):
    report = validate_dataframe(raw, complete_target=True)
    assert report.passed, report.errors
    assert report.n_rows == 4000


def test_nullable_ordinals_may_be_empty(raw):
    raw.loc[:5, config.NULLABLE_ORDINALS] = np.nan
    assert validate_dataframe(raw).passed


def test_non_nullable_column_cannot_be_empty(raw):
    raw.loc[0, "Technology_Familiarity"] = np.nan
    raw.loc[1, "Complexity_Score"] = np.nan
    errors = validate_dataframe(raw).errors
    assert any("Technology_Familiarity" in e and "kosong" in e for e in errors)
    assert any("Complexity_Score" in e and "kosong" in e for e in errors)


def test_missing_column_fails(raw):
    report = validate_dataframe(raw.drop(columns=["Team_Size"]))
    assert not report.passed
    assert "Team_Size" in report.errors[0]


def test_missing_project_id_column_fails(raw):
    report = validate_dataframe(raw.drop(columns=[config.ID_COL]))
    assert not report.passed and config.ID_COL in report.errors[0]


def test_empty_project_id_fails(raw):
    raw.loc[0, config.ID_COL] = np.nan
    assert any(config.ID_COL in e and "kosong" in e for e in validate_dataframe(raw).errors)


def test_duplicate_project_id_fails(raw):
    raw.loc[1, config.ID_COL] = raw.loc[0, config.ID_COL]
    assert any(config.ID_COL in e and "unik" in e for e in validate_dataframe(raw).errors)


def test_project_id_clash_with_existing_data_fails(raw):
    report = validate_dataframe(raw.head(10), existing_ids={raw[config.ID_COL].iloc[0]})
    assert any("sudah ada" in e for e in report.errors)


def test_out_of_range_fails(raw):
    raw.loc[0, "Vendor_Reliability_Score"] = 3.5
    assert any("Vendor_Reliability_Score" in e and "rentang" in e for e in validate_dataframe(raw).errors)


def test_non_numeric_fails(raw):
    raw["Team_Size"] = raw["Team_Size"].astype(object)
    raw.loc[0, "Team_Size"] = "banyak"
    assert any("bukan angka" in e for e in validate_dataframe(raw).errors)


def test_unknown_level_fails(raw):
    raw.loc[0, "Project_Type"] = "Quantum Computing"
    raw.loc[1, "Requirement_Stability"] = "Chaotic"
    errors = validate_dataframe(raw).errors
    assert any("Project_Type" in e for e in errors)
    assert any("Requirement_Stability" in e for e in errors)


def test_unknown_target_label_fails(raw):
    raw.loc[0, config.TARGET] = "Extreme"
    assert any("Label target tidak dikenal" in e for e in validate_dataframe(raw).errors)


def test_incomplete_target_classes_fail_only_when_required(raw):
    raw = raw[raw[config.TARGET].isin(["Low", "Medium"])]
    assert validate_dataframe(raw).passed                       # batch kecil boleh tidak memuat semua kelas
    errors = validate_dataframe(raw, complete_target=True).errors
    assert any("seluruh kelas" in e for e in errors)


def test_empty_dataset_fails(raw):
    assert not validate_dataframe(raw.iloc[0:0]).passed


def test_target_not_required_for_inference(raw):
    assert validate_dataframe(raw.drop(columns=[config.TARGET]), require_target=False).passed
