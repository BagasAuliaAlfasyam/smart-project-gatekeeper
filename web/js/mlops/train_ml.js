// Training ML di browser: Logistic Regression multinomial, setara pipeline scikit-learn di backend/app/ml/model.py
//   SimpleImputer(median) -> StandardScaler -> LogisticRegression(lbfgs, L2, class_weight)
// Fungsi objektif sama dengan scikit-learn (dinormalisasi jumlah bobot sampel):
//   f(W, b) = (1/sw) * sum_i s_i * CE_i + 1/(2*C*sw) * ||W||^2   (intercept tidak dipenalti)
// sehingga solusinya sama; diuji terhadap koefisien v001 oleh scripts/check_web_mlops.mjs.
import { scoreBy } from './metrics.js';
import { rng } from './rng.js';

/** Median per kolom, abaikan NaN (rata-rata dua nilai tengah bila genap, seperti numpy). */
export function nanMedian(X, n, d) {
  const out = new Float64Array(d);
  const col = new Float64Array(n);
  for (let j = 0; j < d; j++) {
    let m = 0;
    for (let i = 0; i < n; i++) { const v = X[i * d + j]; if (!Number.isNaN(v)) col[m++] = v; }
    const s = col.subarray(0, m).sort();
    out[j] = m === 0 ? NaN : (m % 2 ? s[(m - 1) / 2] : (s[m / 2 - 1] + s[m / 2]) / 2);
  }
  return out;
}

/** Imputasi median + standardisasi (StandardScaler: std populasi, kolom konstan diskalakan 1). */
function prepare(X, n, d) {
  const med = nanMedian(X, n, d);
  const Z = new Float64Array(n * d);
  for (let i = 0; i < n * d; i++) { const v = X[i]; Z[i] = Number.isNaN(v) ? med[i % d] : v; }
  const mean = new Float64Array(d), scale = new Float64Array(d);
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) mean[j] += Z[i * d + j];
  for (let j = 0; j < d; j++) mean[j] /= n;
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) { const t = Z[i * d + j] - mean[j]; scale[j] += t * t; }
  for (let j = 0; j < d; j++) { const s = Math.sqrt(scale[j] / n); scale[j] = s < 10 * Number.EPSILON * Math.max(1, Math.abs(mean[j])) ? 1 : s; }
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) Z[i * d + j] = (Z[i * d + j] - mean[j]) / scale[j];
  return { Z, med, mean, scale };
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/** L-BFGS dengan line search backtracking (Armijo). Berhenti bila max|grad| <= gtol atau penurunan f relatif <= ftol. */
function lbfgs(fg, x0, { maxIter = 1000, gtol = 1e-6, ftol = 64 * Number.EPSILON, m = 10 } = {}) {
  let x = Float64Array.from(x0);
  let [f, g] = fg(x);
  const S = [], Y = [], R = [];
  let iter = 0, converged = false;
  for (; iter < maxIter; iter++) {
    let gmax = 0; for (const v of g) gmax = Math.max(gmax, Math.abs(v));
    if (gmax <= gtol) { converged = true; break; }
    const q = Float64Array.from(g), al = new Array(S.length);
    for (let i = S.length - 1; i >= 0; i--) { al[i] = R[i] * dot(S[i], q); for (let k = 0; k < q.length; k++) q[k] -= al[i] * Y[i][k]; }
    const gamma = S.length ? dot(S[S.length - 1], Y[Y.length - 1]) / dot(Y[Y.length - 1], Y[Y.length - 1]) : 1 / Math.max(1, Math.sqrt(dot(g, g)));
    for (let k = 0; k < q.length; k++) q[k] *= gamma;
    for (let i = 0; i < S.length; i++) { const be = R[i] * dot(Y[i], q); for (let k = 0; k < q.length; k++) q[k] += S[i][k] * (al[i] - be); }
    let dir = q.map((v) => -v);
    let gd = dot(g, dir);
    if (!(gd < 0)) { S.length = Y.length = R.length = 0; dir = g.map((v) => -v); gd = -dot(g, g); }
    let t = 1, xn, fn, gn, ok = false;
    for (let ls = 0; ls < 50; ls++) {
      xn = x.map((v, k) => v + t * dir[k]);
      [fn, gn] = fg(xn);
      if (fn <= f + 1e-4 * t * gd) { ok = true; break; }
      t *= 0.5;
    }
    if (!ok) break;
    const s = xn.map((v, k) => v - x[k]), yv = gn.map((v, k) => v - g[k]);
    const sy = dot(s, yv);
    if (sy > 1e-12) { S.push(s); Y.push(yv); R.push(1 / sy); if (S.length > m) { S.shift(); Y.shift(); R.shift(); } }
    const fPrev = f;
    x = xn; f = fn; g = gn;
    if ((fPrev - f) / Math.max(Math.abs(fPrev), Math.abs(f), 1) <= ftol) { converged = true; iter++; break; }
  }
  return { x, f, iter, converged };
}

