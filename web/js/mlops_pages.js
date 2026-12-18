// Halaman MLOps di dashboard teknis: Data baru, Retraining, Registry model, Monitoring.
// Data dan prosesnya dari js/mlops/service.js (berjalan di browser, disimpan di IndexedDB browser ini).
import { h, clear, icon, fmtNum, pct, fmtDate, DECISION, CLASS_COLOR, CLASS_LABEL, errorBox } from './util.js';
import { seg, card, pageHead } from './alur.js';
import * as M from './mlops/service.js';

export const MLOPS_STEPS = [
  { id: 'data-baru', title: 'Data baru', sub: 'Unggah dan validasi batch' },
  { id: 'retraining', title: 'Retraining', sub: 'Pipeline tujuh tahap' },
  { id: 'registry', title: 'Registry model', sub: 'Versi, promosi, rollback' },
  { id: 'monitoring', title: 'Monitoring', sub: 'Drift dan log prediksi' },
];

const STEP_NAMES = { ingestion: 'Ingesti data', validation: 'Validasi data', training: 'Training ML + DL', evaluation: 'Evaluasi',
  model_validation: 'Validation gate', registration: 'Registrasi', deployment: 'Deployment' };
const RUN_STATUS = { running: ['info', 'Berjalan'], succeeded: ['go', 'Berhasil'], rejected_by_gate: ['nogo', 'Ditolak validation gate'],
  failed_validation: ['nogo', 'Validasi data gagal'], skipped: ['neutral', 'Dilewati, data tidak berubah'], error: ['nogo', 'Error'] };
const MODEL_STATUS = { production: ['go', 'Production'], staging: ['cond', 'Staging'], archived: ['neutral', 'Arsip'], rejected: ['nogo', 'Ditolak gate'] };
const TRIGGER = { manual: 'Manual', new_data: 'Data baru', drift: 'Drift', schedule: 'Jadwal', cli: 'Pipeline Python' };
const ORIGIN = { python: 'Pipeline Python', browser: 'Browser ini' };
/** Alasan promosi tersimpan sebagai kode ('manual', 'rollback', 'auto (new_data)'); tampilkan dalam bahasa Indonesia. */
const reasonText = (r = '') => {
  const m = /^auto \((\w+)\)$/.exec(r);
  if (m) return `Otomatis, pemicu ${(TRIGGER[m[1]] || m[1]).toLowerCase()}`;
  return { manual: 'Promosi manual', rollback: 'Rollback' }[r] || r;
};
const EVENT = { promote: 'Promosi model', data_accepted: 'Data diterima', data_rejected: 'Data ditolak', drift_alert: 'Peringatan drift',
  data_removed: 'Batch dihapus', model_deleted: 'Versi dihapus' };
const LEVEL = { ok: ['go', 'Normal'], warning: ['cond', 'Waspada'], alert: ['nogo', 'Bergeser jauh'] };
const DRIFT_STATUS = { ok: ['go', 'Stabil'], warning: ['cond', 'Waspada'], drift_detected: ['nogo', 'Drift terdeteksi'], insufficient_data: ['neutral', 'Data belum cukup'] };
const CLASSES = ['Low', 'Medium', 'High', 'Critical'];

const dec = (v, d) => (v == null || Number.isNaN(v) ? '-' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }));
const f3 = (v) => dec(v, 3), f4 = (v) => dec(v, 4);
const comma = (s) => String(s).replace(/(\d)\.(\d)/g, '$1,$2');
const badge = (map, k) => { const [c, l] = map[k] || ['neutral', k]; return h('span', { class: `badge ${c}` }, l); };
const gateLabel = (k) => comma(k.replace(/roc_auc_ovr/g, 'ROC AUC').replace('f1_macro', 'F1 macro').replace('lebih baik dari baseline', 'Lebih baik dari baseline'));
const th = (labels, right = []) => h('thead', null, h('tr', null, labels.map((x, i) => h('th', { class: right.includes(i) ? 'r' : '' }, x))));
const download = (name, text, type = 'text/csv') => {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function confirmInline(host, text, okLabel, onOk) {
  clear(host).append(h('div', { class: 'alert warn', role: 'alert' }, icon('warn'), h('div', null, h('strong', null, text),
    h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { type: 'button', class: 'btn sm danger', onclick: async () => { clear(host); await onOk(); } }, okLabel),
      h('button', { type: 'button', class: 'btn sm', onclick: () => clear(host) }, 'Batal')))));
  host.querySelector('button')?.focus();
}
function gateList(g) {
  if (!g) return null;
  return h('div', null,
    g.passed ? h('span', { class: 'badge go' }, icon('check'), 'Lolos validation gate') : h('span', { class: 'badge nogo' }, icon('x'), 'Tidak lolos validation gate'),
    h('ul', { class: 'gate-checks' }, Object.entries(g.checks || {}).map(([k, ok]) => h('li', null, h('span', { class: ok ? 'p' : 'f' }, icon(ok ? 'check' : 'x')), gateLabel(k)))),
    h('p', { class: 'small muted', style: 'margin-top:6px' }, `ROC AUC challenger ${f4(g.challenger_roc_auc_ovr)}`,
      g.champion_version ? ` · champion ${g.champion_version} ${f4(g.champion_roc_auc_ovr)}` : ' · belum ada champion'));
}
const distBar = (dist) => h('div', { class: 'stack100', role: 'img', 'aria-label': CLASSES.map((c) => `${c} ${pct(dist[c] || 0, 0)}`).join(', ') },
  CLASSES.map((c) => h('i', { style: `width:${((dist[c] || 0) * 100).toFixed(1)}%;background:${CLASS_COLOR[c]}`, title: `${CLASS_LABEL[c]}: ${pct(dist[c] || 0, 1)}` })));
const distLegend = (dist) => h('div', { class: 'legend' }, CLASSES.map((c) => h('span', null, h('i', { style: `background:${CLASS_COLOR[c]}` }), `${c} ${pct(dist[c] || 0, 0)}`)));

