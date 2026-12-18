import { api, loadDemoManifest, loadDemoFile } from './api.js';
import { h, clear, icon, pct, fmtNum, DECISION, CLASS_LABEL, CLASS_COLOR, errorBox } from './util.js';

const MAX_CHARS = 40000;
const MANY_ASSUMED = 10;
const TOTAL_FIELDS = 40;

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
        h('h1', null, 'Penilaian Gate: Review oleh Chief'),
        h('p', null, 'Tahap RFP (Bispro 1.2.2), sebelum proposal dikirim ke klien. Titik terakhir tanpa komitmen ke klien.')),
      h('ol', { class: 'flow', 'aria-label': 'Posisi gate di Bispro' },
        h('li', null, 'BoQ V1.2'), h('li', null, 'Proposal Teknis'),
        h('li', { class: 'now', 'aria-current': 'step' }, 'Review oleh Chief', h('small', null, 'gate di sini')),
        h('li', null, 'Kirim ke klien'))),
  );

  const inputPanel = h('section', { class: 'panel input-panel', 'aria-label': 'Input penilaian' });
  const resultBox = h('section', { 'aria-label': 'Hasil penilaian', 'aria-live': 'polite' });
  root.append(h('div', { class: 'gate' }, inputPanel, resultBox));

  // ---------- panel input ----------
  const tabForm = h('button', { role: 'tab', id: 'tab-form', onclick: () => setMode('form') }, 'Isi form');
  const tabDoc = h('button', { role: 'tab', id: 'tab-doc', onclick: () => setMode('doc') }, 'Dokumen');
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Mode input' }, tabForm, tabDoc);
  const body = h('div', { class: 'scroll' });
  const submit = h('button', { class: 'btn primary', onclick: run }, 'Nilai proyek');
  const llmChk = h('input', { type: 'checkbox', checked: true, onchange: (e) => { S.useLlm = e.target.checked; updateHint(); } });
  const llmHint = h('small');
  const actionNote = h('div', { class: 'small muted' });
  inputPanel.append(tabs, body, h('div', { class: 'actions' },
    h('label', { class: 'toggle' }, llmChk, h('span', null, 'Gunakan LLM untuk memo gate', llmHint)),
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
    wrap.append(h('div', { class: 'row', style: 'margin-bottom:12px' },
      h('button', { class: 'btn sm', onclick: () => fillAll(SAMPLE_RISKY) }, 'Isi contoh berisiko'),
      h('button', { class: 'btn sm', onclick: () => fillAll(SAMPLE_SAFE) }, 'Isi contoh aman'),
      h('button', { class: 'btn sm', onclick: () => fillAll(typicalValues()) }, 'Nilai tipikal'),
      h('span', { class: 'small muted' }, `${nReq} field wajib, ${nOpt} opsional. Opsional boleh dikosongkan.`)));
    S.schema.groups.forEach((g, i) => {
      const grid = h('div', { class: 'fields' });
      g.fields.forEach((name) => grid.append(buildField(name)));
      const opt = g.fields.filter((n) => !isRequired(n)).length;
      wrap.append(h('details', { class: 'grp', open: i < 2 }, h('summary', null, g.title,
        h('span', { class: 'cnt' }, `${g.fields.length} field${opt ? ` · ${opt} opsional` : ''}`)), grid));
    });
    return wrap;
  }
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
      if (!req) ctl.placeholder = 'kosong: pakai nilai tipikal';
      hint = `Rentang ${fmtNum(meta.min)} sampai ${fmtNum(meta.max)}`;
      ctl.addEventListener('input', () => { S.values[name] = ctl.value === '' ? null : Number(ctl.value); markValid(); });
    } else {
      ctl = h('select', { id });
      if (!req) ctl.append(h('option', { value: '' }, meta.nullable ? '(tidak disebutkan)' : '(kosong: pakai nilai tipikal)'));
      else ctl.append(h('option', { value: '' }, 'Pilih...'));
      meta.levels.forEach((l) => ctl.append(h('option', { value: l }, l)));
      ctl.value = S.values[name] == null ? '' : S.values[name];
      ctl.addEventListener('change', () => { S.values[name] = ctl.value === '' ? null : ctl.value; markValid(); });
    }
    if (req) { ctl.required = true; ctl.setAttribute('aria-required', 'true'); }
    fieldEls[name] = ctl;
    return h('div', { class: 'field', dataset: { name } },
      h('label', { for: id }, meta.label, h('span', { class: 'req ' + (req ? 'must' : 'opt') }, req ? 'Wajib' : 'Opsional')),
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
      actionNote.textContent = 'LLM mengekstrak atribut dari dokumen; data yang tidak disebut diasumsikan nilai tipikal.';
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
    return h('div', null, demoBox, h('div', { class: 'stack' }, h('div', null, fileInput, drop, filesUl),
      h('div', { class: 'field' }, h('label', { for: 'paste' }, 'Atau tempel teks'), pasteTa), counter));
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
  let timer = null;
  async function run() {
    if (S.busy) return;
    let payload;
    if (S.mode === 'form') {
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
      payload = { features: out, use_llm: S.useLlm };
    } else {
      const text = buildReport();
      if (!text.trim()) { clear(resultBox).append(errorBox({ message: 'Unggah minimal satu berkas atau tempel teks dokumen dulu.' })); return; }
      if (text.length > MAX_CHARS) { clear(resultBox).append(errorBox({ message: `Teks ${fmtNum(text.length)} karakter, melebihi batas ${fmtNum(MAX_CHARS)}. Kurangi berkas atau potong teks.` })); return; }
      payload = { report_text: text, use_llm: true };
    }
    S.busy = true; submit.disabled = true; submit.textContent = 'Sedang menilai...';
    showProgress(payload);
    try {
      const res = await api.assess(payload);
      stopProgress();
      renderResult(res);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.dispatchEvent(new Event('nw:health'));
    } catch (err) {
      stopProgress();
      const extra = err.status === 503 ? h('div', { class: 'small', style: 'margin-top:6px' },
        S.mode === 'doc' ? 'Mode dokumen butuh LLM. Gunakan mode form, atau aktifkan LLM di server.' : 'Model production belum tersedia. Buka MLOps lalu jalankan pipeline.') : null;
      clear(resultBox).append(errorBox(err, extra));
    } finally { S.busy = false; submit.disabled = false; submit.textContent = 'Nilai proyek'; }
  }
  function stopProgress() { clearInterval(timer); timer = null; }
  function showProgress(payload) {
    const llm = payload.use_llm;
    const steps = [
      ...(payload.report_text ? ['Mengekstrak 40 atribut dari dokumen'] : ['Memvalidasi 40 atribut proyek']),
      'Menjalankan model ML dan DL, menghitung ensemble dan faktor risiko',
      'Mengambil rujukan dari knowledge base',
      llm ? 'Menyusun memo gate dengan LLM' : 'Menyusun memo gate dari template',
    ];
    const lis = steps.map((s) => h('li', null, h('span', { class: 'mk' }), s));
    const elapsed = h('span', { class: 'tnum' }, '0');
    const note = h('p', { class: 'muted' }, llm ? 'Dengan LLM aktif, proses biasanya 1 sampai 2 menit. Mohon tunggu, halaman tidak perlu dimuat ulang.' : 'Tanpa LLM prosesnya beberapa detik.');
    clear(resultBox).append(h('div', { class: 'panel progress', role: 'status' },
      h('h2', null, 'Menilai proyek...'), h('p', null, 'Berjalan ', elapsed, ' detik. Tahap di bawah adalah perkiraan urutan di server.'), note,
      h('ul', { class: 'prog-steps' }, lis), h('div', { class: 'bar-indet' }, h('i'))));
    const t0 = Date.now();
    const tick = () => {
      const s = (Date.now() - t0) / 1000; elapsed.textContent = Math.floor(s);
      const idx = llm ? Math.min(steps.length - 1, s < 3 ? 0 : s < 6 ? 1 : s < 9 ? 2 : 3) : Math.min(steps.length - 1, Math.floor(s / 1.2));
      lis.forEach((li, i) => { li.className = i < idx ? 'done' : i === idx ? 'active' : ''; if (i < idx) li.firstChild.replaceChildren(icon('check')); });
    };
    tick(); timer = setInterval(tick, 400);
  }

  // ---------- hasil ----------
  function renderResult(res) {
    const p = res.prediction, rec = res.recommendation, ex = res.extraction;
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
        h('div', { class: 'sub' }, `Keyakinan ${pct(p.confidence, 0)} · model ${p.model_version}`)),
      heavy ? h('div', { class: 'screening', role: 'alert' }, icon('warn'), 'Hanya cocok untuk penyaringan awal, bukan keputusan gate.') : null));

    // kelengkapan data (mode form dan dokumen)
    if (ex) {
      const notStated = ex.not_stated_fields || [];
      const isDoc = res.input_mode === 'text';
      const notStatedEl = notStated.length ? h('p', { class: 'small', style: 'margin-top:8px' },
        h('strong', null, `${notStated.length} data tidak disebutkan`),
        ' (dibiarkan kosong, tidak diasumsikan; model membacanya sebagai "tidak disebutkan"): ', notStated.map(labelOf).join(', '), '.') : null;
      if (assumed.length === 0) {
        out.append(h('div', { class: 'complete none' },
          h('h3', null, icon('check'), `0 dari ${TOTAL_FIELDS} data diasumsikan. ${isDoc ? 'Seluruh atribut wajib disebut di dokumen.' : 'Seluruh field terisi dari input.'}`), notStatedEl));
      } else {
        out.append(h('div', { class: 'complete' + (heavy ? ' heavy' : '') },
          h('h3', null, icon('warn'), `${assumed.length} dari ${TOTAL_FIELDS} data diasumsikan`),
          h('p', { class: 'small', style: 'margin-top:4px' }, heavy
            ? 'Terlalu banyak data tidak disebut di dokumen sehingga diisi nilai tipikal data training. Hasil ini hanya cocok untuk penyaringan awal, bukan keputusan gate. Lengkapi dokumen lalu nilai ulang.'
            : isDoc ? 'Data berikut tidak disebut di dokumen dan diisi nilai tipikal data training. Lengkapi dokumen bila ingin hasil yang lebih dapat diandalkan.'
              : 'Field opsional berikut dikosongkan dan diisi nilai tipikal data training. Isi bila datanya tersedia agar hasil lebih akurat.'),
          h('div', { class: 'chips' }, assumed.map((f) => h('span', { class: 'chip' }, labelOf(f)))), notStatedEl));
      }
    }

    // model
    out.append(
      h('div', { class: 'panel' }, h('h2', null, 'Probabilitas per model'), h('div', { class: 'pb' }, agreeBox(p), probsTable(p))),
      h('div', { class: 'panel' }, h('h2', null, 'Faktor penentu risiko'), h('div', { class: 'pb' }, drivers(p))));

    // memo
    out.append(memoPanel(res));

    // fitur
    out.append(h('details', { class: 'panel grp', style: 'padding:0' },
      h('summary', { style: 'padding:12px 18px' }, `Data input yang dipakai model (${Object.keys(res.features).length} field)`),
      h('div', { class: 'pb' }, h('div', { class: 'feat-grid' }, Object.entries(res.features).map(([k, v]) =>
        h('div', { class: assumed.includes(k) ? 'asm' : '' }, h('span', null, labelOf(k)), h('span', { class: 'tnum' }, v == null ? '(kosong)' : String(v))))))));

    clear(resultBox).append(out);
  }
  const WHY = {
    GO: 'Risiko rendah. Proposal dapat dilanjutkan ke klien.',
    GO_BERSYARAT: 'Risiko sedang. Boleh lanjut bila syarat gate di memo dipenuhi.',
    NO_GO: 'Risiko tinggi. Jangan kirim proposal apa adanya: revisi, atau eskalasi ke Dir/Wadir.',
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
        h('div', null, h('div', { class: 'nm' }, d.label), h('div', { class: 'val' }, `Nilai ${d.value}, tipikal ${d.typical_value}`)),
        h('div', { class: 'track', role: 'img', 'aria-label': `${d.label}: ${d.direction}` }, h('i', { class: up ? 'up' : 'down', style: `left:0;width:${Math.max(3, (Math.abs(d.impact) / maxI) * 100)}%` })),
        h('div', { class: 'dirn ' + (up ? 'up' : 'down') }, `${up ? '+' : '-'}${Math.abs(d.impact).toFixed(3)}`, h('small', null, up ? 'menaikkan risiko' : 'menurunkan risiko'))));
    });
    return h('div', null,
      h('p', { class: 'small muted', style: 'margin-bottom:6px' }, 'Perubahan skor risiko bila fitur diganti nilai tipikal data training (occlusion).'),
      sat ? h('p', { class: 'small', style: 'margin-bottom:6px' }, 'Prediksi sudah jenuh (probabilitas mendekati 0 atau 1), sehingga selisih skor kecil.') : null, ul);
  }
  function memoPanel(res) {
    const rec = res.recommendation, r = rec.report;
    const kbEls = {};
    const jump = (id) => { const e = kbEls[id]; if (!e) return; e.open = true; e.classList.add('hl'); e.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => e.classList.remove('hl'), 1800); };
    const srcChips = (arr) => h('div', { class: 'chips', style: 'margin-top:4px' }, (arr || []).map((s) => h('button', { class: 'chip src', title: 'Lihat potongan knowledge base', onclick: () => jump(s) }, s)));

    const llm = rec.generated_by === 'llm';
    const box = h('div', { class: 'panel memo' });
    box.append(h('div', { class: 'ph' }, 'Memo gate',
      h('span', { class: 'badge ' + (llm ? 'info' : 'neutral'), style: 'margin-left:6px' }, llm ? `Disusun LLM${rec.model ? ' · ' + rec.model : ''}` : 'Disusun dari template (tanpa LLM)')));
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
    clear(resultBox).append(h('div', { class: 'panel empty' },
      h('h2', null, 'Belum ada penilaian'),
      h('p', null, 'Isi atribut proyek, atau unggah dokumen marketing, lalu tekan Nilai proyek. Keputusan GO, GO Bersyarat atau NO-GO muncul di sini beserta alasannya.'),
      h('ol', null, h('li', null, 'Form: 40 atribut proyek (32 wajib, 8 opsional) yang diketahui sebelum proyek berjalan.'), h('li', null, 'Dokumen: LLM mengekstrak atribut dari BoQ, KAK/TOR, atau proposal.'), h('li', null, 'Hasil memuat probabilitas ML dan DL, faktor risiko, serta memo mitigasi dengan sumber.'))));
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
