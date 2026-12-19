// Layanan MLOps Level 1 di browser: pengganti endpoint /api/models, /api/pipeline, /api/data, /api/monitoring
// pada backend lokal (backend/app/mlops/{pipeline,registry,triggers,monitoring}.py). Bentuk keluarannya sama,
// sehingga tampilan MLOps memakai struktur data yang sama dengan frontend backend.
//
// Alur Continuous Training: batch data berlabel diunggah -> validasi kontrak data -> diterima -> pipeline
// (ingestion, validasi, training ML + DL di Web Worker, evaluasi, validation gate, registrasi, deployment).
// Model yang lolos gate otomatis menjadi production untuk Penilaian proyek di dashboard teknis browser ini.
// Halaman publik selalu memakai v001.
import { idb } from './store.js';
import { parseCSV, toCSV } from './csv.js';
import { rng } from './rng.js';
import {
  typedRecords, validate, sha16, dataFingerprint, labeledBatch, applyDrift, corruptBatch, driftFeatures, columnsOf,
} from './data.js';
import { loadEngine, PARTS } from '../engine.js';
import { initConfig, getConfig, activeConfig, activeProfile, isDirty } from '../config.js';

const DIR = 'data/mlops';
export const STEPS = ['ingestion', 'validation', 'training', 'evaluation', 'model_validation', 'registration', 'deployment'];
const BASE = 'v001';
const now = () => new Date().toISOString();
const getJson = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`Gagal memuat ${url}`); return r.json(); };
const memo = (fn) => { let p = null; return () => (p ??= fn().catch((e) => { p = null; throw e; })); };

export const contract = memo(() => getJson(`${DIR}/contract.json`));
export const baseData = memo(async () => {
  const c = await contract();
  const r = await fetch(`${DIR}/${c.base_data.file}`);
  if (!r.ok) throw new Error('Gagal memuat data latih dasar');
  const text = await r.text();
  return { text, records: typedRecords(parseCSV(text), c), hash: await sha16(text) };
});
const baseParts = memo(async () => Object.fromEntries(await Promise.all(PARTS.map(async (k) => [k, await getJson(`data/model/${k}.json`)]))));
const baseCard = memo(() => getJson(`${DIR}/${BASE}/model_card.json`));
const baseEngine = memo(async () => loadEngine(await baseParts()));
/** Profil konfigurasi yang dipakai (parameter training, ambang gate dan drift). Memuat bawaan bila belum dimuat. */
async function currentConfig() { await initConfig(await baseEngine()); return getConfig(); }
const baseRef = memo(() => getJson(`${DIR}/${BASE}/reference.json`));

// ---------------------------------------------------------------------------
// Pemberitahuan perubahan (pipeline berjalan, registry berubah)
// ---------------------------------------------------------------------------
const subs = new Set();
export const onChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const notify = (what) => subs.forEach((fn) => { try { fn(what); } catch (e) { console.error(e); } });

// ---------------------------------------------------------------------------
// Registry (setara backend/app/mlops/registry.py)
// ---------------------------------------------------------------------------
async function readIndex() {
  let idx = await idb.get('kv', 'registry');
  if (!idx) { idx = await getJson(`${DIR}/registry.json`); await idb.put('kv', idx, 'registry'); }
  return idx;
}
const writeIndex = (idx) => idb.put('kv', idx, 'registry');

export async function models() { const i = await readIndex(); return { production: i.production, versions: i.versions, history: i.history || [] }; }
export async function productionVersion() { return (await readIndex()).production; }
export async function modelCard(v) {
  if (v === BASE) return { ...(await baseCard()), version: BASE };
  const rec = await idb.get('versions', v);
  if (!rec) throw new Error(`Versi model ${v} tidak ditemukan`);
  return rec.card;
}
export async function versionParts(v) {
  if (v === BASE) return baseParts();
  const rec = await idb.get('versions', v);
  if (!rec) throw new Error(`Versi model ${v} tidak ditemukan`);
  return rec.parts;
}
async function versionReference(v) { return v === BASE ? baseRef() : (await idb.get('versions', v)).reference; }

