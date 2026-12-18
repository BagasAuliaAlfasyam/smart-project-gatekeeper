// Konfigurasi inferensi per proses yang bisa diubah dari dashboard teknis.
// Nilai bawaan dibaca dari data/model/*.json, yaitu nilai config backend saat model v001 diekspor,
// sehingga tanpa perubahan hasilnya identik dengan backend Python.
// Perubahan hanya berlaku di browser untuk sesi ini; halaman publik selalu memakai nilai bawaan.
const KEY = 'gk-config';
const subs = new Set();
let base = null;
let cur = null;

const clone = (o) => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Konfigurasi bawaan dari isi file parameter per proses. */
export function defaultsFrom(parts) {
  return {
    pre: { fill_optional: true },
    ml: { enabled: true },
    dl: { enabled: true },
    ens: {
      w_ml: parts.ensemble.weights.ml,
      decision_map: { ...parts.ensemble.decision_map },
      risk_classes: [...parts.ensemble.risk_classes],
      top_k: parts.ensemble.explain.top_k,
    },
  };
}

export function initConfig(defaults) {
  if (base) return;
  base = clone(defaults);
  cur = clone(defaults);
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (saved && same(Object.keys(saved).sort(), Object.keys(base).sort())) {
      for (const k of Object.keys(base)) cur[k] = { ...base[k], ...saved[k] };
    }
  } catch { /* abaikan isi sesi yang rusak */ }
}

const save = () => {
  if (same(cur, base)) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, JSON.stringify(cur));
  subs.forEach((fn) => fn(getConfig()));
};

export const defaultConfig = () => clone(base);
export const getConfig = () => clone(cur);
export const isDefault = (proc) => (proc ? same(cur[proc], base[proc]) : same(cur, base));

/** fn menerima salinan konfigurasi untuk diubah. */
export function updateConfig(fn) { const d = getConfig(); fn(d); cur = d; save(); }
export function resetConfig(proc) { if (proc) cur[proc] = clone(base[proc]); else cur = clone(base); save(); }
export function onConfig(fn) { subs.add(fn); return () => subs.delete(fn); }

/** Halaman publik selalu memakai bawaan; dashboard teknis memakai konfigurasi sesi. */
export function activeConfig() {
  return document.body.classList.contains('public') ? defaultConfig() : getConfig();
}

/** Daftar perubahan dalam kalimat pendek, untuk ringkasan di UI. */
export function describeChanges(cfg = cur, labels = {}) {
  const out = [];
  const L = (c) => labels[c] || c;
  const f2 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (cfg.pre.fill_optional !== base.pre.fill_optional) out.push('isian opsional kosong tidak diisi nilai tipikal');
  if (!cfg.ml.enabled) out.push('ML dimatikan');
  if (!cfg.dl.enabled) out.push('DL dimatikan');
  if (cfg.ml.enabled && cfg.dl.enabled && cfg.ens.w_ml !== base.ens.w_ml) out.push(`bobot ML ${f2(cfg.ens.w_ml)} · DL ${f2(1 - cfg.ens.w_ml)}`);
  for (const [c, v] of Object.entries(cfg.ens.decision_map)) if (v !== base.ens.decision_map[c]) out.push(`${L(c)} → ${labels[v] || v}`);
  if (!same([...cfg.ens.risk_classes].sort(), [...base.ens.risk_classes].sort())) out.push(`skor risiko = ${cfg.ens.risk_classes.map((c) => `P(${c})`).join(' + ')}`);
  if (cfg.ens.top_k !== base.ens.top_k) out.push(`${cfg.ens.top_k} faktor penentu`);
  return out;
}
