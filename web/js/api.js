// Adaptor "API" untuk situs statis: antarmuka sama dengan frontend/js/api.js, tetapi tanpa server.
// Preprocessing, ML, DL, dan ensemble dihitung di browser oleh engine.js (modul per proses di js/model/). GenAI (ekstraksi dokumen dan memo)
// memakai rekaman keluaran LLM lokal untuk 3 dokumen contoh (data/demo/<id>.json).
import { loadEngine } from './engine.js';
import { initConfig, activeConfig, inferenceIsDefault } from './config.js';
import { productionEngine, productionVersion, logPrediction } from './mlops/service.js';

export class ApiError extends Error {
  constructor(message, status) { super(message); this.name = 'ApiError'; this.status = status; }
}

let enginePromise = null;
const isPublic = () => document.body.classList.contains('public');
// Setiap panggilan memakai konfigurasi aktif: bawaan di halaman publik, profil yang dipakai di dashboard teknis.
// Halaman publik selalu memakai v001; dashboard teknis memakai versi production di registry MLOps browser ini.
const engine = async () => {
  if (!isPublic()) { try { return await productionEngine(); } catch (err) { console.warn('Registry MLOps tidak tersedia, memakai v001', err); } }
  const e = await (enginePromise ??= loadEngine('data/model'));
  await initConfig(e);
  return e.configure(activeConfig());
};
const getJson = async (url) => { const r = await fetch(url); if (!r.ok) throw new ApiError(`Gagal memuat ${url}`, r.status); return r.json(); };

let recordings = null;   // [{ id, rec, files: [{ name, text }] }]
async function loadRecordings() {
  if (recordings) return recordings;
  const manifest = await loadDemoManifest();
  recordings = await Promise.all(manifest.map(async (m) => ({
    id: m.id,
    rec: await getJson(`data/demo/${m.id}.json`),
    files: await Promise.all(m.files.map(async (f) => ({ name: f, text: await loadDemoFile(m.id, f) }))),
  })));
  return recordings;
}
const sameFeatures = (a, b) => Object.keys(b).every((k) => (a[k] ?? null) === (b[k] ?? null));

function unavailable(short, message) {
  const e = new ApiError(message, 503); e.unavailable = true; e.short = short; return e;
}

export const api = {
  health: async () => ({ status: 'ok', model_version: (await engine()).version, llm_enabled: false }),
  schema: () => getJson('data/schema.json'),

  /** GenAI · ekstraksi: hanya tersedia sebagai rekaman untuk dokumen contoh. */
  async genaiExtract(text) {
    const recs = await loadRecordings();
    const hit = recs.find((r) => r.files.every((f) => text.includes(f.text.trim().slice(0, 400))));
    if (!hit) throw new ApiError('Ekstraksi dokumen baru butuh LLM di server lokal. Di situs statis, pilih salah satu dari 3 dokumen contoh.', 503);
    return { features: hit.rec.features, extraction: hit.rec.extraction, model: `${hit.rec.llm_model} (rekaman ${hit.rec.recorded_at})` };
  },
  async featuresComplete(features) {
    const e = await engine(); const r = e.completeFeatures(features);
    return { features: r.features, extraction: { assumed_fields: r.assumed_fields, not_stated_fields: r.not_stated_fields, project_name: null } };
  },
  mlPredict: async (features) => (await engine()).predictML(features),
  dlPredict: async (features) => (await engine()).predictDL(features),
  ensembleDecide: async (features) => (await engine()).decide(features),

  /** GenAI · memo: rekaman untuk dokumen contoh; input form tidak punya memo di situs statis. */
  async genaiMemo(features) {
    const recs = await loadRecordings();
    const hit = recs.find((r) => sameFeatures(features, r.rec.features));
    if (!hit) {
      throw unavailable('Butuh LLM yang berjalan di server lokal',
        'Memo rekomendasi lengkap tersedia untuk dokumen contoh di tab Dari dokumen. Untuk isian form, keputusan, skor risiko, dan penyebab utama di atas sudah dapat dipakai sebagai bahan pembahasan.');
    }
    const pub = isPublic();
    const custom = !pub && !inferenceIsDefault();
    const version = pub ? 'v001' : await productionVersion().catch(() => 'v001');
    return { ...hit.rec.recommendation, model: `${hit.rec.llm_model} (rekaman ${hit.rec.recorded_at})`, config_changed: custom, model_changed: version !== 'v001' ? version : null };
  },

  /** Catat penilaian untuk monitoring drift (hanya dashboard teknis; halaman publik tidak dicatat). */
  async logAssessment(features, prediction) {
    if (isPublic()) return;
    try { await logPrediction(features, prediction, 'penilaian'); } catch (err) { console.warn('Log prediksi gagal', err); }
  },
};

/** Manifest dokumen contoh. Mengembalikan [] bila belum ada. */
export async function loadDemoManifest() {
  try {
    const r = await fetch('demo/index.json');
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j) ? j : [];
  } catch { return []; }
}
export async function loadDemoFile(id, file) {
  const r = await fetch(`demo/${encodeURIComponent(id)}/${encodeURIComponent(file)}`);
  if (!r.ok) throw new ApiError(`Berkas contoh ${file} tidak dapat dimuat.`, r.status);
  return r.text();
}
