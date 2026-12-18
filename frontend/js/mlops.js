import { api } from './api.js';
import { h, clear, icon, pct, f3, fmtDate, fmtNum, errorBox } from './util.js';

const STEPS = [
  ['ingestion', 'Ingesti data'], ['validation', 'Validasi data'], ['training', 'Training ML dan DL'],
  ['evaluation', 'Evaluasi'], ['model_validation', 'Validation gate'], ['registration', 'Registrasi'], ['deployment', 'Deployment'],
];
const RUN_STATUS = {
  running: ['info', 'Berjalan'], succeeded: ['go', 'Berhasil'], rejected_by_gate: ['nogo', 'Ditolak validation gate'],
  failed_validation: ['nogo', 'Validasi data gagal'], skipped: ['neutral', 'Dilewati (data tidak berubah)'], error: ['nogo', 'Error'],
};
const MODEL_STATUS = { production: ['go', 'Production'], staging: ['cond', 'Staging'], archived: ['neutral', 'Arsip'], rejected: ['nogo', 'Ditolak gate'] };
const TRIGGER = { manual: 'Manual', cli: 'CLI', bootstrap: 'Bootstrap', new_data: 'Data baru', drift: 'Drift', schedule: 'Jadwal' };
const badge = (map, k) => { const [c, l] = map[k] || ['neutral', k]; return h('span', { class: 'badge ' + c }, l); };

