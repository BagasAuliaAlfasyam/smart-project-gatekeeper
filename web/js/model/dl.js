// DL di browser: MLP (PyTorch) dengan presisi float32 seperti saat inferensi di Python.
// Terjemahan dari backend/app/dl/model.py; parameter dari data/model/dl.json.
import { softmax } from './math.js';

export class DLModel {
  constructor(p) {
    this.p = p;
    this.algorithm = p.algorithm;
  }

  /** Probabilitas per kelas dari vektor fitur hasil preprocessing. */
  proba(x) {
    const { fill, mean, std, layers } = this.p;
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
}
