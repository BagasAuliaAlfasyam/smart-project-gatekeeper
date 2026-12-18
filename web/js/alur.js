// Alur modelling: satu halaman per langkah (EDA, Preprocessing, Modeling, Evaluasi), lalu Inferensi.
// Semua angka dibaca dari data/modelling.json (scripts/build_web_data.py, dari dataset dan model card v001).
import { h, clear, icon, fmtNum, pct, CLASS_COLOR, CLASS_LABEL } from './util.js';
import { loadEngine } from './engine.js';
import { initConfig, getConfig, defaultConfig, updateConfig, resetConfig, isDefault, onConfig, describeChanges } from './config.js';
import { SAMPLE_RISKY, SAMPLE_SAFE } from './gate.js';

export const STEPS = [
  { id: 'eda', title: 'EDA', next: 'Preprocessing' },
  { id: 'preprocessing', title: 'Preprocessing', next: 'Modeling' },
  { id: 'modeling', title: 'Modeling', next: 'Evaluasi' },
  { id: 'evaluasi', title: 'Evaluasi', next: 'Penilaian proyek' },
];

const CLASSES = ['Low', 'Medium', 'High', 'Critical'];
const f4 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const f3 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fv = (v) => (Number.isNaN(v) ? 'kosong' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 3 }));
const ML_NAMES = { logistic_regression: 'Logistic Regression', hist_gradient_boosting: 'Hist Gradient Boosting', random_forest: 'Random Forest' };
const MODEL_NAMES = { ml: 'ML · Logistic Regression', dl: 'DL · MLP (PyTorch)', ensemble: 'Ensemble' };

let dataP;
const data = () => (dataP ||= fetch('data/modelling.json').then((r) => r.json()));
let engP;
const engine = () => (engP ||= loadEngine('data/model'));

// ---------- komponen kecil ----------
function seg(label, options, value, onChange) {
  const btns = options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === value), dataset: { v } }, t));
  btns.forEach((b) => b.addEventListener('click', () => {
    btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    onChange(b.dataset.v);
  }));
  return h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...btns);
}
function bar(value, max, color) {
  return h('div', { class: 'hbar' }, h('i', { style: `width:${(100 * Math.max(0, value) / max).toFixed(1)}%;background:${color}` }));
}
function stacked(share) {
  return h('div', { class: 'stack100', role: 'img', 'aria-label': CLASSES.map((c) => `${c} ${pct(share[c], 0)}`).join(', ') },
    ...CLASSES.map((c) => h('i', { style: `width:${(share[c] * 100).toFixed(1)}%;background:${CLASS_COLOR[c]}`, title: `${CLASS_LABEL[c]}: ${pct(share[c], 1)}` })));
}
function legend() {
  return h('div', { class: 'legend' }, ...CLASSES.map((c) => h('span', null, h('i', { style: `background:${CLASS_COLOR[c]}` }), CLASS_LABEL[c])));
}
function card(title, note, ...kids) {
  return h('section', { class: 'panel' }, h('div', { class: 'ph' }, h('h2', null, title), note ? h('span', { class: 'sp small muted' }, note) : null),
    h('div', { class: 'pb stack' }, ...kids));
}
function pageHead(title, lead) {
  return h('header', { class: 'phead' }, h('h1', null, title), h('p', null, lead));
}
function stepNav(id) {
  const i = STEPS.findIndex((s) => s.id === id);
  const prev = STEPS[i - 1];
  const nextHref = i < STEPS.length - 1 ? `#/${STEPS[i + 1].id}` : '#/inferensi';
  return h('nav', { class: 'stepnav', 'aria-label': 'Pindah langkah' },
    prev ? h('a', { class: 'btn', href: `#/${prev.id}` }, icon('arrowL'), prev.title) : h('span'),
    h('span', { class: 'small muted hint' }, 'Tombol panah kiri/kanan juga bisa dipakai'),
    h('a', { class: 'btn primary', href: nextHref }, `Lanjut: ${STEPS[i].next}`, icon('arrowR')));
}

// ---------- 1. EDA ----------
const pctI = (v) => `${Math.round(v * 100)}%`;
const num2 = (v) => Number(v).toLocaleString('id-ID', { maximumFractionDigits: 2 });
const MISS_LABEL = { Tech_Environment_Stability: 'Stabilitas lingkungan teknologi', Risk_Management_Maturity: 'Kematangan manajemen risiko', Change_Control_Maturity: 'Kematangan kontrol perubahan' };
const missLab = (c) => MISS_LABEL[c] || c.replaceAll('_', ' ');
function biz(text) { return h('p', { class: 'biz' }, h('b', null, 'Arti bisnis: '), text); }

