import { api, loadDemoManifest, loadDemoFile } from './api.js';
import { onConfig, inferenceIsDefault, resetConfig, describeChanges, activeProfile, isDirty, offlineChanges, getConfig, PROCESSES, DEFAULT_ID } from './config.js';
import { h, clear, icon, pct, fmtNum, DECISION, CLASS_LABEL, CLASS_COLOR, errorBox } from './util.js';
import { productionVersion, onChange as onRegistry } from './mlops/service.js';
import { cell, word, flipTo, setFlap, reduced, flapButton, DIGITS } from './flap.js';
import { refreshKurs, kursNote, toIdr, toIdrRound, toUsd, fmtRpShort } from './kurs.js';

const MAX_CHARS = 40000;
const MANY_ASSUMED = 10;
const TOTAL_FIELDS = 40;
// Anggaran diisi dalam Rupiah di form; model tetap menerima dolar AS (lihat kurs.js).
const MONEY = 'Project_Budget_USD';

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

// Penjelasan singkat setiap isian: apa yang ditanyakan dan cara mengisinya.
const GROUP_DESC = {
  'Profil Proyek': 'Gambaran umum proyek: jenis, anggaran, durasi, tim, dan waktu mulai.',
  'Kontrak & Pendanaan': 'Bentuk kontrak dengan klien dan dari mana dana proyek berasal.',
  'Klien & Stakeholder': 'Siapa saja pihak yang terlibat dan seberapa aktif mereka mendukung proyek.',
  'Scope & Kompleksitas': 'Seberapa jelas kebutuhan klien dan seberapa rumit pekerjaannya.',
  'Kapabilitas Tim': 'Pengalaman dan ketersediaan tim yang akan mengerjakan proyek.',
  'Teknologi & Dependency': 'Kesiapan teknologi dan ketergantungan pada pihak lain.',
  'Organisasi & Pasar': 'Kematangan proses perusahaan dan kondisi pasar di sekitar proyek.',
};
const DESC = {
  Project_Type: 'Bidang utama pekerjaan proyek.',
  Project_Budget_USD: 'Nilai total proyek dalam Rupiah, sesuai rincian biaya. Sistem mengonversinya ke dolar AS dengan kurs terbaru, karena data pembanding memakai dolar AS.',
  Estimated_Timeline_Months: 'Perkiraan lama pengerjaan dari mulai sampai serah terima, dalam bulan.',
  Team_Size: 'Jumlah orang yang direncanakan terlibat di tim proyek.',
  Methodology_Used: 'Cara kerja yang akan dipakai untuk mengelola pengerjaan.',
  Priority_Level: 'Seberapa penting proyek ini bagi klien atau perusahaan.',
  Project_Start_Month: 'Bulan rencana proyek dimulai: 1 = Januari, 12 = Desember.',
  Seasonal_Risk_Factor: '1 berarti normal. Di atas 1 berarti proyek mulai di periode yang rawan, misalnya akhir tahun.',
  Contract_Type: 'Harga tetap berarti risiko biaya lebih banyak ditanggung perusahaan.',
  Funding_Source: 'Asal dana proyek.',
  Client_Experience_Level: 'Seberapa sering klien ini sudah bekerja sama dengan perusahaan.',
  Stakeholder_Count: 'Jumlah pihak di sisi klien dan internal yang perlu dilibatkan atau memberi persetujuan.',
  Stakeholder_Engagement_Level: 'Seberapa aktif stakeholder hadir dan memberi masukan.',
  Key_Stakeholder_Availability: 'Seberapa mudah pengambil keputusan utama ditemui saat dibutuhkan.',
  Executive_Sponsorship: 'Seberapa kuat dukungan pimpinan untuk proyek ini.',
  Requirement_Stability: 'Apakah kebutuhan klien sudah jelas, atau masih sering berubah.',
  Complexity_Score: '1 berarti sangat sederhana, 10 berarti sangat kompleks.',
  Integration_Complexity: 'Seberapa rumit sistem ini harus terhubung dengan sistem lain: 1 mudah, 10 sangat rumit.',
  Documentation_Quality: 'Kelengkapan dokumen kebutuhan dan teknis yang tersedia dari klien.',
  Regulatory_Compliance_Level: 'Seberapa banyak aturan atau regulasi yang wajib dipatuhi.',
  Data_Security_Requirements: 'Seberapa ketat perlindungan data yang diminta.',
  Team_Experience_Level: 'Rata-rata pengalaman anggota tim di proyek sejenis.',
  Project_Manager_Experience: 'Tingkat pengalaman project manager yang ditunjuk.',
  Past_Similar_Projects: 'Berapa proyek serupa yang pernah dikerjakan perusahaan.',
  Previous_Delivery_Success_Rate: 'Porsi proyek sebelumnya yang selesai sesuai rencana: 0,8 berarti 80%.',
  Resource_Availability: 'Porsi kebutuhan orang dan alat yang benar-benar tersedia: 1 berarti tersedia penuh.',
  Resource_Contention_Level: 'Seberapa sering anggota tim juga dibutuhkan proyek lain pada waktu yang sama.',
  Team_Colocation: 'Apakah tim bekerja di satu lokasi atau jarak jauh.',
  Geographical_Distribution: '1 berarti satu kota, 5 berarti tersebar di banyak wilayah.',
  Technology_Familiarity: 'Seberapa dikenal teknologi yang akan dipakai oleh tim.',
  Tech_Environment_Stability: 'Kondisi sistem dan infrastruktur yang sudah ada di sisi klien.',
  External_Dependencies_Count: 'Jumlah vendor atau pihak luar yang hasil kerjanya dibutuhkan proyek.',
  Cross_Functional_Dependencies: 'Jumlah divisi internal lain yang harus ikut bekerja.',
  Vendor_Reliability_Score: 'Rekam jejak vendor yang terlibat: 0 tidak andal, 1 sangat andal.',
  Org_Process_Maturity: 'Seberapa baku dan terukur proses kerja perusahaan.',
  Change_Control_Maturity: 'Seberapa tertib permintaan perubahan dicatat dan disetujui.',
  Risk_Management_Maturity: 'Seberapa rutin risiko proyek dicatat dan dipantau.',
  Organizational_Change_Frequency: 'Seberapa sering terjadi perubahan organisasi seperti restrukturisasi. Angka lebih besar berarti lebih sering.',
  Market_Volatility: 'Gejolak pasar klien: 0 stabil, 1 sangat bergejolak.',
  Industry_Volatility: 'Seberapa cepat kondisi industri klien berubah.',
};

