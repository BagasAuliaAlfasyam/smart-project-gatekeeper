// Training DL di browser: MLP untuk data tabular, terjemahan dari backend/app/dl/model.py (PyTorch).
//   [Linear -> BatchNorm1d -> ReLU -> Dropout] x hidden_layers -> Linear (logit per kelas)
// CrossEntropy berbobot kelas (seimbang), AdamW, mini-batch acak, early stopping pada macro AUC OvR data validasi.
// Inisialisasi, momentum BatchNorm, dan rumus AdamW mengikuti bawaan PyTorch. Hasil diekspor ke format
// web/data/model/dl.json sehingga langsung dipakai DLModel (js/model/dl.js) untuk inferensi.
import { nanMedian } from './train_ml.js';
import { rocAucOvr } from './metrics.js';
import { rng } from './rng.js';

const EPS_BN = 1e-5, MOMENTUM = 0.1, B1 = 0.9, B2 = 0.999, EPS_ADAM = 1e-8;

function standardizer(X, n, d) {
  const fill = nanMedian(X, n, d);
  const mean = new Float64Array(d), std = new Float64Array(d);
  const at = (i, j) => { const v = X[i * d + j]; return Number.isNaN(v) ? fill[j] : v; };
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) mean[j] += at(i, j);
  for (let j = 0; j < d; j++) mean[j] /= n;
  for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) std[j] += (at(i, j) - mean[j]) ** 2;
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j] / n) + 1e-6;
  const apply = (A, m) => {
    const Z = new Float64Array(m * d);
    for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) { const v = A[i * d + j]; Z[i * d + j] = ((Number.isNaN(v) ? fill[j] : v) - mean[j]) / std[j]; }
    return Z;
  };
  return { fill, mean, std, apply };
}

// nn.Linear: kaiming_uniform(a=sqrt(5)) -> U(-1/sqrt(fan_in), 1/sqrt(fan_in)) untuk bobot dan bias.
function linear(inp, out, r) {
  const bound = 1 / Math.sqrt(inp);
  const u = (len) => Float64Array.from({ length: len }, () => (r() * 2 - 1) * bound);
  return { inp, out, W: u(out * inp), b: u(out) };
}

class Net {
  constructor(d, hidden, K, dropout, r) {
    this.hidden = []; let inp = d;
    for (const h of hidden) {
      this.hidden.push({ ...linear(inp, h, r), gamma: new Float64Array(h).fill(1), beta: new Float64Array(h), rm: new Float64Array(h), rv: new Float64Array(h).fill(1) });
      inp = h;
    }
    this.final = linear(inp, K, r);
    this.K = K; this.dropout = dropout; this.r = r;
  }

  params() { return [...this.hidden.flatMap((L) => [L.W, L.b, L.gamma, L.beta]), this.final.W, this.final.b]; }
  snapshot() { return { hidden: this.hidden.map((L) => ({ W: L.W.slice(), b: L.b.slice(), gamma: L.gamma.slice(), beta: L.beta.slice(), rm: L.rm.slice(), rv: L.rv.slice() })), final: { W: this.final.W.slice(), b: this.final.b.slice() } }; }
  restore(s) { s.hidden.forEach((h, i) => Object.assign(this.hidden[i], h)); Object.assign(this.final, s.final); }

  static affine(A, B, L) {   // A: B x inp -> B x out
    const { inp, out, W, b } = L, Z = new Float64Array(B * out);
    for (let i = 0; i < B; i++) {
      const ai = i * inp;
      for (let o = 0; o < out; o++) { let s = b[o]; const wo = o * inp; for (let k = 0; k < inp; k++) s += A[ai + k] * W[wo + k]; Z[i * out + o] = s; }
    }
    return Z;
  }

  /** Probabilitas mode evaluasi (BatchNorm memakai statistik berjalan, tanpa dropout). */
  predict(Xn, n) {
    let A = Xn;
    for (const L of this.hidden) {
      const Z = Net.affine(A, n, L), h = L.out;
      for (let i = 0; i < n; i++) for (let o = 0; o < h; o++) {
        const v = (Z[i * h + o] - L.rm[o]) / Math.sqrt(L.rv[o] + EPS_BN) * L.gamma[o] + L.beta[o];
        Z[i * h + o] = v > 0 ? v : 0;
      }
      A = Z;
    }
    const Zf = Net.affine(A, n, this.final), K = this.K, out = [];
    for (let i = 0; i < n; i++) {
      let mx = -Infinity; for (let k = 0; k < K; k++) mx = Math.max(mx, Zf[i * K + k]);
      const e = []; let s = 0; for (let k = 0; k < K; k++) { const v = Math.exp(Zf[i * K + k] - mx); e.push(v); s += v; }
      out.push(e.map((v) => v / s));
    }
    return out;
  }