async function nextVersion() {
  const n = (await idb.get('kv', 'next_version')) ?? 2;
  return `v${String(n).padStart(3, '0')}`;
}

export async function promote(version, reason = 'manual') {
  const idx = await readIndex();
  const target = idx.versions.find((v) => v.version === version);
  if (!target) throw new Error(`Versi ${version} tidak ditemukan`);
  if (target.status === 'rejected') throw new Error(`Versi ${version} gagal validation gate; tidak bisa dipromosikan`);
  const previous = idx.production;
  if (previous === version) return { previous, production: version };
  for (const v of idx.versions) if (v.version === previous) v.status = 'archived';
  target.status = 'production';
  target.promoted_at = now();
  idx.production = version;
  (idx.history ||= []).push({ ts: now(), from: previous, to: version, reason });
  await writeIndex(idx);
  await logEvent('promote', { from: previous, to: version, reason });
  notify('registry');
  return { previous, production: version };
}

export async function rollback() {
  const idx = await readIndex();
  for (const h of [...(idx.history || [])].reverse()) {
    if (h.to === idx.production && h.from) return promote(h.from, 'rollback');
  }
  throw new Error('Tidak ada versi sebelumnya untuk rollback');
}

/** Hapus versi hasil browser yang tidak sedang production (registry Python tidak punya hapus; di browser untuk hemat ruang). */
export async function removeVersion(version) {
  if (version === BASE) throw new Error('v001 adalah model awal dan tidak bisa dihapus');
  const idx = await readIndex();
  if (idx.production === version) throw new Error('Versi production tidak bisa dihapus; promosikan versi lain dulu');
  idx.versions = idx.versions.filter((v) => v.version !== version);
  await writeIndex(idx);
  await idb.del('versions', version);
  await logEvent('model_deleted', { version });
  notify('registry');
}

// ---------------------------------------------------------------------------
// Metadata: kejadian
// ---------------------------------------------------------------------------
export async function logEvent(type, detail) { await idb.put('events', { ts: now(), type, detail }); notify('events'); }
export async function events(limit = 30) { return (await idb.all('events')).sort((a, b) => b.id - a.id).slice(0, limit); }

// ---------------------------------------------------------------------------
// Data baru (setara triggers.ingest_new_batch)
// ---------------------------------------------------------------------------
export async function batches() {
  return (await idb.all('batches')).map(({ records, ...b }) => b).sort((a, b) => a.id - b.id);
}
async function knownIds() {
  const c = await contract();
  const ids = new Set((await baseData()).records.map((r) => r[c.id_col]));
  for (const b of await idb.all('batches')) for (const r of b.records) ids.add(r[c.id_col]);
  return ids;
}

/** Baca + validasi berkas CSV batch baru, lalu bandingkan distribusinya dengan data latih model production (PSI). */
export async function checkBatch(text, name) {
  const c = await contract();
  if (!/\.csv$/i.test(name)) throw new Error('Berkas harus berformat .csv');
  if (text.length > c.max_upload_bytes) throw new Error(`Ukuran berkas melebihi ${c.max_upload_bytes / 1e6} MB`);
  let table;
  try { table = parseCSV(text); } catch (e) { throw new Error(`Berkas CSV tidak dapat dibaca: ${e.message}`); }
  const report = validate(table, c, { requireTarget: true, existingIds: await knownIds() });
  const records = report.passed ? typedRecords(table, c) : null;
  let drift = null;
  if (records) {
    const prod = await productionVersion();
    drift = { version: prod, ...driftFeatures(await versionReference(prod), records, c, (await currentConfig()).mlops.backend) };
  }
  if (!report.passed) await logEvent('data_rejected', { file: name, errors: report.errors });
  return { name, report, records, drift, columns: table.columns, preview: table.rows.slice(0, 5) };
}

