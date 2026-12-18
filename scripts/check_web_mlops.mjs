// Uji kesetaraan MLOps browser (web/js/mlops/) terhadap pipeline Python.
//   1. Baris uji (holdout md5) identik dengan dataset.split
//   2. Logistic Regression yang dilatih di browser pada baris latih v001 = model scikit-learn v001
//   3. Statistik referensi data latih v001 = reference.json, PSI batch drift = monitoring.py
// Referensi dibuat oleh scripts/web_mlops_reference.py (lihat docstring-nya), lalu:
//   node scripts/check_web_mlops.mjs <mlops_ref.json>
import { readFileSync } from 'node:fs';
import { parseCSV } from '../web/js/mlops/csv.js';
import { typedRecords, splitRows, buildReference, numericPsi, categoricalPsi, validate, sha16 } from '../web/js/mlops/data.js';
import { fitLR, predictLR } from '../web/js/mlops/train_ml.js';
import { Preprocessor } from '../web/js/model/preprocessing.js';

const W = new URL('../web/data/', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, W), 'utf8'));
const ref = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const c = json('mlops/contract.json');
const text = readFileSync(new URL('mlops/train.csv', W), 'utf8');
const table = parseCSV(text);
const recs = typedRecords(table, c);
let fail = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'GAGAL'} ${name}${extra ? ' · ' + extra : ''}`); if (!ok) fail++; };

check('data dasar lolos validasi', validate(table, c, { completeTarget: true }).passed);
check('sidik data = export Python', (await sha16(text)) === c.base_data.data_hash);

// 1. holdout
const sp = splitRows(recs, c, { holdout_modulo: 5, val_size: 0.2, random_seed: 42 });
const testIds = new Set(sp.test.map((i) => recs[i][c.id_col]));
check('baris uji = Python', testIds.size === ref.test_ids.length && ref.test_ids.every((id) => testIds.has(id)), `${testIds.size} baris`);

// 2. LR pada baris latih v001
const pre = new Preprocessor(json('model/preprocessing.json'));
const byId = new Map(recs.map((r) => [r[c.id_col], r]));
const d = pre.f.column_order.length, K = c.classes.length;
const mat = (ids) => { const X = new Float64Array(ids.length * d); ids.forEach((id, i) => X.set(pre.buildFeatures(byId.get(id)), i * d)); return X; };
const lab = (ids) => Int32Array.from(ids.map((id) => c.classes.indexOf(byId.get(id)[c.target])));
const t0 = performance.now();
const m = fitLR(mat(ref.train_ids), lab(ref.train_ids), ref.train_ids.length, d, K, { max_iter: 3000, class_weight: 'balanced' });
const ms = performance.now() - t0;
const v1 = json('model/ml.json');
const maxDiff = (a, b) => Math.max(...a.flat().map((v, i) => Math.abs(v - b.flat()[i])));
const relDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]) / Math.max(1, Math.abs(b[i]))));
check('median imputer = v001', maxDiff(m.imputer_median, v1.imputer_median) === 0);
check('scaler = v001', relDiff(m.scaler_mean, v1.scaler_mean) < 1e-12 && relDiff(m.scaler_scale, v1.scaler_scale) < 1e-12);
// scikit-learn berhenti pada gtol 1e-4; solver browser lebih ketat. Uji: objektif tidak lebih buruk, probabilitas hampir sama.
const Xtr = mat(ref.train_ids), ytr = lab(ref.train_ids), ntr = ref.train_ids.length;
const objective = (p) => {
  const cnt = new Array(K).fill(0); for (const t of ytr) cnt[t]++;
  const Pr = predictLR(p, Xtr, ntr, d);
  const loss = Pr.reduce((s, pr, i) => s + (ntr / (K * cnt[ytr[i]])) * -Math.log(pr[ytr[i]]), 0);
  return loss / ntr + 0.5 * p.coef.flat().reduce((s, v) => s + v * v, 0) / ntr;
};
const fB = objective(m), fS = objective(v1);
check('objektif LR browser <= scikit-learn v001', fB <= fS + 1e-12, `${fB.toFixed(8)} vs ${fS.toFixed(8)}, ${m.n_iter} iterasi, ${ms.toFixed(0)} ms`);
const P = predictLR(m, mat(ref.test_ids), ref.test_ids.length, d);
const dp = maxDiff(P, ref.proba_ml_test);
check('probabilitas LR di data uji ~ scikit-learn v001', dp < 1e-2, `selisih maks ${dp.toExponential(2)}`);

// 3. referensi + PSI
const R = buildReference(ref.train_ids.map((id) => byId.get(id)), c);
const R1 = json('mlops/v001/reference.json');
let dr = 0;
for (const [k, v] of Object.entries(R1.numeric)) {
  dr = Math.max(dr, maxDiff(R.numeric[k].edges, v.edges), maxDiff(R.numeric[k].proportions, v.proportions),
    ...['median', 'mean', 'std', 'p05', 'p95'].map((s) => Math.abs(R.numeric[k][s] - v[s])));
}
for (const [k, v] of Object.entries(R1.categorical)) {
  for (const [lvl, p] of Object.entries(v.proportions)) dr = Math.max(dr, Math.abs((R.categorical[k].proportions[lvl] ?? -1) - p));
  if (R.categorical[k].mode !== v.mode) dr = Infinity;
}
check('referensi data latih = reference.json v001', dr < 1e-9, `selisih maks ${dr.toExponential(2)}`);
const batch = ref.drift_batch;
let dpsi = 0;
for (const [k, r] of Object.entries(R1.numeric)) dpsi = Math.max(dpsi, Math.abs(numericPsi(r, batch.map((x) => x[k])) - ref.psi[k]));
for (const [k, r] of Object.entries(R1.categorical)) dpsi = Math.max(dpsi, Math.abs(categoricalPsi(r, batch.map((x) => String(x[k] ?? c.missing_label))) - ref.psi[k]));
check('PSI batch drift = monitoring.py', dpsi < 1e-9, `selisih maks ${dpsi.toExponential(2)}`);

process.exit(fail ? 1 : 0);