  /** Satu langkah mode latih pada batch; mengembalikan loss dan gradien (urutan sama dengan params()). */
  step(Xb, yb, B, cw) {
    const caches = []; let A = Xb;
    const keep = 1 - this.dropout;
    for (const L of this.hidden) {
      const h = L.out, Z = Net.affine(A, B, L);
      const mu = new Float64Array(h), va = new Float64Array(h);
      for (let i = 0; i < B; i++) for (let o = 0; o < h; o++) mu[o] += Z[i * h + o];
      for (let o = 0; o < h; o++) mu[o] /= B;
      for (let i = 0; i < B; i++) for (let o = 0; o < h; o++) va[o] += (Z[i * h + o] - mu[o]) ** 2;
      for (let o = 0; o < h; o++) va[o] /= B;
      const inv = va.map((v) => 1 / Math.sqrt(v + EPS_BN));
      for (let o = 0; o < h; o++) { L.rm[o] = (1 - MOMENTUM) * L.rm[o] + MOMENTUM * mu[o]; L.rv[o] = (1 - MOMENTUM) * L.rv[o] + MOMENTUM * va[o] * B / (B - 1); }
      const xhat = new Float64Array(B * h), out = new Float64Array(B * h), mask = new Float64Array(B * h);
      for (let i = 0; i < B; i++) for (let o = 0; o < h; o++) {
        const t = i * h + o, xh = (Z[t] - mu[o]) * inv[o], u = L.gamma[o] * xh + L.beta[o];
        xhat[t] = xh;
        const m = u > 0 ? (this.dropout > 0 ? (this.r() < keep ? 1 / keep : 0) : 1) : 0;
        mask[t] = m; out[t] = u * m;   // m = 0 bila ReLU mati atau di-dropout
      }
      caches.push({ A, xhat, inv, mask });
      A = out;
    }
    const F = this.final, K = this.K, logits = Net.affine(A, B, F);
    let wsum = 0; for (let i = 0; i < B; i++) wsum += cw[yb[i]];
    let loss = 0;
    const dz = new Float64Array(B * K);
    for (let i = 0; i < B; i++) {
      let mx = -Infinity; for (let k = 0; k < K; k++) mx = Math.max(mx, logits[i * K + k]);
      let s = 0; for (let k = 0; k < K; k++) s += Math.exp(logits[i * K + k] - mx);
      const lse = mx + Math.log(s), w = cw[yb[i]] / wsum;
      loss += w * (lse - logits[i * K + yb[i]]);
      for (let k = 0; k < K; k++) dz[i * K + k] = w * (Math.exp(logits[i * K + k] - lse) - (k === yb[i] ? 1 : 0));
    }
    const grads = [];
    let [dW, db, dA] = Net.back(dz, A, B, F, this.hidden.length > 0);
    const tail = [dW, db];
    for (let l = this.hidden.length - 1; l >= 0; l--) {
      const L = this.hidden[l], h = L.out, { A: Ain, xhat, inv, mask } = caches[l];
      const dgamma = new Float64Array(h), dbeta = new Float64Array(h), du = new Float64Array(B * h);
      for (let t = 0; t < B * h; t++) { const o = t % h; du[t] = dA[t] * mask[t]; dgamma[o] += du[t] * xhat[t]; dbeta[o] += du[t]; }
      const dZ = new Float64Array(B * h), s1 = new Float64Array(h), s2 = new Float64Array(h);
      for (let t = 0; t < B * h; t++) { const o = t % h, g = du[t] * L.gamma[o]; s1[o] += g; s2[o] += g * xhat[t]; }
      for (let t = 0; t < B * h; t++) { const o = t % h; dZ[t] = (inv[o] / B) * (B * du[t] * L.gamma[o] - s1[o] - xhat[t] * s2[o]); }
      const [gW, gb, gA] = Net.back(dZ, Ain, B, L, l > 0);
      grads.unshift(gW, gb, dgamma, dbeta);
      dA = gA;
    }
    return { loss, grads: [...grads, ...tail] };
  }