/** Simpan batch yang lolos validasi, lalu picu retraining (pemicu: data baru). */
export async function acceptBatch(checked) {
  if (!checked?.report?.passed) throw new Error('Batch belum lolos validasi');
  const c = await contract();
  const ids = await knownIds();
  if (checked.records.some((r) => ids.has(r[c.id_col]))) throw new Error('Sebagian Project_ID sudah diterima sebelumnya; validasi ulang batch ini');
  const id = await idb.put('batches', { name: checked.name, rows: checked.records.length, accepted_at: now(), records: checked.records });
  await logEvent('data_accepted', { file: checked.name, stored_as: `batch_${id}`, rows: checked.records.length });
  notify('batches');
  const run = runPipeline({ trigger: 'new_data', force: false });
  return { accepted: true, stored_as: `batch_${id}`, rows: checked.records.length, pipeline: run };
}

export async function removeBatch(id) {
  const b = await idb.get('batches', id);
  await idb.del('batches', id);
  await logEvent('data_removed', { file: b?.name, rows: b?.rows });
  notify('batches');
}

/** Batch contoh berlabel (CSV): normal = data dasar + derau kecil (setara sample-batch), rusak = sengaja melanggar kontrak. */
export async function sampleBatch(n = 200, kind = 'normal') {
  const c = await contract();
  const base = (await baseData()).records;
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(2, 14);
  let recs = labeledBatch(base, n, rng(Date.now() & 0xffffffff), c, `NEW_${stamp}`);
  if (kind === 'rusak') recs = corruptBatch(recs, c);
  return { name: `batch_${kind}_${stamp}.csv`, text: toCSV(recs, columnsOf(c)) };
}

/** Template kosong: header kontrak data + 3 baris contoh. */
export async function templateCSV() {
  const c = await contract();
  const base = (await baseData()).records.slice(0, 3).map((r, i) => ({ ...r, [c.id_col]: `CONTOH_${i + 1}` }));
  return toCSV(base, columnsOf(c));
}

// ---------------------------------------------------------------------------
// Pipeline (setara backend/app/mlops/pipeline.py)
// ---------------------------------------------------------------------------
const state = { running: false, run_id: null, step: null, trigger: null, phase: null, epochs: [], logs: [], started: null, profile: null };
export const pipelineStatus = () => ({ ...state, epochs: [...state.epochs], logs: [...state.logs], steps: STEPS });
export async function runs(limit = 20) { return (await idb.all('runs')).sort((a, b) => b.id - a.id).slice(0, limit); }
export const getRun = (id) => idb.get('runs', id);

let recovered = null;
/** Run yang masih "running" saat halaman dimuat berarti terputus (halaman dimuat ulang atau ditutup). */
function recover() {
  return (recovered ??= (async () => {
    for (const r of await idb.all('runs')) {
      if (r.status === 'running') await idb.put('runs', { ...r, status: 'error', finished_at: now(), error: 'Terhenti karena halaman dimuat ulang atau ditutup saat pipeline berjalan' });
    }
  })());
}

function validationGate(tm, champion, champAuc, M) {
  const ens = tm.ensemble, base = tm.baseline_majority;
  const checks = {
    [`roc_auc_ovr >= ${M.gate_min_roc_auc}`]: ens.roc_auc_ovr >= M.gate_min_roc_auc,
    [`f1_macro >= ${M.gate_min_f1}`]: ens.f1_macro >= M.gate_min_f1,
    'lebih baik dari baseline': ens.roc_auc_ovr > base.roc_auc_ovr && ens.f1_macro > base.f1_macro,
  };
  if (champAuc != null) checks[`roc_auc_ovr >= champion - ${M.gate_max_regression}`] = ens.roc_auc_ovr >= champAuc - M.gate_max_regression;
  return { passed: Object.values(checks).every(Boolean), checks, champion_version: champion,
    champion_roc_auc_ovr: champAuc, challenger_roc_auc_ovr: ens.roc_auc_ovr };
}

function trainInWorker(input, onEvent) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'done') { w.terminate(); resolve(m.result); }
      else if (m.type === 'error') { w.terminate(); reject(new Error(m.message)); }
      else onEvent(m);
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'Worker training gagal dimuat')); };
    w.postMessage(input);
  });
}

