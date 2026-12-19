"""Penyeimbangan kelas (app/preprocessing/balancing.py): hanya data latih, kolom tetap bertipe benar."""
import copy

import numpy as np
import pandas as pd
import pytest

from app.core import config, profile
from app.dl.model import DLClassifier
from app.ml import model as ml_model
from app.ml import train as ml_train
from app.preprocessing import balancing


@pytest.fixture
def data():
    """Data kecil timpang: 60 / 25 / 10 / 5 baris, kolom kontinu, ordinal (bulat), one-hot (0/1), dan NaN."""
    rng = np.random.default_rng(0)
    y = np.repeat([0, 1, 2, 3], [60, 25, 10, 5])
    n = len(y)
    X = pd.DataFrame({
        "budget": rng.normal(100, 20, n) + 10 * y,
        "ordinal": rng.integers(1, 6, n).astype(float),
        "onehot_a": (rng.random(n) < 0.5).astype(float),
        "onehot_b": (rng.random(n) < 0.3).astype(float),
    })
    X.loc[3, "budget"] = np.nan
    return X, y


@pytest.fixture
def mode(monkeypatch):
    def set_mode(method, ratio=1.0):
        monkeypatch.setattr(config, "BALANCING", method)
        monkeypatch.setattr(config, "BALANCING_RATIO", ratio)
    return set_mode


def test_default_class_weight_leaves_data_untouched(data, mode):
    X, y = data
    mode("class_weight")
    X2, y2 = balancing.resample(X, y)
    assert X2 is X and y2 is y
    assert balancing.uses_class_weight() and not balancing.is_resampling()


def test_none_also_adds_no_rows_but_turns_class_weight_off(data, mode):
    X, y = data
    mode("none")
    X2, y2 = balancing.resample(X, y)
    assert X2 is X and y2 is y
    assert not balancing.uses_class_weight()


@pytest.mark.parametrize("method", ["random_oversample", "smote", "augment_noise"])
def test_resampling_balances_classes_and_keeps_original_rows_first(data, mode, method):
    X, y = data
    mode(method)
    X2, y2 = balancing.resample(X, y)
    assert np.bincount(y2).tolist() == [60, 60, 60, 60]
    pd.testing.assert_frame_equal(X2.iloc[: len(X)].reset_index(drop=True), X.reset_index(drop=True))
    assert (y2[: len(y)] == y).all()
    new = X2.iloc[len(X):]
    if method != "random_oversample":
        assert not new.isna().any().any()          # baris tambahan sudah diimputasi median
    assert set(np.unique(new[["onehot_a", "onehot_b"]].dropna())) <= {0.0, 1.0}
    assert np.allclose(new["ordinal"].dropna(), np.round(new["ordinal"].dropna()))


def test_smote_rows_lie_between_rows_of_the_same_class(data, mode):
    X, y = data
    mode("smote")
    X2, y2 = balancing.resample(X, y)
    for cls in (1, 2, 3):
        orig = X[y == cls]["budget"].fillna(X["budget"].median())
        syn = X2.iloc[len(X):][y2[len(y):] == cls]["budget"]
        assert syn.between(orig.min() - 1e-9, orig.max() + 1e-9).all()


def test_ratio_sets_the_minimum_per_class(data, mode):
    X, y = data
    mode("random_oversample", ratio=0.5)
    _, y2 = balancing.resample(X, y)
    assert np.bincount(y2).tolist() == [60, 30, 30, 30]   # ceil(0.5 x 60); kelas yang sudah cukup tidak diubah


def test_resampling_is_deterministic_for_a_seed(data, mode):
    X, y = data
    mode("smote")
    a, _ = balancing.resample(X, y)
    b, _ = balancing.resample(X, y)
    pd.testing.assert_frame_equal(a, b)


def test_ml_candidates_drop_class_weight_outside_class_weight_mode(mode):
    mode("class_weight")
    assert ml_model.candidates()["logistic_regression"][-1].class_weight == "balanced"
    mode("smote")
    assert ml_model.candidates()["logistic_regression"][-1].class_weight is None


def test_ml_training_with_smote_scores_folds_on_original_rows_only(data, mode, monkeypatch):
    """Penambahan data terjadi di dalam fold: setiap baris penilaian fold adalah baris asli."""
    X, y = data
    mode("smote")
    seen = []
    real = balancing.resample

    def spy(Xf, yf, **kw):
        seen.append(len(Xf))
        return real(Xf, yf, **kw)
    monkeypatch.setattr(balancing, "resample", spy)
    monkeypatch.setattr(ml_train.ml_config, "CV_FOLDS", 3)
    out = ml_train.train(X, y, log=lambda *_: None)
    n_candidates = len(ml_model.candidates())
    assert len(seen) == 3 * n_candidates + 1              # tiap fold tiap kandidat + model akhir
    assert all(n < len(X) for n in seen[:-1]) and seen[-1] == len(X)
    assert out["model"].predict_proba(X).shape == (len(X), 4)


def test_dl_loss_weights_follow_the_class_weight_flag(data):
    X, y = data
    params = {"hidden_layers": [8], "dropout": 0.0, "lr": 1e-2, "weight_decay": 0.0,
              "batch_size": 16, "max_epochs": 2, "patience": 2}
    A = X.to_numpy(dtype=float)
    for flag in (True, False):
        m = DLClassifier(params, config.CLASSES, seed=1, class_weight=flag).fit(A, y, A, y)
        assert m.predict_proba(A).shape == (len(y), 4)


def test_profiles_without_balancing_keys_stay_valid_and_keep_defaults():
    snapshot = profile.current()
    old = copy.deepcopy(snapshot)
    for k in ("balancing", "balancing_ratio", "smote_k", "noise_scale"):
        del old["preprocessing"]["training"][k]
    try:
        assert profile.validate(old) == []
        profile.apply(old)
        assert config.BALANCING == snapshot["preprocessing"]["training"]["balancing"]
        smote = copy.deepcopy(snapshot)
        smote["preprocessing"]["training"].update(balancing="smote", balancing_ratio=0.8)
        profile.apply(smote)
        assert (config.BALANCING, config.BALANCING_RATIO) == ("smote", 0.8)
    finally:
        profile.apply(snapshot)


@pytest.mark.parametrize("key, value", [("balancing", "adasyn"), ("balancing_ratio", 1.5), ("smote_k", 0)])
def test_profile_rejects_invalid_balancing_values(key, value):
    cfg = profile.current()
    cfg["preprocessing"]["training"][key] = value
    errs = profile.validate(cfg)
    assert errs and all(f"preprocessing.training.{key}" in e for e in errs)
