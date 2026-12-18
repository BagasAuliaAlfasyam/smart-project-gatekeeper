// Data untuk MLOps di browser: tipe kolom, validasi kontrak data, split, sidik data, batch contoh,
// statistik referensi, dan PSI. Terjemahan dari backend/app/preprocessing/{dataset,validation}.py,
// backend/app/mlops/monitoring.py, dan backend/app/services/synthetic_data.py.
// Kontrak data (rentang, kategori, kelas) dari data/mlops/contract.json.
import { toCSV } from './csv.js';
import { isHoldout, unitHash } from './md5.js';

// Nilai yang dibaca pandas.read_csv sebagai kosong (na_values bawaan).
const NA = new Set(['', '#N/A', '#N/A N/A', '#NA', '-1.#IND', '-1.#QNAN', '-NaN', '-nan', '1.#IND', '1.#QNAN', '<NA>',
  'N/A', 'NA', 'NULL', 'NaN', 'None', 'n/a', 'nan', 'null']);
const isNA = (s) => s == null || NA.has(s);
const r4 = (x) => Math.round(x * 1e4) / 1e4;

export const columnsOf = (c) => [c.id_col, ...c.raw_features, c.target];

/** Tabel string hasil parseCSV -> array objek bertipe (angka atau null, kategori string atau null). */
export function typedRecords(table, c) {
  const at = Object.fromEntries(table.columns.map((k, i) => [k, i]));
  return table.rows.map((row) => {
    const rec = {};
    for (const col of columnsOf(c)) {
      const s = at[col] === undefined ? null : row[at[col]];
      if (isNA(s)) rec[col] = null;
      else if (col in c.numeric) { const v = Number(s); rec[col] = Number.isFinite(v) ? v : null; }
      else rec[col] = s;
    }
    return rec;
  });
}

/**
 * Validasi data berlabel (setara validate_dataframe).
 * existingIds    : Set Project_ID yang sudah ada di data latih (batch baru tidak boleh menimpanya).
 * completeTarget : wajib memuat seluruh kelas (diperiksa pada data gabungan, bukan per batch).
 */
export function validate(table, c, { requireTarget = true, existingIds = null, completeTarget = false } = {}) {
  const rep = { passed: true, n_rows: table.rows.length, errors: [], warnings: [], stats: {} };
  const error = (m) => { rep.passed = false; rep.errors.push(m); };
  const required = [c.id_col, ...c.raw_features, ...(requireTarget ? [c.target] : [])];
  const at = Object.fromEntries(table.columns.map((k, i) => [k, i]));
  const missing = required.filter((k) => at[k] === undefined);
  if (missing.length) { error(`Kolom wajib tidak ada: ${missing.join(', ')}`); return rep; }
  if (!table.rows.length) { error('Dataset kosong'); return rep; }
  const col = (k) => table.rows.map((r) => r[at[k]]);

  const ids = col(c.id_col);
  const nullIds = ids.filter(isNA).length;
  if (nullIds) error(`Kolom ${c.id_col} memiliki ${nullIds} nilai kosong`);
  const seen = new Set(); let dup = 0;
  for (const id of ids) { if (isNA(id)) continue; if (seen.has(id)) dup++; else seen.add(id); }
  if (dup) error(`${c.id_col} harus unik: ${dup} nilai duplikat`);
  if (existingIds) {
    const clash = [...seen].filter((id) => existingIds.has(id)).sort();
    if (clash.length) error(`${clash.length} ${c.id_col} sudah ada di data latih, mis. ${clash.slice(0, 3).join(', ')}`);
  }

  // Kosong hanya boleh pada ordinal yang nullable.
  for (const k of required) {
    if (k === c.id_col || c.nullable_ordinals.includes(k)) continue;
    const n = col(k).filter(isNA).length;
    if (n) error(`Kolom ${k} memiliki ${n} nilai kosong`);
  }
  for (const [k, [lo, hi]] of Object.entries(c.numeric)) {
    const raw = col(k).filter((s) => !isNA(s));
    const vals = raw.map(Number);
    const badType = vals.filter((v) => !Number.isFinite(v)).length;
    if (badType) error(`Kolom ${k}: ${badType} nilai bukan angka`);
    const out = vals.filter((v) => Number.isFinite(v) && (v < lo || v > hi)).length;
    if (out) error(`Kolom ${k}: ${out} nilai di luar rentang [${lo}, ${hi}]`);
  }
  for (const [k, levels] of Object.entries({ ...c.ordinal, ...c.nominal })) {
    const bad = [...new Set(col(k).filter((s) => !isNA(s) && !levels.includes(s)))].sort();
    if (bad.length) error(`Kolom ${k}: kategori tidak dikenal ${bad.join(', ')}`);
  }
  const fi = c.raw_features.map((k) => at[k]);
  const keys = new Set(); let dupRows = 0;
  for (const r of table.rows) { const key = fi.map((i) => r[i]).join('\u0001'); if (keys.has(key)) dupRows++; else keys.add(key); }
  if (dupRows) rep.warnings.push(`${dupRows} baris fitur duplikat`);

  if (requireTarget) {
    const labels = col(c.target).filter((s) => !isNA(s));
    const badLbl = [...new Set(labels.filter((s) => !c.classes.includes(s)))].sort();
    if (badLbl.length) error(`Label target tidak dikenal: ${badLbl.join(', ')}`);
    const dist = {};
    for (const s of labels) dist[s] = (dist[s] || 0) + 1;
    for (const k of Object.keys(dist)) dist[k] = Math.round((dist[k] / labels.length) * 1000) / 1000;
    rep.stats.label_distribution = dist;
    const absent = c.classes.filter((k) => !(k in dist));
    if (completeTarget && absent.length) error(`Target harus memuat seluruh kelas ${c.classes.join(', ')}; tidak ada: ${absent.join(', ')}`);
    else if (labels.length && Math.min(...Object.values(dist)) < 0.05) rep.warnings.push('Kelas sangat tidak seimbang: ' + Object.entries(dist).map(([k, v]) => `${k} ${v}`).join(', '));
  }
  rep.stats.n_rows = table.rows.length;
  return rep;
}