/** Jalankan pipeline. force=false melewati training bila data sama dengan data model production. */
export async function runPipeline({ trigger = 'manual', force = true } = {}) {
  if (state.running) return { status: 'busy', run_id: state.run_id };
  Object.assign(state, { running: true, run_id: null, step: null, trigger, phase: null, epochs: [], logs: [], started: now(), profile: null });
  notify('pipeline');
  let cfg;
  try {
    await recover();
    cfg = await currentConfig();
  } catch (err) {
    Object.assign(state, { running: false });
    notify('pipeline');
    return { status: 'error', error: err.message };
  }
  const prof = activeProfile();
  state.profile = { id: prof.id, name: prof.name, unsaved: isDirty() };
  const run = { trigger, status: 'running', started_at: state.started, logs: state.logs, profile: state.profile };
  run.id = await idb.put('runs', run);
  state.run_id = run.id;
  const log = (msg) => { state.logs.push(`[${new Date().toLocaleTimeString('id-ID')}] ${msg}`); notify('pipeline'); };
  const enter = (step) => { state.step = step; log(`== ${step.toUpperCase()} ==`); };
  const save = (fields) => idb.put('runs', Object.assign(run, fields, { logs: [...state.logs] }));
  const finish = async (status, fields = {}) => { await save({ status, finished_at: now(), ...fields }); return { status, run_id: run.id, ...fields }; };
  notify('pipeline');

  try {
    // 1. Ingestion
    enter('ingestion');
    const c = await contract();
    const base = await baseData();
    const bs = await idb.all('batches');
    const records = [...base.records, ...bs.flatMap((b) => b.records)];
    const sources = [c.base_data.source, ...bs.map((b) => `${b.name} (${b.rows} baris)`)];
    const hash = await dataFingerprint(base.hash, bs, c);
    log(`${records.length} baris dari ${sources.length} sumber, hash=${hash}`);
    log(`Profil konfigurasi: ${state.profile.name}${state.profile.unsaved ? ' (ada perubahan belum disimpan)' : ''}`);
    await save({ data_hash: hash, data_sources: sources, n_rows: records.length });
    const champion = await productionVersion();
    const champCard = champion ? await modelCard(champion) : null;
    if (champCard && !force && (champCard.web_data_hash || champCard.data_hash) === hash) {
      log(`Data identik dengan model production ${champion}; retraining dilewati`);
      return await finish('skipped', { reason: 'tidak ada data baru' });
    }

    // 2. Validation (seluruh data gabungan, wajib memuat semua kelas)
    enter('validation');
    const cols = columnsOf(c);
    const table = { columns: cols, rows: records.map((r) => cols.map((k) => (r[k] == null ? '' : String(r[k])))) };
    const report = validate(table, c, { requireTarget: true, completeTarget: true });
    report.warnings.forEach((w) => log(`PERINGATAN: ${w}`));
    await save({ validation: report });
    if (!report.passed) {
      report.errors.forEach((e) => log(`ERROR: ${e}`));
      return await finish('failed_validation', { errors: report.errors });
    }
    log(`Lolos validasi: ${records.length} baris, distribusi kelas ${Object.entries(report.stats.label_distribution).map(([k, v]) => `${k} ${v}`).join(', ')}`);

    // 3-4. Training + evaluasi di Web Worker
    enter('training');
    const version = await nextVersion();
    const champParts = champion ? await versionParts(champion) : null;
    const res = await trainInWorker({ records, contract: c, template: await baseParts(), champion: champParts, cfg, version }, (ev) => {
      if (ev.type === 'log') log(ev.msg);
      else if (ev.type === 'phase') { state.phase = ev.phase; if (ev.phase === 'evaluation') enter('evaluation'); else notify('pipeline'); }
      else if (ev.type === 'epoch') { state.epochs.push(ev); notify('epoch'); }
    });
    if (res.champion_auc != null) log(`Champion ${champion} di data uji yang sama: roc_auc_ovr=${res.champion_auc}`);

    // 5. Model validation gate
    enter('model_validation');
    const gate = validationGate(res.test_metrics, champion, res.champion_auc, cfg.mlops.backend);
    log(`Gate ${gate.passed ? 'LOLOS' : 'GAGAL'}: ${Object.entries(gate.checks).map(([k, v]) => `${k} ${v ? 'ya' : 'tidak'}`).join('; ')}`);

    // 6. Registration
    enter('registration');
    const created = now();
    const card = {
      run_id: run.id, trigger, data_hash: hash, web_data_hash: hash, data_sources: sources, n_rows: records.length,
      split_sizes: res.split_sizes, balancing: res.balancing, ml_algorithm: 'logistic_regression', ml_cv_scores: res.cv_scores, cv_folds: res.cv_folds,
      dl_architecture: { type: 'MLP (browser)', ...cfg.dl.training, best_epoch: res.best_epoch }, dl_history: res.dl_history,
      classes: c.classes, decision_map: cfg.ensemble.inference.decision_map, test_metrics: res.test_metrics,
      feature_names: res.feature_names, gate, seed: cfg.preprocessing.training.random_seed, config: cfg,
      config_profile: state.profile, origin: 'browser', version, created_at: created,
      notes: 'Dilatih di browser (Web Worker). Kandidat ML di browser: Logistic Regression saja; data uji = md5(Project_ID) % n == 0, sama dengan pipeline Python.',
    };
    await idb.put('versions', { version, parts: res.parts, reference: res.reference, card });
    await idb.put('kv', Number(version.slice(1)) + 1, 'next_version');
    const idx = await readIndex();
    idx.versions.push({ version, status: gate.passed ? 'staging' : 'rejected', created_at: created, run_id: run.id, origin: 'browser',
      ml_algorithm: 'logistic_regression', test_roc_auc_ovr: res.test_metrics.ensemble.roc_auc_ovr, test_f1_macro: res.test_metrics.ensemble.f1_macro });
    await writeIndex(idx);
    log(`Model terdaftar sebagai ${version}`);
    notify('registry');

    // 7. Deployment
    enter('deployment');
    if (gate.passed) { await promote(version, `auto (${trigger})`); log(`${version} dipromosikan ke production`); }
    else log(`${version} tidak dipromosikan; production tetap ${champion}`);
    return await finish(gate.passed ? 'succeeded' : 'rejected_by_gate', { metrics: res.test_metrics, champion_metrics: res.champion_metrics, gate, model_version: version });
  } catch (err) {
    log(`ERROR: ${err.message}`);
    return await finish('error', { error: err.message });
  } finally {
    Object.assign(state, { running: false, step: null, phase: null });
    notify('pipeline');
  }
}

