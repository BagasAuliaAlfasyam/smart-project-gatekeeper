"""Feature engineering bersama untuk training dan serving."""
import numpy as np
import pandas as pd

from app.core import config
from app.preprocessing.features import FEATURE_LABELS, build_features, encode_target, feature_names, missing_indicator


def _row(**overrides) -> pd.DataFrame:
    row = {c: (lo + hi) / 2 for c, (lo, hi) in config.NUMERIC_FEATURES.items()}
    row.update({c: levels[0] for c, levels in config.ORDINAL_FEATURES.items()})
    row.update({c: levels[0] for c, levels in config.NOMINAL_FEATURES.items()})
    row.update(overrides)
    return pd.DataFrame([row])


def test_feature_matrix_matches_declared_names():
    raw = pd.read_csv(config.RAW_DATA)
    X = build_features(raw)
    assert list(X.columns) == feature_names()
    assert X.shape == (len(raw), 61)
    assert not np.isinf(X.to_numpy(dtype=float)).any()
    # NaN hanya boleh pada ordinal yang nullable
    assert set(X.columns[X.isna().any()]) == set(config.NULLABLE_ORDINALS)


def test_ordinal_encoding_and_missing_indicators():
    X = build_features(_row(Team_Experience_Level="Expert", Executive_Sponsorship="Weak",
                            Tech_Environment_Stability=None, Change_Control_Maturity="Advanced")).iloc[0]
    assert X["Team_Experience_Level"] == 3 and X["Executive_Sponsorship"] == 0
    assert np.isnan(X["Tech_Environment_Stability"]) and X[missing_indicator("Tech_Environment_Stability")] == 1
    assert X["Change_Control_Maturity"] == 2 and X[missing_indicator("Change_Control_Maturity")] == 0


def test_nominal_one_hot():
    X = build_features(_row(Project_Type="Healthcare", Contract_Type="Fixed-Price")).iloc[0]
    assert X["Project_Type__Healthcare"] == 1 and X["Project_Type__IT"] == 0
    assert X["Contract_Type__Fixed-Price"] == 1 and X["Contract_Type__Hybrid"] == 0


def test_engineered_features():
    X = build_features(_row(Project_Budget_USD=1_200_000.0, Estimated_Timeline_Months=12, Team_Size=10,
                            External_Dependencies_Count=3, Cross_Functional_Dependencies=4)).iloc[0]
    assert X["Budget_per_Month"] == 100_000 and X["Budget_per_Member"] == 120_000
    assert X["Total_Dependencies"] == 7


def test_zero_denominator_becomes_nan_not_inf():
    X = build_features(_row(Team_Size=0.0))
    assert not np.isinf(X.to_numpy(dtype=float)).any() and X["Budget_per_Member"].isna().all()


def test_every_feature_has_an_indonesian_label():
    from app.preprocessing.features import ENGINEERED_FEATURES
    assert set(FEATURE_LABELS) >= set(config.RAW_FEATURES) | set(ENGINEERED_FEATURES)


def test_encode_target_follows_class_order():
    assert encode_target(pd.Series(["Low", "Critical", "High", "Medium"])).tolist() == [0, 3, 2, 1]


def test_form_groups_cover_every_feature_once():
    grouped = [f for _, fields in config.FORM_GROUPS for f in fields]
    assert sorted(grouped) == sorted(config.RAW_FEATURES)
