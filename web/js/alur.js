// Halaman "Alur Modelling": EDA -> Preprocessing -> Modeling -> Evaluasi, lalu ke Inferensi.
// Semua angka dibaca dari data/modelling.json (dibuat scripts/build_web_data.py dari dataset dan model card v001).
import { h, clear, fmtNum, pct, CLASS_COLOR, CLASS_LABEL } from './util.js';

const CLASSES = ['Low', 'Medium', 'High', 'Critical'];
const f3 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const f4 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const ML_NAMES = { logistic_regression: 'Logistic Regression', hist_gradient_boosting: 'Hist Gradient Boosting', random_forest: 'Random Forest' };

function bar(value, max, color) {
  return h('div', { class: 'hbar' }, h('i', { style: `width:${(100 * value / max).toFixed(1)}%;background:${color}` }));
}
function stacked(share) {
  return h('div', { class: 'stack100', role: 'img', 'aria-label': CLASSES.map((c) => `${c} ${pct(share[c], 0)}`).join(', ') },
    ...CLASSES.map((c) => h('i', { style: `width:${(share[c] * 100).toFixed(1)}%;background:${CLASS_COLOR[c]}`, title: `${c} ${pct(share[c], 1)}` })));
}
function legend() {
  return h('div', { class: 'legend' }, ...CLASSES.map((c) => h('span', null, h('i', { style: `background:${CLASS_COLOR[c]}` }), CLASS_LABEL[c])));
}
function step(n, id, title, lead, ...kids) {
  return h('section', { class: 'panel alur-step', id }, h('div', { class: 'ph' }, h('span', { class: 'stepno' }, String(n)), h('h2', null, title)),
    h('div', { class: 'pb stack' }, h('p', { class: 'lead' }, lead), ...kids));
}