  static back(dz, A, B, L, needInput) {
    const { inp, out, W } = L, dW = new Float64Array(out * inp), db = new Float64Array(out), dA = needInput ? new Float64Array(B * inp) : null;
    for (let i = 0; i < B; i++) {
      const ai = i * inp;
      for (let o = 0; o < out; o++) {
        const g = dz[i * out + o]; if (g === 0) continue;
        db[o] += g; const wo = o * inp;
        for (let k = 0; k < inp; k++) { dW[wo + k] += g * A[ai + k]; if (dA) dA[ai + k] += g * W[wo + k]; }
      }
    }
    return [dW, db, dA];
  }
}

/**
 * Latih MLP. X*: Float64Array baris x d (NaN = kosong), y*: Int32Array label.
 * p: { hidden_layers, dropout, lr, weight_decay, batch_size, max_epochs, patience } (dl.training pada profil).
 * onEpoch({ epoch, train_loss, val_auc, best }) dipanggil tiap epoch.
 */
export function fitMLP(Xtr, ytr, ntr, Xval, yval, nval, d, K, p, seed, onEpoch = () => {}, classWeight = true) {
  const r = rng(seed);
  const S = standardizer(Xtr, ntr, d);
  const Xt = S.apply(Xtr, ntr), Xv = S.apply(Xval, nval);
  const net = new Net(d, p.hidden_layers, K, p.dropout, r);
  const counts = new Array(K).fill(0); for (let i = 0; i < ntr; i++) counts[ytr[i]]++;
  const cw = classWeight ? counts.map((c) => ntr / (K * Math.max(c, 1))) : new Array(K).fill(1);   // loss berbobot hanya mode class_weight
  const params = net.params(), m1 = params.map((q) => new Float64Array(q.length)), m2 = params.map((q) => new Float64Array(q.length));
  const yv = Array.from(yval);
  const history = [];
  let best = -1, bestState = null, bestEpoch = 0, wait = 0, t = 0;
  const order = Array.from({ length: ntr }, (_, i) => i);

  for (let epoch = 1; epoch <= p.max_epochs; epoch++) {
    r.shuffle(order);
    let total = 0;
    for (let s = 0; s < ntr; s += p.batch_size) {
      const idx = order.slice(s, s + p.batch_size), B = idx.length;
      if (B < 2) continue;   // BatchNorm butuh lebih dari 1 sampel
      const Xb = new Float64Array(B * d), yb = new Int32Array(B);
      idx.forEach((i, k) => { Xb.set(Xt.subarray(i * d, (i + 1) * d), k * d); yb[k] = ytr[i]; });
      const { loss, grads } = net.step(Xb, yb, B, cw);
      total += loss * B;
      t++;
      const bc1 = 1 - B1 ** t, bc2 = 1 - B2 ** t;
      params.forEach((q, pi) => {   // AdamW (PyTorch): weight decay terpisah, lalu langkah Adam
        const g = grads[pi], a = m1[pi], v = m2[pi];
        for (let k = 0; k < q.length; k++) {
          q[k] *= 1 - p.lr * p.weight_decay;
          a[k] = B1 * a[k] + (1 - B1) * g[k];
          v[k] = B2 * v[k] + (1 - B2) * g[k] * g[k];
          q[k] -= (p.lr / bc1) * a[k] / (Math.sqrt(v[k] / bc2) + EPS_ADAM);
        }
      });
    }
    const valAuc = rocAucOvr(yv, net.predict(Xv, nval), K);
    const rec = { epoch, train_loss: total / ntr, val_auc: valAuc };
    history.push(rec);
    if (valAuc > best + 1e-4) { best = valAuc; bestState = net.snapshot(); bestEpoch = epoch; wait = 0; } else wait++;
    onEpoch({ ...rec, best_epoch: bestEpoch, best_val_auc: best });
    if (wait >= p.patience) break;
  }
  net.restore(bestState);

  const f32 = (a) => Array.from(a, Math.fround);
  const rows = (W, out, inp) => Array.from({ length: out }, (_, o) => f32(W.subarray(o * inp, (o + 1) * inp)));
  const layers = [];
  for (const L of net.hidden) {
    layers.push({ type: 'linear', W: rows(L.W, L.out, L.inp), b: f32(L.b) },
      { type: 'batchnorm', eps: EPS_BN, mean: f32(L.rm), var: f32(L.rv), gamma: f32(L.gamma), beta: f32(L.beta) },
      { type: 'relu' });
  }
  layers.push({ type: 'linear', W: rows(net.final.W, net.final.out, net.final.inp), b: f32(net.final.b) });
  return { fill: Array.from(S.fill), mean: Array.from(S.mean), std: Array.from(S.std), layers, history, best_epoch: bestEpoch };
}