/** Kurva training MLP per epoch (AUC validasi + loss training); dipakai live saat pipeline berjalan. */
function epochChart(hist, { best = null, maxEpochs = null, live = false, wide = false } = {}) {
  const W = wide ? 1100 : 620, H = wide ? 240 : 220, P = { l: 46, r: 46, t: 16, b: 28 };
  const box = h('div', { class: wide ? 'chartbox wide' : 'chartbox' });
  if (!hist.length) { box.append(h('div', { class: 'chart-empty small muted' }, live ? 'Menunggu epoch pertama...' : 'Belum ada kurva training.')); return box; }
  const n = hist.length;
  const xMax = Math.max(2, live ? Math.min(maxEpochs || n, Math.max(20, n + 4)) : n);
  const x = (e) => P.l + ((e - 1) / (xMax - 1)) * (W - P.l - P.r);
  const aucs = hist.map((d) => d.val_auc), losses = hist.map((d) => d.train_loss);
  const aMin = Math.min(0.75, Math.floor(Math.min(...aucs) * 20) / 20), aMax = Math.max(aMin + 0.05, Math.ceil(Math.max(...aucs) * 20) / 20);
  const lMin = Math.floor(Math.min(...losses) * 10) / 10, lMax = Math.max(lMin + 0.1, Math.ceil(Math.max(...losses) * 10) / 10);
  const ya = (v) => P.t + (1 - (v - aMin) / (aMax - aMin)) * (H - P.t - P.b);
  const yl = (v) => P.t + (1 - (v - lMin) / (lMax - lMin)) * (H - P.t - P.b);
  const path = (vals, y) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const ticks = [0, 1, 2, 3].map((i) => aMin + ((aMax - aMin) * i) / 3);
  const xt = [...new Set([1, ...[0.25, 0.5, 0.75, 1].map((q) => Math.round(1 + q * (xMax - 1)))])];
  const bx = best ? x(best) : null;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Kurva training MLP, ${n} epoch${best ? `, epoch terbaik ${best}` : ''}">
    ${ticks.map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${ya(v)}" y2="${ya(v)}" class="grid"/><text x="${P.l - 6}" y="${ya(v) + 4}" text-anchor="end">${comma(v.toFixed(2))}</text>`).join('')}
    ${bx ? `<line x1="${bx}" x2="${bx}" y1="${P.t}" y2="${H - P.b}" class="best"/><text x="${bx + 5}" y="${P.t + 11}" class="bestt">terbaik ${best}</text>` : ''}
    <path d="${path(losses, yl)}" class="loss"/>
    <path d="${path(aucs, ya)}" class="auc"/>
    ${live ? `<circle cx="${x(n)}" cy="${ya(aucs[n - 1])}" r="4" class="ca"/>` : ''}
    ${xt.map((e) => `<text x="${x(e)}" y="${H - 8}" text-anchor="middle">${e}</text>`).join('')}
    <text x="${W - P.r + 6}" y="${yl(lMax) + 4}">${comma(lMax.toFixed(1))}</text><text x="${W - P.r + 6}" y="${yl(lMin) + 4}">${comma(lMin.toFixed(1))}</text>
  </svg>`;
  box.append(h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:#1d3f8f' }), 'AUC validasi (kiri)'),
    h('span', null, h('i', { style: 'background:#b9b2a9' }), 'Loss training (kanan)'), h('span', null, 'Sumbu bawah: epoch')));
  return box;
}

// ===========================================================================
// 1. Data baru
// ===========================================================================
async function pageData(root) {
  const S = { checked: null, text: null, err: null, busy: false, n: 200 };
  const sum = h('div', { class: 'toolbar mlops-sum', 'aria-live': 'polite' });
  const result = h('div', { class: 'stack' });
  const listBox = h('div');
  const fileIn = h('input', { type: 'file', accept: '.csv,text/csv', class: 'sr', id: 'batch-file' });
  const drop = h('label', { class: 'drop', for: 'batch-file' }, h('b', null, 'Pilih berkas CSV atau tarik ke sini'),
    h('span', { class: 'small muted' }, 'Maksimal 5 MB. Kolom mengikuti kontrak data di samping.'));
  const nIn = h('input', { type: 'number', min: 10, max: 1000, value: S.n, id: 'batch-n', class: 'num-in', oninput: (e) => { S.n = Math.min(1000, Math.max(10, Number(e.target.value) || 200)); } });

  async function check(text, name) {
    S.busy = true; S.err = null; S.checked = null; drawResult();
    try { S.checked = await M.checkBatch(text, name); S.text = text; } catch (e) { S.err = e; }
    S.busy = false; drawResult(); result.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  async function fromFile(f) {
    if (!f) return;
    if (f.size > 5e6) { S.err = new Error('Ukuran berkas melebihi 5 MB'); drawResult(); return; }
    check(await f.text(), f.name);
  }
  fileIn.addEventListener('change', () => { fromFile(fileIn.files[0]); fileIn.value = ''; });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); fromFile(e.dataTransfer.files[0]); });
  const sample = async (kind) => { const b = await M.sampleBatch(S.n, kind); check(b.text, b.name); };

  const c = await M.contract();
  root.append(h('div', { class: 'stack' },
    pageHead('Data baru untuk retraining',
      'Proyek yang hasil risikonya sudah diketahui (berlabel) masuk lewat sini. Batch divalidasi terhadap kontrak data, dibandingkan dengan data latih model production, lalu memicu retraining otomatis. Semua berjalan di browser ini; data tidak dikirim ke server mana pun.'),
    sum,
    h('div', { class: 'grid2' },
      card('Pilih batch', 'CSV berlabel',
        fileIn, drop,
        h('div', { class: 'or' }, h('span', null, 'atau buat contoh dari data simulasi')),
        h('div', { class: 'row' }, h('label', { for: 'batch-n', class: 'small' }, 'Jumlah baris'), nIn,
          h('button', { type: 'button', class: 'btn sm', onclick: () => sample('normal') }, 'Batch normal'),
          h('button', { type: 'button', class: 'btn sm', onclick: () => sample('rusak') }, 'Batch dengan kesalahan')),
        h('p', { class: 'small muted' }, 'Batch normal: proyek dari data simulasi dengan derau kecil dan Project_ID baru. Batch dengan kesalahan sengaja melanggar kontrak data agar validasi menolaknya.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: async () => download('template_batch.csv', await M.templateCSV()) }, 'Unduh template CSV'))),
      card('Kontrak data', 'diperiksa sebelum batch diterima',
        h('ul', { class: 'rules' },
          h('li', null, h('b', null, `${c.id_col}`), ' wajib, unik, dan belum pernah dipakai di data latih'),
          h('li', null, h('b', null, `${c.raw_features.length} atribut gate`), ` · ${Object.keys(c.numeric).length} angka dengan rentang wajar, ${Object.keys(c.ordinal).length + Object.keys(c.nominal).length} kategori dengan pilihan tetap`),
          h('li', null, h('b', null, c.target), ` wajib: ${c.classes.join(', ')}`),
          h('li', null, 'Boleh kosong hanya pada ', c.nullable_ordinals.map((k) => k.replaceAll('_', ' ')).join(', ')),
          h('li', null, 'Baris fitur yang sama persis diberi peringatan, bukan ditolak')),
        h('p', { class: 'small muted' }, 'Aturan yang sama dipakai pipeline Python (backend/app/preprocessing/validation.py).'))),
    result,
    listBox));

  function drawResult() {
    clear(result);
    if (S.busy) { result.append(h('div', { class: 'panel pb', role: 'status' }, h('p', null, 'Membaca dan memvalidasi batch...'), h('div', { class: 'bar-indet' }, h('i')))); return; }
    if (S.err) { result.append(errorBox(S.err)); return; }
    const k = S.checked;
    if (!k) return;
    const r = k.report;
    const shown = ['Project_ID', 'Project_Type', 'Project_Budget_USD', 'Estimated_Timeline_Months', 'Team_Size', 'Risk_Level'];
    const idx = shown.map((s) => k.columns.indexOf(s));
    result.append(card(`Hasil validasi · ${k.name}`, r.passed ? `${fmtNum(r.n_rows)} baris` : null,
      r.passed ? h('div', { class: 'alert ok' }, icon('check'), h('div', null, h('strong', null, 'Lolos kontrak data'), `${fmtNum(r.n_rows)} proyek berlabel siap ditambahkan ke data latih.`))
        : h('div', { class: 'alert err', role: 'alert' }, icon('alert'), h('div', null, h('strong', null, `Ditolak: ${r.errors.length} masalah`),
          h('ul', { class: 'err-ul' }, r.errors.map((e) => h('li', null, e))), h('div', { class: 'small' }, 'Perbaiki berkas lalu unggah lagi. Tidak ada data yang disimpan.'))),
      r.warnings.length ? h('div', { class: 'alert warn' }, icon('warn'), h('div', null, h('strong', null, 'Peringatan'), r.warnings.join('; '))) : null,
      r.stats.label_distribution && r.passed ? h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:6px' }, 'Sebaran kelas risiko di batch'), distBar(r.stats.label_distribution), distLegend(r.stats.label_distribution)) : null,
      k.preview.length ? h('div', { class: 'tablewrap' }, h('table', { class: 'mini' }, th([...shown, '']),
        h('tbody', null, k.preview.map((row) => h('tr', null, idx.map((i) => h('td', null, i < 0 ? '-' : row[i] || '')), h('td', { class: 'small muted' }, '...'))))),
        h('p', { class: 'small muted', style: 'margin-top:6px' }, `5 baris pertama, 6 dari ${k.columns.length} kolom.`)) : null,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: () => download(k.name, S.text) }, 'Unduh berkas ini'))));
    if (!r.passed) return;

    const d = k.drift;
    const top = d.features.slice(0, 8), maxP = Math.max(d.thresholds.psi_alert * 2, ...top.map((f) => f.psi));
    result.append(card(`Dibandingkan dengan data latih ${d.version}`, null,
      h('div', { class: 'row' }, badge(DRIFT_STATUS, d.status),
        h('span', null, `${d.n_alert_features} dari ${d.features.length} atribut bergeser jauh (PSI ≥ ${comma(d.thresholds.psi_alert)}).`)),
      h('div', { class: 'tablewrap' }, h('table', null, th(['Atribut', 'PSI', '', 'Level', 'Pergeseran'], [1]),
        h('tbody', null, top.map((f) => h('tr', null, h('td', null, f.feature.replaceAll('_', ' ')), h('td', { class: 'r tnum' }, f3(f.psi)),
          h('td', { style: 'width:20%' }, h('div', { class: 'psibar' }, h('i', { style: `width:${Math.min(100, (f.psi / maxP) * 100)}%;background:var(--${f.level === 'alert' ? 'nogo' : f.level === 'warning' ? 'cond' : 'go'})` }),
            h('b', { style: `left:${(d.thresholds.psi_warn / maxP) * 100}%` }), h('b', { style: `left:${(d.thresholds.psi_alert / maxP) * 100}%` }))),
          h('td', null, badge(LEVEL, f.level)),
          h('td', { class: 'small muted' }, f.type === 'numeric' ? `rata-rata ${fmtNum(f.ref_mean)} → ${fmtNum(f.cur_mean)}` : `terbanyak ${f.ref_mode} → ${f.cur_mode}`)))))),
      h('p', { class: 'small muted' }, `PSI < ${comma(d.thresholds.psi_warn)} normal, sampai ${comma(d.thresholds.psi_alert)} waspada, di atasnya bergeser jauh. Pergeseran tidak menolak batch; ia menandakan data baru berbeda dari data yang dipelajari model production, alasan kuat untuk retraining.`)));

    const status = M.pipelineStatus();
    const acceptBtn = h('button', { type: 'button', class: 'btn primary', disabled: status.running, onclick: async () => {
      acceptBtn.disabled = true; acceptBtn.textContent = 'Menyimpan...';
      try { await M.acceptBatch(k); S.checked = null; location.hash = '#/retraining'; } catch (e) { S.err = e; drawResult(); }
    } }, status.running ? 'Pipeline sedang berjalan' : 'Terima batch dan latih ulang', icon('arrowR'));
    result.append(h('div', { class: 'actionbar' }, acceptBtn,
      h('button', { type: 'button', class: 'btn', onclick: () => { S.checked = null; drawResult(); } }, 'Batalkan'),
      h('span', { class: 'small muted' }, 'Batch disimpan di browser ini, lalu pipeline retraining berjalan otomatis (pemicu: data baru).')));
  }

  async function drawList() {
    const [list, base] = [await M.batches(), (await M.contract()).base_data];
    const rows = list.reduce((a, b) => a + b.rows, 0);
    clear(sum).append(h('span', null, h('b', null, 'Data latih saat ini: '), `${fmtNum(base.rows + rows)} proyek`),
      h('span', { class: 'small muted' }, `${fmtNum(base.rows)} data dasar${list.length ? ` + ${list.length} batch baru (${fmtNum(rows)} baris)` : ', belum ada batch baru'}`),
      h('a', { class: 'btn sm sp', href: '#/retraining' }, 'Lihat retraining', icon('arrowR')));
    const confirmHost = h('div');
    clear(listBox).append(card('Batch yang sudah diterima', `${list.length} batch`,
      h('div', { class: 'tablewrap' }, h('table', null, th(['Sumber', 'Baris', 'Diterima', ''], [1]),
        h('tbody', null,
          h('tr', null, h('td', null, `Data dasar · ${base.source}`, h('span', { class: 'badge neutral', style: 'margin-left:8px' }, 'simulasi Kaggle')), h('td', { class: 'r tnum' }, fmtNum(base.rows)), h('td', { class: 'muted' }, 'bawaan'), h('td')),
          list.map((b) => h('tr', null, h('td', { class: 'mono' }, b.name), h('td', { class: 'r tnum' }, fmtNum(b.rows)), h('td', null, fmtDate(b.accepted_at)),
            h('td', { class: 'r' }, h('button', { type: 'button', class: 'btn sm', onclick: () => confirmInline(confirmHost, `Hapus ${b.name} dari data latih?`, 'Hapus batch', async () => { await M.removeBatch(b.id); }) }, 'Hapus'))))))),
      confirmHost,
      h('p', { class: 'small muted' }, 'Menghapus batch tidak mengubah model yang sudah dilatih. Jalankan retraining agar model memakai data terbaru.')));
  }
  M.onChange((w) => { if (w === 'batches' || w === 'pipeline') { drawList(); if (S.checked && w === 'pipeline') drawResult(); } });
  await drawList();
}

// ===========================================================================
// 2. Retraining
// ===========================================================================
async function pageRetrain(root) {
  const S = { runs: [], sel: null, err: null };
  const pipe = h('section', { class: 'panel' });
  const live = h('div');
  const resultBox = h('div');
  const hist = h('div');
  root.append(h('div', { class: 'stack' },
    pageHead('Retraining otomatis',
      'Pipeline tujuh tahap seperti pipeline Python: ingesti, validasi data, training ML dan DL, evaluasi, validation gate, registrasi, dan deployment. Dipicu data baru atau dijalankan manual. Training berjalan di Web Worker, jadi halaman tetap bisa dipakai.'),
    pipe, live, resultBox, hist));

  function stepStates(st, latest) {
    const out = M.STEPS.map(() => ['pending', 'Menunggu']);
    if (st.running) {
      const i = Math.max(0, M.STEPS.indexOf(st.step));
      return M.STEPS.map((_, n) => (n < i ? ['done', 'Selesai'] : n === i ? ['active', 'Berjalan'] : ['pending', 'Menunggu']));
    }
    if (!latest) return out;
    if (latest.status === 'succeeded') return M.STEPS.map(() => ['done', 'Selesai']);
    if (latest.status === 'skipped') return M.STEPS.map((_, n) => (n === 0 ? ['done', 'Selesai'] : ['skip', 'Dilewati']));
    const failAt = { failed_validation: 1, rejected_by_gate: 4 }[latest.status];
    if (failAt != null) return M.STEPS.map((_, n) => (n < failAt ? ['done', 'Selesai'] : n === failAt ? ['fail', latest.status === 'rejected_by_gate' ? 'Ditolak' : 'Gagal'] : ['skip', n >= 5 && failAt === 4 && n === 5 ? 'Dicatat' : 'Tidak dijalankan']));
    if (latest.status === 'error') return M.STEPS.map((_, n) => (n === 0 ? ['fail', 'Error'] : ['skip', 'Tidak dijalankan']));
    return out;
  }

  async function start() {
    S.err = null;
    const r = M.runPipeline({ trigger: 'manual', force: true });
    drawPipe();
    const res = await r;
    if (res.status === 'busy') S.err = new Error('Pipeline sedang berjalan');
  }

  function drawPipe() {
    const st = M.pipelineStatus(), latest = S.runs[0];
    const states = stepStates(st, latest);
    const stepper = h('ol', { class: 'stepper', 'aria-label': 'Tahapan pipeline' }, M.STEPS.map((k, i) => {
      const [cls, txt] = states[i];
      return h('li', { class: cls, 'aria-current': cls === 'active' ? 'step' : null },
        h('div', { class: 'node' }, cls === 'done' ? icon('check') : cls === 'fail' ? icon('x') : cls === 'active' ? icon('spin') : String(i + 1)),
        h('div', { class: 'nm' }, STEP_NAMES[k]), h('div', { class: 'st' }, txt));
    }));
    const prof = st.running ? st.profile : null;
    clear(pipe).append(
      h('div', { class: 'ph' }, h('h2', null, 'Pipeline retraining'),
        st.running ? h('span', { class: 'badge info' }, `Berjalan · pemicu ${TRIGGER[st.trigger] || st.trigger}`) : latest ? badge(RUN_STATUS, latest.status) : null,
        h('button', { type: 'button', class: 'btn primary sp', disabled: st.running, onclick: start }, st.running ? 'Pipeline berjalan...' : 'Jalankan pipeline')),
      stepper,
      h('div', { class: 'pb small muted pipe-foot' },
        prof ? `Profil konfigurasi: ${prof.name}${prof.unsaved ? ' (dengan perubahan belum disimpan)' : ''}. ` : 'Parameter training dan ambang gate diambil dari profil konfigurasi yang dipakai. ',
        h('a', { href: '#/modeling' }, 'Ubah di halaman Modeling'), '.'));
    if (S.err) pipe.append(h('div', { class: 'pb' }, errorBox(S.err)));
  }

  let raf = 0;
  function drawLive() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const st = M.pipelineStatus();
      if (!st.running && !st.logs.length) { clear(live); return; }
      const ep = st.epochs, last = ep[ep.length - 1];
      let phase = 'Menunggu';
      if (st.running) {
        if (st.step === 'training' && st.phase === 'ml') phase = 'Melatih ML: cross-validation lalu Logistic Regression pada data latih';
        else if (st.step === 'training' && st.phase === 'dl') phase = last ? `Melatih DL: epoch ${last.epoch} · AUC validasi ${f4(last.val_auc)} · terbaik epoch ${last.best_epoch} (${f4(last.best_val_auc)}) · berhenti bila ${last.patience} epoch tanpa perbaikan` : 'Melatih DL: menyiapkan MLP';
        else if (st.step === 'training') phase = 'Menyiapkan fitur dan pembagian data';
        else phase = `${STEP_NAMES[st.step] || 'Menyiapkan'}...`;
      } else phase = 'Run terakhir di sesi ini selesai';
      const logEl = h('pre', { class: 'logbox', tabindex: '0', 'aria-label': 'Log pipeline' }, st.logs.join('\n'));
      clear(live).append(h('div', { class: 'grid2' },
        card('Kurva training DL', st.running ? 'langsung' : null,
          h('p', { class: 'small', 'aria-live': 'polite' }, phase),
          epochChart(ep, { best: last?.best_epoch, maxEpochs: last?.max_epochs, live: st.running })),
        card('Log', null, logEl)));
      logEl.scrollTop = logEl.scrollHeight;
    });
  }

  function metricRow(name, m, note = null, cls = null) {
    return h('tr', { class: cls }, h('td', null, name, note ? h('span', { class: 'small muted' }, ` ${note}`) : null),
      ...['roc_auc_ovr', 'f1_macro', 'accuracy', 'risk_auc'].map((k) => h('td', { class: 'r tnum' }, m ? f4(m[k]) : '-')));
  }
  function drawResult() {
    clear(resultBox);
    const r = S.runs[0];
    if (!r || r.status === 'running') return;
    const body = [];
    if (r.status === 'succeeded') body.push(h('div', { class: 'alert ok' }, icon('check'), h('div', null, h('strong', null, `${r.model_version} lolos gate dan sekarang production`),
      'Penilaian proyek di dashboard teknis browser ini memakai versi ini. Halaman publik tetap memakai v001.',
      h('div', { class: 'row', style: 'margin-top:8px' }, h('a', { class: 'btn sm', href: '#/registry' }, 'Lihat model card'), h('a', { class: 'btn sm', href: '#/inferensi' }, 'Coba penilaian proyek')))));
    if (r.status === 'rejected_by_gate') body.push(h('div', { class: 'alert warn' }, icon('warn'), h('div', null, h('strong', null, `${r.model_version} tidak dipromosikan`),
      `Challenger tidak lolos validation gate, jadi production tetap ${r.gate?.champion_version}. Versi ini tetap tercatat di registry sebagai ditolak.`)));
    if (r.status === 'failed_validation') body.push(h('div', { class: 'alert err' }, icon('alert'), h('div', null, h('strong', null, 'Data gagal validasi; training tidak dijalankan'), h('ul', { class: 'err-ul' }, (r.errors || r.validation?.errors || []).map((e) => h('li', null, e))))));
    if (r.status === 'skipped') body.push(h('div', { class: 'alert info' }, icon('info'), h('div', null, h('strong', null, 'Retraining dilewati'), 'Data latih sama dengan data model production. Jalankan pipeline manual untuk tetap melatih, misalnya setelah mengubah parameter training.')));
    if (r.status === 'error') body.push(errorBox(new Error(r.error || 'Pipeline error')));
    if (r.metrics) {
      const tm = r.metrics;
      body.push(h('div', { class: 'grid2' },
        h('div', null, h('div', { class: 'tablewrap' }, h('table', null, th(['Model (data uji yang sama)', 'ROC AUC', 'F1 macro', 'Akurasi', 'AUC risiko'], [1, 2, 3, 4]),
          h('tbody', null,
            metricRow(`Champion ${r.gate?.champion_version || '-'}`, r.champion_metrics, '(production sebelumnya)'),
            metricRow(`${r.model_version} · ML`, tm.ml), metricRow(`${r.model_version} · DL`, tm.dl),
            metricRow(`${r.model_version} · Ensemble`, tm.ensemble, '(dipakai)', 'hl'),
            metricRow('Baseline kelas mayoritas', { ...tm.baseline_majority, risk_auc: null })))),
          h('p', { class: 'small muted', style: 'margin-top:6px' }, `Data uji: ${fmtNum(r.metrics.ensemble.confusion_matrix.matrix.flat().reduce((a, b) => a + b, 0))} proyek yang tidak pernah dilatihkan ke model mana pun.`)),
        gateList(r.gate)));
    }
    resultBox.append(card(`Hasil run #${r.id}`, `${fmtDate(r.finished_at)} · pemicu ${TRIGGER[r.trigger] || r.trigger}`, ...body));
  }

  function drawHistory() {
    const sel = S.runs.find((r) => r.id === S.sel) || S.runs[0];
    const detail = sel ? h('div', { class: 'grid2' },
      h('div', { class: 'stack' }, h('dl', { class: 'kv' },
        h('dt', null, 'Sumber data'), h('dd', null, (sel.data_sources || []).join(', ') || '-'),
        h('dt', null, 'Baris'), h('dd', { class: 'tnum' }, fmtNum(sel.n_rows)),
        h('dt', null, 'Hash data'), h('dd', { class: 'mono' }, sel.data_hash || '-'),
        h('dt', null, 'Profil'), h('dd', null, sel.profile ? `${sel.profile.name}${sel.profile.unsaved ? ' (belum disimpan)' : ''}` : '-'),
        h('dt', null, 'Selesai'), h('dd', null, fmtDate(sel.finished_at)),
        h('dt', null, 'Validasi data'), h('dd', null, sel.validation ? (sel.validation.passed ? 'Lolos' : `Gagal: ${sel.validation.errors.join('; ')}`) : '-')),
      gateList(sel.gate)),
      h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:4px' }, 'Log'), h('pre', { class: 'logbox', tabindex: '0' }, (sel.logs || []).join('\n') || '(tanpa log)'))) : null;
    clear(hist).append(card('Riwayat run', `${S.runs.length} run di browser ini`,
      S.runs.length ? h('div', { class: 'tablewrap' }, h('table', null, th(['Run', 'Mulai', 'Pemicu', 'Status', 'Baris data', 'Versi', ''], [4]),
        h('tbody', null, S.runs.map((r) => h('tr', { class: sel && sel.id === r.id ? 'sel' : '' },
          h('td', { class: 'tnum' }, `#${r.id}`), h('td', null, fmtDate(r.started_at)), h('td', null, TRIGGER[r.trigger] || r.trigger),
          h('td', null, badge(RUN_STATUS, r.status)), h('td', { class: 'r tnum' }, fmtNum(r.n_rows)), h('td', null, r.model_version || '-'),
          h('td', { class: 'r' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { S.sel = r.id; drawHistory(); } }, 'Detail')))))))
        : h('p', { class: 'muted' }, 'Belum ada run. Terima batch di halaman Data baru, atau jalankan pipeline manual.'),
      detail));
  }

  async function reload() { S.runs = await M.runs(20); drawPipe(); drawLive(); drawResult(); drawHistory(); }
  M.onChange((w) => {
    if (w === 'epoch') drawLive();
    else if (w === 'pipeline') { const st = M.pipelineStatus(); if (st.running) { drawPipe(); drawLive(); } else reload(); }
  });
  await reload();
}

