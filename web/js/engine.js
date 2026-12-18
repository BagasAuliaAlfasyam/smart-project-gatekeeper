// Mesin inferensi di browser: ML (Logistic Regression), DL (MLP), ensemble, dan penjelasan occlusion.
// Terjemahan langsung dari backend/app/ml/{features,predictor,dl_model}.py; parameter model
// diekspor oleh scripts/export_web_model.py ke data/model.json. Kesetaraan hasil dengan backend
// Python diuji oleh scripts/check_web_parity.mjs.

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r2 = (x) => Math.round(x * 1e2) / 1e2;
const isMissing = (v) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

function softmax(z) {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export async function loadEngine(source = 'data/model.json') {
  const model = typeof source === 'string' ? await (await fetch(source)).json() : source;
  return new Engine(model);
}

class Engine {
  constructor(m) {
    this.m = m;
    this.version = m.model_version;
    this.classes = m.classes;
    this.f = m.features;
    this.riskIdx = m.risk_classes.map((c) => m.classes.indexOf(c));
    this.typical = m.explain.typical;
    this.ordinalCode = Object.fromEntries(Object.entries(this.f.ordinal)
      .map(([col, levels]) => [col, Object.fromEntries(levels.map((l, i) => [l, i]))]));
    this.colIndex = Object.fromEntries(this.f.column_order.map((c, i) => [c, i]));
  }

  // ---- Feature engineering (sama dengan features.build_features) ----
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

  // ---- Model ----
  probaML(x) {
    const { imputer_median: med, scaler_mean: mu, scaler_scale: sc, coef, intercept } = this.m.ml;
    const z = x.map((v, i) => ((Number.isNaN(v) ? med[i] : v) - mu[i]) / sc[i]);
    return softmax(coef.map((w, k) => w.reduce((s, wi, i) => s + wi * z[i], intercept[k])));
  }

  probaDL(x) {
    const { fill, mean, std, layers } = this.m.dl;
    let h = x.map((v, i) => Math.fround(((Number.isNaN(v) ? fill[i] : v) - mean[i]) / std[i]));
    for (const L of layers) {
      if (L.type === 'linear') {
        h = L.W.map((row, o) => Math.fround(row.reduce((s, w, i) => s + w * h[i], L.b[o])));
      } else if (L.type === 'relu') {
        h = h.map((v) => (v > 0 ? v : 0));
      } else if (L.type === 'batchnorm') {
        h = h.map((v, i) => Math.fround((v - L.mean[i]) / Math.sqrt(L.var[i] + L.eps) * L.gamma[i] + L.beta[i]));
      }
    }
    return softmax(h);
  }

  probabilities(rec) {
    const x = this.buildFeatures(rec);
    const ml = this.probaML(x), dl = this.probaDL(x);
    return { ml, dl, ensemble: ml.map((v, i) => (v + dl[i]) / 2) };
  }

  risk(p) { return this.riskIdx.reduce((s, i) => s + p[i], 0); }
  argmaxLabel(p) { return this.classes[p.indexOf(Math.max(...p))]; }
  probaObj(p) { return Object.fromEntries(this.classes.map((c, i) => [c, r4(p[i])])); }

  // ---- API publik (bentuk keluaran sama dengan endpoint backend) ----

  /** Isi field opsional yang kosong dengan nilai tipikal training (sama dengan _fill_optional). */
  completeFeatures(features) {
    const filled = { ...features };
    const assumed = [];
    for (const col of this.f.fillable_optional) {
      if (isMissing(filled[col])) { filled[col] = this.typical[col]; assumed.push(col); }
    }
    for (const col of this.f.nullable_ordinals) if (isMissing(filled[col])) filled[col] = null;
    const notStated = this.f.nullable_ordinals.filter((c) => filled[c] === null);
    return { features: filled, assumed_fields: assumed, not_stated_fields: notStated };
  }

  predictSingle(features, which) {
    const p = this.probabilities(features)[which];
    return {
      model_version: this.version,
      algorithm: which === 'ml' ? this.m.ml_display_name : this.m.dl_algorithm,
      proba: this.probaObj(p),
      label: this.argmaxLabel(p),
      risk_score: r4(this.risk(p)),
    };
  }
  predictML(features) { return this.predictSingle(features, 'ml'); }
  predictDL(features) { return this.predictSingle(features, 'dl'); }

  /** Prediksi lengkap ML + DL + ensemble + keputusan + faktor penentu (sama dengan Predictor.predict). */
  decide(features) {
    const proba = this.probabilities(features);
    const risk = Object.fromEntries(Object.entries(proba).map(([k, p]) => [k, this.risk(p)]));
    const labels = Object.fromEntries(Object.entries(proba).map(([k, p]) => [k, this.argmaxLabel(p)]));
    const decision = this.m.decision_map[labels.ensemble];
    return {
      model_version: this.version,
      ml_algorithm: this.m.ml_algorithm,
      classes: this.classes,
      proba: Object.fromEntries(Object.entries(proba).map(([k, p]) => [k, this.probaObj(p)])),
      label_ml: labels.ml,
      label_dl: labels.dl,
      label: labels.ensemble,
      confidence: r4(Math.max(...proba.ensemble)),
      risk_score: Object.fromEntries(Object.entries(risk).map(([k, v]) => [k, r4(v)])),
      decision,
      decision_label: this.m.decision_labels[decision],
      models_agree: labels.ml === labels.dl,
      drivers: this.explain(features, risk.ensemble),
    };
  }

  /** Occlusion: ganti satu atribut dengan nilai tipikal, ukur perubahan skor risiko ensemble. */
  explain(features, baseRisk) {
    const drivers = [];
    for (const col of this.m.explain.perturbed_features) {
      const value = features[col];
      const typical = this.typical[col];
      if (!isMissing(value) && value === typical) continue;
      const alt = this.risk(this.probabilities({ ...features, [col]: typical }).ensemble);
      const impact = baseRisk - alt;
      drivers.push({
        feature: col,
        label: this.m.feature_labels[col] ?? col,
        value: isMissing(value) ? this.m.missing_label : (typeof value === 'number' ? r2(value) : value),
        typical_value: typical,
        impact: r4(impact),
        direction: impact > 0 ? this.m.explain.increase_label : this.m.explain.decrease_label,
      });
    }
    drivers.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
    return drivers.slice(0, this.m.explain.top_k);
  }
}