// Contoh pengisian form (nilai mengikuti docs/api.md)
export const SAMPLE_RISKY = {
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
        h('li', { class: 'now', 'aria-current': 'step' }, h('b', { class: 'gs' }, 'Gate'), 'Persetujuan pimpinan'),
        h('li', null, 'Pengajuan ke klien'))),
  );

  // Ringkasan konfigurasi inferensi (hanya dashboard teknis; halaman publik selalu memakai bawaan).
  const cfgBar = h('section', { class: 'cfg-bar tech', 'aria-live': 'polite' });
  root.append(cfgBar);
  const CFG_LABELS = { ...CLASS_LABEL, GO: 'GO', GO_BERSYARAT: 'GO Bersyarat', NO_GO: 'NO-GO' };
  function drawCfgBar() {
    const dflt = inferenceIsDefault(), prof = activeProfile(), dirty = isDirty();
    const nOff = offlineChanges().length;
    const atBase = prof.id === DEFAULT_ID && !dirty;
    const model = h('span', { class: 'cfg-m' });
    productionVersion().then((v) => { model.textContent = `Model ${v}`; }, () => { model.textContent = 'Model v001'; });
    clear(cfgBar).append(
      h('span', { class: 'cfg-l' }, 'Profil konfigurasi'),
      h('span', { class: 'cfg-p' }, prof.name, dirty ? h('small', null, 'belum disimpan') : null),
      model,
      dflt ? h('span', { class: 'cfg-v' }, `Parameter inferensi bawaan${nOff ? `; ${nOff} parameter training/MLOps diubah, berlaku saat retraining berikutnya` : ''}`)
        : h('span', { class: 'cfg-v changed' }, 'Diubah: ' + describeChanges(undefined, CFG_LABELS).join('; ')),
      h('span', { class: 'cfg-a' },
        h('a', { class: 'btn sm', href: '#/modeling' }, 'Ubah konfigurasi'),
        atBase ? null : h('button', { class: 'btn sm', onclick: () => resetConfig() }, 'Kembali ke bawaan')));
  }
  let hasResult = false, resultPub = null;
  // Halaman publik dan dashboard teknis memakai tampilan yang sama. Saat berpindah, perkiraan dihitung ulang
  // dengan konfigurasi halaman tujuan, dan hasil yang dibuat dengan konfigurasi kustom tidak ikut terbawa.
  window.addEventListener('hashchange', () => {
    if (dlg.open) dlg.close();
    const pub = document.body.classList.contains('public');
    if (hasResult && resultPub !== pub && !inferenceIsDefault()) showEmpty();
    scheduleLive();
  });
  // Hanya bagian inference yang memengaruhi hasil di browser; parameter training/backend tidak.
  const infKey = () => { const c = getConfig(); return JSON.stringify(PROCESSES.map((p) => c[p].inference)); };
  let lastInf = null;
  api.health().then(() => {
    drawCfgBar(); lastInf = infKey();
    onRegistry((w) => { if (w === 'registry') drawCfgBar(); });
    onConfig(() => {
      drawCfgBar();
      const k = infKey();
      if (k === lastInf) return;
      lastInf = k; scheduleLive();
      if (hasResult && !resultBox.querySelector('.stale')) resultBox.prepend(h('div', { class: 'alert info stale tech', role: 'status' }, icon('info'),
        h('span', null, 'Konfigurasi berubah setelah penilaian ini. Tekan Nilai proyek lagi untuk memakai konfigurasi baru.')));
    });
  });

  const liveBox = h('div', { class: 'live', 'aria-live': 'polite', hidden: true });
  let liveT = 0, lastScore = null, livePub = null;
  const inputPanel = h('section', { class: 'panel input-panel', 'aria-label': 'Input penilaian' });
  const resultBox = h('section', { class: 'result-box', 'aria-label': 'Hasil penilaian', 'aria-live': 'polite' });
  root.append(h('div', { class: 'gate' }, inputPanel, resultBox));

  // Hasil penilaian tampil di pop up "Pemeriksaan gate"; strip di bawah form membukanya lagi.
  const dlg = h('dialog', { class: 'bp', 'aria-labelledby': 'bp-t' });
  document.body.append(dlg);
  dlg.addEventListener('close', () => document.documentElement.classList.remove('bp-open'));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  function openResult() {
    if (dlg.open || !dlg.firstChild) return;
    dlg.showModal();
    document.documentElement.classList.add('bp-open');
  }
  const errArea = h('div', { class: 'act-err', hidden: true });
  const showErr = (node) => { clear(errArea).append(node); errArea.hidden = false; };
  const clearErr = () => { if (!errArea.hidden) { errArea.hidden = true; clear(errArea); } };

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
    errArea, liveBox, submit, actionNote));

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
    clearErr();
    if (m === 'doc') { S.useLlm = true; llmChk.checked = true; updateHint(); }
    refreshNote(); scheduleLive();
  }
  tabs.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { setMode(S.mode === 'form' ? 'doc' : 'form'); (S.mode === 'form' ? tabForm : tabDoc).focus(); }
  });

  // ---------- form ----------
  function setVal(name, v) {
    S.values[name] = v;
    const el = fieldEls[name];
    if (el) el.value = v == null ? '' : name === MONEY ? toIdrRound(v) : v;
    syncers[name]?.();
  }
  function typicalValues() {
    const v = {};
    for (const [k, d] of Object.entries(S.schema.numeric)) v[k] = d.typical >= 1000 ? Math.round(d.typical) : d.typical;
    // Isian opsional yang boleh kosong juga diisi nilai paling umum: proyek rata-rata, bukan proyek yang datanya kosong.
    for (const [k, d] of Object.entries(S.schema.ordinal)) v[k] = d.typical;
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
      h('p', { class: 'quick-n' }, `Ubah isian sesuai proyek Anda: ${nReq} isian wajib, ${nOpt} boleh dikosongkan. Perkiraan risiko di bawah berubah setiap kali isian diubah, dan data tidak dikirim ke server.`)));
    groupCnt.length = 0;
    S.schema.groups.forEach((g, i) => {
      const grid = h('div', { class: 'fields' });
      g.fields.forEach((name) => grid.append(buildField(name)));
      const opt = g.fields.filter((n) => !isRequired(n)).length;
      const cnt = h('span', { class: 'cnt', dataset: { g: i } });
      wrap.append(h('details', { class: 'grp', open: true }, h('summary', null,
        h('span', { class: 'gn' }, String(i + 1)), h('span', { class: 'gt' }, g.title), cnt),
        GROUP_DESC[g.title] ? h('p', { class: 'gdesc' }, GROUP_DESC[g.title]) : null, grid));
      groupCnt.push({ el: cnt, fields: g.fields });
    });
    queueMicrotask(markValid);
    return wrap;
  }
  const groupCnt = [];
  const metaOf = (name) => S.schema.numeric[name] || S.schema.ordinal[name] || S.schema.nominal[name];
  const isRequired = (name) => metaOf(name).required !== false;
  const syncers = {};
  // posisi slider 0..1000; rentang lebar memakai skala log supaya nilai kecil tetap mudah diatur
  function sliderMap(meta, typical) {
    const span = meta.max - meta.min, log = span >= 50;
    const step = span <= 2 ? 0.01 : (span <= 20 && !Number.isInteger(typical)) ? 0.1 : (span > 1e6 ? 1000 : 1);
    const round = (v) => Math.min(meta.max, Math.max(meta.min, Math.round(v / step) * step));
    const toPos = (v) => { const t = Math.min(1, Math.max(0, (v - meta.min) / span)); return Math.round(1000 * (log ? Math.log1p(t * span) / Math.log1p(span) : t)); };
    const fromPos = (p) => { const t = p / 1000; return +round(meta.min + (log ? Math.expm1(t * Math.log1p(span)) : t * span)).toFixed(step < 1 ? 2 : 0); };
    return { toPos, fromPos };
  }
  function buildField(name) {
    const sc = S.schema;
    const id = 'f-' + name;
    const req = isRequired(name);
    const meta = metaOf(name);
    let ctl, extra = null, hint = null, wide = false, moneyNote = null;
    if (sc.numeric[name]) {
      const money = name === MONEY;
      const shown = (usd) => (usd == null ? '' : money ? toIdrRound(usd) : usd);
      ctl = h('input', { id, type: 'number', step: 'any', min: money ? toIdr(meta.min) : meta.min, max: money ? toIdr(meta.max) : meta.max, inputmode: money ? 'numeric' : 'decimal', value: shown(S.values[name]) });
      if (money) ctl.classList.add('money');
      if (!req) ctl.placeholder = 'Boleh dikosongkan';
      hint = money ? `${fmtRpShort(toIdr(meta.min))} – ${fmtRpShort(toIdr(meta.max))}` : `${fmtNum(meta.min)} – ${fmtNum(meta.max)}`;
      const m = sliderMap(meta, meta.typical);
      const rng = h('input', { type: 'range', class: 'rng', min: 0, max: 1000, step: 1, 'aria-label': `${money ? 'Anggaran proyek' : meta.label} (geser)` });
      const rp = money ? h('div', { class: 'rp-out tnum', 'aria-live': 'polite' }) : null;
      const sync = () => {
        const v = ctl.value === '' ? meta.typical : (S.values[name] ?? meta.typical);
        rng.value = m.toPos(v); rng.classList.toggle('empty', ctl.value === '');
        if (rp) rp.textContent = ctl.value === '' ? '' : `${fmtRpShort(Number(ctl.value))} · setara USD ${fmtNum(S.values[name])}`;
      };
      rng.addEventListener('input', () => { const v = m.fromPos(Number(rng.value)); ctl.value = shown(v); S.values[name] = v; sync(); markValid(); });
      ctl.addEventListener('input', () => { S.values[name] = ctl.value === '' ? null : money ? toUsd(Number(ctl.value)) : Number(ctl.value); sync(); markValid(); });
      syncers[name] = sync; sync();
      extra = rng;
      if (money) moneyNote = [rp, h('div', { class: 'kurs' }, kursNote())];
    } else {
      ctl = h('select', { id, hidden: true, tabindex: -1 });
      const opts = [...(req ? [] : [{ v: '', t: meta.nullable ? 'Tidak disebutkan' : 'Kosongkan' }]), ...meta.levels.map((l) => ({ v: l, t: lvl(l) }))];
      opts.forEach((o) => ctl.append(h('option', { value: o.v }, o.t)));
      if (req) ctl.prepend(h('option', { value: '' }, 'Pilih...'));
      ctl.value = S.values[name] == null ? '' : S.values[name];
      ctl.addEventListener('change', () => { S.values[name] = ctl.value === '' ? null : ctl.value; markValid(); });
      const btns = opts.map((o) => {
        const b = h('button', { type: 'button', class: 'opt' + (o.v === '' ? ' none' : ''), role: 'radio', onclick: () => { ctl.value = o.v; ctl.dispatchEvent(new Event('change')); sync(); } }, o.t);
        b.dataset.v = o.v; return b;
      });
      const chips = h('div', { class: 'opts', role: 'radiogroup', 'aria-labelledby': id + '-l' }, btns);
      const sync = () => {
        let any = false;
        btns.forEach((b) => { const on = b.dataset.v === (ctl.value ?? ''); any ||= on; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
        if (!any && btns[0]) btns[0].tabIndex = 0;
      };
      chips.addEventListener('keydown', (e) => {
        const k = e.key; if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(k)) return;
        e.preventDefault(); e.stopPropagation();
        const i = btns.indexOf(document.activeElement), d = (k === 'ArrowRight' || k === 'ArrowDown') ? 1 : -1;
        const n = btns[(i + d + btns.length) % btns.length]; n.click(); n.focus();
      });
      syncers[name] = sync; sync();
      extra = chips;
      wide = opts.reduce((a, o) => a + o.t.length, 0) > 30;
    }
    if (req) { ctl.required = true; ctl.setAttribute('aria-required', 'true'); }
    if (DESC[name]) (sc.numeric[name] ? ctl : extra).setAttribute('aria-describedby', id + '-q');
    fieldEls[name] = ctl;
    const isNum = !!sc.numeric[name];
    return h('div', { class: 'field' + (wide ? ' wide' : '') + (isNum ? ' num' : ' cat'), dataset: { name } },
      h('label', isNum ? { for: id } : { id: id + '-l' }, name === MONEY ? 'Anggaran proyek (Rupiah)' : meta.label, req ? null : h('span', { class: 'req opt' }, 'opsional')),
      DESC[name] ? h('p', { class: 'q', id: id + '-q' }, DESC[name]) : null,
      isNum ? h('div', { class: 'numrow' }, ctl, extra) : [ctl, extra],
      moneyNote,
      h('div', { class: 'hint' }, hint ? h('div', null, hint) : null, h('div', { class: 'src' }, `Sumber: ${meta.source}`)));
  }
  // nilai tidak valid: kosong pada field wajib, atau di luar rentang (field opsional boleh kosong)
  function fieldProblem(name) {
    const m = metaOf(name), v = S.values[name] ?? null, num = !!S.schema.numeric[name];
    if (name === MONEY && ((v == null || Number.isNaN(v)) ? isRequired(name) : (v < m.min || v > m.max))) return `Anggaran proyek: isi ${fmtRpShort(toIdr(m.min))} sampai ${fmtRpShort(toIdr(m.max))}`;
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
    if (!errArea.hidden && S.mode === 'form' && !collectForm().bad.length) clearErr();
    scheduleLive();
  }
  function scheduleLive() { clearTimeout(liveT); liveT = setTimeout(updateLive, 120); }
  async function updateLive() {
    if (S.mode !== 'form' || !S.schema) { liveBox.hidden = true; return; }
    const pub = document.body.classList.contains('public');
    if (pub !== livePub) { lastScore = null; livePub = pub; }
    liveBox.hidden = false;
    const { out, bad } = collectForm();
    if (bad.length) {
      liveBox.className = 'live';
      clear(liveBox).append(h('div', { class: 'live-top' }, h('span', { class: 'live-l' }, 'Perkiraan langsung'),
        h('span', { class: 'live-msg' }, `Lengkapi ${bad.length} isian wajib dulu`)));
      lastScore = null; return;
    }
    try {
      const { features } = await api.featuresComplete(out);
      const p = await api.ensembleDecide(features);
      const sc = p.risk_score.ensemble, d = DECISION[p.decision];
      const delta = lastScore == null ? 0 : sc - lastScore; lastScore = sc;
      liveBox.className = 'live ' + d.cls;
      clear(liveBox).append(
        h('div', { class: 'live-top' }, h('span', { class: 'live-l' }, 'Perkiraan langsung'),
          Math.abs(delta) >= 0.005 ? h('span', { class: 'live-delta ' + (delta > 0 ? 'up' : 'down') }, `${delta > 0 ? '▲ risiko naik' : '▼ risiko turun'} ${fmt2(Math.abs(delta))}`) : null,
          h('span', { class: 'live-d' }, d.label), h('span', { class: 'live-s tnum' }, fmt2(sc))),
        h('div', { class: 'live-bar' }, h('i', { style: `width:${Math.round(sc * 100)}%` })));
    } catch { liveBox.hidden = true; }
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
    } catch (err) { showErr(errorBox(err)); }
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

  const FLAP_TEXT = { waiting: 'MENUNGGU', running: 'BERJALAN', done: 'SELESAI', failed: 'GAGAL', skipped: 'DILEWATI', unavailable: 'TIDAK ADA' };
  const FLAP_TONE = { waiting: 'dim', failed: 'nogo', skipped: 'dim', unavailable: 'dim' };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // Setiap tahap tampil minimal sebentar supaya urutan pemeriksaan terbaca; waktu yang dicatat tetap waktu proses asli.
  const pace = () => wait(reduced() ? 0 : 260);
  const RELOAD = 'Penilaian tidak dapat dijalankan. Muat ulang halaman, lalu nilai ulang.';

  function createChecks(defs) {
    const pub = document.body.classList.contains('public');
    const st = defs.map((d) => ({ ...d, status: 'waiting', ms: 0, t0: 0, summary: '' }));
    const rows = {};
    const total = h('span', { class: 'bp-tot tnum tech' });
    const list = h('ol', { class: 'bp-checks', 'aria-label': 'Tahapan pemeriksaan' });
    st.forEach((d) => {
      const r = {
        li: h('li'), lab: h('span', { class: 'ck-l' }, pub ? d.pub : d.label), sr: h('span', { class: 'sr' }),
        flap: cell('MENUNGGU', { wide: true, tone: 'dim' }), t: h('span', { class: 'ck-t tnum tech' }), res: h('span', { class: 'ck-r tech' }),
        why: h('span', { class: 'ck-r ck-p pub-only' }),
      };
      r.li.append(h('span', { class: 'ck-a' }, r.lab, h('span', { class: 'ck-w tech' }, d.where)), h('span', { class: 'ck-s' }, r.sr, r.flap), r.t, r.res, r.why);
      rows[d.key] = r; list.append(r.li);
    });
    const t0 = performance.now();
    const by = (key) => st.find((d) => d.key === key);

    function draw(d) {
      const r = rows[d.key];
      r.li.className = `s-${d.status}`;
      if (!pub) r.lab.textContent = d.label;
      r.sr.textContent = STATUS_TEXT[d.status];
      if ((r.flap._goal?.text ?? 'MENUNGGU') !== FLAP_TEXT[d.status]) flipTo(r.flap, FLAP_TEXT[d.status], { tone: FLAP_TONE[d.status] || '', steps: 1, dur: 110 });
      const ms = d.status === 'running' ? performance.now() - d.t0 : d.ms;
      r.t.textContent = ['running', 'done', 'failed'].includes(d.status) ? fmtSec(ms) : '';
      r.res.textContent = d.summary;
      r.why.textContent = d.status === 'failed' ? d.fail : d.status === 'unavailable' ? d.na : '';
    }
    const tick = () => {
      st.forEach((d) => { if (d.status === 'running') draw(d); });
      total.textContent = `Berjalan ${fmtSec(performance.now() - t0)}`;
    };
    st.forEach(draw);
    const live = setInterval(tick, 100); tick();

    return {
      el: list, total,
      relabel(key, label) { const d = by(key); d.label = label; draw(d); },
      async run(key, fn, summarize) {
        const d = by(key);
        d.status = 'running'; d.t0 = performance.now(); draw(d);
        try {
          const [res] = await Promise.all([fn().then((x) => { d.ms = performance.now() - d.t0; return x; }), pace()]);
          d.status = 'done'; d.summary = summarize(res); draw(d);
          return res;
        } catch (err) {
          d.ms = performance.now() - d.t0; d.status = err.unavailable ? 'unavailable' : 'failed'; d.summary = err.unavailable ? err.short : (err.message || 'Gagal'); draw(d);
          throw err;
        }
      },
      finish() {
        clearInterval(live);
        st.forEach((d) => { if (d.status === 'waiting') { d.status = 'skipped'; draw(d); } });
        const failed = st.some((d) => d.status === 'failed');
        total.textContent = `${failed ? 'Berhenti' : 'Selesai'} dalam ${fmtSec(performance.now() - t0)}`;
      },
    };
  }

  // Keputusan besar di pop up: flap berputar melewati semua status sampai berhenti di keputusan.
  const DEC_FLAP = { GO: 'GO', GO_BERSYARAT: 'GO BERSYARAT', NO_GO: 'NO-GO' };
  const DEC_DRUM = ['MENILAI', 'GO', 'GO BERSYARAT', 'NO-GO'];
  function verdictBlock() {
    const dec = cell('MENILAI', { wide: true, tone: 'dim' });
    const sc = word('-,--');
    const live = h('p', { class: 'sr', 'aria-live': 'polite' });
    const why = h('p', { class: 'bp-why' }, 'Keputusan muncul setelah semua pemeriksaan selesai.');
    const meta = h('p', { class: 'bp-meta' });
    const screen = h('p', { class: 'bp-screen', hidden: true }, icon('warn'), h('span', null, 'Hanya cocok untuk penyaringan awal, bukan keputusan gate.'));
    const el = h('div', { class: 'bp-ver', role: 'group', 'aria-label': 'Keputusan gate' },
      h('div', { class: 'bp-dec' }, h('span', { class: 'pk' }, 'Keputusan gate'), dec),
      h('div', { class: 'bp-sc' }, h('span', { class: 'pk' }, 'Skor risiko'), sc),
      h('div', { class: 'bp-txt' }, live, why, meta), screen);
    return {
      el,
      async show(p, heavy) {
        const d = DECISION[p.decision], s = p.risk_score.ensemble.toFixed(2).replace('.', ',');
        sc.cells.forEach((c, i) => (s[i] === ',' ? setFlap(c, ',') : flipTo(c, s[i], { drum: DIGITS, steps: 6, dur: 64, delay: i * 70 })));
        await flipTo(dec, DEC_FLAP[p.decision], { tone: d.cls, drum: DEC_DRUM, steps: 4, dur: 120 });
        live.textContent = `Keputusan gate: ${d.label}. Skor risiko ${s}.`;
        why.textContent = WHY[p.decision];
        meta.replaceChildren(`Tingkat risiko ${CLASS_LABEL[p.label] || p.label} · keyakinan ${pct(p.confidence, 0)}`, h('span', { class: 'tech' }, ` · model ${p.model_version}`));
        screen.hidden = !heavy;
        el.classList.add(d.cls);
      },
      fail() {
        flipTo(dec, 'GAGAL', { tone: 'dim', steps: 1 });
        live.textContent = 'Penilaian gagal.';
        why.textContent = 'Penilaian berhenti sebelum keputusan tersedia. Keterangannya ada di bawah.';
      },
    };
  }
  function drawLast(p, name) {
    const d = DECISION[p.decision];
    const pub = document.body.classList.contains('public');
    const flap = cell(DEC_FLAP[p.decision], { wide: true, tone: d.cls });
    flap.setAttribute('aria-hidden', 'true');
    clear(resultBox).append(h('div', { class: 'last ' + d.cls },
      h('span', { class: 'last-l' }, 'Hasil terakhir'),
      h('span', { class: 'last-d' }, h('span', { class: 'sr' }, d.label), flap),
      h('span', { class: 'last-s tnum' }, `Skor risiko ${fmt2(p.risk_score.ensemble)}`),
      name ? h('span', { class: 'last-n' }, name) : null,
      pub ? flapButton(h('button', { class: 'fbtn sm', type: 'button', onclick: openResult }, h('span', { class: 'bl' }, 'Lihat hasil')))
        : h('button', { class: 'btn sm', type: 'button', onclick: openResult }, 'Lihat hasil')));
  }
  const endBar = () => h('div', { class: 'bp-end' },
    flapButton(h('button', { class: 'fbtn ink', type: 'button', onclick: () => dlg.close() }, h('span', { class: 'bl' }, 'Tutup'))));

  const modelSummary = (r) => {
    const top = r.proba[r.label];
    return `${r.label} ${pct(top, 1)} · skor risiko ${fmt2(r.risk_score)}`;
  };

  async function run() {
    if (S.busy) return;
    clearErr();
    const isDoc = S.mode === 'doc';
    let formFeatures = null, text = null;
    if (!isDoc) {
      const { out, bad, first } = collectForm();
      if (bad.length) {
        markValid();
        showErr(h('div', { class: 'alert err', role: 'alert' }, icon('alert'),
          h('div', null, h('strong', null, `Form belum lengkap: ${bad.length} isian wajib perlu diperbaiki`),
            h('ul', { class: 'plain', style: 'margin:4px 0 0;padding-left:18px' }, bad.slice(0, 4).map((b) => h('li', null, b)),
              bad.length > 4 ? h('li', null, `dan ${bad.length - 4} isian lainnya`) : null))));
        const el = fieldEls[first];
        el.closest('details')?.setAttribute('open', '');
        const fx = el.hidden ? el.closest('.field').querySelector('.opt') : el; fx.scrollIntoView({ block: 'center', behavior: 'smooth' }); fx.focus({ preventScroll: true });
        return;
      }
      formFeatures = out;
    } else {
      text = buildReport();
      if (!text.trim()) { showErr(errorBox({ message: 'Unggah minimal satu berkas atau tempel teks dokumen dulu.' })); return; }
      if (text.length > MAX_CHARS) { showErr(errorBox({ message: `Teks ${fmtNum(text.length)} karakter, melebihi batas ${fmtNum(MAX_CHARS)}. Kurangi berkas atau potong teks.` })); return; }
    }
    const useLlm = isDoc ? true : S.useLlm;
    S.busy = true; submit.disabled = true; submit.textContent = 'Sedang menilai...';

    const checks = createChecks([
      isDoc
        ? { key: 'prep', label: 'GenAI · Ekstraksi dokumen', pub: 'Membaca dokumen proyek', where: 'genai/extractor.py · rekaman Qwen lokal',
          fail: 'Dokumen ini belum dapat dibaca di situs demo. Pilih salah satu dari 3 dokumen contoh, lalu nilai ulang.' }
        : { key: 'prep', label: 'Preprocessing · Lengkapi isian opsional', pub: 'Melengkapi data proyek', where: 'js/model/preprocessing.js',
          fail: 'Data proyek tidak dapat diproses. Periksa isian, lalu nilai ulang.' },
      { key: 'ml', label: 'ML · Logistic Regression', pub: 'Penilaian risiko pertama', where: 'js/model/ml.js', fail: RELOAD },
      { key: 'dl', label: 'DL · MLP (PyTorch)', pub: 'Penilaian risiko kedua', where: 'js/model/dl.js', fail: RELOAD },
      { key: 'ens', label: 'Ensemble · Keputusan gate', pub: 'Menggabungkan penilaian jadi keputusan', where: 'js/model/ensemble.js', fail: RELOAD },
      { key: 'memo', label: 'GenAI · Memo gate (RAG)', pub: 'Menyusun memo mitigasi', where: isDoc ? 'genai/recommender.py · rekaman Qwen lokal' : 'genai/recommender.py · butuh LLM lokal',
        fail: 'Memo gagal disusun. Keputusan gate tetap berlaku; nilai ulang untuk mendapatkan memo.',
        na: 'Memo lengkap tersedia untuk dokumen contoh di tab Dari dokumen. Keputusan dan penyebab utama di bawah sudah dapat dipakai.' },
    ]);
    const ver = verdictBlock();
    const area = h('div', { class: 'bp-body' }, h('p', { class: 'bp-wait' }, 'Rincian hasil muncul setelah keputusan gate tersedia.'));
    const proj = h('span', { class: 'bp-proj' }, isDoc ? 'Dokumen proyek' : 'Data proyek dari form');
    clear(dlg).append(
      h('div', { class: 'bp-top' }, h('h2', { id: 'bp-t' }, 'Pemeriksaan gate'), proj,
        h('div', { class: 'bp-r' }, checks.total, h('button', { class: 'bp-x', type: 'button', 'aria-label': 'Tutup hasil penilaian', onclick: () => dlg.close() }, icon('x')))),
      h('div', { class: 'bp-dark' }, checks.el, ver.el),
      area);
    dlg.scrollTop = 0;
    openResult();

    try {
      // tahap 1: ekstraksi dokumen (GenAI) atau pelengkapan field form
      const prep = isDoc
        ? await checks.run('prep', () => api.genaiExtract(text),
          (r) => `${TOTAL_FIELDS} atribut, ${r.extraction.assumed_fields.length} diasumsikan${r.model ? ' · ' + r.model : ''}`)
        : await checks.run('prep', () => api.featuresComplete(formFeatures),
          (r) => `${TOTAL_FIELDS} atribut, ${r.extraction.assumed_fields.length} diasumsikan`);
      const { features, extraction } = prep;
      if (extraction?.project_name) proj.textContent = extraction.project_name;

      // ML dan DL: dua panggilan terpisah, dijalankan paralel
      await Promise.all([
        checks.run('ml', () => api.mlPredict(features), modelSummary).then((r) => checks.relabel('ml', `ML · ${r.algorithm}`)),
        checks.run('dl', () => api.dlPredict(features), modelSummary).then((r) => checks.relabel('dl', `DL · ${r.algorithm}`)),
      ]);

      // ensemble: menghitung ulang ML + DL dari fitur lalu memutuskan
      const prediction = await checks.run('ens', () => api.ensembleDecide(features),
        (p) => `${DECISION[p.decision].label} · skor risiko ${fmt2(p.risk_score.ensemble)} · ML dan DL ${p.models_agree ? 'sepakat' : 'berbeda pendapat'}`);
      api.logAssessment(features, prediction);
      await ver.show(prediction, (extraction?.assumed_fields || []).length >= MANY_ASSUMED);
      const memoSlot = h('div');
      const res = { input_mode: isDoc ? 'text' : 'form', features, extraction, prediction };
      clear(area).append(...renderDecision(res, memoSlot), endBar());
      hasResult = true; resultPub = document.body.classList.contains('public');
      drawLast(prediction, extraction?.project_name);
      memoSlot.append(h('div', { class: 'panel memo', role: 'status' }, h('div', { class: 'ph' }, 'Memo gate'),
        h('div', { class: 'memo-wait' }, h('strong', null, 'Memo gate sedang disusun…'),
          h('p', { class: 'small muted' }, 'Memo disusun dengan rujukan praktik manajemen proyek. Keputusan di atas sudah final dan tidak berubah.'),
          h('div', { class: 'bar-indet' }, h('i')))));

      // memo GenAI (RAG): kegagalan di sini tidak membatalkan keputusan
      try {
        const rec = await checks.run('memo', () => api.genaiMemo(features, extraction.assumed_fields, useLlm),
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
      ver.fail();
      clear(area).append(errorBox(err, extra), endBar());
    } finally {
      checks.finish();
      S.busy = false; submit.disabled = false; submit.textContent = 'Nilai proyek';
    }
  }

  // ---------- hasil ----------
  // Mengembalikan elemen-elemen hasil keputusan; memo diisi terpisah di `memoSlot` begitu tahap memo selesai.
  function renderDecision(res, memoSlot) {
    const p = res.prediction, ex = res.extraction;
    const out = h('div', { class: 'stack' });

    const assumed = ex?.assumed_fields || [];
    const heavy = assumed.length >= MANY_ASSUMED;
    // Anggaran dari form diisi dalam Rupiah, jadi ditampilkan kembali dalam Rupiah. Dokumen sudah menyebut
    // kursnya sendiri, jadi nilainya ditampilkan dalam USD seperti hasil ekstraksi, tanpa dikonversi ulang.
    const money = (v) => (res.input_mode === 'form' ? `${fmtRpShort(toIdr(v))} (USD ${fmtNum(v)})` : `USD ${fmtNum(v)}`);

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
      h('div', { class: 'panel' }, h('h2', null, 'Faktor penentu risiko'), h('div', { class: 'pb' }, drivers(p, money))));

    // memo
    out.append(memoSlot);

    // fitur
    out.append(h('details', { class: 'panel grp', style: 'padding:0' },
      h('summary', { style: 'padding:12px 18px' }, `Data proyek yang dinilai (${Object.keys(res.features).length} isian)`),
      h('div', { class: 'pb' }, h('div', { class: 'feat-grid' }, Object.entries(res.features).map(([k, v]) =>
        h('div', { class: assumed.includes(k) ? 'asm' : '' }, h('span', null, labelOf(k)), h('span', { class: 'tnum' }, v == null ? '(kosong)' : k === MONEY ? money(v) : String(v))))))));

    return Array.from(out.childNodes);
  }
  const WHY = {
    GO: 'Risiko rendah. Proposal dapat dilanjutkan ke klien.',
    GO_BERSYARAT: 'Risiko sedang. Boleh lanjut bila syarat gate di memo dipenuhi.',
    NO_GO: 'Risiko tinggi. Proposal tidak disarankan diajukan dalam bentuk saat ini: lakukan revisi atau eskalasikan ke manajemen.',
  };
  function labelOf(name) {
    if (name === MONEY) return 'Anggaran proyek';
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
  function drivers(p, money = (v) => `USD ${fmtNum(v)}`) {
    if (!p.drivers?.length) return h('p', { class: 'muted' }, 'Tidak ada faktor yang dapat dijelaskan.');
    const maxI = Math.max(...p.drivers.map((d) => Math.abs(d.impact)), 1e-9);
    const sat = maxI < 0.005;
    const ul = h('ul', { class: 'drv' });
    p.drivers.forEach((d) => {
      const up = d.impact >= 0;
      ul.append(h('li', null,
        h('div', null, h('div', { class: 'nm' }, d.feature === MONEY ? 'Anggaran proyek' : d.label), h('div', { class: 'val' }, d.feature === MONEY && typeof d.value === 'number'
          ? `Proyek ini: ${money(d.value)} · umumnya: ${money(d.typical_value)}`
          : `Proyek ini: ${lvl(d.value)} · umumnya: ${lvl(d.typical_value)}`)),
        h('div', { class: 'track', role: 'img', 'aria-label': `${d.label}: ${d.direction}` }, h('i', { class: up ? 'up' : 'down', style: `left:0;width:${Math.max(3, (Math.abs(d.impact) / maxI) * 100)}%` })),
        h('div', { class: 'dirn ' + (up ? 'up' : 'down') }, `${up ? '+' : '−'}${Math.abs(d.impact).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`, h('small', null, up ? 'menaikkan risiko' : 'menurunkan risiko'))));
    });
    return h('div', null,
      h('p', { class: 'small muted', style: 'margin-bottom:6px' }, 'Seberapa besar tiap faktor menaikkan atau menurunkan skor risiko dibanding proyek pada umumnya.', h('span', { class: 'tech' }, ' Metode: occlusion terhadap nilai tipikal data latih.')),
      sat ? h('p', { class: 'small', style: 'margin-bottom:6px' }, 'Skor sudah sangat rendah atau sangat tinggi, sehingga pengaruh tiap faktor terlihat kecil.') : null, ul);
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
    if (rec.config_changed || rec.model_changed) pb.append(h('p', { class: 'alert info small', style: 'margin:0 0 12px' }, icon('info'),
      h('span', null, `Memo ini rekaman untuk model v001 dengan konfigurasi bawaan. Keputusan di atas memakai ${[rec.model_changed ? `model ${rec.model_changed}` : null, rec.config_changed ? 'konfigurasi yang Anda ubah' : null].filter(Boolean).join(' dan ')}, jadi isi memo bisa berbeda dengannya.`)));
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
  Promise.all([api.schema(), loadDemoManifest(), refreshKurs()]).then(([schema, manifest]) => {
    S.schema = schema; S.manifest = manifest;
    S.values = typicalValues();
    if (S.mode === 'form') clear(body).append(renderForm());
    drawDemo();
    showEmpty();
  }).catch((err) => { clear(body).append(errorBox(err)); });

  function showEmpty() {
    hasResult = false;
    clear(resultBox);
  }
}

// contoh berisiko rendah (nilai dipilih tangan; diverifikasi terhadap model). Tiga field opsional sengaja kosong;
// keputusan tetap GO bila diisi nilai tipikal.
export const SAMPLE_SAFE = {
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