function pageEDA(d) {
  const { eda } = d;
  const maxCls = Math.max(...Object.values(eda.class_counts));
  const hc = (r) => r.share.High + r.share.Critical;
  const riskyShare = (eda.class_counts.High + eda.class_counts.Critical) / eda.n_rows;
  const tech = Object.fromEntries(eda.by_tech_familiarity.map((r) => [r.level, hc(r)]));
  const contr = eda.by_contract.map(hc);
  const cx = eda.median_by_class.Complexity_Score?.values;
  const ds = eda.median_by_class.Previous_Delivery_Success_Rate?.values;
  const ra = eda.median_by_class.Resource_Availability?.values;
  const [mTop, mTopRate] = Object.entries(eda.missing).sort((a, b) => b[1] - a[1])[0];

  const findings = [
    [pctI(riskyShare), 'proyek berakhir di risiko tinggi atau kritis',
      `Hampir 1 dari 2 proyek bermasalah saat delivery. Penilaian sebelum proposal diajukan punya ruang dampak yang besar: proyek berisiko bisa direvisi, diberi syarat, atau ditolak sebelum perusahaan terikat kontrak.`],
    [`${pctI(tech.New)} vs ${pctI(tech.Expert)}`, 'risiko tinggi pada teknologi baru dibanding teknologi yang dikuasai tim',
      `Risiko ${num2(tech.New / tech.Expert)} kali lipat. Proyek dengan teknologi baru bagi tim perlu syarat tambahan sebelum disetujui, misalnya proof of concept, pelatihan, atau tenaga ahli pendamping.`],
    [cx ? `${num2(cx.Low)} → ${num2(cx.Critical)}` : '-', 'median skor kompleksitas, dari proyek Low ke Critical',
      `Proyek kritis lebih kompleks, punya rekam jejak delivery lebih rendah${ds ? ` (${num2(ds.Low)} → ${num2(ds.Critical)})` : ''}, dan resource lebih terbatas${ra ? ` (${num2(ra.Low)} → ${num2(ra.Critical)})` : ''}. Ketiganya bisa dicek dari dokumen proposal sejak awal.`],
    [`${pctI(Math.min(...contr))}–${pctI(Math.max(...contr))}`, 'proporsi berisiko di semua jenis kontrak',
      'Jenis kontrak hampir tidak membedakan risiko. Satu faktor saja tidak cukup untuk memutuskan; risiko muncul dari kombinasi banyak faktor, dan itulah alasan dipakai model ML dan DL.'],
  ];

  const byBox = h('div');
  const BY = { tech: eda.by_tech_familiarity, contract: eda.by_contract };
  const byNote = h('div');
  const drawBy = (k) => {
    clear(byBox).append(h('table', { class: 'bars' }, h('tbody', null, ...BY[k].map((r) => h('tr', null, h('th', null, r.level),
      h('td', null, stacked(r.share)), h('td', { class: 'r tnum small' }, `${pct(hc(r), 0)} High/Critical`))))));
    clear(byNote).append(k === 'tech'
      ? biz(`semakin asing teknologinya bagi tim, semakin tinggi risikonya (${pctI(tech.Expert)} → ${pctI(tech.Familiar)} → ${pctI(tech.New)}). Kesiapan teknologi layak menjadi syarat persetujuan.`)
      : biz(`perbedaan antarjenis kontrak kecil (${pctI(Math.min(...contr))}–${pctI(Math.max(...contr))}). Jenis kontrak bukan penentu utama risiko.`));
  };
  drawBy('tech');

  const medKeys = Object.keys(eda.median_by_class);
  const medBox = h('div');
  const drawMed = (k) => {
    const m = eda.median_by_class[k];
    const max = Math.max(...CLASSES.map((c) => m.values[c]));
    clear(medBox).append(h('table', { class: 'bars' }, h('tbody', null, ...CLASSES.map((c) => h('tr', null, h('th', null, CLASS_LABEL[c]),
      h('td', null, bar(m.values[c], max, CLASS_COLOR[c])), h('td', { class: 'r tnum' }, fmtNum(m.values[c])))))));
  };
  drawMed(medKeys[0]);

  return [
    pageHead('Memahami data dari sisi bisnis',
      `${fmtNum(eda.n_rows)} proyek simulasi dengan ${eda.n_cols} kolom, masing-masing berlabel tingkat risiko delivery (Low, Medium, High, Critical). Pertanyaannya: faktor apa yang sudah terlihat saat proposal disusun dan menandakan proyek akan bermasalah?`),
    card('Temuan utama', 'untuk pengambil keputusan',
      h('ol', { class: 'findings' }, ...findings.map(([v, k, t]) => h('li', null,
        h('div', { class: 'fv tnum' }, v), h('div', null, h('b', null, k), h('p', null, t)))))),
    h('div', { class: 'grid2' },
      card('Seberapa banyak proyek yang berisiko?', null,
        h('table', { class: 'bars' }, h('tbody', null, ...CLASSES.map((c) => h('tr', null, h('th', null, CLASS_LABEL[c]),
          h('td', null, bar(eda.class_counts[c], maxCls, CLASS_COLOR[c])), h('td', { class: 'r tnum' }, `${fmtNum(eda.class_counts[c])} (${pct(eda.class_counts[c] / eda.n_rows, 0)})`))))),
        biz(`${pctI(riskyShare)} proyek berisiko tinggi atau kritis, dan hanya ${pctI(eda.class_counts.Low / eda.n_rows)} yang benar-benar aman. Karena jumlah tiap kelas tidak seimbang, model dinilai dengan F1 macro, bukan akurasi saja.`)),
      card('Informasi yang sering tidak tercantum', null,
        h('table', { class: 'bars' }, h('tbody', null, ...Object.entries(eda.missing).map(([c, r]) => h('tr', null, h('th', null, missLab(c)),
          h('td', null, bar(r, 1, '#8a8178')), h('td', { class: 'r tnum' }, pct(r, 1)))))),
        biz(`${pctI(mTopRate)} proyek tidak menyebut ${missLab(mTop).toLowerCase()}. Informasi yang tidak tercantum di dokumen dicatat sebagai "tidak disebutkan", bukan ditebak, karena kekosongan itu sendiri bisa menjadi tanda risiko.`))),
    h('div', { class: 'grid2' },
      card('Faktor apa yang membedakan risiko?', null,
        seg('Kelompokkan menurut', [['tech', 'Kesiapan teknologi'], ['contract', 'Jenis kontrak']], 'tech', drawBy),
        byBox, legend(), byNote),
      card('Profil proyek berisiko dibanding proyek aman', 'median',
        seg('Pilih atribut', medKeys.map((k) => [k, eda.median_by_class[k].label]), medKeys[0], drawMed),
        medBox,
        biz('dari Low ke Critical, kompleksitas naik sementara rekam jejak delivery dan ketersediaan resource turun. Tiga hal ini bisa diperiksa sebelum proposal disetujui.'))),
    card('Data yang belum tersedia saat persetujuan', `${eda.runtime_excluded.length} kolom dikeluarkan`,
      h('div', { class: 'chips' }, ...eda.runtime_excluded.map((c) => h('span', { class: 'chip' }, c.replaceAll('_', ' ')))),
      biz('kolom ini baru diketahui setelah proyek berjalan (misalnya turnover tim dan frekuensi change request). Kolom ini tidak dipakai, supaya model hanya menilai dengan informasi yang memang tersedia saat proposal disetujui.')),
    h('p', { class: 'small muted' }, d.source),
  ];
}

