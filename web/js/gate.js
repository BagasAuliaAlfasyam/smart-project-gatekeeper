import { api, loadDemoManifest, loadDemoFile } from './api.js';
import { h, clear, icon, pct, fmtNum, DECISION, CLASS_LABEL, CLASS_COLOR, errorBox } from './util.js';

const MAX_CHARS = 40000;
const MANY_ASSUMED = 10;
const TOTAL_FIELDS = 40;

// Label tampilan pilihan; nilai yang dikirim ke model tetap nilai aslinya.
const LEVEL_LABEL = {
  Low: 'Rendah', Medium: 'Sedang', High: 'Tinggi', Critical: 'Kritis', Strict: 'Sangat ketat', Extreme: 'Ekstrem',
  Junior: 'Junior', Mixed: 'Campuran', Senior: 'Senior', Expert: 'Ahli',
  Volatile: 'Sering berubah', Moderate: 'Cukup', Stable: 'Stabil',
  New: 'Baru bagi tim', Familiar: 'Sudah dikenal',
  Poor: 'Buruk', Excellent: 'Sangat baik', Good: 'Baik', Limited: 'Terbatas', Basic: 'Dasar',
  Weak: 'Lemah', Strong: 'Kuat',
  'Junior PM': 'PM junior', 'Mid-level PM': 'PM menengah', 'Senior PM': 'PM senior', 'Certified PM': 'PM bersertifikat',
  'Ad-hoc': 'Belum baku', Defined: 'Terdefinisi', Managed: 'Terkelola', Optimizing: 'Terus dioptimalkan',
  'Legacy/Unstable': 'Lama / kurang stabil', 'Modern/Stable': 'Modern / stabil',
  'First-time': 'Klien baru', Occasional: 'Sesekali', Regular: 'Rutin', Strategic: 'Strategis',
  Formal: 'Formal', Advanced: 'Lanjut',
  'Fully Remote': 'Sepenuhnya jarak jauh', Hybrid: 'Hybrid', 'Partially Colocated': 'Sebagian satu lokasi', 'Fully Colocated': 'Satu lokasi',
  Construction: 'Konstruksi', Manufacturing: 'Manufaktur', Marketing: 'Pemasaran', Healthcare: 'Kesehatan',
  External: 'Eksternal', Internal: 'Internal', Government: 'Pemerintah',
  'Time & Materials': 'Time & Materials', 'Fixed-Price': 'Harga tetap (fixed price)', 'Cost-Plus': 'Cost-plus',
};
export const lvl = (v) => LEVEL_LABEL[v] ?? v;

// Contoh pengisian form (nilai mengikuti docs/api.md)
const SAMPLE_RISKY = {
  Project_Type: 'IT', Team_Size: 8, Project_Budget_USD: 400000, Estimated_Timeline_Months: 8, Complexity_Score: 6,
  Stakeholder_Count: 5, Methodology_Used: 'Agile', Team_Experience_Level: 'Senior', Past_Similar_Projects: 4,
  External_Dependencies_Count: 1, Requirement_Stability: 'Volatile', Vendor_Reliability_Score: 0.75,
  Regulatory_Compliance_Level: 'High', Technology_Familiarity: 'New', Geographical_Distribution: 1,
  Stakeholder_Engagement_Level: 'Medium', Executive_Sponsorship: 'Weak', Funding_Source: 'Internal', Market_Volatility: 0.2,
  Integration_Complexity: 6, Resource_Availability: 0.7, Priority_Level: 'Medium', Organizational_Change_Frequency: 0.5,
  Cross_Functional_Dependencies: 1, Previous_Delivery_Success_Rate: 0.75, Project_Manager_Experience: 'Senior PM',
  Org_Process_Maturity: 'Defined', Data_Security_Requirements: 'High', Key_Stakeholder_Availability: 'Moderate',
  Tech_Environment_Stability: null, Contract_Type: 'Fixed-Price', Resource_Contention_Level: 'Medium', Industry_Volatility: null,   // opsional dikosongkan: contoh fitur nilai tipikal (keputusan tetap NO-GO)
  Client_Experience_Level: 'Regular', Change_Control_Maturity: 'Formal', Risk_Management_Maturity: 'Formal',
  Team_Colocation: 'Hybrid', Documentation_Quality: 'Basic', Project_Start_Month: 3, Seasonal_Risk_Factor: null,
};