// ---------------------------------------------------------------------------
// Serving: model production untuk Penilaian proyek di dashboard teknis
// ---------------------------------------------------------------------------
const engines = new Map();
export async function productionEngine() {
  const v = await productionVersion();
  if (!engines.has(v)) engines.set(v, versionParts(v).then((p) => loadEngine(p)).catch((e) => { engines.delete(v); throw e; }));
  const e = await engines.get(v);
  await initConfig(e);
  return e.configure(activeConfig());
}

// ---------------------------------------------------------------------------
// Monitoring (setara monitoring.py + monitoring_service.py)
// ---------------------------------------------------------------------------
export async function logPrediction(features, p, source = 'penilaian') {
  await idb.put('preds', { ts: now(), model_version: p.model_version, source, features, label: p.label, decision: p.decision, risk: p.risk_score.ensemble });
  notify('preds');
}

export async function stats() {
  const preds = await idb.all('preds');
  const by = (key) => preds.reduce((o, p) => { o[p[key]] = (o[p[key]] || 0) + 1; return o; }, {});
  const vers = {};
  for (const p of preds) { (vers[p.model_version] ||= { model_version: p.model_version, n: 0, sum: 0 }); vers[p.model_version].n++; vers[p.model_version].sum += p.risk; }
  return { total: preds.length, by_label: by('label'), by_decision: by('decision'),
    by_model_version: Object.values(vers).sort((a, b) => a.model_version.localeCompare(b.model_version))
      .map(({ sum, ...v }) => ({ ...v, avg_risk_score: Math.round((sum / v.n) * 1e4) / 1e4 })) };
}

