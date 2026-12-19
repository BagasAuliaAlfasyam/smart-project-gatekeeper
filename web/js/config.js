// Profil konfigurasi per proses: preprocessing, ml, dl, ensemble, genai, mlops.
// Bawaan dibaca dari blok `config` di data/model/<proses>.json, yaitu nilai config.py backend saat diekspor,
// dan aturan validasinya dari blok `config_spec`. Keduanya berasal dari backend/app/core/profile.py,
// sehingga file hasil Ekspor JSON bisa langsung dipakai backend lokal (env CONFIG_PROFILE).
//
// Bagian tiap proses:
//   inference  berlaku langsung di browser
//   training   dipakai saat retraining (halaman Retraining di browser, atau backend lokal)
//   backend    GenAI: hanya backend lokal. MLOps: validation gate + drift, di browser (js/mlops/) maupun backend lokal
//
// Profil tersimpan di localStorage browser ini. Profil yang dipakai dan perubahan yang belum disimpan
// hanya berlaku untuk sesi ini. Halaman publik selalu memakai bawaan.
export const PROCESSES = ['preprocessing', 'ml', 'dl', 'ensemble', 'genai', 'mlops'];
export const SCHEMA_ID = 'smart-project-gatekeeper/config@1';
export const DEFAULT_ID = 'bawaan';
export const DEFAULT_NAME = 'Bawaan v001';
const K_PROFILES = 'gk-profiles';   // localStorage: daftar profil
const K_ACTIVE = 'gk-profile';      // sessionStorage: profil yang dipakai
const K_DRAFT = 'gk-config';        // sessionStorage: nilai yang belum disimpan
const NAME_MAX = 40;

const subs = new Set();
let base = null;       // bawaan, semua proses
let spec = null;       // aturan validasi, semua proses
let cur = null;        // nilai yang sedang dipakai (bisa belum disimpan)
let activeId = DEFAULT_ID;
let profiles = [];     // [{ id, name, updated_at, config }]
let initP = null;

const clone = (o) => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const pick = (parts, key) => Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v[key]]));

/** Bawaan dan aturan proses yang dihitung di browser (preprocessing, ml, dl, ensemble), dari file JSON-nya. */
export const defaultsFrom = (parts) => pick(parts, 'config');
export const specFrom = (parts) => pick(parts, 'config_spec');

// ---------------------------------------------------------------------------
// Validasi (aturan sama dengan backend/app/core/profile.py)
// ---------------------------------------------------------------------------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function check(path, v, s) {
  const rng = `${s.min} sampai ${s.max}`;
  switch (s.type) {
    case 'bool': return typeof v === 'boolean' ? [] : [`${path}: harus true atau false`];
    case 'int': return Number.isInteger(v) && v >= s.min && v <= s.max ? [] : [`${path}: harus bilangan bulat ${rng}`];
    case 'num': return isNum(v) && v >= s.min && v <= s.max ? [] : [`${path}: harus angka ${rng}`];
    case 'enum': return s.options.includes(v) ? [] : [`${path}: harus salah satu dari ${s.options.join(', ')}`];
    case 'int_list': {
      const ok = Array.isArray(v) && v.length >= s.min_len && v.length <= s.max_len && v.every((x) => Number.isInteger(x) && x >= s.min && x <= s.max);
      return ok ? [] : [`${path}: harus daftar ${s.min_len} sampai ${s.max_len} bilangan bulat ${rng}`];
    }
    case 'decision_map': {
      if (!isObj(v) || !same(Object.keys(v).sort(), [...s.keys].sort())) return [`${path}: harus berisi tepat kelas ${s.keys.join(', ')}`];
      return s.keys.filter((k) => !s.options.includes(v[k])).map((k) => `${path}.${k}: harus salah satu dari ${s.options.join(', ')}`);
    }
    case 'subset': {
      const ok = Array.isArray(v) && v.length >= s.min_len && new Set(v).size === v.length && v.every((x) => s.options.includes(x));
      return ok ? [] : [`${path}: harus daftar minimal ${s.min_len} kelas dari ${s.options.join(', ')}, tanpa duplikat`];
    }
    case 'candidates': {
      if (!isObj(v) || !same(Object.keys(v).sort(), [...s.keys].sort())) return [`${path}: harus berisi tepat kandidat ${s.keys.join(', ')}`];
      const errs = [];
      for (const [name, params] of Object.entries(v)) {
        if (!isObj(params)) { errs.push(`${path}.${name}: harus objek hyperparameter`); continue; }
        for (const [k, x] of Object.entries(params)) {
          if (s.reserved.includes(k)) errs.push(`${path}.${name}.${k}: diatur otomatis dari preprocessing.training.random_seed`);
          else if (!(x === null || typeof x === 'boolean' || typeof x === 'string' || isNum(x))) errs.push(`${path}.${name}.${k}: harus angka, teks, true/false, atau null`);
        }
      }
      return errs;
    }
    default: return [`${path}: tipe aturan tidak dikenal (${s.type})`];
  }
}

