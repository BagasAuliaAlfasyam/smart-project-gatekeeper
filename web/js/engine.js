// Mesin inferensi di browser. Setiap proses punya modul dan parameter sendiri:
//   preprocessing  js/model/preprocessing.js  <- data/model/preprocessing.json
//   ML             js/model/ml.js             <- data/model/ml.json
//   DL             js/model/dl.js             <- data/model/dl.json
//   ensemble       js/model/ensemble.js       <- data/model/ensemble.json
// Modul ini hanya menyambungkan urutannya; bentuk keluarannya sama dengan endpoint backend.
// Parameter diekspor oleh scripts/export_web_model.py; kesetaraan dengan backend Python diuji
// oleh scripts/check_web_parity.mjs.
import { r4 } from './model/math.js';
import { Preprocessor } from './model/preprocessing.js';
import { MLModel } from './model/ml.js';
import { DLModel } from './model/dl.js';
import { Ensemble } from './model/ensemble.js';
import { defaultsFrom } from './config.js';

export const PARTS = ['preprocessing', 'ml', 'dl', 'ensemble'];

/** base: folder berisi empat file JSON, atau objek { preprocessing, ml, dl, ensemble } yang sudah dimuat. */
export async function loadEngine(base = 'data/model') {
  const parts = typeof base === 'string'
    ? Object.fromEntries(await Promise.all(PARTS.map(async (k) => [k, await (await fetch(`${base}/${k}.json`)).json()])))
    : base;
  return new Engine(parts);
}

class Engine {
  constructor(parts) {
    this.pre = new Preprocessor(parts.preprocessing);
    this.ml = new MLModel(parts.ml);
    this.dl = new DLModel(parts.dl);
    this.ens = new Ensemble(parts.ensemble);
    this.version = parts.ensemble.model_version;
    this.classes = this.ens.classes;
    this.f = this.pre.f;
    this.defaults = defaultsFrom(parts);
  }

  /** Terapkan konfigurasi inferensi (lihat config.js). Tanpa argumen: kembali ke bawaan file JSON. */
  configure(cfg = this.defaults) {
    this.pre.fillOptional = cfg.pre.fill_optional;
    const wml = !cfg.ml.enabled ? 0 : (!cfg.dl.enabled ? 1 : cfg.ens.w_ml);
    this.ens.weights = { ml: wml, dl: 1 - wml };
    this.ens.decisionMap = cfg.ens.decision_map;
    this.ens.setRiskClasses(cfg.ens.risk_classes);
    this.ens.topK = cfg.ens.top_k;
    return this;
  }

  buildFeatures(rec) { return this.pre.buildFeatures(rec); }
  completeFeatures(features) { return this.pre.completeFeatures(features); }

  probabilities(rec) {
    const x = this.pre.buildFeatures(rec);
    const ml = this.ml.proba(x), dl = this.dl.proba(x);
    return { ml, dl, ensemble: this.ens.combine(ml, dl) };
  }

  predictSingle(features, which) {
    const p = this.probabilities(features)[which];
    return {
      model_version: this.version,
      algorithm: which === 'ml' ? this.ml.displayName : this.dl.algorithm,
      proba: this.ens.probaObj(p),
      label: this.ens.argmaxLabel(p),
      risk_score: r4(this.ens.risk(p)),
    };
  }
  predictML(features) { return this.predictSingle(features, 'ml'); }
  predictDL(features) { return this.predictSingle(features, 'dl'); }

  /** Prediksi lengkap ML + DL + ensemble + keputusan + faktor penentu (sama dengan Predictor.predict). */
  decide(features) {
    const E = this.ens;
    const proba = this.probabilities(features);
    const risk = Object.fromEntries(Object.entries(proba).map(([k, p]) => [k, E.risk(p)]));
    const labels = Object.fromEntries(Object.entries(proba).map(([k, p]) => [k, E.argmaxLabel(p)]));
    const decision = E.decision(labels.ensemble);
    return {
      model_version: this.version,
      ml_algorithm: this.ml.algorithm,
      classes: this.classes,
      proba: Object.fromEntries(Object.entries(proba).map(([k, p]) => [k, E.probaObj(p)])),
      label_ml: labels.ml,
      label_dl: labels.dl,
      label: labels.ensemble,
      confidence: r4(Math.max(...proba.ensemble)),
      risk_score: Object.fromEntries(Object.entries(risk).map(([k, v]) => [k, r4(v)])),
      decision,
      decision_label: E.decisionLabel(decision),
      models_agree: labels.ml === labels.dl,
      drivers: E.explain(features, risk.ensemble, (rec) => E.risk(this.probabilities(rec).ensemble), this.pre),
    };
  }
}
