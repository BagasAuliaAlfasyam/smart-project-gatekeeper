"""Pembangkit data sintetis: noise, drift, dan batch berlabel tetap valid terhadap kontrak data."""
import numpy as np

from app.core import config
from app.preprocessing.validation import validate_dataframe
from app.services import synthetic_data


def test_labeled_batch_passes_validation_with_new_unique_ids():
    rng = np.random.default_rng(1)
    batch = synthetic_data.labeled_batch(80, rng)
    assert validate_dataframe(batch).passed
    assert batch[config.ID_COL].is_unique and batch[config.ID_COL].str.startswith("NEW_").all()
    assert list(batch.columns) == [config.ID_COL, *config.RAW_FEATURES, config.TARGET]


def test_noise_changes_numeric_values_but_keeps_them_in_range():
    rng = np.random.default_rng(1)
    base = synthetic_data.sample_raw(80, rng)
    noisy = synthetic_data.add_noise(base, rng)
    numeric = list(config.NUMERIC_FEATURES)
    assert not noisy[numeric].equals(base[numeric])
    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        assert noisy[col].between(lo, hi).all()


def test_drift_shifts_gate_features_within_constraints():
    rng = np.random.default_rng(2)
    base = synthetic_data.sample_raw(400, rng)
    drifted = synthetic_data.apply_drift(base, rng)
    assert drifted["Complexity_Score"].mean() > base["Complexity_Score"].mean() + 1
    assert drifted["Vendor_Reliability_Score"].mean() < base["Vendor_Reliability_Score"].mean() - 0.1
    assert (drifted["Technology_Familiarity"] == "New").mean() > (base["Technology_Familiarity"] == "New").mean()
    assert (drifted["Requirement_Stability"] == "Volatile").mean() > (base["Requirement_Stability"] == "Volatile").mean()
    for col, (lo, hi) in config.NUMERIC_FEATURES.items():
        assert drifted[col].between(lo, hi).all()
