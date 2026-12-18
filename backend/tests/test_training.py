"""Holdout deterministik dan metrik evaluasi multikelas."""
import numpy as np
import pandas as pd

from app.core import config
from app.evaluation.metrics import baseline_majority, evaluate, risk_score
from app.preprocessing.dataset import holdout_mask


def test_holdout_is_deterministic_and_about_20_percent():
    ids = pd.Series([f"PROJ_{i:04d}" for i in range(2000)])
    first, second = holdout_mask(ids), holdout_mask(ids.copy())
    assert (first == second).all()
    assert 0.17 < first.mean() < 0.23


def test_holdout_is_stable_when_new_rows_arrive_and_independent_of_order():
    old = pd.Series([f"PROJ_{i:04d}" for i in range(500)])
    grown = pd.concat([old, pd.Series([f"NEW_20260101_{i:03d}" for i in range(100)])], ignore_index=True)
    assert (holdout_mask(grown)[:500] == holdout_mask(old)).all()
    shuffled = grown.sample(frac=1, random_state=0)
    assert (holdout_mask(shuffled) == holdout_mask(grown)[shuffled.index]).all()


def test_holdout_rule_matches_md5_definition():
    import hashlib
    for pid in ("PROJ_0001", "PROJ_0002", "NEW_1_001"):
        expected = int(hashlib.md5(pid.encode()).hexdigest(), 16) % 5 == 0
        assert holdout_mask(pd.Series([pid]))[0] == expected


def test_evaluate_reports_multiclass_metrics():
    y = np.array([0, 1, 2, 3] * 5)
    proba = np.eye(4)[y] * 0.7 + 0.075                      # prediksi sempurna dengan keyakinan sedang
    m = evaluate(y, proba)
    assert m["roc_auc_ovr"] == 1.0 and m["f1_macro"] == 1.0 and m["accuracy"] == 1.0 and m["risk_auc"] == 1.0
    assert set(m["per_class"]) == set(config.CLASSES)
    assert m["per_class"]["High"] == {"precision": 1.0, "recall": 1.0, "f1": 1.0, "support": 5}
    assert m["confusion_matrix"]["labels"] == config.CLASSES
    assert np.trace(np.array(m["confusion_matrix"]["matrix"])) == 20


def test_risk_score_is_high_plus_critical():
    proba = np.array([[0.1, 0.2, 0.3, 0.4]])
    assert np.isclose(risk_score(proba)[0], 0.7)


def test_baseline_majority_uses_training_majority():
    base = baseline_majority(np.array([1, 1, 1, 0, 2]), np.array([1, 1, 0, 2]))
    assert base["majority_class"] == "Medium" and base["accuracy"] == 0.5 and base["roc_auc_ovr"] == 0.5