/** Daftar kesalahan (kosong = valid). Semua proses dan kunci wajib ada; kunci lain ditolak. */
export function validate(cfg, rules = spec) {
  if (!isObj(cfg)) return ['profil harus objek JSON'];
  const errs = Object.keys(cfg).filter((p) => !(p in rules)).map((p) => `${p}: proses tidak dikenal`);
  for (const [proc, sections] of Object.entries(rules)) {
    const part = cfg[proc];
    if (!isObj(part)) { errs.push(`${proc}: bagian proses ini tidak ada`); continue; }
    errs.push(...Object.keys(part).filter((s) => !(s in sections)).map((s) => `${proc}.${s}: bagian tidak dikenal`));
    for (const [sec, keys] of Object.entries(sections)) {
      const body = part[sec];
      if (!isObj(body)) { errs.push(`${proc}.${sec}: bagian ini tidak ada`); continue; }
      errs.push(...Object.keys(body).filter((k) => !(k in keys)).map((k) => `${proc}.${sec}.${k}: kunci tidak dikenal`));
      for (const [k, s] of Object.entries(keys)) {
        if (!(k in body)) { if (!s.optional) errs.push(`${proc}.${sec}.${k}: kunci wajib tidak ada`); }
        else errs.push(...check(`${proc}.${sec}.${k}`, body[k], s));
      }
    }
  }
  if (errs.length) return errs;
  // aturan antar-kunci
  if (!cfg.ml.inference.enabled && !cfg.dl.inference.enabled) errs.push('ml.inference.enabled dan dl.inference.enabled tidak boleh keduanya false');
  const dl = cfg.dl.training, ops = cfg.mlops.backend;
  if (dl.patience > dl.max_epochs) errs.push('dl.training.patience tidak boleh lebih besar dari max_epochs');
  if (ops.psi_alert <= ops.psi_warn) errs.push('mlops.backend.psi_alert harus lebih besar dari psi_warn');
  if (ops.drift_window < ops.drift_min_samples) errs.push('mlops.backend.drift_window tidak boleh lebih kecil dari drift_min_samples');
  return errs;
}

