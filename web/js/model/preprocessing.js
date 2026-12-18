// Preprocessing di browser: kontrak fitur yang dipakai bersama oleh ML dan DL.
// Terjemahan dari backend/app/preprocessing/features.py; parameter dari data/model/preprocessing.json.
import { isMissing } from './math.js';

export class Preprocessor {
  constructor(p) {
    this.p = p;
    this.version = p.model_version;
    this.f = p.features;
    this.typical = p.typical;
    this.labels = p.feature_labels;
    this.missingLabel = p.missing_label;
    this.fillOptional = true;   // dapat diubah lewat konfigurasi
    this.ordinalCode = Object.fromEntries(Object.entries(this.f.ordinal)
      .map(([col, levels]) => [col, Object.fromEntries(levels.map((l, i) => [l, i]))]));
  }

  /** Satu record mentah -> vektor 61 fitur sesuai column_order (sama dengan features.build_features). */
  buildFeatures(rec) {
    const X = {};
    for (const col of this.f.numeric) {
      const v = rec[col];
      X[col] = isMissing(v) ? NaN : Number(v);
    }
    for (const col of Object.keys(this.f.ordinal)) {
      const code = this.ordinalCode[col][rec[col]];
      X[col] = code === undefined ? NaN : code;
    }
    for (const col of this.f.nullable_ordinals) X[`${col}_Missing`] = Number.isNaN(X[col]) ? 1 : 0;
    for (const [col, levels] of Object.entries(this.f.nominal)) {
      for (const lvl of levels) X[`${col}__${lvl}`] = rec[col] === lvl ? 1 : 0;
    }
    for (const e of this.f.engineered) {
      const a = X[e.a], b = X[e.b];
      let v = e.op === 'div' ? a / b : a + b;
      if (!Number.isFinite(v)) v = NaN;
      X[e.name] = v;
    }
    return this.f.column_order.map((c) => X[c]);
  }

  /** Isi field opsional yang kosong dengan nilai tipikal training (sama dengan _fill_optional). */
  completeFeatures(features) {
    const filled = { ...features };
    const assumed = [];
    for (const col of this.f.fillable_optional) {
      if (!isMissing(filled[col])) continue;
      if (this.fillOptional) { filled[col] = this.typical[col]; assumed.push(col); } else filled[col] = null;
    }
    for (const col of this.f.nullable_ordinals) if (isMissing(filled[col])) filled[col] = null;
    const notStated = this.f.nullable_ordinals.filter((c) => filled[c] === null);
    return { features: filled, assumed_fields: assumed, not_stated_fields: notStated };
  }
}