// ---------- 2. Preprocessing ----------
async function tryBox() {
  const [eng, idx] = await Promise.all([engine(), fetch('demo/index.json').then((r) => r.json())]);
  const recs = Object.fromEntries(await Promise.all(idx.map(async (p) => [p.id, (await (await fetch(`data/demo/${p.id}.json`)).json()).features])));
  const F = eng.f, L = eng.pre.labels || {}, ml = eng.ml.p;
  const col = Object.fromEntries(F.column_order.map((c, i) => [c, i]));
  const lab = (c) => L[c] || c.replaceAll('_', ' ');
  let proj = idx[idx.length - 1].id, grp = 'ordinal';
  const out = h('div');

  const draw = () => {
    const rec = recs[proj];
    const x = eng.buildFeatures(rec);
    const z = (c) => { const i = col[c]; const v = Number.isNaN(x[i]) ? ml.imputer_median[i] : x[i]; return (v - ml.scaler_mean[i]) / ml.scaler_scale[i]; };
    let head, rows;
    if (grp === 'numeric') {
      head = ['Atribut', 'Nilai mentah', 'Fitur', 'Setelah standardisasi (ML)'];
      rows = F.numeric.map((c) => [lab(c), fv(rec[c] ?? NaN), fv(x[col[c]]), f3(z(c))]);
    } else if (grp === 'ordinal') {
      head = ['Atribut', 'Nilai mentah', 'Kode ordinal', 'Urutan level'];
      rows = Object.entries(F.ordinal).map(([c, lv]) => [lab(c), rec[c] ?? 'tidak disebutkan', fv(x[col[c]]), lv.join(' < ')]);
    } else if (grp === 'missing') {
      head = ['Atribut', 'Nilai mentah', 'Indikator kosong', 'Arti'];
      rows = F.nullable_ordinals.map((c) => { const m = x[col[`${c}_Missing`]]; return [lab(c), rec[c] ?? 'tidak disebutkan', String(m), m ? 'tidak disebutkan di dokumen' : 'disebutkan']; });
    } else if (grp === 'onehot') {
      head = ['Atribut', 'Nilai mentah', 'Kolom bernilai 1', 'Kolom lain'];
      rows = Object.entries(F.nominal).map(([c, lv]) => [lab(c), rec[c] ?? '-', `${c}__${rec[c]}`.replaceAll('_', ' '), `${lv.length - 1} kolom bernilai 0`]);
    } else {
      head = ['Fitur turunan', 'Rumus', 'Hasil', 'Setelah standardisasi (ML)'];
      rows = F.engineered.map((e) => [e.name.replaceAll('_', ' '), `${lab(e.a)} ${e.op === 'div' ? '÷' : '+'} ${lab(e.b)}`, fv(x[col[e.name]]), f3(z(e.name))]);
    }
    clear(out).append(h('div', { class: 'tablewrap' }, h('table', { class: 'tx' },
      h('thead', null, h('tr', null, ...head.map((t, i) => h('th', { class: i === 2 || (i === 3 && grp !== 'ordinal' && grp !== 'missing' && grp !== 'onehot') ? 'r' : '' }, t)))),
      h('tbody', null, ...rows.map((r) => h('tr', null, ...r.map((v, i) => h('td', {
        class: i === 2 || (i === 3 && grp !== 'ordinal' && grp !== 'missing' && grp !== 'onehot') ? 'r tnum' : i === 1 ? 'raw' : i === 3 ? 'small muted' : '',
      }, v))))))));
  };
  draw();
  return h('div', { class: 'stack' },
    h('div', { class: 'ctrl-row' },
      h('label', { class: 'small', for: 'tx-proj' }, 'Proyek contoh'),
      h('select', { id: 'tx-proj', class: 'sel', onchange: (e) => { proj = e.target.value; draw(); } },
        ...idx.map((p) => h('option', { value: p.id, selected: p.id === proj }, p.title)))),
    seg('Kelompok fitur', [['numeric', 'Numerik'], ['ordinal', 'Ordinal'], ['missing', 'Indikator kosong'], ['onehot', 'One-hot'], ['derived', 'Fitur turunan']], grp, (v) => { grp = v; draw(); }),
    out,
    h('p', { class: 'small muted' }, 'Dihitung langsung di browser oleh js/model/preprocessing.js, fungsi yang sama dengan yang dipakai saat inferensi.'));
}

function pagePre(d) {
  const pre = d.preprocessing;
  const tot = pre.split_sizes.train + pre.split_sizes.val + pre.split_sizes.test;
  const tryHolder = h('div', { class: 'small muted' }, 'Memuat model...');
  tryBox().then((n) => tryHolder.replaceWith(n)).catch(() => { tryHolder.textContent = 'Contoh transformasi gagal dimuat. Muat ulang halaman.'; });
  const SPLIT = [['train', 'Train', '#3a3633'], ['val', 'Validasi (early stopping DL)', '#8a8178'], ['test', 'Uji (holdout)', 'var(--brand)']];
  return [
    pageHead(`${pre.n_raw} atribut menjadi ${pre.n_features} fitur`,
      'Fungsi transformasi yang sama dipakai saat training, saat inferensi di server, dan di browser ini, supaya tidak ada perbedaan antara training dan serving.'),
    card('Lima kelompok transformasi', `${pre.n_raw} → ${pre.n_features}`,
      h('div', { class: 'pipe' }, h('div', { class: 'node' }, h('b', null, String(pre.n_raw)), h('span', null, 'atribut mentah')),
        h('div', { class: 'arrow', 'aria-hidden': 'true' }, icon('arrowR')),
        h('div', { class: 'tablewrap grow' }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Kelompok'), h('th', { class: 'r' }, 'Kolom'), h('th', null, 'Perlakuan'))),
          h('tbody', null, ...pre.groups.map((g) => h('tr', null, h('td', null, g.name), h('td', { class: 'r tnum' }, String(g.n)), h('td', null, g.how)))))),
        h('div', { class: 'arrow', 'aria-hidden': 'true' }, icon('arrowR')),
        h('div', { class: 'node dark' }, h('b', null, String(pre.n_features)), h('span', null, 'fitur model'))),
      h('p', { class: 'small' }, pre.scaling + '.')),
    card('Coba transformasi pada satu proyek', 'interaktif', tryHolder),
    card('Pembagian data', `${fmtNum(tot)} proyek`,
      h('div', { class: 'splitbar', role: 'img', 'aria-label': SPLIT.map(([k, t]) => `${t} ${pre.split_sizes[k]}`).join(', ') },
        ...SPLIT.map(([k, t, c]) => h('i', { style: `flex:${pre.split_sizes[k]};background:${c}`, title: `${t}: ${pre.split_sizes[k]} proyek` }))),
      h('div', { class: 'legend' }, ...SPLIT.map(([k, t, c]) => h('span', null, h('i', { style: `background:${c}` }), `${t}: ${fmtNum(pre.split_sizes[k])} (${pct(pre.split_sizes[k] / tot, 0)})`))),
      h('p', { class: 'small muted' }, pre.split_rule + '. Hasilnya sama di setiap run, jadi model lama dan baru selalu dibandingkan pada data uji yang sama.')),
  ];
}