export async function mountMlops(root) {
  const S = { tab: 'pipeline', runs: [], status: null, models: null, card: null, cardVersion: null, cmModel: 'ensemble', selRun: null, pending: null };
  let poll = null, alive = true;

  const tabsEl = h('div', { class: 'subtabs', role: 'tablist', 'aria-label': 'Bagian MLOps' });
  const content = h('div');
  const TABS = [['pipeline', 'Pipeline dan riwayat'], ['registry', 'Registry dan model card'], ['data', 'Data baru']];
  TABS.forEach(([k, l]) => tabsEl.append(h('button', { role: 'tab', dataset: { k }, onclick: () => setTab(k) }, l)));
  root.append(h('div', { class: 'ctx' }, h('div', null, h('h1', null, 'MLOps Level 1'),
    h('p', null, 'Pipeline retraining otomatis: validasi data, training, validation gate, registry berbasis berkas, dan deployment model.'))), tabsEl, content);

  function setTab(k) {
    S.tab = k;
    tabsEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', b.dataset.k === k));
    draw();
  }
  function draw() {
    clear(content);
    if (S.tab === 'pipeline') content.append(drawPipeline());
    else if (S.tab === 'registry') content.append(drawRegistry());
    else content.append(drawData());
  }

  // ---------- polling ----------
  async function refreshPipeline() {
    try {
      const [st, runs] = await Promise.all([api.pipelineStatus(), api.pipelineRuns(20)]);
      if (!alive) return;
      S.status = st; S.runs = runs;
      if (S.pending) {
        const latest = runs[0];
        const started = latest && latest.id !== S.pending.prevId;
        if ((started && latest.status !== 'running' && !st.running) || Date.now() - S.pending.ts > 25000 && !st.running) {
          if (started) { S.pending = null; loadModels(); } else S.pending = null;
        }
      }
      if (S.tab === 'pipeline') draw();
    } catch { /* abaikan, coba lagi */ }
  }
  async function loadModels() {
    try { S.models = await api.models(); if (!S.cardVersion) S.cardVersion = S.models.production || S.models.versions[0]?.version; await loadCard(); } catch (e) { S.modelsErr = e; }
    if (alive && S.tab !== 'pipeline') draw();
  }
  async function loadCard() {
    if (!S.cardVersion) return;
    try { S.card = await api.modelCard(S.cardVersion); S.cardErr = null; } catch (e) { S.card = null; S.cardErr = e; }
  }
  const isActive = () => S.status?.running || S.runs[0]?.status === 'running' || !!S.pending;
  poll = setInterval(refreshPipeline, 1500);
  await Promise.all([refreshPipeline(), loadModels()]);
  setTab('pipeline');

  // ---------- pipeline ----------
  async function startRun() {
    S.pending = { prevId: S.runs[0]?.id ?? 0, ts: Date.now() };
    draw();
    try {
      const r = await api.pipelineRun(true);
      if (r.status === 'busy') S.pending = null;
    } catch (e) { S.pending = null; S.runErr = e; }
    refreshPipeline(); window.dispatchEvent(new Event('nw:health'));
  }
  function stepStates() {
    const st = S.status, latest = S.runs[0];
    const out = STEPS.map(() => ['pending', 'Menunggu']);
    if (st?.running) {
      const i = STEPS.findIndex(([k]) => k === st.step);
      STEPS.forEach((_, n) => { out[n] = n < i ? ['done', 'Selesai'] : n === i ? ['active', 'Berjalan'] : ['pending', 'Menunggu']; });
      if (i < 0) out[0] = ['active', 'Berjalan'];
      return out;
    }
    if (S.pending) { out[0] = ['active', 'Memulai...']; return out; }
    if (!latest) return out;
    const failAt = { failed_validation: 1, rejected_by_gate: 4 }[latest.status];
    if (latest.status === 'succeeded') return STEPS.map(() => ['done', 'Selesai']);
    if (latest.status === 'skipped') return STEPS.map((_, n) => (n === 0 ? ['done', 'Selesai'] : ['skip', 'Dilewati']));
    if (failAt != null) return STEPS.map((_, n) => (n < failAt ? ['done', 'Selesai'] : n === failAt ? ['fail', latest.status === 'rejected_by_gate' ? 'Ditolak' : 'Gagal'] : ['skip', 'Tidak dijalankan']));
    if (latest.status === 'error') return STEPS.map((_, n) => (n === 0 ? ['fail', 'Error'] : ['skip', 'Tidak dijalankan']));
    return out;
  }
  function drawPipeline() {
    const wrap = h('div', { class: 'stack' });
    const active = isActive();
    const latest = S.runs[0];
    const states = stepStates();
    const stepper = h('ol', { class: 'stepper', 'aria-label': 'Tahapan pipeline' });
    STEPS.forEach(([k, l], i) => {
      const [cls, txt] = states[i];
      stepper.append(h('li', { class: cls, 'aria-current': cls === 'active' ? 'step' : null },
        h('div', { class: 'node' }, cls === 'done' ? icon('check') : cls === 'fail' ? icon('x') : cls === 'active' ? icon('spin') : String(i + 1)),
        h('div', { class: 'nm' }, l), h('div', { class: 'st' }, txt)));
    });
    const hd = h('div', { class: 'ph' }, 'Pipeline retraining',
      active ? h('span', { class: 'badge info' }, `Berjalan${S.status?.trigger ? ' · pemicu ' + (TRIGGER[S.status.trigger] || S.status.trigger) : ''}`) : latest ? badge(RUN_STATUS, latest.status) : null,
      h('button', { class: 'btn primary sp', disabled: active, onclick: startRun }, active ? 'Pipeline berjalan...' : 'Jalankan pipeline'));
    const pn = h('div', { class: 'panel' }, hd, stepper);
    if (S.runErr) pn.append(h('div', { class: 'pb' }, errorBox(S.runErr)));
    if (latest && !active) {
      const sum = h('div', { class: 'pb', style: 'border-top:1px solid var(--line-2)' });
      sum.append(h('div', { class: 'small' }, `Run terakhir #${latest.id} · ${fmtDate(latest.started_at)} · pemicu ${TRIGGER[latest.trigger] || latest.trigger} · ${fmtNum(latest.n_rows)} baris`,
        latest.model_version ? ` · versi ${latest.model_version}` : ''));
      if (latest.status === 'rejected_by_gate') sum.append(h('div', { class: 'alert warn', style: 'margin-top:10px' }, icon('warn'), h('div', null, h('strong', null, 'Model baru tidak dipromosikan'), 'Challenger tidak lolos validation gate, model production tetap dipertahankan.')));
      if (latest.status === 'failed_validation') sum.append(h('div', { class: 'alert err', style: 'margin-top:10px' }, icon('alert'), h('div', null, h('strong', null, 'Data gagal validasi'), (latest.validation?.errors || []).join('; ') || latest.error || '')));
      if (latest.status === 'error') sum.append(h('div', { class: 'alert err', style: 'margin-top:10px' }, icon('alert'), h('div', null, h('strong', null, 'Pipeline error'), latest.error || 'Lihat log run.')));
      if (latest.status === 'skipped') sum.append(h('div', { class: 'alert info', style: 'margin-top:10px' }, icon('info'), h('div', null, 'Data tidak berubah sejak run sebelumnya, training dilewati.')));
      pn.append(sum);
    }
    wrap.append(pn);

    // riwayat
    const sel = S.runs.find((r) => r.id === S.selRun) || S.runs[0];
    const tb = h('tbody');
    S.runs.forEach((r) => tb.append(h('tr', { class: sel && sel.id === r.id ? 'sel' : '' },
      h('td', { class: 'num' }, '#' + r.id), h('td', null, fmtDate(r.started_at)), h('td', null, TRIGGER[r.trigger] || r.trigger),
      h('td', null, badge(RUN_STATUS, r.status)), h('td', { class: 'r num' }, fmtNum(r.n_rows)), h('td', null, r.model_version || '-'),
      h('td', { class: 'r' }, h('button', { class: 'btn sm', onclick: () => { S.selRun = r.id; draw(); } }, 'Detail')))));
    wrap.append(h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Riwayat run'),
      S.runs.length ? h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, ['Run', 'Mulai', 'Pemicu', 'Status', 'Baris data', 'Versi model', ''].map((x, i) => h('th', { class: i === 4 ? 'r' : '' }, x)))), tb))
        : h('div', { class: 'pb muted' }, 'Belum ada run.')));
    if (sel) wrap.append(runDetail(sel));
    return wrap;
  }
  function gateChecks(g) {
    if (!g) return null;
    return h('div', null,
      h('div', null, g.passed ? h('span', { class: 'badge go' }, icon('check'), 'Lolos validation gate') : h('span', { class: 'badge nogo' }, icon('x'), 'Tidak lolos validation gate')),
      h('ul', { class: 'gate-checks' }, Object.entries(g.checks || {}).map(([k, ok]) => h('li', { class: ok ? 'p' : 'f' }, icon(ok ? 'check' : 'x'), h('span', { style: 'color:var(--text)' }, k, ok ? ' (lolos)' : ' (gagal)')))),
      h('div', { class: 'small muted', style: 'margin-top:6px' }, `ROC AUC challenger ${f3(g.challenger_roc_auc_ovr)}`, g.champion_version ? ` · champion ${g.champion_version} ${f3(g.champion_roc_auc_ovr)}` : ' · belum ada champion'));
  }
  function runDetail(r) {
    const v = r.validation;
    return h('div', { class: 'panel' }, h('div', { class: 'ph' }, `Detail run #${r.id}`, badge(RUN_STATUS, r.status)),
      h('div', { class: 'pb' }, h('div', { class: 'grid2' },
        h('div', { class: 'stack' },
          h('dl', { class: 'kv' }, h('dt', null, 'Sumber data'), h('dd', null, (r.data_sources || []).join(', ') || '-'), h('dt', null, 'Baris'), h('dd', { class: 'num' }, fmtNum(r.n_rows)),
            h('dt', null, 'Selesai'), h('dd', null, fmtDate(r.finished_at)), h('dt', null, 'Validasi data'), h('dd', null, v ? (v.passed ? 'Lolos' : 'Gagal: ' + v.errors.join('; ')) : '-'),
            v?.warnings?.length ? [h('dt', null, 'Peringatan'), h('dd', null, v.warnings.join('; '))] : null),
          gateChecks(r.gate)),
        h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:4px' }, 'Log'), h('pre', { class: 'logbox', tabindex: 0 }, (r.logs || []).join('\n') || '(tanpa log)')))));
  }

  // ---------- registry ----------
  async function doPromote(v) {
    if (!confirm(`Promosikan ${v} menjadi model production? Layanan prediksi akan langsung memakai versi ini.`)) return;
    try { await api.promote(v); await loadModels(); window.dispatchEvent(new Event('nw:health')); } catch (e) { S.modelsErr = e; draw(); }
  }
  async function doRollback() {
    if (!confirm('Kembalikan production ke versi sebelumnya?')) return;
    try { await api.rollback(); S.cardVersion = null; await loadModels(); window.dispatchEvent(new Event('nw:health')); } catch (e) { S.modelsErr = e; draw(); }
  }
  function drawRegistry() {
    const wrap = h('div', { class: 'stack' });
    if (S.modelsErr) { wrap.append(errorBox(S.modelsErr)); S.modelsErr = null; }
    const m = S.models;
    if (!m) { wrap.append(h('div', { class: 'panel pb muted' }, 'Memuat registry...')); return wrap; }
    const tb = h('tbody');
    m.versions.forEach((v) => {
      const isProd = v.status === 'production';
      tb.append(h('tr', { class: S.cardVersion === v.version ? 'sel' : '' },
        h('td', { style: 'font-weight:650' }, v.version), h('td', null, badge(MODEL_STATUS, v.status)), h('td', null, (v.ml_algorithm || '').replace(/_/g, ' ')),
        h('td', { class: 'r num' }, f3(v.test_roc_auc_ovr)), h('td', { class: 'r num' }, f3(v.test_f1_macro)), h('td', null, fmtDate(v.created_at)),
        h('td', { class: 'r', style: 'white-space:nowrap' },
          h('button', { class: 'btn sm', onclick: async () => { S.cardVersion = v.version; await loadCard(); draw(); } }, 'Lihat card'), ' ',
          h('button', { class: 'btn sm', disabled: isProd || v.status === 'rejected', title: v.status === 'rejected' ? 'Versi yang gagal gate tidak dapat dipromosikan' : '', onclick: () => doPromote(v.version) }, 'Promosikan'))));
    });
    wrap.append(h('div', { class: 'panel' },
      h('div', { class: 'ph' }, 'Model registry', m.production ? h('span', { class: 'badge go' }, `Production: ${m.production}`) : h('span', { class: 'badge nogo' }, 'Belum ada production'),
        h('button', { class: 'btn sm sp', onclick: doRollback, disabled: (m.history || []).length < 2 }, 'Rollback')),
      h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, ['Versi', 'Status', 'Algoritma ML', 'ROC AUC', 'F1 macro', 'Dibuat', ''].map((x, i) => h('th', { class: i === 3 || i === 4 ? 'r' : '' }, x)))), tb)),
      (m.history || []).length ? h('details', { class: 'pb', style: 'border-top:1px solid var(--line-2)' }, h('summary', { style: 'cursor:pointer;font-weight:600' }, `Riwayat promosi (${m.history.length})`),
        h('table', { style: 'margin-top:8px' }, h('thead', null, h('tr', null, ['Waktu', 'Dari', 'Ke', 'Alasan'].map((x) => h('th', null, x)))),
          h('tbody', null, m.history.slice().reverse().map((x) => h('tr', null, h('td', null, fmtDate(x.ts)), h('td', null, x.from || '-'), h('td', null, x.to), h('td', null, x.reason)))))) : null));
    wrap.append(S.card ? drawCard(S.card) : S.cardErr ? errorBox(S.cardErr) : null);
    return wrap;
  }
  const METRICS = [['roc_auc_ovr', 'ROC AUC (OvR)'], ['f1_macro', 'F1 macro'], ['accuracy', 'Akurasi'], ['balanced_accuracy', 'Akurasi seimbang'], ['risk_auc', 'AUC risiko (High+Critical)']];
  function drawCard(c) {
    const tm = c.test_metrics; const base = tm.baseline_majority;
    const wrap = h('div', { class: 'stack' });
    wrap.append(h('div', { class: 'panel' }, h('div', { class: 'ph' }, `Model card ${c.version}`, h('span', { class: 'muted small' }, `dibuat ${fmtDate(c.created_at)} · pemicu ${TRIGGER[c.trigger] || c.trigger} · seed ${c.seed}`)),
      h('div', { class: 'pb' }, h('div', { class: 'grid2' },
        h('dl', { class: 'kv' }, h('dt', null, 'Data'), h('dd', null, `${fmtNum(c.n_rows)} baris · ${(c.data_sources || []).join(', ')}`),
          h('dt', null, 'Hash data'), h('dd', { style: 'font-family:var(--mono);font-size:.8125rem' }, (c.data_hash || '').slice(0, 16)),
          h('dt', null, 'Split'), h('dd', { class: 'num' }, `Train ${fmtNum(c.split_sizes.train)} · Validasi ${fmtNum(c.split_sizes.val)} · Uji ${fmtNum(c.split_sizes.test)}`),
          h('dt', null, 'Model ML terpilih'), h('dd', null, (c.ml_algorithm || '').replace(/_/g, ' ')),
          h('dt', null, 'Model DL'), h('dd', null, c.dl_architecture ? `${c.dl_architecture.type}, lapisan ${c.dl_architecture.hidden_layers.join('-')}, dropout ${c.dl_architecture.dropout}, epoch terbaik ${c.dl_architecture.best_epoch}` : '-'),
          h('dt', null, 'Fitur'), h('dd', null, `${(c.feature_names || []).length} fitur setelah preprocessing`)),
        gateChecks(c.gate)))));

    // metrik
    const rows = METRICS.map(([k, l]) => {
      const vals = { ml: tm.ml?.[k], dl: tm.dl?.[k], ensemble: tm.ensemble?.[k] };
      const best = Math.max(...Object.values(vals).filter((x) => x != null));
      return h('tr', null, h('td', null, l), h('td', { class: 'r num muted' }, base[k] != null ? f3(base[k]) : '-'),
        ['ml', 'dl', 'ensemble'].map((m) => h('td', { class: 'r num' + (vals[m] === best ? ' best' : '') }, f3(vals[m]))));
    });
    const mt = h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Metrik pada data uji vs baseline'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'mtable' }, h('thead', null, h('tr', null, h('th', null, 'Metrik'), h('th', { class: 'r' }, `Baseline (kelas ${base.majority_class})`), h('th', { class: 'r' }, 'ML'), h('th', { class: 'r' }, 'DL'), h('th', { class: 'r' }, 'Ensemble'))), h('tbody', null, rows))),
      h('div', { class: 'pb small muted' }, 'Tebal = terbaik di antara ML, DL, ensemble. Baseline selalu menebak kelas mayoritas. Data sintetis, bukan data proyek Neuronworks.'));

    // CV
    const cv = c.ml_cv_scores || {};
    const maxCv = Math.max(...Object.values(cv).map((x) => x.mean), 1e-9);
    const cvp = h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Cross-validation kandidat ML (ROC AUC)'),
      h('div', { class: 'pb' }, h('table', null, h('thead', null, h('tr', null, ['Kandidat', 'Rata-rata ± simpangan', ''].map((x) => h('th', null, x)))),
        h('tbody', null, Object.entries(cv).sort((a, b) => b[1].mean - a[1].mean).map(([k, v]) => h('tr', null,
          h('td', { class: k === c.ml_algorithm ? 'best' : '' }, k.replace(/_/g, ' '), k === c.ml_algorithm ? h('span', { class: 'badge go', style: 'margin-left:8px' }, 'dipilih') : null),
          h('td', { class: 'num' }, `${f3(v.mean)} ± ${f3(v.std)}`),
          h('td', { style: 'width:35%' }, h('div', { class: 'psibar' }, h('i', { style: `width:${(v.mean / maxCv) * 100}%;background:var(--ink)` })))))))));

    // confusion matrix
    const cmSel = h('div', { class: 'row', role: 'group', 'aria-label': 'Pilih model' }, ['ml', 'dl', 'ensemble'].map((k) => h('button', { class: 'btn sm', 'aria-pressed': S.cmModel === k, style: S.cmModel === k ? 'background:var(--ink);color:#fff' : '', onclick: () => { S.cmModel = k; draw(); } }, k === 'ml' ? 'ML' : k === 'dl' ? 'DL' : 'Ensemble')));
    const cm = tm[S.cmModel]?.confusion_matrix;
    const cmTable = h('table', { class: 'cm' });
    if (cm) {
      cmTable.append(h('thead', null, h('tr', null, h('th'), cm.labels.map((l) => h('th', null, l)))));
      cmTable.append(h('tbody', null, cm.matrix.map((r, i) => {
        const tot = r.reduce((a, b) => a + b, 0) || 1;
        return h('tr', null, h('th', { class: 'rl' }, cm.labels[i]), r.map((v, j) => {
          const a = v / tot;
          return h('td', { style: `background:rgba(14,14,14,${(0.06 + a * 0.84).toFixed(2)});color:${a > 0.4 ? '#fff' : 'var(--text)'}${i === j ? ';outline:2px solid var(--ink);outline-offset:-2px' : ''}`, title: `Aktual ${cm.labels[i]}, prediksi ${cm.labels[j]}: ${v}` }, v);
        }));
      })));
    }
    const pc = tm[S.cmModel]?.per_class;
    const cmp = h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Confusion matrix (data uji)', h('span', { class: 'sp' }, cmSel)),
      h('div', { class: 'pb' }, h('div', { class: 'small muted', style: 'margin-bottom:6px' }, 'Baris = kelas aktual, kolom = kelas prediksi. Garis tebal = prediksi benar.'), cmTable,
        pc ? h('table', { style: 'margin-top:14px' }, h('thead', null, h('tr', null, ['Kelas', 'Precision', 'Recall', 'F1', 'Jumlah'].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
          h('tbody', null, Object.entries(pc).map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: 'r num' }, f3(v.precision)), h('td', { class: 'r num' }, f3(v.recall)), h('td', { class: 'r num' }, f3(v.f1)), h('td', { class: 'r num' }, fmtNum(v.support)))))) : null));

    wrap.append(mt, h('div', { class: 'mgrid' }, cmp, cvp));
    return wrap;
  }

  // ---------- data ----------
  function drawData() {
    const out = h('div');
    const fileIn = h('input', { type: 'file', accept: '.csv,text/csv', id: 'csv-in' });
    const nIn = h('input', { type: 'number', min: 10, max: 500, value: 80, id: 'n-in', style: 'width:90px;min-height:32px;padding:4px 8px;border:1px solid #b9b3ab;border-radius:5px' });
    const dl = h('a', { class: 'btn sm', href: api.sampleBatchUrl(80), download: 'sample_batch.csv' }, 'Unduh sample batch');
    nIn.addEventListener('input', () => { dl.href = api.sampleBatchUrl(Math.min(500, Math.max(10, Number(nIn.value) || 80))); });
    const result = h('div', { style: 'margin-top:14px' });
    const btn = h('button', { class: 'btn primary', onclick: async () => {
      if (!fileIn.files[0]) { clear(result).append(errorBox({ message: 'Pilih berkas CSV dulu.' })); return; }
      btn.disabled = true; btn.textContent = 'Mengunggah...';
      try {
        const r = await api.upload(fileIn.files[0]);
        if (r.accepted) {
          clear(result).append(h('div', { class: 'alert ok', role: 'status' }, icon('check'), h('div', null, h('strong', null, `Data diterima: ${fmtNum(r.rows)} baris (${r.stored_as})`), 'Retraining dipicu di background. Lihat progres di tab Pipeline.',
            r.validation.warnings?.length ? h('div', { class: 'small' }, 'Peringatan: ' + r.validation.warnings.join('; ')) : null)));
          S.pending = { prevId: S.runs[0]?.id ?? 0, ts: Date.now() }; setTimeout(refreshPipeline, 800);
        } else {
          clear(result).append(h('div', { class: 'alert err', role: 'alert' }, icon('alert'), h('div', null, h('strong', null, 'Data ditolak validasi'), h('ul', { class: 'plain', style: 'margin:4px 0 0;padding-left:18px' }, (r.validation.errors || []).map((e) => h('li', null, e))))));
        }
      } catch (e) { clear(result).append(errorBox(e)); }
      btn.disabled = false; btn.textContent = 'Unggah dan validasi';
    } }, 'Unggah dan validasi');
    out.append(h('div', { class: 'grid2' },
      h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Unggah data berlabel baru (CSV)'), h('div', { class: 'pb' },
        h('p', { class: 'small muted', style: 'margin-bottom:12px' }, 'Wajib memuat kolom Project_ID (unik, belum dipakai), 40 fitur, dan Risk_Level (Low, Medium, High, Critical). Maksimal 5 MB. Data yang lolos validasi otomatis memicu retraining.'),
        h('div', { class: 'row' }, fileIn, btn), result)),
      h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Contoh data untuk demo'), h('div', { class: 'pb' },
        h('p', { class: 'small muted', style: 'margin-bottom:12px' }, 'Unduh sample batch berlabel (diambil dari data mentah dengan derau kecil, ID baru unik), lalu unggah di sebelah untuk melihat pipeline berjalan.'),
        h('div', { class: 'row' }, h('label', { for: 'n-in', class: 'small' }, 'Jumlah baris'), nIn, dl)))));
    return out;
  }

  return () => { alive = false; clearInterval(poll); };
}
