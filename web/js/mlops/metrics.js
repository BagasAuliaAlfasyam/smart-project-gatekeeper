// Metrik evaluasi, sama dengan backend/app/evaluation/metrics.py (pembulatan 4 desimal).
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** AUC biner dengan peringkat rata-rata untuk nilai seri (setara roc_auc_score). */
export function aucBinary(pos, score) {
  const n = score.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => score[a] - score[b]);
  const rank = new Float64Array(n);
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && score[idx[j + 1]] === score[idx[i]]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) rank[idx[k]] = r;
    i = j + 1;
  }
  let nPos = 0, sumPos = 0;
  for (let i = 0; i < n; i++) if (pos[i]) { nPos++; sumPos += rank[i]; }
  const nNeg = n - nPos;
  if (!nPos || !nNeg) return NaN;
  return (sumPos - nPos * (nPos + 1) / 2) / (nPos * nNeg);
}

/** ROC AUC one-vs-rest, rata-rata makro. P: array baris probabilitas. */
export function rocAucOvr(y, P, K) {
  let s = 0;
  for (let k = 0; k < K; k++) s += aucBinary(y.map((v) => v === k), P.map((p) => p[k]));
  return s / K;
}

const argmax = (p) => { let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k; return b; };

function confusion(y, pred, K) {
  const m = Array.from({ length: K }, () => new Array(K).fill(0));
  y.forEach((t, i) => { m[t][pred[i]]++; });
  return m;
}
function f1Macro(cm) {
  const K = cm.length;
  let s = 0;
  for (let k = 0; k < K; k++) {
    const tp = cm[k][k], fp = cm.reduce((a, r, i) => a + (i === k ? 0 : r[k]), 0), fn = cm[k].reduce((a, v, j) => a + (j === k ? 0 : v), 0);
    const p = tp + fp ? tp / (tp + fp) : 0, r = tp + fn ? tp / (tp + fn) : 0;
    s += p + r ? 2 * p * r / (p + r) : 0;
  }
  return s / K;
}

/** Metrik satu model; prediksi kelas = argmax. riskIdx: indeks kelas risiko (High, Critical). */
export function evaluate(y, P, classes, riskIdx) {
  const K = classes.length;
  const pred = P.map(argmax);
  const cm = confusion(y, pred, K);
  const n = y.length;
  const perClass = {};
  let balanced = 0, present = 0;
  classes.forEach((c, k) => {
    const tp = cm[k][k];
    const support = cm[k].reduce((a, b) => a + b, 0);
    const predicted = cm.reduce((a, r) => a + r[k], 0);
    const precision = predicted ? tp / predicted : 0, recall = support ? tp / support : 0;
    const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    perClass[c] = { precision: r4(precision), recall: r4(recall), f1: r4(f1), support };
    if (support) { balanced += recall; present++; }
  });
  const risk = P.map((p) => riskIdx.reduce((s, i) => s + p[i], 0));
  return {
    roc_auc_ovr: r4(rocAucOvr(y, P, K)),
    f1_macro: r4(f1Macro(cm)),
    accuracy: r4(pred.filter((p, i) => p === y[i]).length / n),
    balanced_accuracy: r4(balanced / present),
    risk_auc: r4(aucBinary(y.map((t) => riskIdx.includes(t)), risk)),
    per_class: perClass,
    confusion_matrix: { labels: [...classes], matrix: cm },
  };
}

/** Pembanding: selalu menebak kelas mayoritas data latih. */
export function baselineMajority(yTrain, yTest, classes) {
  const K = classes.length;
  const counts = new Array(K).fill(0); yTrain.forEach((t) => counts[t]++);
  const maj = counts.indexOf(Math.max(...counts));
  const pred = yTest.map(() => maj);
  return {
    majority_class: classes[maj],
    accuracy: r4(pred.filter((p, i) => p === yTest[i]).length / yTest.length),
    f1_macro: r4(f1Macro(confusion(yTest, pred, K))),
    roc_auc_ovr: 0.5,
  };
}

/** Skor untuk seleksi CV (ml.training.cv_scoring). */
export function scoreBy(name, y, P, K) {
  if (name === 'roc_auc_ovr') return rocAucOvr(y, P, K);
  const pred = P.map(argmax);
  const cm = confusion(y, pred, K);
  if (name === 'f1_macro') return f1Macro(cm);
  if (name === 'accuracy') return pred.filter((p, i) => p === y[i]).length / y.length;
  if (name === 'balanced_accuracy') {
    let s = 0, c = 0; cm.forEach((r, k) => { const sup = r.reduce((a, b) => a + b, 0); if (sup) { s += r[k] / sup; c++; } });
    return s / c;
  }
  throw new Error(`Metrik CV ${name} tidak dikenal`);
}
