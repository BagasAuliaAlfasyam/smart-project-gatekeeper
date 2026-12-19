// Penyeimbangan kelas pada data latih untuk retraining di browser (setara backend/app/preprocessing/balancing.py).
// Hanya data latih yang diubah; data validasi dan data uji tidak pernah disentuh, dan pada cross-validation
// penambahan data dilakukan di dalam tiap fold. Generator acaknya berbeda dengan numpy, jadi baris tambahan
// tidak identik dengan pipeline Python, tetapi aturannya sama. Mode bawaan class_weight tidak menambah data.
import { rng } from './rng.js';

export const RESAMPLING = ['random_oversample', 'smote', 'augment_noise'];

/** Pengaturan dari preprocessing.training; kunci yang tidak ada memakai bawaan. */
export function balancingCfg(T) {
  return { method: T.balancing ?? 'class_weight', ratio: T.balancing_ratio ?? 1, k: T.smote_k ?? 5, noise: T.noise_scale ?? 0.05 };
}
export const usesClassWeight = (b) => b.method === 'class_weight';
export const isResampling = (b) => RESAMPLING.includes(b.method);

/** Jumlah baris tiap kelas setelah penyeimbangan: ceil(rasio x kelas terbesar); kelas yang sudah cukup tidak diubah. */
export function targetCounts(y, n, K, ratio) {
  const counts = new Array(K).fill(0);
  for (let i = 0; i < n; i++) counts[y[i]]++;
  const goal = Math.ceil(ratio * Math.max(...counts));
  return counts.map((c) => (c ? Math.max(c, goal) : 0));
}

/**
 * X: Float64Array baris x d (NaN = kosong), y: Int32Array. Mengembalikan { X, y, n }: baris asli di depan,
 * baris tambahan di belakang (tanpa NaN; kosong diisi median data latih). Tanpa metode resampling, data dikembalikan apa adanya.
 */
export function resample(X, y, n, d, K, b, seed) {
  if (!isResampling(b)) return { X, y, n };
  const r = rng((seed ^ 0x5bd1e995) >>> 0);
  const med = new Float64Array(d), mean = new Float64Array(d), std = new Float64Array(d);
  const binary = new Array(d).fill(true), integer = new Array(d).fill(true);
  for (let j = 0; j < d; j++) {
    const col = [];
    for (let i = 0; i < n; i++) { const v = X[i * d + j]; if (!Number.isNaN(v)) col.push(v); }
    col.sort((a, c) => a - c);
    const m = col.length ? (col.length % 2 ? col[(col.length - 1) / 2] : (col[col.length / 2 - 1] + col[col.length / 2]) / 2) : 0;
    med[j] = m;
    let s = 0, s2 = 0;
    for (let i = 0; i < n; i++) {
      const v = Number.isNaN(X[i * d + j]) ? m : X[i * d + j];
      s += v; s2 += v * v;
      if (v !== 0 && v !== 1) binary[j] = false;
      if (Math.abs(v - Math.round(v)) > 1e-9) integer[j] = false;
    }
    mean[j] = s / n; std[j] = Math.sqrt(Math.max(s2 / n - mean[j] * mean[j], 0));
    if (binary[j]) integer[j] = false;
  }
  const filled = (i) => { const row = new Float64Array(d); for (let j = 0; j < d; j++) { const v = X[i * d + j]; row[j] = Number.isNaN(v) ? med[j] : v; } return row; };

  const goal = targetCounts(y, n, K, b.ratio);
  const extraX = [], extraY = [];
  for (let cls = 0; cls < K; cls++) {
    const idx = []; for (let i = 0; i < n; i++) if (y[i] === cls) idx.push(i);
    const need = goal[cls] - idx.length;
    if (need <= 0) continue;
    const pick = () => idx[r.int(idx.length)];
    if (b.method === 'random_oversample' || (b.method === 'smote' && idx.length < 2)) {
      for (let t = 0; t < need; t++) { const i = pick(); extraX.push(X.subarray(i * d, (i + 1) * d)); extraY.push(cls); }
    } else if (b.method === 'augment_noise') {
      for (let t = 0; t < need; t++) {
        const row = filled(pick());
        for (let j = 0; j < d; j++) if (!binary[j] && !integer[j]) row[j] += r.normal() * b.noise * std[j];
        extraX.push(row); extraY.push(cls);
      }
    } else {   // smote: tetangga sekelas pada fitur terstandardisasi
      const rows = idx.map(filled);
      const z = rows.map((row) => row.map((v, j) => v / (std[j] > 0 ? std[j] : 1)));
      const k = Math.min(b.k, idx.length - 1);
      const nn = z.map((a, i) => z.map((c, o) => {
        if (o === i) return [Infinity, o];
        let s = 0; for (let j = 0; j < d; j++) s += (a[j] - c[j]) ** 2;
        return [s, o];
      }).sort((p, q) => p[0] - q[0]).slice(0, k).map((p) => p[1]));
      for (let t = 0; t < need; t++) {
        const bi = r.int(rows.length), oi = nn[bi][r.int(k)], u = r();
        const base = rows[bi], other = rows[oi], row = new Float64Array(d);
        for (let j = 0; j < d; j++) {
          if (binary[j]) row[j] = r() < 0.5 ? other[j] : base[j];
          else { row[j] = base[j] + u * (other[j] - base[j]); if (integer[j]) row[j] = Math.round(row[j]); }
        }
        extraX.push(row); extraY.push(cls);
      }
    }
  }
  if (!extraX.length) return { X, y, n };
  const n2 = n + extraX.length;
  const X2 = new Float64Array(n2 * d); X2.set(X.subarray(0, n * d));
  extraX.forEach((row, t) => X2.set(row, (n + t) * d));
  const y2 = new Int32Array(n2); y2.set(y.subarray(0, n)); extraY.forEach((c, t) => { y2[n + t] = c; });
  return { X: X2, y: y2, n: n2 };
}