/**
 * Latih Logistic Regression. X: Float64Array n*d (NaN = kosong), y: Int32Array label 0..K-1.
 * params: { C = 1, max_iter = 100, class_weight = null | 'balanced', tol }.
 * Mengembalikan parameter dalam format web/data/model/ml.json.
 */
export function fitLR(X, y, n, d, K, params = {}) {
  const C = params.C ?? 1, maxIter = params.max_iter ?? 100;
  const { Z, med, mean, scale } = prepare(X, n, d);
  const counts = new Array(K).fill(0); for (let i = 0; i < n; i++) counts[y[i]]++;
  const cw = params.class_weight === 'balanced' ? counts.map((c) => (c ? n / (K * c) : 0)) : new Array(K).fill(1);
  const sw = new Float64Array(n); let swSum = 0;
  for (let i = 0; i < n; i++) { sw[i] = cw[y[i]]; swSum += sw[i]; }
  const l2 = 1 / (C * swSum);
  const nW = K * d;
  const z = new Float64Array(K);

  const fg = (w) => {
    const g = new Float64Array(nW + K);
    let loss = 0;
    for (let i = 0; i < n; i++) {
      const row = i * d;
      let mx = -Infinity;
      for (let k = 0; k < K; k++) {
        let s = w[nW + k]; const off = k * d;
        for (let j = 0; j < d; j++) s += w[off + j] * Z[row + j];
        z[k] = s; if (s > mx) mx = s;
      }
      let se = 0; for (let k = 0; k < K; k++) se += Math.exp(z[k] - mx);
      const lse = mx + Math.log(se);
      loss += sw[i] * (lse - z[y[i]]);
      for (let k = 0; k < K; k++) {
        const r = sw[i] * (Math.exp(z[k] - lse) - (k === y[i] ? 1 : 0)) / swSum;
        if (r === 0) continue;
        const off = k * d;
        for (let j = 0; j < d; j++) g[off + j] += r * Z[row + j];
        g[nW + k] += r;
      }
    }
    let reg = 0;
    for (let k = 0; k < nW; k++) { reg += w[k] * w[k]; g[k] += l2 * w[k]; }
    return [loss / swSum + 0.5 * l2 * reg, g];
  };

  const res = lbfgs(fg, new Float64Array(nW + K), { maxIter, gtol: params.tol ?? 1e-6 });
  const coef = Array.from({ length: K }, (_, k) => Array.from(res.x.subarray(k * d, (k + 1) * d)));
  return {
    imputer_median: Array.from(med), scaler_mean: Array.from(mean), scaler_scale: Array.from(scale),
    coef, intercept: Array.from(res.x.subarray(nW)), n_iter: res.iter, converged: res.converged,
  };
}

/** Probabilitas per baris dari parameter ml.json (sama dengan MLModel.proba). */
export function predictLR(p, X, n, d) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const z = p.coef.map((w, k) => {
      let s = p.intercept[k];
      for (let j = 0; j < d; j++) { const v = X[i * d + j]; s += w[j] * ((Number.isNaN(v) ? p.imputer_median[j] : v) - p.scaler_mean[j]) / p.scaler_scale[j]; }
      return s;
    });
    const mx = Math.max(...z), e = z.map((v) => Math.exp(v - mx)), se = e.reduce((a, b) => a + b, 0);
    out.push(e.map((v) => v / se));
  }
  return out;
}

/**
 * Cross-validation bertingkat (stratified) k-fold dengan seed; mengembalikan { mean, std } seperti backend.
 * resampleFold(X, y, n) opsional: menyeimbangkan bagian latih tiap fold (bagian penilaian tetap baris asli).
 */
export function crossValidate(X, y, n, d, K, params, folds, scoring, seed, resampleFold = null) {
  const r = rng(seed);
  const fold = new Int32Array(n);
  for (let k = 0; k < K; k++) {
    const idx = []; for (let i = 0; i < n; i++) if (y[i] === k) idx.push(i);
    r.shuffle(idx).forEach((i, pos) => { fold[i] = pos % folds; });
  }
  const scores = [];
  for (let f = 0; f < folds; f++) {
    const tr = [], te = [];
    for (let i = 0; i < n; i++) (fold[i] === f ? te : tr).push(i);
    const pick = (rows) => { const A = new Float64Array(rows.length * d); rows.forEach((i, r2) => A.set(X.subarray(i * d, (i + 1) * d), r2 * d)); return A; };
    let fit = { X: pick(tr), y: Int32Array.from(tr.map((i) => y[i])), n: tr.length };
    if (resampleFold) fit = resampleFold(fit.X, fit.y, fit.n);
    const m = fitLR(fit.X, fit.y, fit.n, d, K, params);
    const P = predictLR(m, pick(te), te.length, d);
    scores.push(scoreBy(scoring, te.map((i) => y[i]), P, K));
  }
  const mean = scores.reduce((a, b) => a + b, 0) / folds;
  const std = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / folds);
  return { mean: Math.round(mean * 1e4) / 1e4, std: Math.round(std * 1e4) / 1e4, folds: scores.map((s) => Math.round(s * 1e4) / 1e4) };
}
