import { api } from './api.js';
import { h, clear, icon, pct, f3, fmtDate, fmtNum, DECISION, CLASS_COLOR, errorBox } from './util.js';

const DRIFT_STATUS = {
  ok: ['go', 'Stabil'], warning: ['cond', 'Waspada'], drift_detected: ['nogo', 'Drift terdeteksi'],
  insufficient_data: ['neutral', 'Data belum cukup'], no_model: ['neutral', 'Belum ada model'],
};
const LEVEL = { ok: ['go', 'Normal'], warning: ['cond', 'Waspada'], alert: ['nogo', 'Alert'] };
const EVENT_TYPE = { promote: 'Promosi model', data_accepted: 'Data diterima', data_rejected: 'Data ditolak', drift_alert: 'Peringatan drift' };

export async function mountMonitoring(root) {
  const S = { stats: null, drift: null, events: [], n: 60, simMsg: null, busy: false };
  const body = h('div');
  root.append(h('div', { class: 'ctx' }, h('div', null, h('h1', null, 'Monitoring model'),
    h('p', null, 'Setiap penilaian dicatat. Distribusi input production dibandingkan dengan data training memakai PSI untuk mendeteksi drift.'))), body);

  async function load() {
    try {
      const [stats, drift, events] = await Promise.all([api.stats(), api.drift(), api.events(30)]);
      S.stats = stats; S.drift = drift; S.events = events; S.err = null;
    } catch (e) { S.err = e; }
    draw();
  }
  async function simulate(scenario) {
    S.busy = true; S.simMsg = null; draw();
    try {
      const r = await api.simulate(S.n, scenario);
      S.simMsg = { ok: true, r };
    } catch (e) { S.simMsg = { ok: false, e }; }
    S.busy = false; await load();
  }

  function draw() {
    clear(body);
    if (S.err) { body.append(errorBox(S.err)); return; }
    if (!S.stats) { body.append(h('div', { class: 'panel pb muted' }, 'Memuat...')); return; }
    const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
    left.append(statsPanel(), driftPanel());
    right.append(simPanel(), eventsPanel());
    body.append(h('div', { class: 'mon' }, left, right));
  }

  function statsPanel() {
    const s = S.stats; const total = s.total || 0;
    const p = h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Statistik prediksi'));
    const pb = h('div', { class: 'pb' });
    pb.append(h('div', { class: 'stat-row' }, h('div', null, h('div', { class: 'v' }, fmtNum(total)), h('div', { class: 'k' }, 'Total prediksi dicatat')),
      ...['GO', 'GO_BERSYARAT', 'NO_GO'].map((k) => h('div', null, h('div', { class: 'v' }, fmtNum(s.by_decision[k] || 0)), h('div', { class: 'k' }, DECISION[k].label, total ? ` (${pct((s.by_decision[k] || 0) / total, 0)})` : '')))));
    if (total) {
      const colors = { GO: 'var(--go)', GO_BERSYARAT: 'var(--cond)', NO_GO: 'var(--nogo)' };
      pb.append(h('div', { class: 'small muted' }, 'Sebaran keputusan'),
        h('div', { class: 'dist', role: 'img', 'aria-label': 'Sebaran keputusan' }, ['GO', 'GO_BERSYARAT', 'NO_GO'].map((k) => h('i', { style: `width:${((s.by_decision[k] || 0) / total) * 100}%;background:${colors[k]}`, title: DECISION[k].label }))),
        h('div', { class: 'legend' }, ['GO', 'GO_BERSYARAT', 'NO_GO'].map((k) => h('span', null, h('i', { class: 'sw', style: `background:${colors[k]}` }), `${DECISION[k].label}: ${fmtNum(s.by_decision[k] || 0)}`))));
      pb.append(h('div', { class: 'small muted', style: 'margin-top:12px' }, 'Sebaran kelas risiko'),
        h('div', { class: 'dist' }, ['Low', 'Medium', 'High', 'Critical'].map((k) => h('i', { style: `width:${((s.by_label[k] || 0) / total) * 100}%;background:${CLASS_COLOR[k]}`, title: k }))),
        h('div', { class: 'legend' }, ['Low', 'Medium', 'High', 'Critical'].map((k) => h('span', null, h('i', { class: 'sw', style: `background:${CLASS_COLOR[k]}` }), `${k}: ${fmtNum(s.by_label[k] || 0)}`))));
      pb.append(h('div', { class: 'tablewrap', style: 'margin-top:14px' }, h('table', null, h('thead', null, h('tr', null, ['Versi model', 'Jumlah prediksi', 'Rata-rata skor risiko'].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
        h('tbody', null, s.by_model_version.map((m) => h('tr', null, h('td', null, m.model_version), h('td', { class: 'r num' }, fmtNum(m.n)), h('td', { class: 'r num' }, m.avg_risk_score.toFixed(3))))))));
    } else pb.append(h('p', { class: 'muted' }, 'Belum ada prediksi. Jalankan penilaian di tab Penilaian Gate atau gunakan simulasi trafik.'));
    p.append(pb); return p;
  }

  function driftPanel() {
    const d = S.drift;
    const [bc, bl] = DRIFT_STATUS[d.status] || ['neutral', d.status];
    const p = h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Drift fitur (PSI terhadap data training)', h('span', { class: 'badge ' + bc, style: 'margin-left:6px' }, bl)));
    const pb = h('div', { class: 'pb' });
    if (d.status === 'no_model') pb.append(h('p', { class: 'muted' }, 'Belum ada model production.'));
    else if (d.status === 'insufficient_data') pb.append(h('div', { class: 'alert info' }, icon('info'), h('div', null, `Baru ${fmtNum(d.n_samples)} prediksi, butuh minimal ${d.min_samples} untuk menghitung drift. Gunakan simulasi trafik di samping.`)));
    else {
      const t = d.thresholds;
      pb.append(h('p', null, `${d.n_alert_features} dari ${d.features.length} fitur berlevel Alert (${pct(d.alert_ratio, 0)}). Drift dinyatakan bila minimal ${pct(t.alert_feature_ratio, 0)} fitur berlevel Alert. Sampel: ${d.n_samples} prediksi terakhir.`),
        h('p', { class: 'small muted', style: 'margin:4px 0 12px' }, `PSI < ${t.psi_warn} normal, ${t.psi_warn} sampai ${t.psi_alert} waspada, >= ${t.psi_alert} alert.`));
      if (d.prediction_drift) {
        const r = d.prediction_drift.current_decision_rates;
        pb.append(h('p', { class: 'small', style: 'margin-bottom:10px' }, `Rata-rata skor risiko terkini ${d.prediction_drift.current_mean_risk_score.toFixed(3)} · GO ${pct(r.GO || 0, 0)} · GO Bersyarat ${pct(r.GO_BERSYARAT || 0, 0)} · NO-GO ${pct(r.NO_GO || 0, 0)}`));
      }
      const maxP = Math.max(t.psi_alert * 2, ...d.features.map((f) => f.psi));
      const rows = d.features.slice(0, 20).map((f) => {
        const [lc, ll] = LEVEL[f.level] || ['neutral', f.level];
        const shift = f.type === 'numeric' ? `rata-rata ${fmtNum(f.ref_mean)} menjadi ${fmtNum(f.cur_mean)}` : `modus ${f.ref_mode} menjadi ${f.cur_mode}`;
        return h('tr', null, h('td', null, f.feature.replace(/_/g, ' ')), h('td', { class: 'r num', style: 'font-weight:650' }, f3(f.psi)),
          h('td', { style: 'width:22%' }, h('div', { class: 'psibar' }, h('i', { style: `width:${Math.min(100, (f.psi / maxP) * 100)}%;background:var(--${f.level === 'alert' ? 'nogo' : f.level === 'warning' ? 'cond' : 'go'})` }), h('b', { style: `left:${(t.psi_warn / maxP) * 100}%` }), h('b', { style: `left:${(t.psi_alert / maxP) * 100}%` }))),
          h('td', null, h('span', { class: 'badge ' + lc }, ll)), h('td', { class: 'small muted' }, shift));
      });
      pb.append(h('div', { class: 'tablewrap' }, h('table', null, h('thead', null, h('tr', null, ['Fitur', 'PSI', '', 'Level', 'Pergeseran'].map((x, i) => h('th', { class: i === 1 ? 'r' : '' }, x)))), h('tbody', null, rows))),
        d.features.length > 20 ? h('p', { class: 'small muted', style: 'margin-top:8px' }, `Menampilkan 20 dari ${d.features.length} fitur dengan PSI tertinggi.`) : null);
    }
    p.append(pb); return p;
  }

  function simPanel() {
    const nIn = h('input', { type: 'number', min: 1, max: 500, value: S.n, id: 'sim-n', style: 'width:90px;min-height:38px;padding:4px 8px;border:1px solid #b9b3ab;border-radius:5px', oninput: (e) => { S.n = Math.min(500, Math.max(1, Number(e.target.value) || 60)); } });
    const p = h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Simulasi trafik'), h('div', { class: 'pb stack' },
      h('p', { class: 'small muted' }, 'Membuat prediksi sintetis untuk demo. Trafik drift menggeser fitur gate: teknologi baru, requirement volatile, klien pertama kali, kompleksitas naik.'),
      h('div', { class: 'row' }, h('label', { for: 'sim-n' }, 'Jumlah (1 sampai 500)'), nIn),
      h('div', { class: 'row' },
        h('button', { class: 'btn', disabled: S.busy, onclick: () => simulate('normal') }, 'Trafik normal'),
        h('button', { class: 'btn', disabled: S.busy, onclick: () => simulate('drift') }, 'Trafik drift')),
      S.busy ? h('div', { class: 'small', role: 'status' }, 'Menjalankan simulasi...') : null,
      S.simMsg ? (S.simMsg.ok ? h('div', { class: 'alert ok', role: 'status' }, icon('check'), h('div', null, h('strong', null, `${S.simMsg.r.logged} prediksi ${S.simMsg.r.scenario === 'drift' ? 'drift' : 'normal'} dicatat`),
        `GO ${pct(S.simMsg.r.decision_rates.GO || 0, 0)} · GO Bersyarat ${pct(S.simMsg.r.decision_rates.GO_BERSYARAT || 0, 0)} · NO-GO ${pct(S.simMsg.r.decision_rates.NO_GO || 0, 0)} · skor rata-rata ${S.simMsg.r.mean_risk_score.toFixed(2)}`)) : errorBox(S.simMsg.e)) : null));
    return p;
  }

  function eventsPanel() {
    return h('div', { class: 'panel' }, h('div', { class: 'ph' }, 'Log kejadian'),
      S.events.length ? h('ul', { class: 'events pb' }, S.events.map((e) => h('li', null, h('div', null, h('span', { class: 'badge ' + (e.type === 'data_rejected' || e.type === 'drift_alert' ? 'cond' : 'neutral') }, EVENT_TYPE[e.type] || e.type), ' ', h('span', { class: 'ts' }, fmtDate(e.ts))),
        h('div', { class: 'small', style: 'margin-top:3px' }, detail(e))))) : h('div', { class: 'pb muted' }, 'Belum ada kejadian.'));
  }
  function detail(e) {
    const d = e.detail || {};
    if (e.type === 'promote') return `${d.from || '(awal)'} ke ${d.to}. Alasan: ${d.reason}`;
    const s = Object.entries(d).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ');
    return s || '-';
  }

  await load();
  const t = setInterval(() => { if (!S.busy) load(); }, 10000);
  return () => clearInterval(t);
}
