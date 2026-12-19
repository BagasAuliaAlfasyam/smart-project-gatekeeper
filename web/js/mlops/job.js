// Langkah training + evaluasi pipeline (setara backend/app/mlops/training.py), dijalankan di Web Worker.
// Evaluasi memakai kode inferensi yang sama dengan penilaian proyek (js/model/*.js), sehingga metrik di model card
// adalah metrik model yang benar-benar dilayani.
import { Preprocessor } from '../model/preprocessing.js';
import { MLModel } from '../model/ml.js';
import { DLModel } from '../model/dl.js';
import { Ensemble } from '../model/ensemble.js';
import { splitRows, buildReference } from './data.js';
import { fitLR, crossValidate } from './train_ml.js';
import { fitMLP } from './train_dl.js';
import { balancingCfg, usesClassWeight, isResampling, resample } from './balancing.js';
import { evaluate, baselineMajority, rocAucOvr } from './metrics.js';

export const ML_SUPPORTED = { C: 'num', max_iter: 'int', class_weight: 'balanced|null', tol: 'num' };

/** Probabilitas ML, DL, ensemble untuk record mentah, memakai modul inferensi. */
export function servingModel(parts) {
  const pre = new Preprocessor(parts.preprocessing), ml = new MLModel(parts.ml), dl = new DLModel(parts.dl), ens = new Ensemble(parts.ensemble);
  return (rec) => { const x = pre.buildFeatures(rec); const a = ml.proba(x), b = dl.proba(x); return { ml: a, dl: b, ensemble: ens.combine(a, b) }; };
}

/**
 * input: { records, contract, template (bagian model v001), champion (bagian model production | null), cfg (profil), version }
 * emit(event): { type: 'log', msg } | { type: 'phase', phase } | { type: 'epoch', ... }
 */
