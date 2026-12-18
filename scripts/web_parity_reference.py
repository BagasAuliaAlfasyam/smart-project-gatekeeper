"""Keluaran acuan backend Python untuk uji kesetaraan mesin inferensi browser (web/js/engine.js).

Pemakaian (dari root repo):
  cd backend && PYTHONPATH=. ../.venv/bin/python ../scripts/web_parity_reference.py <out.json>
lalu: node scripts/check_web_parity.mjs <out.json>
"""
import hashlib
import json
import math
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.core import config  # noqa: E402
from app.ensemble.predictor import Predictor  # noqa: E402
from app.mlops import registry  # noqa: E402
from app.services.assessment_service import _fill_optional  # noqa: E402


def clean(v):
    return None if isinstance(v, float) and math.isnan(v) else v


def main(out: str) -> None:
    art = registry.load_artifacts(registry.production_version())
    pred = Predictor(art)
    df = pd.read_csv(ROOT / "data/raw/project_risk_raw_dataset.csv")
    hold = df[df["Project_ID"].map(lambda s: int(hashlib.md5(str(s).encode()).hexdigest(), 16) % 5 == 0)]
    records = [{c: clean(r[c]) for c in config.RAW_FEATURES} for r in hold.head(300).to_dict("records")]
    # kasus tepi: field opsional kosong (jalur lengkapi) dan ordinal nullable kosong
    edge = []
    for r in records[:20]:
        e = dict(r)
        for c in config.FILLABLE_OPTIONAL[:3]:
            e[c] = None
        for c in config.NULLABLE_ORDINALS:
            e[c] = None
        edge.append(e)
    completed = [_fill_optional(e, pred.reference) for e in edge]
    rows = records + [c[0] for c in completed]
    out_rows = []
    for rec, res in zip(rows, pred.predict(rows)):
        out_rows.append({"input": rec, "decide": res,
                         "ml": pred.predict_single_model(rec, "ml"), "dl": pred.predict_single_model(rec, "dl")})
    Path(out).write_text(json.dumps({"rows": out_rows,
                                     "complete": [{"input": e, "features": f, "assumed": a}
                                                  for e, (f, a) in zip(edge, completed)]}, default=str))
    print(f"{len(out_rows)} baris acuan, {len(edge)} kasus lengkapi")


if __name__ == "__main__":
    main(sys.argv[1])