// ===========================================================================
// 3. Registry model
// ===========================================================================
async function pageRegistry(root) {
  const S = { models: null, cardV: null, card: null, cm: 'ensemble', err: null };
  const regBox = h('div'), cardBox = h('div'), resetBox = h('div');
  root.append(h('div', { class: 'stack' },
    pageHead('Registry model',
      'Setiap run yang sampai tahap registrasi menghasilkan versi baru beserta model card. Versi yang lolos validation gate otomatis menjadi production; versi lain bisa dipromosikan manual, dan production bisa di-rollback ke versi sebelumnya.'),
    regBox, cardBox, resetBox));

  const act = async (fn) => { S.err = null; try { await fn(); } catch (e) { S.err = e; } await load(); };
  async function load() {
    S.models = await M.models();
    if (!S.cardV || !S.models.versions.some((v) => v.version === S.cardV)) S.cardV = S.models.production;
    try { S.card = await M.modelCard(S.cardV); } catch (e) { S.card = null; S.err = e; }
    drawReg(); drawCard();
  }

  function drawReg() {
    const m = S.models;
    const confirmHost = h('div');
    clear(regBox).append(h('section', { class: 'panel' },
      h('div', { class: 'ph' }, h('h2', null, 'Versi model'), h('span', { class: 'badge go' }, `Production: ${m.production}`),
        h('button', { type: 'button', class: 'btn sm sp', disabled: (m.history || []).length < 2, onclick: () => act(M.rollback) }, 'Rollback')),
      S.err ? h('div', { class: 'pb' }, errorBox(S.err)) : null,
      h('div', { class: 'tablewrap' }, h('table', null, th(['Versi', 'Status', 'Dilatih di', 'ROC AUC', 'F1 macro', 'Dibuat', ''], [3, 4]),
        h('tbody', null, [...m.versions].reverse().map((v) => h('tr', { class: S.cardV === v.version ? 'sel' : '' },
          h('td', { style: 'font-weight:650' }, v.version), h('td', null, badge(MODEL_STATUS, v.status)), h('td', null, ORIGIN[v.origin] || v.origin || '-'),
          h('td', { class: 'r tnum' }, f4(v.test_roc_auc_ovr)), h('td', { class: 'r tnum' }, f4(v.test_f1_macro)), h('td', null, fmtDate(v.created_at)),
          h('td', { class: 'r nowrap' },
            h('button', { type: 'button', class: 'btn sm', onclick: async () => { S.cardV = v.version; await load(); cardBox.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, 'Model card'), ' ',
            h('button', { type: 'button', class: 'btn sm', disabled: v.status === 'production' || v.status === 'rejected', title: v.status === 'rejected' ? 'Versi yang gagal gate tidak dapat dipromosikan' : null, onclick: () => act(() => M.promote(v.version)) }, 'Promosikan'),
            v.origin === 'browser' && v.status !== 'production' ? [' ', h('button', { type: 'button', class: 'btn sm', onclick: () => confirmInline(confirmHost, `Hapus ${v.version} dari registry browser ini?`, 'Hapus versi', () => act(() => M.removeVersion(v.version))) }, 'Hapus')] : null)))))),
      h('div', { class: 'pb' }, confirmHost,
        (m.history || []).length ? h('details', null, h('summary', { class: 'small', style: 'cursor:pointer;font-weight:600' }, `Riwayat promosi (${m.history.length})`),
          h('table', { style: 'margin-top:8px' }, th(['Waktu', 'Dari', 'Ke', 'Alasan']),
            h('tbody', null, [...m.history].reverse().map((x) => h('tr', null, h('td', null, fmtDate(x.ts)), h('td', null, x.from || '-'), h('td', null, x.to), h('td', null, reasonText(x.reason))))))) : null)));
  }

  function drawCard() {
    clear(cardBox);
    const c = S.card;
    if (!c) return;
    const tm = c.test_metrics, base = tm.baseline_majority;
    const METRICS = [['roc_auc_ovr', 'ROC AUC (OvR)'], ['f1_macro', 'F1 macro'], ['accuracy', 'Akurasi'], ['balanced_accuracy', 'Akurasi seimbang'], ['risk_auc', 'AUC skor risiko (High + Critical)']];
    const cm = tm[S.cm]?.confusion_matrix;
    const cmTable = cm ? h('table', { class: 'cm' }, h('thead', null, h('tr', null, h('th', { class: 'corner' }, 'Sebenarnya \\ Prediksi'), cm.labels.map((l) => h('th', null, l)))),
      h('tbody', null, cm.matrix.map((row, i) => {
        const tot = row.reduce((a, b) => a + b, 0) || 1;
        return h('tr', null, h('th', { class: 'rl' }, cm.labels[i]), row.map((v, j) => {
          const a = v / tot;
          return h('td', { style: `background:rgba(14,14,14,${(0.06 + a * 0.84).toFixed(2)});color:${a > 0.4 ? '#fff' : 'var(--text)'}`, title: `${cm.labels[i]} diprediksi ${cm.labels[j]}: ${v}` }, v);
        }));
      }))) : null;
    const prof = c.config_profile;
    cardBox.append(h('div', { class: 'stack' },
      card(`Model card ${c.version}`, `${ORIGIN[c.origin] || c.origin} · ${fmtDate(c.created_at)} · pemicu ${TRIGGER[c.trigger] || c.trigger}`,
        h('div', { class: 'grid2' },
          h('dl', { class: 'kv' },
            h('dt', null, 'Data'), h('dd', null, `${fmtNum(c.n_rows)} baris · ${(c.data_sources || []).join(', ')}`),
            h('dt', null, 'Hash data'), h('dd', { class: 'mono' }, c.web_data_hash || c.data_hash),
            h('dt', null, 'Split'), h('dd', { class: 'tnum' }, `latih ${fmtNum(c.split_sizes.train)} · validasi ${fmtNum(c.split_sizes.val)} · uji ${fmtNum(c.split_sizes.test)}`),
            h('dt', null, 'ML'), h('dd', null, 'Logistic Regression', c.ml_cv_scores?.logistic_regression ? ` · CV ${f4(c.ml_cv_scores.logistic_regression.mean)} ± ${f4(c.ml_cv_scores.logistic_regression.std)}` : ''),
            h('dt', null, 'DL'), h('dd', null, `${c.dl_architecture.type}, lapisan ${c.dl_architecture.hidden_layers.join('-')}, dropout ${comma(c.dl_architecture.dropout)}, epoch terbaik ${c.dl_architecture.best_epoch}`),
            h('dt', null, 'Profil konfigurasi'), h('dd', null, prof ? `${prof.name}${prof.unsaved ? ' (belum disimpan)' : ''}` : 'config.py (pipeline Python)'),
            h('dt', null, 'Seed'), h('dd', null, String(c.seed))),
          gateList(c.gate)),
        c.notes ? h('p', { class: 'small muted' }, c.notes) : null),
      h('div', { class: 'grid2' },
        card('Metrik di data uji', 'tebal = terbaik',
          h('div', { class: 'tablewrap' }, h('table', null, th(['Metrik', `Baseline (${base.majority_class})`, 'ML', 'DL', 'Ensemble'], [1, 2, 3, 4]),
            h('tbody', null, METRICS.map(([k, l]) => {
              const vals = { ml: tm.ml?.[k], dl: tm.dl?.[k], ensemble: tm.ensemble?.[k] };
              const best = Math.max(...Object.values(vals).filter((x) => x != null));
              return h('tr', null, h('td', null, l), h('td', { class: 'r tnum muted' }, base[k] != null ? f4(base[k]) : '-'),
                ['ml', 'dl', 'ensemble'].map((mm) => h('td', { class: `r tnum${vals[mm] === best ? ' best' : ''}` }, f4(vals[mm]))));
            })))),
          h('p', { class: 'small muted' }, 'Data simulasi, bukan data proyek Neuronworks.')),
        card('Confusion matrix', null,
          seg('Model', [['ml', 'ML'], ['dl', 'DL'], ['ensemble', 'Ensemble']], S.cm, (v) => { S.cm = v; drawCard(); }),
          h('div', { class: 'tablewrap' }, cmTable),
          h('p', { class: 'small muted' }, 'Baris: kelas sebenarnya. Kolom: prediksi.'))),
      c.dl_history?.length ? card('Kurva training DL', `${c.dl_history.length} epoch`, epochChart(c.dl_history, { best: c.dl_architecture.best_epoch, wide: true })) : null));
  }

  function drawReset() {
    const host = h('div');
    clear(resetBox).append(card('Kembalikan ke keadaan awal', null,
      h('p', { class: 'small' }, 'Menghapus semua versi hasil browser, batch data baru, riwayat run, log kejadian, dan log prediksi di browser ini. Registry kembali hanya berisi v001. Berguna sebelum demo.'),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm danger', onclick: () => confirmInline(host, 'Hapus semua data MLOps di browser ini?', 'Ya, kembalikan', () => act(M.resetAll)) }, 'Reset MLOps browser ini')),
      host));
  }
  M.onChange((w) => { if (w === 'registry') load(); });
  drawReset();
  await load();
}

// ===========================================================================
// 4. Monitoring
// ===========================================================================
async function pageMonitoring(root) {
  const S = { stats: null, drift: null, events: [], n: 200, sim: null, busy: false, err: null };
  const body = h('div');
  root.append(h('div', { class: 'stack' },
    pageHead('Monitoring model production',
      'Setiap penilaian proyek di dashboard teknis dicatat. Distribusi input terbaru dibandingkan dengan data latih model production memakai PSI; bila banyak atribut bergeser, drift dinyatakan terdeteksi dan bisa memicu retraining.'),
    body));

  async function load() {
    try { [S.stats, S.drift, S.events] = await Promise.all([M.stats(), M.drift(), M.events(30)]); S.err = null; } catch (e) { S.err = e; }
    draw();
  }
  async function simulate(kind) {
    S.busy = true; S.sim = null; draw();
    try { S.sim = { ok: true, r: await M.simulate(S.n, kind) }; } catch (e) { S.sim = { ok: false, e }; }
    S.busy = false; await load();
  }

  function draw() {
    clear(body);
    if (S.err) { body.append(errorBox(S.err)); return; }
    if (!S.stats) { body.append(h('p', { class: 'muted' }, 'Memuat...')); return; }
    body.append(h('div', { class: 'mon' }, h('div', { class: 'stack' }, statsPanel(), driftPanel()), h('div', { class: 'stack' }, simPanel(), eventsPanel())));
  }

  function statsPanel() {
    const s = S.stats, total = s.total;
    const colors = { GO: 'var(--go)', GO_BERSYARAT: 'var(--cond)', NO_GO: 'var(--nogo)' };
    return card('Prediksi tercatat', null,
      h('div', { class: 'stat-row' }, h('div', null, h('div', { class: 'v' }, fmtNum(total)), h('div', { class: 'k' }, 'Total')),
        ['GO', 'GO_BERSYARAT', 'NO_GO'].map((k) => h('div', null, h('div', { class: 'v' }, fmtNum(s.by_decision[k] || 0)), h('div', { class: 'k' }, DECISION[k].label, total ? ` · ${pct((s.by_decision[k] || 0) / total, 0)}` : '')))),
      total ? [
        h('div', { class: 'dist', role: 'img', 'aria-label': 'Sebaran keputusan' }, ['GO', 'GO_BERSYARAT', 'NO_GO'].map((k) => h('i', { style: `width:${((s.by_decision[k] || 0) / total) * 100}%;background:${colors[k]}` }))),
        h('div', { class: 'tablewrap' }, h('table', null, th(['Versi model', 'Prediksi', 'Rata-rata skor risiko'], [1, 2]),
          h('tbody', null, s.by_model_version.map((m) => h('tr', null, h('td', null, m.model_version), h('td', { class: 'r tnum' }, fmtNum(m.n)), h('td', { class: 'r tnum' }, f3(m.avg_risk_score))))))),
      ] : h('p', { class: 'muted' }, 'Belum ada prediksi. Jalankan penilaian proyek atau simulasi trafik di samping.'));
  }

  function driftPanel() {
    const d = S.drift;
    if (d.status === 'insufficient_data') {
      return card(`Drift input terhadap data latih ${d.model_version}`, null, badge(DRIFT_STATUS, d.status),
        h('div', { class: 'alert info' }, icon('info'), h('div', null, `Baru ${fmtNum(d.n_samples)} prediksi untuk ${d.model_version}; drift dihitung mulai ${d.min_samples} prediksi. Gunakan simulasi trafik.`)));
    }
    const t = d.thresholds, top = d.features.slice(0, 12), maxP = Math.max(t.psi_alert * 2, ...top.map((f) => f.psi));
    const r = d.prediction_drift.current_decision_rates;
    return card(`Drift input terhadap data latih ${d.model_version}`, `${fmtNum(d.n_samples)} prediksi terakhir`,
      h('div', { class: 'row' }, badge(DRIFT_STATUS, d.status), h('span', null, `${d.n_alert_features} dari ${d.features.length} atribut bergeser jauh (${pct(d.alert_ratio, 0)}); drift bila ≥ ${pct(t.alert_feature_ratio, 0)}.`)),
      h('p', { class: 'small' }, `Skor risiko rata-rata ${f3(d.prediction_drift.current_mean_risk_score)} · GO ${pct(r.GO || 0, 0)} · GO Bersyarat ${pct(r.GO_BERSYARAT || 0, 0)} · NO-GO ${pct(r.NO_GO || 0, 0)}`),
      d.retrain ? h('div', { class: 'alert info' }, icon('info'), h('div', null, 'Retraining otomatis saat drift aktif: pipeline dipicu. Lihat halaman Retraining.')) : null,
      h('div', { class: 'tablewrap' }, h('table', null, th(['Atribut', 'PSI', '', 'Level', 'Pergeseran'], [1]),
        h('tbody', null, top.map((f) => h('tr', null, h('td', null, f.feature.replaceAll('_', ' ')), h('td', { class: 'r tnum' }, f3(f.psi)),
          h('td', { style: 'width:20%' }, h('div', { class: 'psibar' }, h('i', { style: `width:${Math.min(100, (f.psi / maxP) * 100)}%;background:var(--${f.level === 'alert' ? 'nogo' : f.level === 'warning' ? 'cond' : 'go'})` }),
            h('b', { style: `left:${(t.psi_warn / maxP) * 100}%` }), h('b', { style: `left:${(t.psi_alert / maxP) * 100}%` }))),
          h('td', null, badge(LEVEL, f.level)),
          h('td', { class: 'small muted' }, f.type === 'numeric' ? `rata-rata ${fmtNum(f.ref_mean)} → ${fmtNum(f.cur_mean)}` : `terbanyak ${f.ref_mode} → ${f.cur_mode}`)))))));
  }

  function simPanel() {
    const nIn = h('input', { type: 'number', min: 1, max: 500, value: S.n, id: 'sim-n', class: 'num-in', oninput: (e) => { S.n = Math.min(500, Math.max(1, Number(e.target.value) || 200)); } });
    return card('Simulasi trafik', 'untuk demo',
      h('p', { class: 'small muted' }, 'Membuat penilaian sintetis dengan model production. Trafik drift menggeser atribut gate: teknologi baru, requirement berubah-ubah, klien pertama kali, kompleksitas naik.'),
      S.drift?.window ? h('p', { class: 'small muted' }, `Drift dihitung dari ${fmtNum(S.drift.window)} prediksi terakhir. Trafik drift sebanyak itu mengisi penuh jendela sehingga pergeserannya terlihat jelas.`) : null,
      h('div', { class: 'row' }, h('label', { for: 'sim-n', class: 'small' }, 'Jumlah'), nIn,
        h('button', { type: 'button', class: 'btn sm', disabled: S.busy, onclick: () => simulate('normal') }, 'Trafik normal'),
        h('button', { type: 'button', class: 'btn sm', disabled: S.busy, onclick: () => simulate('drift') }, 'Trafik drift')),
      S.busy ? h('p', { class: 'small', role: 'status' }, 'Menjalankan simulasi...') : null,
      S.sim ? (S.sim.ok ? h('div', { class: 'alert ok', role: 'status' }, icon('check'), h('div', null, h('strong', null, `${S.sim.r.logged} prediksi ${S.sim.r.scenario === 'drift' ? 'drift' : 'normal'} dicatat`),
        `GO ${pct(S.sim.r.decision_rates.GO, 0)} · GO Bersyarat ${pct(S.sim.r.decision_rates.GO_BERSYARAT, 0)} · NO-GO ${pct(S.sim.r.decision_rates.NO_GO, 0)} · skor rata-rata ${f3(S.sim.r.mean_risk_score)}`)) : errorBox(S.sim.e)) : null);
  }

  function eventsPanel() {
    const detail = (e) => {
      const d = e.detail || {};
      if (e.type === 'promote') return `${d.from || '(awal)'} → ${d.to}. Alasan: ${reasonText(d.reason)}`;
      if (e.type === 'data_accepted') return `${d.file} · ${fmtNum(d.rows)} baris`;
      if (e.type === 'data_rejected') return `${d.file} · ${(d.errors || []).length} masalah`;
      if (e.type === 'drift_alert') return `${d.model_version} · ${pct(d.alert_ratio, 0)} atribut bergeser jauh`;
      return Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(' · ');
    };
    return card('Log kejadian', null, S.events.length ? h('ul', { class: 'events' }, S.events.map((e) => h('li', null,
      h('div', null, h('span', { class: `badge ${['data_rejected', 'drift_alert'].includes(e.type) ? 'cond' : 'neutral'}` }, EVENT[e.type] || e.type), ' ', h('span', { class: 'ts' }, fmtDate(e.ts))),
      h('div', { class: 'small', style: 'margin-top:3px' }, detail(e))))) : h('p', { class: 'muted' }, 'Belum ada kejadian.'));
  }

  M.onChange((w) => { if (['preds', 'events', 'registry'].includes(w) && !S.busy) load(); });
  window.addEventListener('hashchange', () => { if (location.hash === '#/monitoring') load(); });
  await load();
}

const PAGES = { 'data-baru': pageData, retraining: pageRetrain, registry: pageRegistry, monitoring: pageMonitoring };

export async function mountMlops(id, root) {
  try { await PAGES[id](root); } catch (e) {
    console.error(e);
    clear(root).append(errorBox(new Error(`Halaman MLOps gagal dimuat: ${e.message}`)));
  }
}