export function runTraining(input, emit = () => {}) {
  const { records, contract: c, template, champion, cfg, version } = input;
  const log = (msg) => emit({ type: 'log', msg });
  const T = cfg.preprocessing.training, MLT = cfg.ml.training, DLT = cfg.dl.training, ENS = cfg.ensemble.inference;
  const K = c.classes.length, riskIdx = ENS.risk_classes.map((k) => c.classes.indexOf(k));

  // ---- split + fitur (kontrak fitur sama dengan v001) ----
  const sp = splitRows(records, c, T);
  log(`Split: latih=${sp.train.length}, validasi=${sp.val.length}, uji=${sp.test.length} (uji: md5(Project_ID) mod ${T.holdout_modulo} = 0)`);
  const pre = new Preprocessor(template.preprocessing);
  const names = pre.f.column_order, d = names.length;
  const mat = (idx) => { const X = new Float64Array(idx.length * d); idx.forEach((i, r) => X.set(pre.buildFeatures(records[i]), r * d)); return X; };
  const lab = (idx) => Int32Array.from(idx.map((i) => c.classes.indexOf(records[i][c.target])));
  const Xtr = mat(sp.train), ytr = lab(sp.train), Xv = mat(sp.val), yv = lab(sp.val);
  const ytest = Array.from(lab(sp.test));

  // ---- penyeimbangan kelas: hanya data latih (validasi dan uji tetap baris asli) ----
  const B = balancingCfg(T), useCW = usesClassWeight(B);
  const bal = resample(Xtr, ytr, sp.train.length, d, K, B, T.random_seed);
  const perClass = (yy, nn) => { const cnt = new Array(K).fill(0); for (let i = 0; i < nn; i++) cnt[yy[i]]++; return Object.fromEntries(c.classes.map((k, i) => [k, cnt[i]])); };
  const balancing = { method: B.method, ratio: isResampling(B) ? B.ratio : null, train_rows_before: sp.train.length, train_rows_after: bal.n,
    per_class_before: perClass(ytr, sp.train.length), per_class_after: perClass(bal.y, bal.n) };
  log(`Penyeimbangan kelas: ${B.method}, baris latih ${sp.train.length} -> ${bal.n}`);

  // ---- ML: Logistic Regression + cross-validation ----
  emit({ type: 'phase', phase: 'ml' });
  const lrCfg = { ...(MLT.candidates.logistic_regression || {}) };
  if (!useCW) delete lrCfg.class_weight;   // data latih sudah diseimbangkan, atau penyeimbangan dimatikan
  const ignored = Object.keys(lrCfg).filter((k) => !(k in ML_SUPPORTED));
  if (ignored.length) log(`Hyperparameter LR yang tidak dikenal trainer browser diabaikan: ${ignored.join(', ')}`);
  const others = Object.keys(MLT.candidates).filter((k) => k !== 'logistic_regression');
  if (others.length) log(`Kandidat ${others.join(', ')} hanya dilatih pipeline Python; di browser hanya Logistic Regression`);
  const t0 = performance.now();
  const cv = crossValidate(Xtr, ytr, sp.train.length, d, K, lrCfg, MLT.cv_folds, MLT.cv_scoring, T.random_seed,
    isResampling(B) ? (fx, fy, fn) => resample(fx, fy, fn, d, K, B, T.random_seed) : null);
  log(`CV ${MLT.cv_folds} fold logistic_regression: ${MLT.cv_scoring} ${cv.mean.toFixed(4)} ± ${cv.std.toFixed(4)}`);
  const lr = fitLR(bal.X, bal.y, bal.n, d, K, lrCfg);
  log(`Model ML: Logistic Regression, ${lr.n_iter} iterasi L-BFGS${lr.converged ? '' : ' (belum konvergen, batas max_iter)'}, ${Math.round(performance.now() - t0)} ms`);

  // ---- DL: MLP + early stopping ----
  emit({ type: 'phase', phase: 'dl' });
  const t1 = performance.now();
  const mlp = fitMLP(bal.X, bal.y, bal.n, Xv, yv, sp.val.length, d, K, DLT, T.random_seed,
    (e) => emit({ type: 'epoch', ...e, max_epochs: DLT.max_epochs, patience: DLT.patience }), useCW);
  log(`DL MLP selesai: epoch terbaik ${mlp.best_epoch} dari ${mlp.history.length} (AUC validasi ${Math.max(...mlp.history.map((h) => h.val_auc)).toFixed(4)}), ${Math.round(performance.now() - t1)} ms`);

  // ---- bagian model versi baru (format sama dengan data/model/*.json) ----
  const trainRecs = sp.train.map((i) => records[i]);
  const reference = buildReference(trainRecs, c);
  const typical = Object.fromEntries([
    ...Object.keys(c.numeric).map((k) => [k, reference.numeric[k].median]),
    ...Object.keys(reference.categorical).map((k) => [k, reference.categorical[k].mode]),
  ]);
  const useMl = cfg.ml.inference.enabled, useDl = cfg.dl.inference.enabled;
  const wml = !useMl ? 0 : (!useDl ? 1 : ENS.w_ml);
  const parts = {
    preprocessing: { ...template.preprocessing, model_version: version, typical, reference: { n_rows: reference.n_rows } },
    ml: {
      ...template.ml, model_version: version, algorithm: 'logistic_regression', display_name: 'Logistic Regression',
      params: lrCfg, imputer_median: lr.imputer_median, scaler_mean: lr.scaler_mean, scaler_scale: lr.scaler_scale,
      coef: lr.coef, intercept: lr.intercept, trained_in: 'browser',
    },
    dl: {
      ...template.dl, model_version: version, algorithm: 'MLP (browser)', fill: mlp.fill, mean: mlp.mean, std: mlp.std,
      layers: mlp.layers, trained_in: 'browser',
    },
    ensemble: {
      ...template.ensemble, model_version: version, weights: { ml: wml, dl: 1 - wml },
      decision_map: ENS.decision_map, risk_classes: ENS.risk_classes, explain: { ...template.ensemble.explain, top_k: ENS.top_k },
    },
  };

  // ---- evaluasi di data uji (tidak pernah dilatihkan), champion pada baris yang sama ----
  emit({ type: 'phase', phase: 'evaluation' });
  const testRecs = sp.test.map((i) => records[i]);
  const serve = servingModel(parts);
  const out = testRecs.map(serve);
  const test_metrics = {
    baseline_majority: baselineMajority(Array.from(ytr), ytest, c.classes),
    ml: evaluate(ytest, out.map((o) => o.ml), c.classes, riskIdx),
    dl: evaluate(ytest, out.map((o) => o.dl), c.classes, riskIdx),
    ensemble: evaluate(ytest, out.map((o) => o.ensemble), c.classes, riskIdx),
  };
  for (const k of ['ml', 'dl', 'ensemble']) {
    const m = test_metrics[k];
    log(`Data uji ${k}: AUC-OvR=${m.roc_auc_ovr}, F1-macro=${m.f1_macro}, akurasi=${m.accuracy}`);
  }
  let champion_auc = null, champion_metrics = null;
  if (champion) {
    const cs = servingModel(champion);
    const pc = testRecs.map((r) => cs(r).ensemble);
    champion_auc = Math.round(rocAucOvr(ytest, pc, K) * 1e4) / 1e4;
    champion_metrics = evaluate(ytest, pc, c.classes, riskIdx);
  }
  const split_sizes = { train: sp.train.length, val: sp.val.length, test: sp.test.length };
  parts.ensemble.card_metrics = { test_metrics, n_rows: records.length, split_sizes };
  return {
    parts, reference, split_sizes, balancing, test_metrics, champion_auc, champion_metrics, feature_names: names,
    cv_scores: { logistic_regression: { mean: cv.mean, std: cv.std } }, cv_folds: cv.folds,
    ml_info: { n_iter: lr.n_iter, converged: lr.converged }, dl_history: mlp.history, best_epoch: mlp.best_epoch,
  };
}