// Satu peringatan per jendela prediksi yang sama. Kuncinya disimpan di IndexedDB agar memuat ulang halaman
// atau membuka tab lain tidak mencatat peringatan ganda; rantai promise mencegah dua panggilan bersamaan lolos.
let alertChain = Promise.resolve(false);
const claimAlert = (key) => (alertChain = alertChain.catch(() => false).then(async () => {
  if ((await idb.get('kv', 'last_drift_alert')) === key) return false;
  await idb.put('kv', key, 'last_drift_alert');
  return true;
}));
export async function drift() {
  const c = await contract();
  const M = (await currentConfig()).mlops.backend;
  const v = await productionVersion();
  const preds = (await idb.all('preds')).filter((p) => p.model_version === v).sort((a, b) => b.id - a.id).slice(0, M.drift_window);
  if (preds.length < M.drift_min_samples) return { status: 'insufficient_data', n_samples: preds.length, min_samples: M.drift_min_samples, window: M.drift_window, features: [], model_version: v };
  const rep = driftFeatures(await versionReference(v), preds.map((p) => p.features), c, M);
  const rates = { GO: 0, GO_BERSYARAT: 0, NO_GO: 0 };
  for (const p of preds) rates[p.decision] = (rates[p.decision] || 0) + 1 / preds.length;
  rep.prediction_drift = { current_mean_risk_score: Math.round((preds.reduce((s, p) => s + p.risk, 0) / preds.length) * 1000) / 1000,
    current_decision_rates: Object.fromEntries(Object.entries(rates).map(([k, x]) => [k, Math.round(x * 1000) / 1000])) };
  rep.model_version = v;
  rep.window = M.drift_window;
  const key = `${v}:${preds[0].id}`;
  if (rep.status === 'drift_detected' && await claimAlert(key)) {
    await logEvent('drift_alert', { model_version: v, alert_ratio: rep.alert_ratio });
    if (M.auto_retrain_on_drift && !state.running) rep.retrain = runPipeline({ trigger: 'drift', force: false }).then((r) => r.status);
  }
  return rep;
}

/** Prediksi sintetis untuk demo monitoring (dicatat dengan sumber "simulasi"). */
export async function simulate(n, scenario = 'normal') {
  const c = await contract();
  const base = (await baseData()).records;
  const r = rng(Date.now() & 0xffffffff);
  let traffic = Array.from({ length: n }, () => ({ ...base[r.int(base.length)] }));
  if (scenario === 'drift') traffic = applyDrift(traffic, r, c);
  const e = await productionEngine();
  const out = [];
  for (const rec of traffic) {
    const features = Object.fromEntries(c.raw_features.map((k) => [k, rec[k]]));
    const p = e.decide(features);
    out.push(p);
    await idb.put('preds', { ts: now(), model_version: p.model_version, source: 'simulasi', features, label: p.label, decision: p.decision, risk: p.risk_score.ensemble });
  }
  notify('preds');
  const rates = { GO: 0, GO_BERSYARAT: 0, NO_GO: 0 };
  out.forEach((p) => { rates[p.decision] += 1 / out.length; });
  return { logged: out.length, scenario, decision_rates: rates, mean_risk_score: out.reduce((s, p) => s + p.risk_score.ensemble, 0) / out.length };
}

/** Kembalikan MLOps browser ini ke keadaan awal: hanya v001, tanpa batch, run, kejadian, dan log prediksi. */
export async function resetAll() {
  if (state.running) throw new Error('Tunggu pipeline selesai sebelum reset');
  for (const s of ['kv', 'versions', 'batches', 'runs', 'events', 'preds']) await idb.clear(s);
  engines.clear();
  notify('registry'); notify('pipeline'); notify('batches'); notify('preds'); notify('events');
}