function trainingChart(hist, best) {
  const W = 560, H = 200, P = { l: 44, r: 44, t: 12, b: 30 };
  const n = hist.length, x = (e) => P.l + (e - 1) / (n - 1) * (W - P.l - P.r);
  const aucs = hist.map((d) => d.val_auc), losses = hist.map((d) => d.train_loss);
  const aMin = 0.7, aMax = 0.85, lMax = Math.ceil(Math.max(...losses) * 10) / 10, lMin = 0.5;
  const ya = (v) => P.t + (1 - (v - aMin) / (aMax - aMin)) * (H - P.t - P.b);
  const yl = (v) => P.t + (1 - (v - lMin) / (lMax - lMin)) * (H - P.t - P.b);
  const path = (vals, y) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const bx = x(best);
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Kurva training MLP: AUC validasi dan loss training per epoch; epoch terbaik ${best}">
    ${[0.7, 0.75, 0.8, 0.85].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${ya(v)}" y2="${ya(v)}" class="grid"/><text x="${P.l - 6}" y="${ya(v) + 4}" text-anchor="end">${v.toFixed(2).replace('.', ',')}</text>`).join('')}
    <line x1="${bx}" x2="${bx}" y1="${P.t}" y2="${H - P.b}" class="best"/>
    <text x="${bx + 5}" y="${P.t + 12}" class="bestt">epoch terbaik ${best}</text>
    <path d="${path(losses, yl)}" class="loss"/>
    <path d="${path(aucs, ya)}" class="auc"/>
    ${[1, 5, 10, 15, 20, 25, 30].filter((e) => e <= n).map((e) => `<text x="${x(e)}" y="${H - 10}" text-anchor="middle">${e}</text>`).join('')}
    <text x="${W - P.r + 6}" y="${yl(lMax) + 4}">${String(lMax).replace('.', ',')}</text><text x="${W - P.r + 6}" y="${yl(lMin) + 4}">${String(lMin).replace('.', ',')}</text>
  </svg>`;
  const box = h('div', { class: 'chartbox' });
  box.innerHTML = svg;
  box.append(h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:#1d3f8f' }), 'AUC validasi (sumbu kiri)'),
    h('span', null, h('i', { style: 'background:#b9b2a9' }), 'Loss training (sumbu kanan)'), h('span', null, 'Sumbu bawah: epoch')));
  return box;
}

export async function mountAlur(root) {
  const d = await (await fetch('data/modelling.json')).json();
  const { eda, preprocessing: pre, modeling: mod, evaluation: ev } = d;
  const maxCls = Math.max(...Object.values(eda.class_counts));

  const nav = h('ol', { class: 'flow alur-flow' },
    ...[['1', 'EDA', '#eda'], ['2', 'Preprocessing', '#pre'], ['3', 'Modeling', '#mod'], ['4', 'Evaluasi', '#eva'], ['5', 'Inferensi', '#/inferensi']]
      .map(([n, t, href]) => h('li', null, h('a', { href, onclick: href.startsWith('#/') ? null : (e) => { e.preventDefault(); document.querySelector(href)?.scrollIntoView({ behavior: 'smooth' }); } }, `${n} ${t}`))));

  const s1 = step(1, 'eda', 'EDA: memahami data',
    `${fmtNum(eda.n_rows)} proyek simulasi dengan ${eda.n_cols} kolom. Target: kelas risiko (${eda.target}) dengan 4 kelas. Hanya atribut yang sudah diketahui saat gate yang dipakai.`,
    h('div', { class: 'stat-row' },
      h('div', null, h('div', { class: 'v' }, fmtNum(eda.n_rows)), h('div', { class: 'k' }, 'proyek')),
      h('div', null, h('div', { class: 'v' }, String(eda.n_cols)), h('div', { class: 'k' }, 'kolom mentah')),
      h('div', null, h('div', { class: 'v' }, String(eda.n_gate_features)), h('div', { class: 'k' }, 'atribut diketahui saat gate')),
      h('div', null, h('div', { class: 'v' }, String(eda.runtime_excluded.length)), h('div', { class: 'k' }, 'kolom dikeluarkan (bocoran)'))),
    h('div', { class: 'grid2' },
      h('div', null, h('h3', null, 'Sebaran kelas risiko'),
        h('table', { class: 'bars' }, h('tbody', null, ...CLASSES.map((c) => h('tr', null, h('th', null, CLASS_LABEL[c]),
          h('td', null, bar(eda.class_counts[c], maxCls, CLASS_COLOR[c])), h('td', { class: 'r tnum' }, `${fmtNum(eda.class_counts[c])} (${pct(eda.class_counts[c] / eda.n_rows, 0)})`))))),
        h('p', { class: 'small muted' }, 'Kelas tidak seimbang (Medium terbanyak), jadi evaluasi memakai F1 macro dan balanced accuracy, bukan akurasi saja.')),
      h('div', null, h('h3', null, 'Nilai kosong'),
        h('table', { class: 'bars' }, h('tbody', null, ...Object.entries(eda.missing).map(([c, r]) => h('tr', null, h('th', null, c.replaceAll('_', ' ')),
          h('td', null, bar(r, 1, '#8a8178')), h('td', { class: 'r tnum' }, pct(r, 1)))))),
        h('p', { class: 'small muted' }, 'Tiga atribut ordinal sering tidak diisi. Kosong diperlakukan sebagai informasi ("tidak disebutkan"), bukan dibuang.'))),
    h('div', { class: 'grid2' },
      h('div', null, h('h3', null, 'Kelas risiko menurut kesiapan teknologi'),
        h('table', { class: 'bars' }, h('tbody', null, ...eda.by_tech_familiarity.map((r) => h('tr', null, h('th', null, r.level),
          h('td', null, stacked(r.share)), h('td', { class: 'r tnum small' }, `${pct(r.share.High + r.share.Critical, 0)} High/Critical`))))),
        legend()),
      h('div', null, h('h3', null, 'Median per kelas risiko'),
        h('div', { class: 'tablewrap' }, h('table', null,
          h('thead', null, h('tr', null, h('th', null, 'Atribut'), ...CLASSES.map((c) => h('th', { class: 'r' }, c)))),
          h('tbody', null, ...Object.values(eda.median_by_class).map((m) => h('tr', null, h('td', null, m.label),
            ...CLASSES.map((c) => h('td', { class: 'r tnum' }, fmtNum(m.values[c])))))))),
        h('p', { class: 'small muted' }, 'Proyek berisiko lebih tinggi cenderung lebih kompleks, punya rekam jejak delivery lebih rendah, dan resource lebih sedikit.'))),
    h('div', null, h('h3', null, 'Kolom yang sengaja dikeluarkan'),
      h('p', { class: 'small' }, 'Kolom ini baru diketahui setelah proyek berjalan. Memakainya untuk keputusan gate sama dengan mengintip jawaban (data leakage).'),
      h('div', { class: 'chips' }, ...eda.runtime_excluded.map((c) => h('span', { class: 'chip' }, c.replaceAll('_', ' '))))),
    h('p', { class: 'small muted' }, d.source));

  const s2 = step(2, 'pre', 'Preprocessing: 40 atribut menjadi 61 fitur',
    `Fungsi transformasi yang sama dipakai saat training, saat inferensi di server, dan di browser ini, supaya tidak ada perbedaan antara training dan serving.`,
    h('div', { class: 'pipe' }, h('div', { class: 'node' }, h('b', null, String(pre.n_raw)), h('span', null, 'atribut mentah')),
      h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'tablewrap grow' }, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Kelompok'), h('th', { class: 'r' }, 'Kolom'), h('th', null, 'Perlakuan'))),
        h('tbody', null, ...pre.groups.map((g) => h('tr', null, h('td', null, g.name), h('td', { class: 'r tnum' }, String(g.n)), h('td', null, g.how)))))),
      h('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'node dark' }, h('b', null, String(pre.n_features)), h('span', null, 'fitur model'))),
    h('p', { class: 'small' }, pre.scaling + '.'),
    h('h3', null, 'Pembagian data'),
    h('div', { class: 'stat-row' },
      h('div', null, h('div', { class: 'v' }, fmtNum(pre.split_sizes.train)), h('div', { class: 'k' }, 'train')),
      h('div', null, h('div', { class: 'v' }, fmtNum(pre.split_sizes.val)), h('div', { class: 'k' }, 'validasi (early stopping DL)')),
      h('div', null, h('div', { class: 'v' }, fmtNum(pre.split_sizes.test)), h('div', { class: 'k' }, 'uji (holdout, tidak disentuh saat training)'))),
    h('p', { class: 'small muted' }, pre.split_rule + '. Hasilnya sama di setiap run, jadi model lama dan baru selalu dibandingkan pada data uji yang sama.'));

  const cv = Object.entries(mod.cv_scores).sort((a, b) => b[1].mean - a[1].mean);
  const dl = mod.dl;
  const s3 = step(3, 'mod', 'Modeling: ML dan DL dilatih terpisah, lalu digabung',
    'Dua model belajar dari 61 fitur yang sama. Ensemble merata-ratakan probabilitas keduanya.',
    h('div', { class: 'grid2' },
      h('div', null, h('h3', null, 'ML: pemilihan algoritma'),
        h('p', { class: 'small muted' }, mod.cv_metric + '.'),
        h('table', null, h('thead', null, h('tr', null, h('th', null, 'Kandidat'), h('th', { class: 'r' }, 'ROC AUC'), h('th', { class: 'r' }, '± std'), h('th', null, ''))),
          h('tbody', null, ...cv.map(([k, v]) => h('tr', { class: k === mod.ml_chosen ? 'hl' : '' }, h('td', null, ML_NAMES[k] || k),
            h('td', { class: 'r tnum' }, f4(v.mean)), h('td', { class: 'r tnum' }, f4(v.std)),
            h('td', null, k === mod.ml_chosen ? h('span', { class: 'badge go' }, 'dipilih') : null))))),
        h('p', { class: 'small' }, 'Logistic Regression unggul, juga paling mudah dijelaskan dan diaudit.')),
      h('div', null, h('h3', null, `DL: ${dl.type}`),
        h('dl', { class: 'kv' },
          h('dt', null, 'Lapisan tersembunyi'), h('dd', null, dl.hidden_layers.join(' → ') + ' neuron, ReLU'),
          h('dt', null, 'Dropout'), h('dd', null, String(dl.dropout).replace('.', ',')),
          h('dt', null, 'Optimizer'), h('dd', null, `AdamW, learning rate ${dl.lr}, weight decay ${dl.weight_decay}`),
          h('dt', null, 'Batch'), h('dd', null, String(dl.batch_size)),
          h('dt', null, 'Early stopping'), h('dd', null, `patience ${dl.patience} epoch, maks ${dl.max_epochs}; berhenti di epoch ${mod.dl_history.length}, bobot terbaik epoch ${dl.best_epoch}`)),
        trainingChart(mod.dl_history, dl.best_epoch))),
    h('div', null, h('h3', null, 'Ensemble dan keputusan gate'),
      h('p', { class: 'small' }, mod.ensemble + '. Skor risiko = P(High) + P(Critical).'),
      h('div', { class: 'chips' }, ...Object.entries(mod.decision_map).map(([c, dcs]) =>
        h('span', { class: 'badge ' + (dcs === 'GO' ? 'go' : dcs === 'NO_GO' ? 'nogo' : 'cond') }, `${c} → ${dcs.replace('_', ' ').replace('NO GO', 'NO-GO').replace('GO BERSYARAT', 'GO Bersyarat')}`)))));

  const M = ev.metrics;
  const rows = [['ml', 'ML · Logistic Regression'], ['dl', 'DL · MLP (PyTorch)'], ['ensemble', 'Ensemble (dipakai)'], ['baseline_majority', 'Baseline: selalu tebak Medium']];
  const cm = ev.confusion; const cmMax = Math.max(...cm.matrix.flat());
  const s4 = step(4, 'eva', 'Evaluasi: diuji pada 835 proyek holdout',
    'Ensemble paling seimbang dan jauh di atas baseline. Kesalahan fatal (risiko tinggi diprediksi rendah) jarang terjadi.',
    h('div', { class: 'tablewrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Model'), h('th', { class: 'r' }, 'ROC AUC'), h('th', { class: 'r' }, 'F1 macro'), h('th', { class: 'r' }, 'Akurasi'), h('th', { class: 'r' }, 'Balanced acc.'), h('th', { class: 'r' }, 'AUC skor risiko'))),
      h('tbody', null, ...rows.map(([k, name]) => h('tr', { class: k === 'ensemble' ? 'hl' : '' }, h('td', null, name),
        ...['roc_auc_ovr', 'f1_macro', 'accuracy', 'balanced_accuracy', 'risk_auc'].map((m) => h('td', { class: 'r tnum' }, M[k][m] == null ? '-' : f4(M[k][m])))))))),
    h('div', { class: 'grid2' },
      h('div', null, h('h3', null, 'Confusion matrix ensemble'),
        h('p', { class: 'small muted' }, 'Baris: kelas sebenarnya. Kolom: prediksi.'),
        h('div', { class: 'tablewrap' }, h('table', { class: 'cm' },
          h('thead', null, h('tr', null, h('th', null, ''), ...cm.labels.map((l) => h('th', null, l)))),
          h('tbody', null, ...cm.matrix.map((row, i) => h('tr', null, h('th', { class: 'rl' }, cm.labels[i]),
            ...row.map((v, j) => h('td', { style: `background:rgba(14,14,14,${(0.08 + 0.8 * v / cmMax).toFixed(2)});color:${v / cmMax > 0.45 ? '#fff' : 'var(--text)'}`, title: `${cm.labels[i]} → ${cm.labels[j]}` }, String(v))))))))),
      h('div', null, h('h3', null, 'Validation gate sebelum model dipakai'),
        h('ul', { class: 'checks' }, ...Object.entries(ev.gate.checks).map(([k, ok]) => h('li', { class: ok ? 'ok' : 'bad' }, `${ok ? 'Lolos' : 'Gagal'}: ${k.replace('roc_auc_ovr', 'ROC AUC').replace('f1_macro', 'F1 macro').replace('0.8', '0,80').replace('0.55', '0,55')}`)),
          h('li', { class: 'ok' }, `Aturan untuk model baru: ROC AUC tidak boleh turun lebih dari ${String(ev.gate.thresholds.max_regression).replace('.', ',')} dari model production`)),
        h('p', { class: 'small' }, `Low tidak pernah diprediksi High/Critical, dan Critical tidak pernah diprediksi Low. ${cm.matrix[3][1] + cm.matrix[2][1]} dari ${cm.matrix[2].reduce((a, b) => a + b, 0) + cm.matrix[3].reduce((a, b) => a + b, 0)} proyek High/Critical turun ke Medium (GO Bersyarat), sehingga masih mendapat syarat gate; ${cm.matrix[2][0] + cm.matrix[3][0]} proyek High diprediksi Low.`),
        h('p', { class: 'small muted' }, 'Metrik diukur pada data simulasi, belum pada proyek riil Neuronworks.'))));

  const cta = h('section', { class: 'panel cta' }, h('div', { class: 'pb row' },
    h('div', null, h('h2', null, '5. Inferensi'), h('p', { class: 'small muted' }, 'Coba model v001 langsung: isi form atau pilih dokumen contoh. ML dan DL dihitung di browser Anda.')),
    h('a', { class: 'btn primary', href: '#/inferensi', style: 'margin-left:auto' }, 'Buka Inferensi')));

  clear(root).append(h('div', { class: 'ctx' }, h('div', null, h('h1', null, 'Alur Modelling'),
    h('p', null, `Dari data mentah sampai model ${d.model_version} yang dipakai untuk penilaian gate "Review oleh Chief". Ikuti langkah 1 sampai 5.`)), nav),
  h('div', { class: 'stack', style: 'margin-top:16px' }, s1, s2, s3, s4, cta));
}