// ---------- 3. Modeling ----------
function trainingChart(hist, best) {
  const W = 620, H = 230, P = { l: 44, r: 44, t: 14, b: 30 };
  const n = hist.length, x = (e) => P.l + (e - 1) / (n - 1) * (W - P.l - P.r);
  const aucs = hist.map((d) => d.val_auc), losses = hist.map((d) => d.train_loss);
  const aMin = 0.7, aMax = 0.85, lMax = Math.ceil(Math.max(...losses) * 10) / 10, lMin = 0.5;
  const ya = (v) => P.t + (1 - (Math.max(aMin, v) - aMin) / (aMax - aMin)) * (H - P.t - P.b);
  const yl = (v) => P.t + (1 - (v - lMin) / (lMax - lMin)) * (H - P.t - P.b);
  const path = (vals, y) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const bx = x(best);
  const box = h('div', { class: 'chartbox', tabindex: '0', role: 'group', 'aria-label': `Kurva training MLP. Epoch terbaik ${best}. Gunakan panah kiri/kanan untuk melihat tiap epoch.` });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart" aria-hidden="true">
    ${[0.7, 0.75, 0.8, 0.85].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${ya(v)}" y2="${ya(v)}" class="grid"/><text x="${P.l - 6}" y="${ya(v) + 4}" text-anchor="end">${v.toFixed(2).replace('.', ',')}</text>`).join('')}
    <line x1="${bx}" x2="${bx}" y1="${P.t}" y2="${H - P.b}" class="best"/>
    <text x="${bx + 5}" y="${P.t + 12}" class="bestt">epoch terbaik ${best}</text>
    <path d="${path(losses, yl)}" class="loss"/>
    <path d="${path(aucs, ya)}" class="auc"/>
    ${[1, 5, 10, 15, 20, 25, 30].filter((e) => e <= n).map((e) => `<text x="${x(e)}" y="${H - 10}" text-anchor="middle">${e}</text>`).join('')}
    <text x="${W - P.r + 6}" y="${yl(lMax) + 4}">${String(lMax).replace('.', ',')}</text><text x="${W - P.r + 6}" y="${yl(lMin) + 4}">${String(lMin).replace('.', ',')}</text>
    <g class="hov" visibility="hidden"><line class="hl" y1="${P.t}" y2="${H - P.b}"/><circle class="ca" r="4.5"/><circle class="cl" r="4"/></g>
    <rect class="hit" x="${P.l - 8}" y="0" width="${W - P.l - P.r + 16}" height="${H}" fill="transparent"/>
  </svg>`;
  const tip = h('div', { class: 'tip', hidden: true });
  box.append(tip);
  const svg = box.querySelector('svg'), g = svg.querySelector('.hov');
  let cur = best;
  const show = (e) => {
    cur = Math.min(n, Math.max(1, e));
    const d = hist[cur - 1], px = x(cur);
    g.setAttribute('visibility', 'visible');
    g.querySelector('.hl').setAttribute('x1', px); g.querySelector('.hl').setAttribute('x2', px);
    const ca = g.querySelector('.ca'); ca.setAttribute('cx', px); ca.setAttribute('cy', ya(d.val_auc));
    const cl = g.querySelector('.cl'); cl.setAttribute('cx', px); cl.setAttribute('cy', yl(d.train_loss));
    tip.hidden = false;
    clear(tip).append(h('b', null, `Epoch ${cur}${cur === best ? ' · terbaik' : ''}`),
      h('span', null, h('i', { style: 'background:#1d3f8f' }), `AUC validasi ${f4(d.val_auc)}`),
      h('span', null, h('i', { style: 'background:#b9b2a9' }), `Loss training ${f4(d.train_loss)}`));
    const r = px / W;
    tip.style.left = `${(r * 100).toFixed(1)}%`;
    tip.classList.toggle('flip', r > 0.62);
  };
  const hide = () => { g.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  svg.addEventListener('pointermove', (ev) => {
    const rc = svg.getBoundingClientRect();
    const vx = (ev.clientX - rc.left) * W / rc.width;
    show(Math.round((vx - P.l) / (W - P.l - P.r) * (n - 1)) + 1);
  });
  svg.addEventListener('pointerleave', () => { if (document.activeElement !== box) hide(); });
  box.addEventListener('focus', () => show(cur));
  box.addEventListener('blur', hide);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(cur + (e.key === 'ArrowRight' ? 1 : -1)); }
  });
  box.append(h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:#1d3f8f' }), 'AUC validasi (sumbu kiri)'),
    h('span', null, h('i', { style: 'background:#b9b2a9' }), 'Loss training (sumbu kanan)'), h('span', null, 'Sumbu bawah: epoch. Arahkan kursor ke grafik.')));
  return box;
}

// Konfigurasi per proses: setiap proses punya folder + config di backend, file parameter di web,
// dan modul JS sendiri. Nilai di panel dibaca langsung dari file-file itu.
const n2 = (v) => Number(v).toLocaleString('id-ID', { maximumFractionDigits: 4 });
const PIPE_NAMES = { median_imputer: 'Median imputer', standard_scaler: 'Standard scaler', logistic_regression: 'Logistic Regression' };
function fileCol(label, path, note, href) {
  return h('div', { class: 'pf' }, h('span', { class: 'pf-l' }, label),
    href ? h('a', { class: 'pf-p', href, target: '_blank', rel: 'noopener' }, path) : h('span', { class: 'pf-p' }, path),
    note ? h('span', { class: 'pf-n' }, note) : null);
}
function kv(rows) {
  return h('dl', { class: 'kv proc-kv' }, ...rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
}
async function procBox(d) {
  const [eng, gen, idx] = await Promise.all([engine(), fetch('data/model/genai.json').then((r) => r.json()), fetch('demo/index.json').then((r) => r.json())]);
  initConfig(eng.defaults);
  const demos = await Promise.all(idx.map(async (p) => {
    const j = await (await fetch(`data/demo/${p.id}.json`)).json();
    return { id: p.id, title: p.title.split(' — ')[0], features: j.features, llm: String(j.llm_model || '').split('-').slice(0, 3).join('-'), at: j.recorded_at, s: j.elapsed_s, n: j.recommendation?.retrieved?.length };
  }));
  const F = eng.pre.f, L = eng.pre.labels || {}, ml = eng.ml.p, dl = eng.dl.p, ens = eng.ens.p, mod = d.modeling;
  const lab = (c) => L[c] || c.replaceAll('_', ' ');
  const tm = ens.card_metrics.test_metrics;
  const dec = ens.decision_labels;
  const DEC_OPTS = [['GO', 'GO'], ['GO_BERSYARAT', 'GO Bersyarat'], ['NO_GO', 'NO-GO']];
  const lin = dl.layers.filter((l) => l.type === 'linear');
  const dlLayers = dl.layers.map((l) => (l.type === 'linear' ? `Linear ${l.W[0].length}→${l.W.length}` : l.type === 'batchnorm' ? 'BatchNorm' : 'ReLU')).join(' · ');
  const set = (fn) => updateConfig(fn);

  // ---- kontrol yang bisa diubah (berlaku langsung, tanpa training ulang) ----
  function toggle(label, checked, onChange, disabled = false, hint = null) {
    return h('label', { class: 'ctl ctl-switch' + (disabled ? ' off' : '') },
      h('input', { type: 'checkbox', checked, disabled, onchange: (e) => onChange(e.target.checked) }),
      h('span', { class: 'sw', 'aria-hidden': 'true' }),
      h('span', { class: 'ctl-t' }, h('b', null, label), hint ? h('small', null, hint) : null));
  }
  function rangeCtl(label, value, min, max, step, fmt, onChange, disabled = false, hint = null) {
    const out = h('output', { class: 'ctl-o tnum' }, fmt(value));
    const inp = h('input', { type: 'range', min, max, step, value, disabled, 'aria-label': label,
      oninput: (e) => { out.textContent = fmt(Number(e.target.value)); },
      onchange: (e) => onChange(Number(e.target.value)) });
    return h('div', { class: 'ctl ctl-range' + (disabled ? ' off' : '') },
      h('span', { class: 'ctl-t' }, h('b', null, label), hint ? h('small', null, hint) : null), h('div', { class: 'ctl-rr' }, inp, out));
  }
  const f2 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const EDIT = {
    pre: (c) => [
      toggle('Isi isian opsional yang kosong dengan nilai tipikal', c.pre.fill_optional, (v) => set((x) => { x.pre.fill_optional = v; }), false,
        `Bawaan: aktif. Bila dimatikan, ${F.fillable_optional.length} isian opsional yang kosong dibiarkan kosong lalu diisi oleh masing-masing model (median untuk ML, nilai isi untuk DL).`),
    ],
    ml: (c) => [
      toggle('Pakai ML dalam ensemble', c.ml.enabled, (v) => set((x) => { x.ml.enabled = v; }), !c.dl.enabled,
        !c.dl.enabled ? 'Tidak bisa dimatikan selama DL mati: minimal satu model harus aktif.' : 'Bila dimatikan, keputusan hanya memakai DL.'),
    ],
    dl: (c) => [
      toggle('Pakai DL dalam ensemble', c.dl.enabled, (v) => set((x) => { x.dl.enabled = v; }), !c.ml.enabled,
        !c.ml.enabled ? 'Tidak bisa dimatikan selama ML mati: minimal satu model harus aktif.' : 'Bila dimatikan, keputusan hanya memakai ML.'),
    ],
    ens: (c) => {
      const both = c.ml.enabled && c.dl.enabled;
      return [
        rangeCtl('Bobot ML', c.ens.w_ml, 0, 1, 0.05, (v) => `ML ${f2(v)} · DL ${f2(1 - v)}`, (v) => set((x) => { x.ens.w_ml = Math.round(v * 100) / 100; }), !both,
          both ? 'Probabilitas gabungan = bobot ML × ML + bobot DL × DL. Bawaan 0,50 · 0,50.' : `Satu model dimatikan, jadi bobotnya ${c.ml.enabled ? 'ML 1' : 'DL 1'}.`),
        h('div', { class: 'ctl' }, h('span', { class: 'ctl-t' }, h('b', null, 'Keputusan per kelas risiko'), h('small', null, 'Kelas dengan probabilitas gabungan tertinggi dipetakan ke keputusan ini.')),
          h('div', { class: 'decedit' }, ...ens.classes.map((cl) => h('div', { class: 'decrow' },
            h('span', { class: 'cls' }, h('i', { style: `background:${CLASS_COLOR[cl]}` }), CLASS_LABEL[cl]),
            seg(`Keputusan untuk ${CLASS_LABEL[cl]}`, DEC_OPTS, c.ens.decision_map[cl], (v) => set((x) => { x.ens.decision_map[cl] = v; })))))),
        h('div', { class: 'ctl' }, h('span', { class: 'ctl-t' }, h('b', null, 'Kelas yang dihitung sebagai skor risiko'), h('small', null, 'Skor risiko = jumlah probabilitas kelas yang dicentang. Minimal satu kelas.')),
          h('div', { class: 'chkrow' }, ...ens.classes.map((cl) => {
            const on = c.ens.risk_classes.includes(cl);
            return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: on, disabled: on && c.ens.risk_classes.length === 1,
              onchange: (e) => set((x) => { x.ens.risk_classes = ens.classes.filter((k) => (k === cl ? e.target.checked : x.ens.risk_classes.includes(k))); }) }), CLASS_LABEL[cl]);
          }))),
        rangeCtl('Jumlah faktor penentu', c.ens.top_k, 1, 10, 1, (v) => `${v} faktor`, (v) => set((x) => { x.ens.top_k = v; }), false, 'Berapa faktor teratas yang ditampilkan di hasil penilaian.'),
      ];
    },
    genai: () => [h('p', { class: 'small muted', style: 'margin:0' },
      'Tidak bisa diubah di situs ini karena GenAI tidak berjalan di browser. Ubah backend/app/genai/config.py lalu jalankan backend lokal dengan LLM.')],
  };

  // ---- parameter tetap (berubah hanya lewat training ulang atau ekspor ulang) ----
  const P = {
    pre: {
      files: [
        fileCol('Backend', 'backend/app/preprocessing/', 'features.py · validation.py · dataset.py; skema dan split di core/config.py'),
        fileCol('Parameter di web', 'data/model/preprocessing.json', null, 'data/model/preprocessing.json'),
        fileCol('Modul browser', 'js/model/preprocessing.js', 'kelas Preprocessor'),
      ],
      rows: [
        ['Isian mentah', `${F.raw_features.length} (${F.numeric.length} numerik · ${Object.keys(F.ordinal).length} ordinal · ${Object.keys(F.nominal).length} nominal)`],
        ['Fitur hasil', `${F.column_order.length} kolom, urutan yang sama untuk ML dan DL`],
        ['Fitur turunan', F.engineered.map((e) => e.name.replaceAll('_', ' ')).join(' · ')],
        ['Indikator kosong', F.nullable_ordinals.map(lab).join(' · ')],
        ['Nilai tipikal', `median (numerik) dan modus (kategori) dari ${fmtNum(eng.pre.p.reference.n_rows)} proyek data latih`],
        ['Split data', `train ${fmtNum(ens.card_metrics.split_sizes.train)} · validasi ${fmtNum(ens.card_metrics.split_sizes.val)} · uji ${fmtNum(ens.card_metrics.split_sizes.test)}`],
      ],
    },
    ml: {
      files: [
        fileCol('Backend', 'backend/app/ml/', 'config.py · model.py · train.py · predict.py'),
        fileCol('Parameter di web', 'data/model/ml.json', null, 'data/model/ml.json'),
        fileCol('Modul browser', 'js/model/ml.js', 'kelas MLModel'),
      ],
      rows: [
        ['Kandidat (config)', Object.keys(mod.cv_scores).map((k) => ML_NAMES[k] || k).join(' · ')],
        ['Seleksi', mod.cv_metric],
        ['Terpilih', `${ml.display_name} (${ml.model_version})`],
        ['Hyperparameter', Object.entries(ml.params || {}).map(([k, v]) => `${k} = ${v}`).join(' · ')],
        ['Pipeline', ml.pipeline.map((s) => PIPE_NAMES[s] || s).join(' → ')],
        ['Bobot', `${ml.coef.length} kelas × ${ml.coef[0].length} fitur + ${ml.intercept.length} intercept, ${ml.precision}`],
        ['ROC AUC uji', f4(tm.ml.roc_auc_ovr)],
      ],
    },
    dl: {
      files: [
        fileCol('Backend', 'backend/app/dl/', 'config.py · model.py · train.py · predict.py'),
        fileCol('Parameter di web', 'data/model/dl.json', null, 'data/model/dl.json'),
        fileCol('Modul browser', 'js/model/dl.js', 'kelas DLModel'),
      ],
      rows: [
        ['Algoritma', dl.algorithm],
        ['Layer di browser', dlLayers],
        ['Konfigurasi latih', `hidden ${mod.dl.hidden_layers.join('-')} · dropout ${n2(mod.dl.dropout)} · lr ${n2(mod.dl.lr)} · weight decay ${n2(mod.dl.weight_decay)} · batch ${mod.dl.batch_size}`],
        ['Early stopping', `patience ${mod.dl.patience} dari maks ${mod.dl.max_epochs} epoch; bobot terbaik epoch ${mod.dl.best_epoch}`],
        ['Input', dl.input_prep.replaceAll('->', '→')],
        ['Bobot', `${lin.reduce((a, l) => a + l.W.length * l.W[0].length + l.b.length, 0).toLocaleString('id-ID')} parameter linear, ${dl.precision}`],
        ['ROC AUC uji', f4(tm.dl.roc_auc_ovr)],
      ],
    },
    ens: {
      files: [
        fileCol('Backend', 'backend/app/ensemble/', 'config.py · combine.py · predictor.py'),
        fileCol('Parameter di web', 'data/model/ensemble.json', null, 'data/model/ensemble.json'),
        fileCol('Modul browser', 'js/model/ensemble.js', 'kelas Ensemble'),
      ],
      rows: [
        ['Bawaan file', `bobot ML ${n2(ens.weights.ml)} · DL ${n2(ens.weights.dl)}; skor risiko ${ens.risk_classes.map((c) => `P(${c})`).join(' + ')}; ${ens.explain.top_k} faktor penentu`],
        ['Penjelasan', `occlusion pada ${ens.explain.perturbed_features.length} isian: satu isian diganti nilai tipikal, lalu diukur perubahan skor risikonya`],
        ['Metrik uji (bawaan)', `ROC AUC ${f4(tm.ensemble.roc_auc_ovr)} · F1 macro ${f4(tm.ensemble.f1_macro)}`],
      ],
    },
    genai: {
      files: [
        fileCol('Backend', 'backend/app/genai/', 'config.py · extractor.py · retriever.py · recommender.py · llm_client.py'),
        fileCol('Parameter di web', 'data/model/genai.json', null, 'data/model/genai.json'),
        fileCol('Di situs ini', 'data/demo/<id>.json', 'rekaman keluaran LLM lokal'),
      ],
      rows: [
        ['Tugas', gen.tasks.join(' · ')],
        ['Retriever', gen.retriever],
        ['Potongan per memo', `${gen.rag_top_k} untuk faktor risiko utama + ${gen.rag_gate_top_k} untuk kriteria keputusan gate, tanpa duplikat`],
        ['Knowledge base', h('details', { class: 'kb' }, h('summary', null, `${gen.knowledge_base.length} dokumen praktik umum manajemen proyek`),
          h('ul', null, ...gen.knowledge_base.map((k) => h('li', null, k.title))))],
        ['Kurs ekstraksi', `1 USD = Rp ${fmtNum(gen.usd_idr_rate)}`],
        ['Batas pemakaian', `${gen.llm_max_calls_per_hour} panggilan LLM per jam, timeout ${gen.llm_timeout_s} detik`],
        ['Rekaman', h('ul', { class: 'rec' }, ...demos.map((r) => h('li', null, `${r.title}: ${r.llm}, ${r.at}, ${fmtNum(r.s)} detik, ${r.n} potongan rujukan`)))],
      ],
    },
  };

  // ---- pratinjau dampak: 5 proyek contoh, bawaan vs konfigurasi sekarang ----
  const samples = [
    ...demos.map((r) => ({ name: `${r.title} (dokumen)`, features: r.features, form: false })),
    { name: 'Contoh form: proyek berisiko', features: SAMPLE_RISKY, form: true },
    { name: 'Contoh form: proyek aman', features: SAMPLE_SAFE, form: true },
  ];
  const decB = (v) => h('span', { class: 'badge ' + (v === 'GO' ? 'go' : v === 'NO_GO' ? 'nogo' : 'cond') }, dec[v] || v);
  const score = (cfg, s) => {
    eng.configure(cfg);
    const feats = s.form ? eng.completeFeatures(s.features).features : s.features;
    const p = eng.decide(feats);
    return { decision: p.decision, risk: p.risk_score.ensemble };
  };
  const preview = h('div', { class: 'cfg-preview' });
  function drawPreview() {
    const base = defaultConfig(), cur = getConfig();
    const rows = samples.map((s) => ({ s, a: score(base, s), b: score(cur, s) }));
    eng.configure();
    const changed = rows.filter((r) => r.a.decision !== r.b.decision).length;
    clear(preview).append(
      h('div', { class: 'cfg-ph' }, h('b', null, 'Dampak ke proyek contoh'),
        h('span', { class: 'small muted' }, isDefault() ? 'Konfigurasi bawaan: kolom kanan sama dengan kiri.' : `${changed} dari ${rows.length} keputusan berubah.`)),
      h('table', { class: 'cfg-tbl' },
        h('thead', null, h('tr', null, h('th', null, 'Proyek'), h('th', null, 'Bawaan v001'), h('th', null, 'Konfigurasi ini'))),
        h('tbody', null, ...rows.map(({ s, a, b }) => {
          const dv = b.risk - a.risk;
          return h('tr', { class: a.decision !== b.decision ? 'diff' : '' },
            h('td', null, s.name),
            h('td', null, decB(a.decision), h('span', { class: 'tnum sc' }, f2(a.risk))),
            h('td', null, decB(b.decision), h('span', { class: 'tnum sc' }, f2(b.risk)),
              Math.abs(dv) >= 0.005 ? h('span', { class: 'dv ' + (dv > 0 ? 'up' : 'down') }, `${dv > 0 ? '▲' : '▼'} ${f2(Math.abs(dv))}`) : null));
        }))));
  }

  // ---- susunan panel ----
  const status = h('div', { class: 'cfg-status' });
  function drawStatus() {
    const dflt = isDefault();
    clear(status).append(...[
      h('span', { class: 'cfg-v' + (dflt ? '' : ' changed') }, dflt ? 'Konfigurasi bawaan v001, sama dengan file config backend.'
        : 'Diubah: ' + describeChanges(undefined, { ...CLASS_LABEL, ...dec }).join('; ') + '.'),
      dflt ? null : h('button', { class: 'btn sm', onclick: () => resetConfig() }, 'Kembali ke bawaan')].filter(Boolean));
  }
  const body = h('div', { class: 'proc' });
  let tab = 'ens';
  const TAB_CFG = { pre: 'pre', ml: 'ml', dl: 'dl', ens: 'ens' };
  const tabs = seg('Proses', [['pre', 'Preprocessing'], ['ml', 'ML'], ['dl', 'DL'], ['ens', 'Ensemble'], ['genai', 'GenAI']], tab, (k) => { tab = k; draw(); });
  function draw() {
    const p = P[tab], c = getConfig();
    clear(body).append(
      h('div', { class: 'proc-files' }, ...p.files),
      h('section', { class: 'proc-edit' }, h('h3', null, 'Bisa diubah sekarang', h('span', null, 'berlaku langsung di browser, tanpa training ulang')), ...EDIT[tab](c)),
      h('section', { class: 'proc-fixed' }, h('h3', null, 'Tetap', h('span', null, tab === 'genai' ? 'dibaca dari genai.json' : 'berubah hanya lewat training ulang atau ekspor ulang')), kv(p.rows)));
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('changed', !!TAB_CFG[b.dataset.v] && !isDefault(TAB_CFG[b.dataset.v])));
  }
  const refresh = () => { draw(); drawStatus(); drawPreview(); };
  onConfig(refresh);
  refresh();
  return h('div', { class: 'stack' },
    tabs, status, body, preview,
    h('p', { class: 'small proc-link' }, h('b', null, 'Catatan: '),
      'perubahan hanya berlaku di browser untuk sesi ini dan juga dipakai halaman Penilaian proyek. Halaman publik selalu memakai bawaan. Untuk mengubah permanen, ubah ',
      h('code', null, 'config.py'), ' proses terkait lalu jalankan ', h('code', null, 'scripts/export_web_model.py'),
      '. Dengan konfigurasi bawaan, hasil browser sama dengan Python pada 320 proyek, selisih 0.'));
}

function pageMod(d) {
  const mod = d.modeling;
  const procHolder = h('div', { class: 'small muted' }, 'Memuat konfigurasi...');
  procBox(d).then((n) => procHolder.replaceWith(n)).catch((e) => { console.error(e); procHolder.textContent = 'Konfigurasi gagal dimuat. Muat ulang halaman.'; });
  const cv = Object.entries(mod.cv_scores).sort((a, b) => b[1].mean - a[1].mean);
  const cvMax = cv[0][1].mean;
  const dl = mod.dl;
  const decCls = (v) => (v === 'GO' ? 'go' : v === 'NO_GO' ? 'nogo' : 'cond');
  const decTxt = (v) => (v === 'GO' ? 'GO' : v === 'NO_GO' ? 'NO-GO' : 'GO Bersyarat');
  return [
    pageHead('ML dan DL dilatih terpisah, lalu digabung',
      'Dua model belajar dari 61 fitur yang sama. Ensemble merata-ratakan probabilitas keduanya, lalu kelas tertinggi dipetakan ke keputusan gate.'),
    card('Konfigurasi per proses', 'ubah nilainya, hasilnya langsung berubah', procHolder),
    h('div', { class: 'grid2' },
      card('ML: pemilihan algoritma', '5-fold CV',
        h('p', { class: 'small muted' }, mod.cv_metric + '.'),
        h('table', { class: 'bars cv' }, h('tbody', null, ...cv.map(([k, v]) => h('tr', { class: k === mod.ml_chosen ? 'hl' : '' },
          h('th', null, ML_NAMES[k] || k, k === mod.ml_chosen ? h('span', { class: 'badge go', style: 'margin-left:8px' }, 'dipilih') : null),
          h('td', null, bar(v.mean - 0.75, cvMax - 0.75, k === mod.ml_chosen ? 'var(--ink)' : '#b9b2a9')),
          h('td', { class: 'r tnum' }, `${f4(v.mean)} ± ${f4(v.std)}`))))),
        h('p', { class: 'small muted' }, 'Batang dimulai dari ROC AUC 0,75 supaya selisih antarkandidat terlihat.'),
        h('p', { class: 'small' }, 'Logistic Regression unggul, juga paling mudah dijelaskan dan diaudit.')),
      card(`DL: ${dl.type}`, `berhenti di epoch ${mod.dl_history.length}`,
        h('dl', { class: 'kv' },
          h('dt', null, 'Arsitektur'), h('dd', null, `61 → ${dl.hidden_layers.join(' → ')} → 4 kelas, ReLU`),
          h('dt', null, 'Dropout'), h('dd', null, String(dl.dropout).replace('.', ',')),
          h('dt', null, 'Optimizer'), h('dd', null, `AdamW, learning rate ${dl.lr}, weight decay ${dl.weight_decay}`),
          h('dt', null, 'Batch'), h('dd', null, String(dl.batch_size)),
          h('dt', null, 'Early stopping'), h('dd', null, `patience ${dl.patience} epoch (maks ${dl.max_epochs}); bobot terbaik dari epoch ${dl.best_epoch}`)),
        trainingChart(mod.dl_history, dl.best_epoch))),
    card('Ensemble dan keputusan gate', null,
      h('p', { class: 'small' }, mod.ensemble + '. Skor risiko = P(High) + P(Critical).'),
      h('div', { class: 'decmap' }, ...Object.entries(mod.decision_map).map(([c, v]) =>
        h('div', null, h('span', { class: 'cls' }, h('i', { style: `background:${CLASS_COLOR[c]}` }), CLASS_LABEL[c]), icon('arrowR'), h('span', { class: 'badge ' + decCls(v) }, decTxt(v)))))),
  ];
}

// ---------- 4. Evaluasi ----------
function pageEva(d) {
  const ev = d.evaluation;
  const M = ev.metrics;
  const CM = ev.confusion_by_model || { ensemble: ev.confusion };
  const PC = ev.per_class_by_model || { ensemble: ev.per_class };
  let model = 'ensemble', mode = 'n';

  const mtBody = h('tbody');
  const drawMetrics = () => {
    const rows = [['ml', 'ML · Logistic Regression'], ['dl', 'DL · MLP (PyTorch)'], ['ensemble', 'Ensemble (dipakai)'], ['baseline_majority', 'Baseline: selalu tebak Medium']];
    clear(mtBody).append(...rows.map(([k, name]) => h('tr', { class: k === model ? 'hl' : '' }, h('td', null, name),
      ...['roc_auc_ovr', 'f1_macro', 'accuracy', 'balanced_accuracy', 'risk_auc'].map((m) => h('td', { class: 'r tnum' }, M[k][m] == null ? '-' : f4(M[k][m]))))));
  };

  const cmBox = h('div'), pcBox = h('div'), sumBox = h('p', { class: 'small' });
  const drawCM = () => {
    const cm = CM[model] || CM.ensemble;
    const rowsum = cm.matrix.map((r) => r.reduce((a, b) => a + b, 0));
    const val = (i, j) => (mode === 'p' ? cm.matrix[i][j] / rowsum[i] : cm.matrix[i][j]);
    const vmax = Math.max(...cm.matrix.flatMap((r, i) => r.map((_, j) => val(i, j))));
    clear(cmBox).append(h('div', { class: 'tablewrap' }, h('table', { class: 'cm' },
      h('thead', null, h('tr', null, h('th', { class: 'corner' }, 'Sebenarnya \\ Prediksi'), ...cm.labels.map((l) => h('th', null, l)))),
      h('tbody', null, ...cm.matrix.map((row, i) => h('tr', null, h('th', { class: 'rl' }, cm.labels[i]),
        ...row.map((v, j) => {
          const s = val(i, j) / vmax;
          return h('td', { style: `background:rgba(14,14,14,${(0.06 + 0.8 * s).toFixed(2)});color:${s > 0.45 ? '#fff' : 'var(--text)'}`,
            title: `${cm.labels[i]} diprediksi ${cm.labels[j]}: ${v} proyek (${pct(v / rowsum[i], 1)} dari baris)` }, mode === 'p' ? pct(v / rowsum[i], 0) : String(v));
        })))))));
    const hc = rowsum[2] + rowsum[3];
    const toMed = cm.matrix[2][1] + cm.matrix[3][1], toLow = cm.matrix[2][0] + cm.matrix[3][0];
    const lowHigh = cm.matrix[0][2] + cm.matrix[0][3];
    clear(sumBox).append(`${MODEL_NAMES[model]}: ${toMed} dari ${hc} proyek High/Critical turun ke Medium (tetap GO Bersyarat, jadi masih diberi syarat), ${toLow} diprediksi Low, dan ${lowHigh} proyek Low diprediksi High/Critical.`);
    const pc = PC[model] || PC.ensemble;
    clear(pcBox).append(h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Kelas'), h('th', { class: 'r' }, 'Precision'), h('th', { class: 'r' }, 'Recall'), h('th', { class: 'r' }, 'F1'), h('th', { class: 'r' }, 'Jumlah'))),
      h('tbody', null, ...CLASSES.map((c) => h('tr', null, h('td', null, h('span', { class: 'cls' }, h('i', { style: `background:${CLASS_COLOR[c]}` }), CLASS_LABEL[c])),
        h('td', { class: 'r tnum' }, f3(pc[c].precision)), h('td', { class: 'r tnum' }, f3(pc[c].recall)), h('td', { class: 'r tnum' }, f3(pc[c].f1)), h('td', { class: 'r tnum' }, String(pc[c].support))))))));
  };
  const redraw = () => { drawMetrics(); drawCM(); };
  redraw();

  return [
    pageHead(`Diuji pada ${fmtNum(ev.n_test)} proyek holdout`,
      'Data uji tidak pernah dilihat saat training. Ensemble paling seimbang dan jauh di atas baseline; kesalahan fatal (risiko tinggi diprediksi rendah) jarang terjadi.'),
    h('div', { class: 'toolbar' },
      h('span', { class: 'small' }, 'Tampilkan model'),
      seg('Pilih model', [['ml', 'ML'], ['dl', 'DL'], ['ensemble', 'Ensemble']], model, (v) => { model = v; redraw(); }),
      h('span', { class: 'small muted' }, 'Confusion matrix dan kinerja per kelas ikut berganti.')),
    card('Metrik pada data uji', 'baris tebal = model yang ditampilkan',
      h('div', { class: 'tablewrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Model'), h('th', { class: 'r' }, 'ROC AUC'), h('th', { class: 'r' }, 'F1 macro'), h('th', { class: 'r' }, 'Akurasi'), h('th', { class: 'r' }, 'Balanced acc.'), h('th', { class: 'r' }, 'AUC skor risiko'))),
        mtBody))),
    h('div', { class: 'grid2' },
      card('Confusion matrix', null,
        seg('Satuan', [['n', 'Jumlah proyek'], ['p', 'Persen per baris']], mode, (v) => { mode = v; drawCM(); }),
        cmBox, sumBox,
        h('p', { class: 'small muted' }, 'Baris: kelas sebenarnya. Kolom: prediksi. Diagonal = prediksi benar. Arahkan kursor ke sel untuk detail.')),
      h('div', { class: 'stack' },
        card('Kinerja per kelas', null, pcBox),
        card('Validation gate sebelum model dipakai', ev.gate.passed ? 'lolos' : 'gagal',
          h('ul', { class: 'gate-checks' }, ...Object.entries(ev.gate.checks).map(([k, ok]) => h('li', null, h('span', { class: ok ? 'p' : 'f' }, icon(ok ? 'check' : 'x')),
            `${k.replace('roc_auc_ovr', 'ROC AUC').replace('f1_macro', 'F1 macro').replace('0.8', '0,80').replace('0.55', '0,55')}`)),
            h('li', null, h('span', { class: 'p' }, icon('check')), `Model baru: ROC AUC tidak boleh turun lebih dari ${String(ev.gate.thresholds.max_regression).replace('.', ',')} dari model production`)),
          h('p', { class: 'small muted' }, 'Metrik diukur pada data simulasi, belum pada proyek riil Neuronworks.')))),
  ];
}

const PAGES = { eda: pageEDA, preprocessing: pagePre, modeling: pageMod, evaluasi: pageEva };

export async function mountStep(id, root) {
  root.append(h('p', { class: 'small muted', style: 'padding:24px 0' }, 'Memuat...'));
  try {
    const d = await data();
    clear(root).append(h('div', { class: 'stack' }, ...PAGES[id](d), stepNav(id)));
  } catch (e) {
    console.error(e);
    clear(root).append(h('div', { class: 'alert err', role: 'alert' }, icon('alert'), h('div', null, h('strong', null, 'Data modelling gagal dimuat'), h('div', null, 'Periksa koneksi lalu muat ulang halaman.'))));
  }
}