/** Lengkapi kunci opsional yang tidak ada (profil yang dibuat sebelum kunci itu ditambahkan) dengan nilai bawaan. */
function withDefaults(cfg) {
  if (!isObj(cfg) || !base || !spec) return cfg;
  const out = clone(cfg);
  for (const [proc, sections] of Object.entries(spec)) {
    for (const [sec, keys] of Object.entries(sections)) {
      const body = out[proc]?.[sec];
      if (!isObj(body)) continue;
      for (const [k, s] of Object.entries(keys)) if (s.optional && !(k in body)) body[k] = clone(base[proc][sec][k]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Penyimpanan
// ---------------------------------------------------------------------------
const store = (kind) => { try { return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage; } catch { return null; } };
function readJson(kind, key) {
  try { return JSON.parse(store(kind)?.getItem(key) || 'null'); } catch { return null; }
}
function writeKey(kind, key, value) {
  try {
    if (value == null) store(kind)?.removeItem(key); else store(kind)?.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}
const saveProfiles = () => writeKey('local', K_PROFILES, { schema: SCHEMA_ID, items: profiles });
function emit() {
  writeKey('session', K_ACTIVE, activeId === DEFAULT_ID ? null : activeId);
  writeKey('session', K_DRAFT, isDirty() ? cur : null);
  subs.forEach((fn) => fn(getConfig()));
}

/** Muat bawaan, aturan, dan profil tersimpan. eng: engine (defaults + spec). Aman dipanggil berkali-kali. */
export function initConfig(eng, dir = 'data/model') {
  initP ??= (async () => {
    const [g, m] = await Promise.all(['genai', 'mlops'].map(async (p) => (await fetch(`${dir}/${p}.json`)).json()));
    base = { ...clone(eng.defaults), genai: g.config, mlops: m.config };
    spec = { ...clone(eng.spec), genai: g.config_spec, mlops: m.config_spec };
    const saved = readJson('local', K_PROFILES);
    profiles = (saved?.schema === SCHEMA_ID && Array.isArray(saved.items) ? saved.items : [])
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && !validate(p.config).length)
      .map((p) => ({ ...p, config: withDefaults(p.config) }));
    const sid = readJson('session', K_ACTIVE);
    activeId = profiles.some((p) => p.id === sid) ? sid : DEFAULT_ID;
    const draft = readJson('session', K_DRAFT);
    cur = draft && !validate(draft).length ? withDefaults(draft) : clone(activeProfile().config);
  })();
  return initP;
}

// ---------------------------------------------------------------------------
// Baca
// ---------------------------------------------------------------------------
export const defaultConfig = () => clone(base);
export const getConfig = () => clone(cur);
export const getSpec = () => clone(spec);
export const onConfig = (fn) => { subs.add(fn); return () => subs.delete(fn); };

export const profileList = () => [{ id: DEFAULT_ID, name: DEFAULT_NAME, builtin: true, config: base }, ...profiles];
export const activeProfile = () => profileList().find((p) => p.id === activeId) || profileList()[0];
/** Ada perubahan yang belum disimpan ke profil yang dipakai. */
export const isDirty = () => !same(cur, activeProfile().config);
/** Sama dengan bawaan (seluruhnya, atau satu proses). */
export const isDefault = (proc) => (proc ? same(cur[proc], base[proc]) : same(cur, base));
/** Bagian inference semua proses sama dengan bawaan: hasil penilaian identik dengan model v001 di Python. */
export const inferenceIsDefault = (cfg = cur) => PROCESSES.every((p) => same(cfg[p].inference, base[p].inference));

/** Halaman publik selalu memakai bawaan; dashboard teknis memakai nilai yang sedang dipakai. */
export function activeConfig() {
  return document.body.classList.contains('public') ? defaultConfig() : getConfig();
}

/** Jalur kunci training/backend yang berbeda dari bawaan, mis. "dl.training.lr". */
export function offlineChanges(cfg = cur) {
  const out = [];
  const walk = (a, b, path) => {
    if (isObj(a) && isObj(b)) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], `${path}.${k}`);
    else if (!same(a, b)) out.push(path);
  };
  for (const p of PROCESSES) for (const sec of Object.keys(base[p])) if (sec !== 'inference') walk(cfg[p][sec], base[p][sec], `${p}.${sec}`);
  return out;
}

/** Perubahan bagian inference dalam kalimat pendek, untuk ringkasan di UI. */
export function describeChanges(cfg = cur, labels = {}) {
  const out = [];
  const L = (c) => labels[c] || c;
  const f2 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pre = cfg.preprocessing.inference, ens = cfg.ensemble.inference, b = base.ensemble.inference;
  const useMl = cfg.ml.inference.enabled, useDl = cfg.dl.inference.enabled;
  if (pre.fill_optional !== base.preprocessing.inference.fill_optional) out.push('isian opsional kosong tidak diisi nilai tipikal');
  if (!useMl) out.push('ML dimatikan');
  if (!useDl) out.push('DL dimatikan');
  if (useMl && useDl && ens.w_ml !== b.w_ml) out.push(`bobot ML ${f2(ens.w_ml)} · DL ${f2(1 - ens.w_ml)}`);
  for (const [c, v] of Object.entries(ens.decision_map)) if (v !== b.decision_map[c]) out.push(`${L(c)} → ${L(v)}`);
  if (!same([...ens.risk_classes].sort(), [...b.risk_classes].sort())) out.push(`skor risiko = ${ens.risk_classes.map((c) => `P(${c})`).join(' + ')}`);
  if (ens.top_k !== b.top_k) out.push(`${ens.top_k} faktor penentu`);
  return out;
}

// ---------------------------------------------------------------------------
// Ubah nilai yang sedang dipakai
// ---------------------------------------------------------------------------
/** fn menerima salinan untuk diubah. Mengembalikan daftar kesalahan; nilai yang tidak valid tidak dipakai. */
export function updateConfig(fn) {
  const d = getConfig();
  fn(d);
  const errs = validate(d);
  if (errs.length) return errs;
  cur = d; emit();
  return [];
}
/** Ganti seluruh isi satu proses (dari editor JSON). */
export const setProcess = (proc, value) => updateConfig((d) => { d[proc] = value; });
export function discardChanges() { cur = clone(activeProfile().config); emit(); }

// ---------------------------------------------------------------------------
// CRUD profil
// ---------------------------------------------------------------------------
/** Pesan kesalahan nama profil, atau '' bila boleh dipakai. */
export function nameError(name, exceptId = null) {
  const n = String(name ?? '').trim();
  if (!n) return 'Nama profil wajib diisi.';
  if (n.length > NAME_MAX) return `Nama profil maksimal ${NAME_MAX} karakter.`;
  if (profileList().some((p) => p.id !== exceptId && p.name.toLowerCase() === n.toLowerCase())) return 'Nama ini sudah dipakai profil lain.';
  return '';
}
function uniqueName(name) {
  const root = String(name || 'Profil impor').trim().slice(0, NAME_MAX - 4) || 'Profil impor';
  let n = root, i = 2;
  while (nameError(n)) n = `${root} ${i++}`;
  return n;
}
const FAIL_SAVE = { error: 'Profil tidak bisa disimpan: penyimpanan browser penuh atau diblokir.' };

/** Buat profil baru dari nilai yang sedang dipakai (atau cfg), lalu pakai profil itu. */
export function createProfile(name, cfg = cur) {
  const err = nameError(name);
  if (err) return { error: err };
  const errs = validate(cfg);
  if (errs.length) return { error: 'Nilai konfigurasi tidak valid.', errors: errs };
  const p = { id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: String(name).trim(), updated_at: new Date().toISOString(), config: clone(cfg) };
  profiles = [...profiles, p];
  if (!saveProfiles()) { profiles = profiles.filter((x) => x !== p); return FAIL_SAVE; }
  activeId = p.id; cur = clone(p.config); emit();
  return { id: p.id };
}
/** Simpan nilai yang sedang dipakai ke profil aktif (bukan bawaan). */
export function saveProfile() {
  const p = profiles.find((x) => x.id === activeId);
  if (!p) return { error: 'Profil bawaan tidak bisa diubah. Simpan sebagai profil baru.' };
  const prev = { config: p.config, updated_at: p.updated_at };
  Object.assign(p, { config: clone(cur), updated_at: new Date().toISOString() });
  if (!saveProfiles()) { Object.assign(p, prev); return FAIL_SAVE; }
  emit();
  return {};
}
export function renameProfile(id, name) {
  const p = profiles.find((x) => x.id === id);
  if (!p) return { error: 'Profil bawaan tidak bisa diganti namanya.' };
  const err = nameError(name, id);
  if (err) return { error: err };
  const prev = p.name;
  p.name = String(name).trim();
  if (!saveProfiles()) { p.name = prev; return FAIL_SAVE; }
  emit();
  return {};
}
export function deleteProfile(id) {
  if (!profiles.some((x) => x.id === id)) return { error: 'Profil bawaan tidak bisa dihapus.' };
  const before = profiles;
  profiles = profiles.filter((x) => x.id !== id);
  if (!saveProfiles()) { profiles = before; return FAIL_SAVE; }
  if (activeId === id) { activeId = DEFAULT_ID; cur = clone(base); }
  emit();
  return {};
}
/** Pakai profil lain. Perubahan yang belum disimpan dibuang. */
export function useProfile(id) {
  const p = profileList().find((x) => x.id === id);
  if (!p) return;
  activeId = p.id; cur = clone(p.config); emit();
}
/** Kembali ke bawaan v001 (perubahan yang belum disimpan dibuang). */
export const resetConfig = () => useProfile(DEFAULT_ID);

// ---------------------------------------------------------------------------
// Ekspor / impor
// ---------------------------------------------------------------------------
/** Dokumen ekspor: nilai yang sedang dipakai, dengan nama profil aktif. */
export function exportDoc() {
  return { schema: SCHEMA_ID, name: activeProfile().name, model_version: 'v001', exported_at: new Date().toISOString(), config: getConfig() };
}
/** Impor teks JSON (format ekspor, atau config polos) sebagai profil baru, lalu pakai. */
export function importText(text) {
  let doc;
  try { doc = JSON.parse(text); } catch (e) { return { error: `Bukan JSON yang valid: ${e.message}` }; }
  const wrapped = isObj(doc) && 'config' in doc && 'schema' in doc;
  if (wrapped && doc.schema !== SCHEMA_ID) return { error: `Format "${doc.schema}" tidak didukung. Harus "${SCHEMA_ID}".` };
  const cfg = withDefaults(wrapped ? doc.config : doc);
  const errs = validate(cfg);
  if (errs.length) return { error: 'Isi profil tidak valid.', errors: errs };
  const name = uniqueName(wrapped ? doc.name : null);
  const r = createProfile(name, cfg);
  return r.error ? r : { ...r, name };
}
