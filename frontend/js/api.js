// Semua pemanggilan HTTP ke backend: satu fungsi per endpoint.
const BASE = `${(window.GATEKEEPER_API_ORIGIN || '').replace(/\/$/, '')}/api`;

export class ApiError extends Error {
  constructor(message, status) { super(message); this.name = 'ApiError'; this.status = status; }
}

function formatDetail(detail, fallback) {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => {
      const path = Array.isArray(d.loc) ? d.loc.filter((p) => p !== 'body' && p !== 'features').join('.') : '';
      return path ? `${path}: ${d.msg}` : d.msg;
    }).join('\n');
  }
  return fallback;
}

async function request(path, { method = 'GET', json, form } = {}) {
  const init = { method, headers: {} };
  if (json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(json); }
  else if (form) init.body = form;
  let res;
  try { res = await fetch(BASE + path, init); }
  catch { throw new ApiError('Tidak dapat terhubung ke server. Pastikan backend berjalan.', 0); }
  if (!res.ok) {
    let detail;
    try { detail = (await res.json()).detail; } catch { /* bukan JSON */ }
    throw new ApiError(formatDetail(detail, `Permintaan gagal (HTTP ${res.status}).`), res.status);
  }
  return res.json();
}

export const api = {
  health: () => request('/health'),
  schema: () => request('/meta/schema'),
  assess: (body) => request('/assess', { method: 'POST', json: body }),
  // tahapan terpisah (dipanggil berurutan oleh halaman Gate)
  genaiExtract: (report_text) => request('/genai/extract', { method: 'POST', json: { report_text } }),
  featuresComplete: (features) => request('/features/complete', { method: 'POST', json: { features } }),
  mlPredict: (features) => request('/ml/predict', { method: 'POST', json: { features } }),
  dlPredict: (features) => request('/dl/predict', { method: 'POST', json: { features } }),
  ensembleDecide: (features) => request('/ensemble/decide', { method: 'POST', json: { features } }),
  genaiMemo: (features, assumed_fields, use_llm) =>
    request('/genai/memo', { method: 'POST', json: { features, assumed_fields, use_llm } }),
  models: () => request('/models'),
  modelCard: (v) => request(`/models/${encodeURIComponent(v)}`),
  promote: (v) => request(`/models/${encodeURIComponent(v)}/promote`, { method: 'POST' }),
  rollback: () => request('/models/rollback', { method: 'POST' }),
  pipelineRun: (force = true) => request('/pipeline/run', { method: 'POST', json: { force } }),
  pipelineStatus: () => request('/pipeline/status'),
  pipelineRuns: (limit = 20) => request(`/pipeline/runs?limit=${limit}`),
  upload: (file) => { const f = new FormData(); f.append('file', file); return request('/data/upload', { method: 'POST', form: f }); },
  sampleBatchUrl: (n = 80) => `${BASE}/data/sample-batch?n=${n}`,
  stats: () => request('/monitoring/stats'),
  drift: () => request('/monitoring/drift'),
  simulate: (n, scenario) => request('/monitoring/simulate', { method: 'POST', json: { n, scenario } }),
  events: (limit = 30) => request(`/monitoring/events?limit=${limit}`),
};

/** Manifest dokumen contoh. Mengembalikan [] bila belum ada. */
export async function loadDemoManifest() {
  try {
    const r = await fetch('/demo/index.json', { cache: 'no-store' });
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j) ? j : [];
  } catch { return []; }
}
export async function loadDemoFile(id, file) {
  const r = await fetch(`/demo/${encodeURIComponent(id)}/${encodeURIComponent(file)}`);
  if (!r.ok) throw new ApiError(`Berkas contoh ${file} tidak dapat dimuat.`, r.status);
  return r.text();
}