export function mountGate(root) {
  const S = {
    schema: null, mode: 'form', values: {}, files: [], pasted: '', useLlm: true, busy: false,
    manifest: [], demoId: '',
  };
  const fieldEls = {};

  root.append(
    h('section', { class: 'ctx', 'aria-label': 'Konteks gate' },
      h('div', null,
        h('h1', null, 'Penilaian kelayakan proyek'),
        h('p', null, 'Dilakukan sebelum proposal diajukan kepada klien, sebagai bahan pertimbangan persetujuan pimpinan. Ini titik terakhir sebelum perusahaan terikat komitmen.')),
      h('ol', { class: 'flow', 'aria-label': 'Posisi penilaian dalam proses pengajuan proposal' },
        h('li', null, 'Rincian biaya'), h('li', null, 'Proposal teknis'),
        h('li', { class: 'now', 'aria-current': 'step' }, 'Persetujuan pimpinan', h('small', null, 'penilaian di sini')),
        h('li', null, 'Pengajuan ke klien'))),
  );

  const inputPanel = h('section', { class: 'panel input-panel', 'aria-label': 'Input penilaian' });
  const resultBox = h('section', { 'aria-label': 'Hasil penilaian', 'aria-live': 'polite' });
  root.append(h('div', { class: 'gate' }, inputPanel, resultBox));

  // ---------- panel input ----------
  const tabForm = h('button', { role: 'tab', id: 'tab-form', onclick: () => setMode('form') }, 'Isi data proyek');
  const tabDoc = h('button', { role: 'tab', id: 'tab-doc', onclick: () => setMode('doc') }, 'Dari dokumen');
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Mode input' }, tabForm, tabDoc);
  const body = h('div', { class: 'scroll' });
  const submit = h('button', { class: 'btn primary', onclick: run }, 'Nilai proyek');
  const llmChk = h('input', { type: 'checkbox', checked: true, onchange: (e) => { S.useLlm = e.target.checked; updateHint(); } });
  const llmHint = h('small');
  const actionNote = h('div', { class: 'small muted tech' });
  inputPanel.append(tabs, body, h('div', { class: 'actions' },
    h('p', { class: 'small muted tech', style: 'margin:0 0 10px' }, 'ML dan DL berjalan langsung di browser Anda, tanpa server. Memo GenAI tersedia sebagai rekaman untuk dokumen contoh.'),
    h('p', { class: 'small muted pub-only', style: 'margin:0 0 10px' }, 'Penilaian berjalan langsung di browser Anda; data yang Anda isi tidak dikirim ke server.'),
    submit, actionNote));

  function updateHint() {
    llmHint.textContent = S.useLlm
      ? 'Memo ditulis LLM di server. Form sekitar 1 menit, dokumen 1 sampai 2 menit.'
      : 'Memo dari template, cepat. Mode dokumen tidak tersedia tanpa LLM.';
  }
  updateHint();

  function setMode(m) {
    S.mode = m;
    tabForm.setAttribute('aria-selected', m === 'form'); tabDoc.setAttribute('aria-selected', m === 'doc');
    tabForm.tabIndex = m === 'form' ? 0 : -1; tabDoc.tabIndex = m === 'doc' ? 0 : -1;
    clear(body).append(m === 'form' ? renderForm() : renderDoc());
    if (m === 'doc') { S.useLlm = true; llmChk.checked = true; updateHint(); }
    refreshNote();
  }
  tabs.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { setMode(S.mode === 'form' ? 'doc' : 'form'); (S.mode === 'form' ? tabForm : tabDoc).focus(); }
  });

  // ---------- form ----------
  function setVal(name, v) {
    S.values[name] = v;
    const el = fieldEls[name];
    if (el) el.value = v == null ? '' : v;
  }
  function typicalValues() {
    const v = {};
    for (const [k, d] of Object.entries(S.schema.numeric)) v[k] = d.typical >= 1000 ? Math.round(d.typical) : d.typical;
    for (const [k, d] of Object.entries(S.schema.ordinal)) v[k] = d.nullable ? null : d.typical;
    for (const [k, d] of Object.entries(S.schema.nominal)) v[k] = d.typical;
    return v;
  }
  function fillAll(vals) { for (const [k, v] of Object.entries(vals)) setVal(k, v); markValid(); }

  function renderForm() {
    if (!S.schema) return h('div', { class: 'muted' }, 'Memuat skema form...');
    const wrap = h('div');
    const nOpt = S.schema.optional_features.length, nReq = TOTAL_FIELDS - nOpt;
    wrap.append(h('div', { class: 'quick' },
      h('span', { class: 'quick-l' }, 'Mulai dari contoh'),
      h('div', { class: 'quick-b' },
        h('button', { class: 'btn sm', onclick: () => fillAll(SAMPLE_RISKY) }, 'Proyek berisiko'),
        h('button', { class: 'btn sm', onclick: () => fillAll(SAMPLE_SAFE) }, 'Proyek aman'),
        h('button', { class: 'btn sm', onclick: () => fillAll(typicalValues()) }, 'Nilai rata-rata')),
      h('p', { class: 'quick-n' }, `Ubah isian sesuai proyek Anda. ${nReq} isian wajib, ${nOpt} boleh dikosongkan.`)));
    groupCnt.length = 0;
    S.schema.groups.forEach((g, i) => {
      const grid = h('div', { class: 'fields' });
      g.fields.forEach((name) => grid.append(buildField(name)));
      const opt = g.fields.filter((n) => !isRequired(n)).length;
      const cnt = h('span', { class: 'cnt', dataset: { g: i } });
      wrap.append(h('details', { class: 'grp', open: i < 2 }, h('summary', null,
        h('span', { class: 'gn' }, String(i + 1)), h('span', { class: 'gt' }, g.title), cnt), grid));
      groupCnt.push({ el: cnt, fields: g.fields });
    });
    queueMicrotask(markValid);
    return wrap;
  }
  const groupCnt = [];
  const metaOf = (name) => S.schema.numeric[name] || S.schema.ordinal[name] || S.schema.nominal[name];
  const isRequired = (name) => metaOf(name).required !== false;
  function buildField(name) {
    const sc = S.schema;
    const id = 'f-' + name;
    const req = isRequired(name);
    const meta = metaOf(name);
    let ctl, hint = null;
    if (sc.numeric[name]) {
      ctl = h('input', { id, type: 'number', step: 'any', min: meta.min, max: meta.max, inputmode: 'decimal', value: S.values[name] ?? '' });
      if (!req) ctl.placeholder = 'Boleh dikosongkan';
      hint = `${fmtNum(meta.min)} – ${fmtNum(meta.max)}`;
      ctl.addEventListener('input', () => { S.values[name] = ctl.value === '' ? null : Number(ctl.value); markValid(); });
    } else {
      ctl = h('select', { id });
      if (!req) ctl.append(h('option', { value: '' }, meta.nullable ? 'Tidak disebutkan' : 'Kosongkan (pakai nilai rata-rata)'));
      else ctl.append(h('option', { value: '' }, 'Pilih...'));
      meta.levels.forEach((l) => ctl.append(h('option', { value: l }, lvl(l))));
      ctl.value = S.values[name] == null ? '' : S.values[name];
      ctl.addEventListener('change', () => { S.values[name] = ctl.value === '' ? null : ctl.value; markValid(); });
    }
    if (req) { ctl.required = true; ctl.setAttribute('aria-required', 'true'); }
    fieldEls[name] = ctl;
    return h('div', { class: 'field', dataset: { name } },
      h('label', { for: id }, meta.label, req ? null : h('span', { class: 'req opt' }, 'opsional')),
      ctl,
      h('div', { class: 'hint' }, hint ? h('div', null, hint) : null, h('div', { class: 'src' }, `Sumber: ${meta.source}`)));
  }
  // nilai tidak valid: kosong pada field wajib, atau di luar rentang (field opsional boleh kosong)
  function fieldProblem(name) {
    const m = metaOf(name), v = S.values[name] ?? null, num = !!S.schema.numeric[name];
    if (v == null || (num && Number.isNaN(v))) return isRequired(name) ? (num ? `${m.label}: isi angka ${fmtNum(m.min)} sampai ${fmtNum(m.max)}` : `${m.label}: pilih salah satu`) : null;
    if (num && (v < m.min || v > m.max)) return `${m.label}: isi angka ${fmtNum(m.min)} sampai ${fmtNum(m.max)}`;
    return null;
  }
  function markValid() {
    if (!S.schema) return;
    for (const name of Object.keys(fieldEls)) fieldEls[name].closest('.field')?.classList.toggle('bad', !!fieldProblem(name));
    for (const { el, fields } of groupCnt) {
      const req = fields.filter(isRequired);
      const ok = req.filter((n) => !fieldProblem(n)).length;
      el.textContent = ok === req.length ? 'Lengkap' : `${ok} dari ${req.length} wajib terisi`;
      el.classList.toggle('ok', ok === req.length);
    }
  }
  function collectForm() {
    const out = {}; const bad = []; let first = null;
    for (const g of S.schema.groups) for (const k of g.fields) {
      out[k] = S.values[k] ?? null;
      const msg = fieldProblem(k);
      if (msg) { bad.push(msg); first = first || k; }
    }
    return { out, bad, first };
  }

  // ---------- dokumen ----------
  const fileInput = h('input', { type: 'file', multiple: true, accept: '.md,.txt,.markdown,text/plain,text/markdown', class: 'sr', id: 'file-in', onchange: (e) => addFiles(e.target.files) });
  const filesUl = h('ul', { class: 'files', 'aria-label': 'Berkas terpilih' });
  const pasteTa = h('textarea', { class: 'paste', id: 'paste', placeholder: 'Tempel teks dokumen di sini (BoQ, Berita Acara, KAK/TOR, proposal)...', oninput: (e) => { S.pasted = e.target.value; refreshNote(); } });
  const demoBox = h('div', { class: 'demo-pick', hidden: true });
  const counter = h('div', { class: 'small muted' });

  async function addFiles(list) {
    for (const f of Array.from(list)) {
      const text = await f.text();
      S.files = S.files.filter((x) => x.name !== f.name).concat({ name: f.name, text });
    }
    fileInput.value = ''; drawFiles();
  }
  function drawFiles() {
    clear(filesUl);
    S.files.forEach((f) => filesUl.append(h('li', null, icon('check'), h('span', { class: 'name' }, f.name),
      h('span', { class: 'muted small tnum' }, `${fmtNum(f.text.length)} karakter`),
      h('button', { onclick: () => { S.files = S.files.filter((x) => x !== f); drawFiles(); }, 'aria-label': `Hapus ${f.name}` }, 'Hapus'))));
    refreshNote();
  }
  function buildReport() {
    const parts = S.files.map((f) => `=== BERKAS: ${f.name} ===\n${f.text.trim()}`);
    if (S.pasted.trim()) parts.push(`=== TEKS TEMPEL ===\n${S.pasted.trim()}`);
    return parts.join('\n\n');
  }
  function refreshNote() {
    if (S.mode === 'doc') {
      const n = buildReport().length;
      counter.textContent = `${fmtNum(n)} dari ${fmtNum(MAX_CHARS)} karakter`;
      counter.style.color = n > MAX_CHARS ? 'var(--nogo)' : '';
      counter.style.fontWeight = n > MAX_CHARS ? '650' : '';
      actionNote.textContent = 'Ekstraksi dan memo: rekaman LLM lokal. ML, DL, dan ensemble: dihitung di browser.';
    } else {
      actionNote.textContent = '';
    }
  }
  function renderDoc() {
    const drop = h('label', { class: 'drop', for: 'file-in' }, h('b', null, 'Pilih berkas .md / .txt'), h('span', { class: 'small muted' }, 'atau seret ke sini. Boleh beberapa berkas.'));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
    pasteTa.value = S.pasted; drawFiles();
    return h('div', null, demoBox, h('div', { class: 'stack' }, filesUl,
      h('p', { class: 'small muted tech' }, 'Ekstraksi dokumen baru butuh LLM yang berjalan di server lokal, jadi situs ini hanya memuat 3 dokumen contoh sintetis. Hasil ekstraksi dan memonya adalah rekaman keluaran LLM lokal Qwen; ML dan DL tetap dihitung ulang di browser.'),
      h('p', { class: 'small muted pub-only' }, 'Versi coba gratis memuat 3 dokumen proyek contoh (fiktif). Memo untuk dokumen contoh sudah disiapkan sebelumnya; penilaian risikonya dihitung ulang di browser Anda.')));
  }
  async function loadDemo(id) {
    const d = S.manifest.find((m) => m.id === id);
    S.demoId = id;
    if (!d) return;
    try {
      const files = await Promise.all(d.files.map(async (f) => ({ name: f, text: await loadDemoFile(id, f) })));
      S.files = files; S.pasted = ''; pasteTa.value = ''; drawFiles();
    } catch (err) { clear(resultBox).append(errorBox(err)); }
  }
  function drawDemo() {
    if (!S.manifest.length) { demoBox.hidden = true; return; }
    demoBox.hidden = false;
    const sel = h('select', { id: 'demo-sel', onchange: (e) => e.target.value && loadDemo(e.target.value) },
      h('option', { value: '' }, 'Pilih dokumen contoh...'),
      S.manifest.map((m) => h('option', { value: m.id }, `${m.title}`)));
    sel.value = S.demoId;
    const desc = h('div', { class: 'small', style: 'margin-top:6px' });
    sel.addEventListener('change', () => { const m = S.manifest.find((x) => x.id === sel.value); desc.textContent = m ? m.description : ''; });
    clear(demoBox).append(h('label', { for: 'demo-sel', style: 'font-weight:600' }, 'Pakai dokumen contoh'), sel, desc);
  }

  // ---------- jalankan ----------
  // Tahapan dipanggil berurutan dari browser: (ekstraksi | lengkapi field) -> ML -> DL -> ensemble -> memo.
  const fmt2 = (v) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtSec = (ms) => ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} dtk`;
  const STATUS_TEXT = { waiting: 'Menunggu', running: 'Berjalan', done: 'Selesai', failed: 'Gagal', skipped: 'Dilewati', unavailable: 'Tidak tersedia' };

  function createTracker(defs) {
    const st = defs.map((d) => ({ ...d, status: 'waiting', ms: 0, t0: 0, summary: '' }));
    const rows = {};
    const total = h('span', { class: 'tot tnum' });
    const list = h('ol', { class: 'stage-list' });
    st.forEach((d) => {
      const r = {
        li: h('li'), mk: h('span', { class: 'mk' }), lab: h('span', { class: 'lab' }, d.label),
        ep: h('span', { class: 'ep' }, d.where), st: h('span', { class: 'st' }), res: h('div', { class: 'res' }),
      };
      r.li.append(r.mk, h('div', null, r.lab, r.ep), r.st, r.res);
      rows[d.key] = r; list.append(r.li);
    });
    const el = h('div', { class: 'panel stages tech', role: 'group', 'aria-label': 'Tahapan AI end-to-end' },
      h('div', { class: 'sh' }, h('h2', null, 'Tahapan AI end-to-end'),
        h('span', { class: 'small muted' }, 'Setiap tahap berjalan terpisah. ML dan DL dihitung di browser ini; GenAI berasal dari rekaman LLM lokal.'), total), list);
    const t0 = Date.now();
    let live = null;
    const by = (key) => st.find((d) => d.key === key);

    function draw(d) {
      const r = rows[d.key];
      r.li.className = `s-${d.status}`;
      r.lab.textContent = d.label;
      r.mk.replaceChildren(...(d.status === 'done' ? [icon('check')] : d.status === 'failed' ? [icon('x')] : []));
      const ms = d.status === 'running' ? Date.now() - d.t0 : d.ms;
      r.st.replaceChildren(...[STATUS_TEXT[d.status],
        ['running', 'done', 'failed'].includes(d.status) ? h('span', { class: 't tnum' }, fmtSec(ms)) : null].filter(Boolean));
      r.res.textContent = d.summary;
    }
    const tick = () => {
      st.forEach((d) => { if (d.status === 'running') draw(d); });
      total.textContent = `Berjalan ${fmtSec(Date.now() - t0)}`;
    };
    st.forEach(draw);
    live = setInterval(tick, 100); tick();

    return {
      el,
      relabel(key, label) { const d = by(key); d.label = label; draw(d); },
      async run(key, fn, summarize) {
        const d = by(key);
        d.status = 'running'; d.t0 = Date.now(); draw(d);
        try {
          const res = await fn();
          d.ms = Date.now() - d.t0; d.status = 'done'; d.summary = summarize(res); draw(d);
          return res;
        } catch (err) {
          d.ms = Date.now() - d.t0; d.status = err.unavailable ? 'unavailable' : 'failed'; d.summary = err.unavailable ? err.short : (err.message || 'Gagal'); draw(d);
          throw err;
        }
      },
      finish() {
        clearInterval(live);
        st.forEach((d) => { if (d.status === 'waiting') { d.status = 'skipped'; draw(d); } });
        const failed = st.some((d) => d.status === 'failed');
        total.textContent = `${failed ? 'Berhenti' : 'Selesai'} dalam ${fmtSec(Date.now() - t0)}`;
      },
    };
  }

  const modelSummary = (r) => {
    const top = r.proba[r.label];
    return `${r.label} ${pct(top, 1)} · skor risiko ${fmt2(r.risk_score)}`;
  };

  async function run() {
    if (S.busy) return;
    const isDoc = S.mode === 'doc';
    let formFeatures = null, text = null;
    if (!isDoc) {
      const { out, bad, first } = collectForm();
      if (bad.length) {
        markValid();
        clear(resultBox).append(h('div', { class: 'alert err', role: 'alert' }, icon('alert'),
          h('div', null, h('strong', null, `Form belum lengkap: ${bad.length} field wajib perlu diperbaiki`), h('ul', { class: 'plain', style: 'margin:4px 0 0;padding-left:18px' }, bad.map((b) => h('li', null, b))))));
        const el = fieldEls[first];
        el.closest('details')?.setAttribute('open', '');
        el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true });
        return;
      }
      formFeatures = out;
    } else {
      text = buildReport();
      if (!text.trim()) { clear(resultBox).append(errorBox({ message: 'Unggah minimal satu berkas atau tempel teks dokumen dulu.' })); return; }
      if (text.length > MAX_CHARS) { clear(resultBox).append(errorBox({ message: `Teks ${fmtNum(text.length)} karakter, melebihi batas ${fmtNum(MAX_CHARS)}. Kurangi berkas atau potong teks.` })); return; }
    }
    const useLlm = isDoc ? true : S.useLlm;
    S.busy = true; submit.disabled = true; submit.textContent = 'Sedang menilai...';

    const tracker = createTracker([
      isDoc
        ? { key: 'prep', label: 'GenAI · Ekstraksi dokumen', where: 'rekaman LLM lokal (Qwen)' }
        : { key: 'prep', label: 'Persiapan data · Lengkapi field opsional', where: 'di browser' },
      { key: 'ml', label: 'ML · Logistic Regression', where: 'di browser · engine.js' },
      { key: 'dl', label: 'DL · MLP (PyTorch)', where: 'di browser · engine.js' },
      { key: 'ens', label: 'Ensemble · Keputusan gate', where: 'di browser · engine.js' },
      { key: 'memo', label: 'GenAI · Memo gate (RAG)', where: isDoc ? 'rekaman LLM lokal (Qwen)' : 'butuh LLM di server lokal' },
    ]);
    const area = h('div', { class: 'stack', style: 'margin-top:16px', 'aria-live': 'polite' });
    clear(resultBox).append(tracker.el, area);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      // tahap 1: ekstraksi dokumen (GenAI) atau pelengkapan field form
      const prep = isDoc
        ? await tracker.run('prep', () => api.genaiExtract(text),
          (r) => `${TOTAL_FIELDS} atribut, ${r.extraction.assumed_fields.length} diasumsikan${r.model ? ' · ' + r.model : ''}`)
        : await tracker.run('prep', () => api.featuresComplete(formFeatures),
          (r) => `${TOTAL_FIELDS} atribut, ${r.extraction.assumed_fields.length} diasumsikan`);
      const { features, extraction } = prep;

      // ML dan DL: dua panggilan terpisah, dijalankan paralel
      await Promise.all([
        tracker.run('ml', () => api.mlPredict(features), modelSummary).then((r) => tracker.relabel('ml', `ML · ${r.algorithm}`)),
        tracker.run('dl', () => api.dlPredict(features), modelSummary).then((r) => tracker.relabel('dl', `DL · ${r.algorithm}`)),
      ]);

      // ensemble: server menghitung ulang ML + DL dari fitur lalu memutuskan
      const prediction = await tracker.run('ens', () => api.ensembleDecide(features),
        (p) => `${DECISION[p.decision].label} · skor risiko ${fmt2(p.risk_score.ensemble)} · ML dan DL ${p.models_agree ? 'sepakat' : 'berbeda pendapat'}`);
      const memoSlot = h('div');
      const res = { input_mode: isDoc ? 'text' : 'form', features, extraction, prediction };
      clear(area).append(...renderDecision(res, memoSlot));
      memoSlot.append(h('div', { class: 'panel memo', role: 'status' }, h('div', { class: 'ph' }, 'Memo gate'),
        h('div', { class: 'memo-wait' }, h('strong', null, 'Memo gate sedang disusun…'),
          h('p', { class: 'small muted' }, 'Memo disusun dengan rujukan praktik manajemen proyek. Keputusan di atas sudah final dan tidak berubah.'),
          h('div', { class: 'bar-indet' }, h('i')))));

      // memo GenAI (RAG): kegagalan di sini tidak membatalkan keputusan
      try {
        const rec = await tracker.run('memo', () => api.genaiMemo(features, extraction.assumed_fields, useLlm),
          (r) => (r.generated_by === 'llm' ? `Disusun LLM${r.model ? ' · ' + r.model : ''}` : 'Disusun dari template') + ` · ${r.retrieved.length} rujukan KB`);
        clear(memoSlot).append(memoPanel(rec));
      } catch (err) {
        if (err.unavailable) {
          clear(memoSlot).append(h('div', { class: 'panel memo' }, h('div', { class: 'ph' }, 'Memo gate'),
            h('div', { class: 'pb' }, h('p', null, err.message))));
        } else clear(memoSlot).append(h('div', { class: 'panel memo' }, h('div', { class: 'ph' }, 'Memo gate'),
          h('div', { class: 'pb' }, errorBox(err, h('div', { class: 'small', style: 'margin-top:6px' }, 'Memo gagal disusun. Keputusan gate di atas tetap berlaku; coba nilai ulang untuk mendapatkan memo.')))));
      }
      window.dispatchEvent(new Event('nw:health'));
    } catch (err) {
      // kegagalan sebelum keputusan tersedia: berhenti dan tampilkan galatnya
      const extra = err.status === 503 ? h('div', { class: 'small', style: 'margin-top:6px' },
        isDoc ? 'Pilih salah satu dari 3 dokumen contoh.' : 'Model tidak dapat dimuat.') : null;
      clear(area).append(errorBox(err, extra));
    } finally {
      tracker.finish();
      S.busy = false; submit.disabled = false; submit.textContent = 'Nilai proyek';
    }
  }

  // ---------- hasil ----------
  // Mengembalikan elemen-elemen hasil keputusan; memo diisi terpisah di `memoSlot` begitu tahap memo selesai.
  function renderDecision(res, memoSlot) {
    const p = res.prediction, ex = res.extraction;
    const dec = DECISION[p.decision];
    const out = h('div', { class: 'stack' });

    const assumed = ex?.assumed_fields || [];
    const heavy = assumed.length >= MANY_ASSUMED;

    out.append(h('div', { class: 'decision ' + dec.cls, role: 'group', 'aria-label': `Keputusan gate: ${dec.label}` },
      h('div', { class: 'mark' }, icon(dec.icon)),
      h('div', null,
        h('div', { class: 'lab' }, 'KEPUTUSAN GATE'),
        h('div', { class: 'verdict' }, dec.label),
        h('p', { class: 'why' }, WHY[p.decision]),
        ex?.project_name ? h('div', { class: 'small', style: 'margin-top:6px' }, `Proyek: ${ex.project_name}`) : null),
      h('div', { class: 'score' },
        h('div', { class: 'lab' }, 'SKOR RISIKO'),
        h('div', { class: 'big' }, p.risk_score.ensemble.toFixed(2)),
        h('div', { class: 'cls' }, `Kelas ${CLASS_LABEL[p.label] || p.label}`),
        h('div', { class: 'meter', role: 'img', 'aria-label': `Skor risiko ${p.risk_score.ensemble.toFixed(2)} dari 1` }, h('i', { style: `width:${Math.round(p.risk_score.ensemble * 100)}%` })),
        h('div', { class: 'sub' }, `Keyakinan ${pct(p.confidence, 0)}`, h('span', { class: 'tech' }, ` · model ${p.model_version}`))),
      heavy ? h('div', { class: 'screening', role: 'alert' }, icon('warn'), 'Hanya cocok untuk penyaringan awal, bukan keputusan gate.') : null));

    // kelengkapan data (mode form dan dokumen)
    if (ex) {
      const notStated = ex.not_stated_fields || [];
      const isDoc = res.input_mode === 'text';
      const notStatedEl = notStated.length ? h('p', { class: 'small', style: 'margin-top:8px' },
        h('strong', null, `${notStated.length} data tidak disebutkan`),
        ' (dibiarkan kosong dan dibaca sebagai "tidak disebutkan"): ', notStated.map(labelOf).join(', '), '.') : null;
      if (assumed.length === 0) {
        out.append(h('div', { class: 'complete none' },
          h('h3', null, icon('check'), `0 dari ${TOTAL_FIELDS} data diasumsikan. ${isDoc ? 'Seluruh atribut wajib disebut di dokumen.' : 'Seluruh field terisi dari input.'}`), notStatedEl));
      } else {
        out.append(h('div', { class: 'complete' + (heavy ? ' heavy' : '') },
          h('h3', null, icon('warn'), `${assumed.length} dari ${TOTAL_FIELDS} data diasumsikan`),
          h('p', { class: 'small', style: 'margin-top:4px' }, heavy
            ? 'Terlalu banyak data tidak disebut di dokumen sehingga diisi nilai rata-rata proyek. Hasil ini hanya cocok untuk penyaringan awal, bukan keputusan gate. Lengkapi dokumen lalu nilai ulang.'
            : isDoc ? 'Data berikut tidak disebut di dokumen dan diisi nilai rata-rata proyek. Lengkapi dokumen bila ingin hasil yang lebih dapat diandalkan.'
              : 'Isian opsional berikut dikosongkan dan diisi nilai rata-rata proyek. Lengkapi bila datanya tersedia agar hasil lebih akurat.'),
          h('div', { class: 'chips' }, assumed.map((f) => h('span', { class: 'chip' }, labelOf(f)))), notStatedEl));
      }
    }

    // model
    out.append(
      h('div', { class: 'panel tech' }, h('h2', null, 'Probabilitas per model'), h('div', { class: 'pb' }, agreeBox(p), probsTable(p))),
      h('div', { class: 'panel' }, h('h2', null, 'Faktor penentu risiko'), h('div', { class: 'pb' }, drivers(p))));

    // memo
    out.append(memoSlot);

    // fitur
    out.append(h('details', { class: 'panel grp', style: 'padding:0' },
      h('summary', { style: 'padding:12px 18px' }, `Data proyek yang dinilai (${Object.keys(res.features).length} isian)`),
      h('div', { class: 'pb' }, h('div', { class: 'feat-grid' }, Object.entries(res.features).map(([k, v]) =>
        h('div', { class: assumed.includes(k) ? 'asm' : '' }, h('span', null, labelOf(k)), h('span', { class: 'tnum' }, v == null ? '(kosong)' : String(v))))))));

    return Array.from(out.childNodes);
  }
  const WHY = {
    GO: 'Risiko rendah. Proposal dapat dilanjutkan ke klien.',
    GO_BERSYARAT: 'Risiko sedang. Boleh lanjut bila syarat gate di memo dipenuhi.',
    NO_GO: 'Risiko tinggi. Proposal tidak disarankan diajukan dalam bentuk saat ini: lakukan revisi atau eskalasikan ke manajemen.',
  };
  function labelOf(name) {
    const s = S.schema; if (!s) return name;
    return (s.numeric[name] || s.ordinal[name] || s.nominal[name] || {}).label || name;
  }
  function agreeBox(p) {
    return p.models_agree
      ? h('div', { class: 'agree yes' }, icon('check'), h('div', null, h('strong', null, 'ML dan DL sepakat: '), `kedua model memprediksi ${p.label_ml}.`))
      : h('div', { class: 'agree no' }, icon('warn'), h('div', null, h('strong', null, 'ML dan DL berbeda pendapat: '), `ML ${p.label_ml}, DL ${p.label_dl}. Ensemble memutuskan ${p.label}. Tinjau manual.`));
  }
  function probsTable(p) {
    const t = h('table', { class: 'probs' });
    t.append(h('thead', null, h('tr', null, h('th', null, 'Kelas'), h('th', null, `ML (${(p.ml_algorithm || '').replace(/_/g, ' ')})`), h('th', null, 'DL (MLP)'), h('th', null, 'Ensemble'))));
    const tb = h('tbody');
    for (const c of p.classes) {
      const tr = h('tr');
      tr.append(h('td', { class: 'cls' }, c));
      for (const m of ['ml', 'dl', 'ensemble']) {
        const v = p.proba[m][c]; const top = Math.max(...Object.values(p.proba[m])) === v;
        tr.append(h('td', null, h('div', { class: 'pcell' + (top ? ' top' : '') },
          h('div', { class: 'pbar' }, h('i', { style: `width:${Math.max(v * 100, v > 0 ? 1 : 0)}%;background:${CLASS_COLOR[c]}` })), h('span', { class: 'pv' }, pct(v, 1)))));
      }
      tb.append(tr);
    }
    tb.append(h('tr', null, h('td', { class: 'cls', style: 'border-bottom:0' }, 'Prediksi'),
      ...[p.label_ml, p.label_dl, p.label].map((l) => h('td', { style: 'border-bottom:0;font-weight:700' }, l))));
    t.append(tb);
    return h('div', { class: 'tablewrap' }, t);
  }
  function drivers(p) {
    if (!p.drivers?.length) return h('p', { class: 'muted' }, 'Tidak ada faktor yang dapat dijelaskan.');
    const maxI = Math.max(...p.drivers.map((d) => Math.abs(d.impact)), 1e-9);
    const sat = maxI < 0.005;
    const ul = h('ul', { class: 'drv' });
    p.drivers.forEach((d) => {
      const up = d.impact >= 0;
      ul.append(h('li', null,
        h('div', null, h('div', { class: 'nm' }, d.label), h('div', { class: 'val' }, `Proyek ini: ${lvl(d.value)} · umumnya: ${lvl(d.typical_value)}`)),
        h('div', { class: 'track', role: 'img', 'aria-label': `${d.label}: ${d.direction}` }, h('i', { class: up ? 'up' : 'down', style: `left:0;width:${Math.max(3, (Math.abs(d.impact) / maxI) * 100)}%` })),
        h('div', { class: 'dirn ' + (up ? 'up' : 'down') }, `${up ? '+' : '-'}${Math.abs(d.impact).toFixed(3)}`, h('small', null, up ? 'menaikkan risiko' : 'menurunkan risiko'))));
    });
    return h('div', null,
      h('p', { class: 'small muted', style: 'margin-bottom:6px' }, 'Seberapa besar tiap faktor menaikkan atau menurunkan skor risiko dibanding proyek pada umumnya.', h('span', { class: 'tech' }, ' Metode: occlusion terhadap nilai tipikal data latih.')),
      sat ? h('p', { class: 'small', style: 'margin-bottom:6px' }, 'Prediksi sudah jenuh (probabilitas mendekati 0 atau 1), sehingga selisih skor kecil.') : null, ul);
  }
  function memoPanel(rec) {
    const r = rec.report;
    const kbEls = {};
    const jump = (id) => { const e = kbEls[id]; if (!e) return; e.open = true; e.classList.add('hl'); e.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => e.classList.remove('hl'), 1800); };
    const srcChips = (arr) => h('div', { class: 'chips', style: 'margin-top:4px' }, (arr || []).map((s) => h('button', { class: 'chip src', title: 'Lihat potongan knowledge base', onclick: () => jump(s) }, s)));

    const llm = rec.generated_by === 'llm';
    const box = h('div', { class: 'panel memo' });
    box.append(h('div', { class: 'ph' }, 'Memo gate',
      h('span', { class: 'badge tech ' + (llm ? 'info' : 'neutral'), style: 'margin-left:6px' }, llm ? `Disusun LLM${rec.model ? ' · ' + rec.model : ''}` : 'Disusun dari template (tanpa LLM)')));
    const pb = h('div', { class: 'pb' });
    pb.append(h('h3', null, 'Ringkasan eksekutif'), h('p', { class: 'summary' }, r.executive_summary));
    if (r.gate_conditions?.length) pb.append(h('h3', null, 'Syarat gate'), h('ol', { class: 'cond-list' }, r.gate_conditions.map((c) => h('li', null, h('span', null, c)))));
    if (r.key_issues?.length) pb.append(h('h3', null, 'Isu utama'), h('div', null, r.key_issues.map((k) => h('div', { class: 'issue' }, h('b', null, k.issue), h('span', null, k.evidence)))));
    if (r.recommendations?.length) {
      const prio = { Tinggi: 'nogo', Sedang: 'cond', Rendah: 'go' };
      pb.append(h('h3', null, 'Rekomendasi mitigasi'), h('div', { class: 'tablewrap' }, h('table', { class: 'rec' },
        h('thead', null, h('tr', null, ['Tindakan', 'Prioritas', 'Penanggung jawab', 'Waktu', 'Sumber'].map((x) => h('th', null, x)))),
        h('tbody', null, r.recommendations.map((x) => h('tr', null,
          h('td', null, h('div', { class: 'act' }, x.action), x.rationale ? h('div', { class: 'why' }, x.rationale) : null),
          h('td', null, h('span', { class: 'badge ' + (prio[x.priority] || 'neutral') }, x.priority)),
          h('td', null, x.owner), h('td', null, x.timeframe), h('td', null, srcChips(x.sources))))))));
    }
    if (r.kpis_to_monitor?.length) pb.append(h('h3', null, 'KPI yang dipantau'), h('ul', { class: 'plain' }, r.kpis_to_monitor.map((k) => h('li', null, k))));
    if (r.caveats?.length) pb.append(h('h3', null, 'Catatan dan keterbatasan'), h('ul', { class: 'plain' }, r.caveats.map((k) => h('li', null, k))));
    if (rec.retrieved?.length) {
      pb.append(h('h3', null, `Sumber knowledge base (${rec.retrieved.length} potongan)`),
        h('p', { class: 'small muted', style: 'margin-bottom:8px' }, 'Dokumen RAG berupa draf praktik baik umum, bukan SOP resmi Neuronworks.'),
        ...rec.retrieved.map((c) => {
          const d = h('details', { class: 'kb' }, h('summary', null, h('span', { class: 'id' }, c.id), h('span', null, c.title || c.section || ''),
            h('span', { class: 'badge neutral', style: 'margin-left:auto' }, `skor ${Number(c.score).toFixed(2)}`)), h('div', { class: 'body' }, c.text));
          kbEls[c.id] = d; return d;
        }));
    }
    box.append(pb);
    return box;
  }

  // ---------- init ----------
  setMode('form');
  Promise.all([api.schema(), loadDemoManifest()]).then(([schema, manifest]) => {
    S.schema = schema; S.manifest = manifest;
    S.values = typicalValues();
    if (S.mode === 'form') clear(body).append(renderForm());
    drawDemo();
    showEmpty();
  }).catch((err) => { clear(body).append(errorBox(err)); });

  function showEmpty() {
    const tryRisky = () => { setMode('form'); fillAll(SAMPLE_RISKY); run(); };
    clear(resultBox).append(h('div', { class: 'panel empty empty-v2' },
      h('p', { class: 'eyebrow' }, 'Hasil penilaian'),
      h('h2', null, 'Rekomendasi muncul di sini'),
      h('p', null, 'Isi data proyek di sebelah kiri atau pilih dokumen contoh, lalu tekan Nilai proyek.'),
      h('div', { class: 'dec-preview', 'aria-hidden': 'true' },
        h('span', { class: 'dp go' }, 'GO'), h('span', { class: 'dp cond' }, 'GO Bersyarat'), h('span', { class: 'dp nogo' }, 'NO-GO')),
      h('ul', { class: 'empty-list' },
        h('li', null, h('b', null, 'Keputusan'), ' layak diajukan, layak dengan syarat, atau perlu revisi.'),
        h('li', null, h('b', null, 'Skor risiko'), ' beserta tingkat risiko proyek.'),
        h('li', null, h('b', null, 'Penyebab utama'), ' dan saran mitigasi yang bisa dibahas tim.')),
      h('button', { class: 'btn', onclick: tryRisky }, 'Coba dengan contoh proyek berisiko')));
  }
}

// contoh berisiko rendah (nilai dipilih tangan; diverifikasi terhadap model). Tiga field opsional sengaja kosong;
// keputusan tetap GO bila diisi nilai tipikal.
const SAMPLE_SAFE = {
  Project_Type: 'IT', Team_Size: 8, Project_Budget_USD: 400000, Estimated_Timeline_Months: 8, Complexity_Score: 3.5,
  Stakeholder_Count: 5, Methodology_Used: 'Agile', Team_Experience_Level: 'Expert', Past_Similar_Projects: 12,
  External_Dependencies_Count: 1, Requirement_Stability: 'Stable', Vendor_Reliability_Score: 0.92,
  Regulatory_Compliance_Level: 'Low', Technology_Familiarity: 'Expert', Geographical_Distribution: 1,
  Stakeholder_Engagement_Level: 'Excellent', Executive_Sponsorship: 'Strong', Funding_Source: 'Internal', Market_Volatility: 0.2,
  Integration_Complexity: 3.0, Resource_Availability: 0.9, Priority_Level: 'Medium', Organizational_Change_Frequency: 0.5,
  Cross_Functional_Dependencies: 1, Previous_Delivery_Success_Rate: 0.92, Project_Manager_Experience: 'Certified PM',
  Org_Process_Maturity: 'Optimizing', Data_Security_Requirements: 'Low', Key_Stakeholder_Availability: 'Excellent',
  Tech_Environment_Stability: 'Modern/Stable', Contract_Type: 'Time & Materials', Resource_Contention_Level: 'Low',
  Industry_Volatility: null, Client_Experience_Level: 'Strategic', Change_Control_Maturity: 'Advanced',
  Risk_Management_Maturity: null, Team_Colocation: 'Fully Colocated', Documentation_Quality: 'Excellent', Project_Start_Month: 3, Seasonal_Risk_Factor: null,
};