/** SHA-256 (16 hex pertama), sama dengan web_hash di scripts/export_web_mlops.py untuk data dasar. */
export async function sha16(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** Sidik data latih gabungan: data dasar saja -> hash teks train.csv; dengan batch -> hash berantai. */
export async function dataFingerprint(baseHash, batches, c) {
  if (!batches.length) return baseHash;
  const parts = [baseHash];
  for (const b of batches) parts.push(await sha16(toCSV(b.records, columnsOf(c))));
  return sha16(parts.join('\n'));
}

/**
 * Pembagian data: baris uji = md5(Project_ID) mod n == 0 (identik dengan Python, stabil antarversi);
 * sisanya validasi bila hash(seed:Project_ID) < val_size, lainnya latih.
 */
export function splitRows(records, c, { holdout_modulo: mod, val_size: vs, random_seed: seed }) {
  const out = { train: [], val: [], test: [] };
  records.forEach((r, i) => {
    const id = r[c.id_col];
    if (isHoldout(id, mod)) out.test.push(i);
    else if (unitHash(seed, id) < vs) out.val.push(i);
    else out.train.push(i);
  });
  return out;
}

const clip = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
function enforce(rec, c) {
  for (const [k, range] of Object.entries(c.numeric)) if (rec[k] != null) rec[k] = clip(rec[k], range);
  return rec;
}

/** Batch berlabel dari data dasar + derau multiplikatif kecil (5%), ID baru unik (setara labeled_batch). */
export function labeledBatch(base, n, r, c, prefix) {
  const picks = n > base.length ? Array.from({ length: n }, () => r.int(base.length)) : r.shuffle(base.map((_, i) => i)).slice(0, n);
  return picks.map((i, j) => {
    const rec = { ...base[i] };
    for (const k of Object.keys(c.numeric)) {
      const v = rec[k] * (1 + r.normal() * 0.05);
      rec[k] = c.integer_cols.includes(k) ? Math.round(v) : Math.round(v * 100) / 100;
    }
    rec[c.id_col] = `${prefix}_${String(j + 1).padStart(3, '0')}`;
    return enforce(rec, c);
  });
}

/** Geser distribusi fitur gate kunci agar terdeteksi sebagai drift (setara apply_drift). */
export function applyDrift(records, r, c) {
  return records.map((src) => {
    const rec = { ...src };
    for (const [k, { level, share }] of Object.entries(c.drift.categorical)) if (r() < share) rec[k] = level;
    for (const [k, delta] of Object.entries(c.drift.numeric)) rec[k] = Math.round((rec[k] + delta) * 1e6) / 1e6;
    return enforce(rec, c);
  });
}

/** Contoh batch yang sengaja melanggar kontrak data, untuk memperlihatkan validasi menolak batch. */
export function corruptBatch(records, c) {
  const out = records.map((r) => ({ ...r }));
  if (out.length < 6) return out;
  out[1][c.target] = 'Sangat Tinggi';
  out[2].Team_Size = 900;
  out[3].Methodology_Used = 'Spiral';
  out[4].Project_Budget_USD = null;
  out[5][c.id_col] = out[0][c.id_col];
  return out;
}

// ---------- referensi data latih + PSI (monitoring.py) ----------
function quantile(sorted, q) {
  const pos = q * (sorted.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const searchRight = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m + 1; else hi = m; } return lo; };
const valueCounts = (vals) => { const m = new Map(); for (const v of vals) m.set(v, (m.get(v) || 0) + 1); return m; };
const modeOf = (vals) => { let best = null, bn = -1; for (const [k, n] of valueCounts(vals)) if (n > bn) { best = k; bn = n; } return best; };

/** Statistik data latih: bin kuantil untuk PSI + median/modus untuk nilai tipikal (build_reference). */
export function buildReference(records, c) {
  const ref = { numeric: {}, categorical: {} };
  for (const k of Object.keys(c.numeric)) {
    const vals = records.map((r) => r[k]).filter((v) => v != null);
    const s = Float64Array.from(vals).sort();
    const edges = [...new Set(Array.from({ length: 11 }, (_, i) => quantile(s, i / 10)))].sort((a, b) => a - b);
    const counts = new Array(edges.length - 1).fill(0);
    for (const v of s) counts[v === edges[edges.length - 1] ? counts.length - 1 : searchRight(edges, v) - 1]++;
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    ref.numeric[k] = {
      edges, proportions: counts.map((n) => n / s.length),
      median: quantile(s, 0.5), mean, std: Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length),
      p05: quantile(s, 0.05), p95: quantile(s, 0.95),
    };
  }
  for (const k of [...Object.keys(c.ordinal), ...Object.keys(c.nominal)]) {
    const vals = records.map((r) => r[k] ?? c.missing_label);
    const props = {};
    for (const [v, n] of valueCounts(vals)) props[v] = n / vals.length;
    ref.categorical[k] = { proportions: props, mode: modeOf(records.map((r) => r[k]).filter((v) => v != null)) };
  }
  ref.n_rows = records.length;
  return ref;
}

export function psi(r, cur) {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const a = Math.max(r[i], 1e-4), b = Math.max(cur[i], 1e-4); s += (b - a) * Math.log(b / a); }
  return s;
}
export function numericPsi(ref, values) {
  const inner = ref.edges.slice(1, -1), k = ref.proportions.length;
  const counts = new Array(k).fill(0);
  for (const v of values) { const i = searchRight(inner, v); if (i < k) counts[i]++; }
  const tot = Math.max(counts.reduce((a, b) => a + b, 0), 1);
  return psi(ref.proportions, counts.map((n) => n / tot));
}
export function categoricalPsi(ref, values) {
  const vc = valueCounts(values);
  const cats = [...new Set([...Object.keys(ref.proportions), ...vc.keys()])].sort();
  return psi(cats.map((k) => ref.proportions[k] ?? 0), cats.map((k) => (vc.get(k) || 0) / values.length));
}

/** Drift fitur: PSI tiap fitur data `records` terhadap referensi (bagian fitur dari drift_report). */
export function driftFeatures(reference, records, c, t) {
  const level = (v) => (v >= t.psi_alert ? 'alert' : v >= t.psi_warn ? 'warning' : 'ok');
  const features = [];
  for (const [k, r] of Object.entries(reference.numeric)) {
    const vals = records.map((x) => x[k]).filter((v) => v != null && Number.isFinite(Number(v))).map(Number);
    const v = numericPsi(r, vals);
    features.push({ feature: k, type: 'numeric', psi: r4(v), level: level(v), ref_mean: Math.round(r.mean * 100) / 100,
      cur_mean: Math.round((vals.reduce((a, b) => a + b, 0) / Math.max(vals.length, 1)) * 100) / 100 });
  }
  for (const [k, r] of Object.entries(reference.categorical)) {
    const vals = records.map((x) => String(x[k] ?? c.missing_label));
    const v = categoricalPsi(r, vals);
    features.push({ feature: k, type: 'categorical', psi: r4(v), level: level(v),
      ref_mode: Object.entries(r.proportions).sort((a, b) => b[1] - a[1])[0][0], cur_mode: modeOf(vals) });
  }
  features.sort((a, b) => b.psi - a.psi);
  const nAlert = features.filter((f) => f.level === 'alert').length;
  const ratio = nAlert / features.length;
  const status = ratio >= t.drift_alert_feature_ratio ? 'drift_detected' : features.some((f) => f.level !== 'ok') ? 'warning' : 'ok';
  return { status, n_samples: records.length, n_alert_features: nAlert, alert_ratio: Math.round(ratio * 1000) / 1000,
    thresholds: { psi_warn: t.psi_warn, psi_alert: t.psi_alert, alert_feature_ratio: t.drift_alert_feature_ratio }, features };
}
