// Halaman publik: beranda (papan keberangkatan proyek) dan halaman masuk. Login di situs statis ini hanya gerbang
// tampilan di browser (tanpa server); bagian teknis tetap berupa berkas statis publik.
// Bahasa beranda adalah bahasa bisnis: tidak menyebut istilah teknis pemodelan.
import { h, clear, icon } from './util.js';
import { api } from './api.js';
import { lvl, SAMPLE_RISKY, SAMPLE_SAFE } from './gate.js';
import { cell, word, flapTitle, reveal, blank, flipTo, setFlap, spell, rattleOnHover, flapButton, afterBoot, reduced, DIGITS } from './flap.js';

const AUTH_KEY = 'gk-auth';
const AUTH_HASH = 'b320b21b2d55a4f44ced6f33bcd89f244424eed2b6415bf326f318c7c2f9c57a';
export const isAuthed = () => sessionStorage.getItem(AUTH_KEY) === '1';
export const signOut = () => sessionStorage.removeItem(AUTH_KEY);
async function check(user, pass) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`gatekeeper-demo:${user.trim().toLowerCase()}:${pass}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('') === AUTH_HASH;
}

const DEC = {
  GO: { label: 'GO', tone: 'go', say: 'GO' },
  GO_BERSYARAT: { label: 'GO BERSYARAT', tone: 'cond', say: 'GO Bersyarat' },
  NO_GO: { label: 'NO-GO', tone: 'nogo', say: 'NO-GO' },
};
const STATUS_DRUM = ['MENILAI', 'GO', 'GO BERSYARAT', 'NO-GO'];
const CLASS_ID = { Low: 'Rendah', Medium: 'Sedang', High: 'Tinggi', Critical: 'Kritis' };
const CONTRACT = { 'Fixed-Price': 'Harga tetap', 'Time & Materials': 'Time & material', 'Cost-Plus': 'Cost-plus' };
const dec2 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NAME_CELLS = 26, CON_CELLS = 15;

// Proyek contoh di papan: nilainya fiktif, keputusannya dihitung sistem di browser saat halaman dibuka.
// `t` = nilai paling umum tiap isian (proyek rata-rata); `doc` = data dokumen contoh yang juga dipakai tiket hasil.
const ROWS = [
  { time: '08.40', name: 'Portal layanan karyawan', values: () => SAMPLE_SAFE },
  { time: '09.15', name: 'Platform omnichannel ritel', values: (t, doc) => doc },
  { time: '10.05', name: 'Migrasi data cabang', values: (t) => ({ ...t, Project_Type: 'IT', Methodology_Used: 'Hybrid', Requirement_Stability: 'Moderate', Integration_Complexity: 7, Technology_Familiarity: 'Familiar', Contract_Type: 'Fixed-Price' }) },
  { time: '10.50', name: 'Sistem gudang pabrik', values: (t) => ({ ...t, Project_Type: 'Manufacturing', Methodology_Used: 'Kanban', Team_Experience_Level: 'Senior', Requirement_Stability: 'Stable', Executive_Sponsorship: 'Strong' }) },
  { time: '13.20', name: 'Rekam medis elektronik', values: () => ({ ...SAMPLE_RISKY, Project_Type: 'Healthcare', Methodology_Used: 'Waterfall', Regulatory_Compliance_Level: 'Critical', Data_Security_Requirements: 'Strict', Client_Experience_Level: 'First-time' }) },
  { time: '14.45', name: 'Aplikasi absensi lapangan', values: (t) => ({ ...t }) },
];

function typical(schema) {
  const v = {};
  for (const [k, d] of Object.entries(schema.numeric)) v[k] = d.typical >= 1000 ? Math.round(d.typical) : d.typical;
  for (const [k, d] of Object.entries(schema.ordinal)) v[k] = d.typical;
  for (const [k, d] of Object.entries(schema.nominal)) v[k] = d.typical;
  return v;
}

const ctas = () => h('div', { class: 'h-cta' },
  flapButton(h('a', { class: 'fbtn', href: '#/coba', 'data-cur': 'Nilai' }, h('span', { class: 'bl' }, 'Coba nilai proyek'), icon('arrowR'))),
  flapButton(h('a', { class: 'fbtn ghost', href: isAuthed() ? '#/eda' : '#/masuk' }, h('span', { class: 'bl' }, isAuthed() ? 'Dashboard teknis' : 'Masuk'))));

// ---------- papan keberangkatan ----------
function boardSection() {
  const COLS = ['c-time', 'c-name', 'c-con', 'c-sc', 'c-st'];
  const head = h('div', { class: 'brow head', role: 'row' },
    ['Jadwal', 'Proyek', 'Kontrak', 'Skor', 'Status'].map((t, i) => h('span', { role: 'columnheader', class: 'bc ' + COLS[i] }, t)));
  const rows = ROWS.map((r) => {
    const name = word(r.name, { pad: NAME_CELLS });
    const con = word('', { pad: CON_CELLS });
    const sc = word('-,--');
    const st = cell('MENILAI', { wide: true, tone: 'dim' });
    const conSr = h('span', { class: 'sr' }, 'menunggu');
    const scSr = h('span', { class: 'sr' }, 'menunggu');
    const stSr = h('span', { class: 'sr' }, 'sedang dinilai');
    const el = h('div', { class: 'brow', role: 'row' },
      h('div', { class: 'bc c-time', role: 'cell' }, h('span', { class: 'sr' }, r.time), word(r.time)),
      h('div', { class: 'bc c-name', role: 'cell' }, h('span', { class: 'sr' }, r.name), name),
      h('div', { class: 'bc c-con', role: 'cell' }, conSr, con),
      h('div', { class: 'bc c-sc', role: 'cell' }, scSr, sc),
      h('div', { class: 'bc c-st', role: 'cell' }, stSr, st));
    return { ...r, el, con, sc, st, conSr, scSr, stSr };
  });
  const table = h('div', { class: 'brd', role: 'table', 'aria-labelledby': 'bh-h', 'aria-describedby': 'bh-note' }, head, rows.map((r) => r.el));
  rattleOnHover(table);
  const el = h('section', { class: 'lp board', 'aria-labelledby': 'bh-h' }, h('div', { class: 'lp-in' },
    h('div', { class: 'bh' },
      h('h2', { id: 'bh-h' }, 'Keberangkatan hari ini'),
      h('p', { id: 'bh-note' }, 'Proyek contoh fiktif. Skor dan status dihitung sistem di browser Anda saat halaman dibuka.')),
    table));
  return { el, rows };
}

function applyRow(r, res, delay) {
  if (!res) {
    r.stSr.textContent = 'tidak dapat dihitung';
    flipTo(r.st, 'GANGGUAN', { tone: 'dim', steps: 2, delay });
    return;
  }
  const d = DEC[res.p.decision];
  const con = CONTRACT[res.values.Contract_Type] || res.values.Contract_Type || '-';
  const s = res.p.risk_score.ensemble.toFixed(2).replace('.', ',');
  r.conSr.textContent = con; r.scSr.textContent = s; r.stSr.textContent = d.say;
  spell(r.con, con, { steps: 2, dur: 60, stagger: 16, delay });
  r.sc.cells.forEach((c, i) => (s[i] === ',' ? setFlap(c, ',') : flipTo(c, s[i], { drum: DIGITS, steps: 4, dur: 70, delay: delay + 120 + i * 50 })));
  flipTo(r.st, d.label, { tone: d.tone, drum: STATUS_DRUM, steps: 4, dur: 120, delay: delay + 260 })
    .then(() => r.el.classList.add(d.tone));
}

// ---------- pernyataan masalah ----------
function stmtSection(m) {
  const cc = m.eda.class_counts, n = m.eda.n_rows;
  const k = Math.round(((cc.High + cc.Critical) / n) * 100);
  const num = word(String(k));
  const el = h('section', { class: 'lp stmt', 'aria-labelledby': 'st-h' }, h('div', { class: 'lp-in' },
    h('h2', { class: 'stmt-h', id: 'st-h' }, h('span', { class: 'sr' }, `${k} `), num, h('span', { class: 'stmt-t' }, ' dari 100 proyek berakhir berisiko tinggi')),
    h('p', { class: 'lede' }, `Pada ${n.toLocaleString('id-ID')} proyek simulasi yang dipelajari sistem, ${k} dari setiap 100 proyek berakhir dengan risiko tinggi atau kritis. Sebagian besar tandanya bisa dibaca dari data proposal, sebelum perusahaan terikat kontrak.`)));
  const show = () => num.cells.forEach((c, i) => {
    const t = c._v.text;
    setFlap(c, '0');
    flipTo(c, t, { drum: DIGITS, steps: 9, dur: 70, delay: i * 90 });
  });
  return { el, show };
}

// ---------- pita teks bergerak mengikuti scroll ----------
function bandSection() {
  const parts = [];
  for (let i = 0; i < 4; i++) parts.push(h('span', null, 'Periksa di gate'), h('i', { class: 'mv-x' }), h('span', { class: 'd' }, 'Bukan saat delivery'), h('i', { class: 'mv-x' }));
  const track = h('div', { class: 'mv-track', 'aria-hidden': 'true' }, parts);
  const el = h('div', { class: 'mv' }, h('p', { class: 'sr' }, 'Periksa di gate, bukan saat delivery.'), track);
  return {
    el,
    update() {
      if (reduced()) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const q = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
      track.style.transform = `translate3d(${-q * Math.max(0, track.scrollWidth - el.clientWidth) * 0.55}px, 0, 0)`;
    },
  };
}

// ---------- jalur proposal: tiket berjalan mengikuti scroll dan berhenti di gate ----------
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const STOPS = ['Kebutuhan klien', 'Proposal teknis', 'Rincian biaya', 'Persetujuan pimpinan', 'Pengajuan ke klien', 'Negosiasi dan kontrak', 'Delivery'];
const GATE = 3;
const GEO = {
  h: { w: 1200, ht: 250, d: 'M60 170 H250 L310 110 H890 L950 170 H1140', pts: [[60, 170], [220, 170], [420, 110], [600, 110], [780, 110], [980, 170], [1140, 170]] },
  v: { w: 320, ht: 820, d: 'M40 30 V210 L80 250 V570 L40 610 V790', pts: [[40, 30], [40, 140], [80, 320], [80, 410], [80, 500], [40, 690], [40, 790]] },
};
const CAPS = [
  'Tim menyusun proposal teknis dan rincian biaya. Data yang dibutuhkan untuk menilai risiko sudah ada di dokumen ini.',
  'Di persetujuan pimpinan, proyek dinilai: GO, GO Bersyarat, atau NO-GO, lengkap dengan penyebab dan syaratnya.',
  'Proyek ini tertahan di gate. Proposal direvisi dulu, sebelum perusahaan terikat kontrak dan kerugian sempat terjadi.',
];
function nearestLen(path, x, y, L) {
  let best = 0, bd = Infinity;
  for (let i = 0; i <= 600; i++) {
    const l = (L * i) / 600, p = path.getPointAtLength(l), d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

function routeSection() {
  const map = h('div', { class: 'rt-map' });
  const tkSt = cell('MENILAI', { wide: true, tone: 'dim' });
  const ticket = h('div', { class: 'tk', 'aria-hidden': 'true' }, h('span', { class: 'tk-n' }, 'Platform omnichannel ritel'), tkSt);
  const caps = h('ol', { class: 'rt-caps' }, CAPS.map((c, i) => h('li', { class: i === 0 ? 'on' : '' }, c)));
  const sec = h('section', { class: 'lp rt', 'aria-labelledby': 'rt-h' },
    h('div', { class: 'rt-stick' }, h('div', { class: 'lp-in' },
      h('h2', { class: 'sec', id: 'rt-h' }, 'Gate terakhir sebelum perusahaan terikat'),
      h('ol', { class: 'sr' }, STOPS.map((s, i) => h('li', null, i === GATE ? `Gate: ${s}` : s))),
      map, caps)));
  const mq = matchMedia('(max-width: 760px)');
  let geo = null, phase = -1, verdict = DEC.NO_GO;

  function build() {
    const vertical = mq.matches, g = vertical ? GEO.v : GEO.h;
    const root = svg('svg', { viewBox: `0 0 ${g.w} ${g.ht}`, 'aria-hidden': 'true', focusable: 'false' });
    const base = svg('path', { d: g.d, class: 'rt-base' });
    const red = svg('path', { d: g.d, class: 'rt-red' });
    root.append(base, red);
    g.pts.forEach(([x, y], i) => root.append(i === GATE
      ? svg('rect', { x: x - 10, y: y - 10, width: 20, height: 20, class: 'rt-g' })
      : svg('rect', vertical ? { x: x - 10, y: y - 2, width: 20, height: 4, class: 'rt-s' } : { x: x - 2, y: y - 10, width: 4, height: 20, class: 'rt-s' })));
    clear(map).append(root);
    map.classList.toggle('vert', vertical);
    g.pts.forEach(([x, y], i) => map.append(h('span', {
      class: 'rt-lab' + (i === GATE ? ' g' : '') + (i > GATE ? ' after' : ''), 'aria-hidden': 'true',
      style: `left:${(x / g.w) * 100}%;top:${(y / g.ht) * 100}%`,
    }, i === GATE ? [h('b', null, 'Gate'), STOPS[i]] : STOPS[i])));
    map.append(ticket);
    const L = red.getTotalLength();
    red.style.strokeDasharray = `${L} ${L}`;
    geo = { g, red, L, vertical, lenAt: g.pts.map(([x, y]) => nearestLen(red, x, y, L)) };
    phase = -1;
  }
  function place(len) {
    const pt = geo.red.getPointAtLength(len);
    ticket.style.left = `${(pt.x / geo.g.w) * 100}%`;
    ticket.style.top = `${(pt.y / geo.g.ht) * 100}%`;
    geo.red.style.strokeDashoffset = String(geo.L - len);
  }
  function setPhase(ph) {
    phase = ph;
    [...caps.children].forEach((li, i) => li.classList.toggle('on', i === ph));
    sec.classList.toggle('at', ph >= 1);
    sec.classList.toggle('held', ph === 2);
    if (ph >= 1) flipTo(tkSt, verdict.label, { tone: verdict.tone, drum: STATUS_DRUM, steps: 4, dur: 110 });
    else flipTo(tkSt, 'MENILAI', { tone: 'dim', steps: 0, dur: 90 });
  }
  function update() {
    if (!geo) return;
    const Lg = geo.lenAt[GATE];
    if (reduced()) {
      place(Lg);
      if (phase !== 2) setPhase(2);
      return;
    }
    let len, ph;
    if (geo.vertical) {
      const r = map.getBoundingClientRect();
      const along = Math.max(0, ((innerHeight * 0.55 - r.top) / r.height) * geo.L);
      len = Math.min(along, Lg);
      if (along < Lg - 1) ph = 0; else ph = along < Lg + 90 ? 1 : 2;
    } else {
      const r = sec.getBoundingClientRect(), top = 64;
      const p = Math.min(1, Math.max(0, (top - r.top) / Math.max(1, sec.offsetHeight - (innerHeight - top))));
      len = p < 0.42 ? Lg * (p / 0.42) : Lg;
      if (p < 0.42) ph = 0; else ph = p < 0.66 ? 1 : 2;
    }
    place(len);
    if (ph !== phase) setPhase(ph);
  }
  mq.addEventListener('change', () => { if (sec.isConnected) { build(); update(); } });
  const setVerdict = (d) => { verdict = d; if (phase >= 1) setPhase(phase); };
  return { el: sec, build, update, setVerdict };
}

// ---------- tiket hasil: contoh yang diterima pimpinan ----------
function driverVal(d, v) {
  if (typeof v === 'number') return /\(0-1\)/.test(d.label) ? `${Math.round(v * 100)}%` : v.toLocaleString('id-ID');
  return String(lvl(v)).toLowerCase();
}
function passSection(rec) {
  const p = rec.prediction, rep = rec.recommendation?.report || {};
  const d = DEC[p.decision];
  const top = p.drivers.filter((x) => x.impact > 0).slice(0, 3);
  const s = dec2(p.risk_score.ensemble);
  const st = cell(d.label, { wide: true, tone: d.tone });
  const sc = word(s);
  const el = h('section', { class: 'lp bpx', 'aria-labelledby': 'bpx-h' }, h('div', { class: 'lp-in' },
    h('h2', { class: 'sec', id: 'bpx-h' }, 'Yang diterima pimpinan sebelum memutuskan'),
    h('p', { class: 'lede' }, 'Setiap penilaian menghasilkan keputusan, skor risiko, penyebab utama, dan syarat yang harus dipenuhi sebelum proposal diajukan ke klien.'),
    h('figure', { class: 'pass' },
      h('div', { class: 'pass-stub' },
        h('div', null, h('span', { class: 'pk' }, 'Keputusan'), h('span', { class: 'sr' }, d.say), st),
        h('div', null, h('span', { class: 'pk' }, 'Skor risiko'), h('span', { class: 'sr' }, s), sc),
        h('div', null, h('span', { class: 'pk' }, 'Tingkat risiko'), h('span', { class: 'tv' }, CLASS_ID[p.label] || p.label))),
      h('div', { class: 'pass-main' },
        h('div', null, h('span', { class: 'pk' }, 'Proyek'), h('span', { class: 'tv big' }, rec.extraction?.project_name || 'Proyek contoh')),
        h('div', null, h('span', { class: 'pk' }, 'Penyebab utama'),
          h('ul', { class: 'pass-drv' }, top.map((x) => h('li', null,
            h('b', null, x.label.replace(/ \(0-1\)$/, '')),
            h('span', null, `Proyek ini ${driverVal(x, x.value)}, umumnya ${driverVal(x, x.typical_value)}`))))),
        h('div', null, h('span', { class: 'pk' }, 'Syarat sebelum diajukan'),
          h('ol', { class: 'pass-cond' }, (rep.gate_conditions || []).slice(0, 3).map((c) => h('li', null, c))))),
      h('figcaption', null, 'Contoh hasil untuk dokumen proyek fiktif. Syarat ditulis dengan rujukan praktik umum manajemen proyek, bukan SOP resmi Neuronworks.'))));
  return { el, cells: [st, ...sc.cells] };
}

// ---------- hasil uji ----------
function proofSection(m) {
  const cm = m.evaluation.confusion.matrix, nTest = m.evaluation.n_test;
  const hc = [...cm[2], ...cm[3]].reduce((a, b) => a + b, 0);
  const held = hc - cm[2][0] - cm[3][0];
  const rows = [
    ['Proyek berisiko tinggi atau kritis yang tidak lolos sebagai GO', `${held}/${hc}`, `${held} dari ${hc}`],
    ['Proyek berisiko rendah yang dinilai NO-GO', String(cm[0][2] + cm[0][3])],
    ['Proyek berisiko kritis yang dinilai GO', String(cm[3][0])],
    ['Waktu yang dibutuhkan untuk menilai satu proyek', 'Hitungan detik'],
  ].map(([label, v, say]) => ({ label, v: word(v), say: say || v }));
  const el = h('section', { class: 'lp proof2', 'aria-labelledby': 'pf-h' }, h('div', { class: 'lp-in' },
    h('h2', { class: 'sec', id: 'pf-h' }, `Diuji pada ${nTest} proyek yang belum pernah dilihat sistem`),
    h('p', { class: 'lede' }, `Data uji dipisahkan sebelum sistem belajar dan baru dipakai saat pengujian. Semua angka berasal dari data simulasi Kaggle (${m.eda.n_rows.toLocaleString('id-ID')} proyek), bukan data proyek Neuronworks.`),
    h('dl', { class: 'pfb' }, rows.map((r) => h('div', { class: 'pf-row' }, h('dt', null, r.label), h('dd', null, h('span', { class: 'sr' }, r.say), r.v))))));
  return { el, cells: rows.flatMap((r) => r.v.cells) };
}

export async function mountLanding(root) {
  const [m, rec] = await Promise.all([
    fetch('data/modelling.json').then((r) => r.json()),
    fetch('data/demo/nogo.json').then((r) => r.json()),
  ]);
  const title = flapTitle('h1', ['CEGAH RUGI', 'SEBELUM KONTRAK'], { class: 'h-title', id: 'h-t' }, 'Cegah rugi sebelum kontrak');
  const board = boardSection();
  const stmt = stmtSection(m);
  const band = bandSection();
  const route = routeSection();
  const pass = passSection(rec);
  const proof = proofSection(m);
  const closing = flapTitle('h2', ['NILAI PROYEK ANDA'], { class: 'cl-h', id: 'cl-h' }, 'Nilai proyek Anda');

  clear(root).append(
    h('section', { class: 'lp hero2', 'aria-labelledby': 'h-t' }, h('div', { class: 'lp-in' },
      title,
      h('div', { class: 'h-row' },
        h('p', { class: 'lede' }, 'Smart Project Gatekeeper menilai risiko proyek sebelum proposal diajukan ke klien, lalu memberi keputusan GO, GO Bersyarat, atau NO-GO lengkap dengan alasan dan syaratnya.'),
        ctas()))),
    board.el, stmt.el, band.el, route.el, pass.el, proof.el,
    h('section', { class: 'lp cl', 'aria-labelledby': 'cl-h' }, h('div', { class: 'lp-in' },
      closing,
      h('p', { class: 'lede' }, 'Isi data proyek sendiri atau pakai dokumen contoh. Penilaian berjalan di browser Anda; data yang Anda isi tidak dikirim ke server.'),
      ctas())),
    h('footer', { class: 'pub-foot' }, h('div', { class: 'pf-in' },
      h('img', { src: 'assets/brand/neuronworks-logo.webp', alt: 'Neuronworks', width: '110', height: '25' }),
      h('p', null, 'Prototipe Tugas Besar ILT 5 (pelatihan AI internal Neuronworks), bukan produk komersial. Data latih adalah data simulasi dari Kaggle (CDLA-Permissive-1.0), bukan data proyek Neuronworks.'),
      h('a', { href: 'https://github.com/BagasAuliaAlfasyam/smart-project-gatekeeper', rel: 'noopener' }, 'Kode sumber di GitHub'))),
  );
  [title, closing].forEach((t) => rattleOnHover(t));
  route.build();

  // Judul muncul huruf demi huruf setelah loader pembuka selesai.
  blank(title.cells);
  afterBoot().then(() => reveal(title.cells, { stagger: 18, steps: 3, dur: 56 }));

  // Status papan dihitung sistem untuk setiap proyek contoh.
  const results = api.schema().then((schema) => {
    const t = typical(schema);
    return Promise.all(board.rows.map(async (r) => {
      try {
        const values = r.values(t, rec.features);
        const { features } = await api.featuresComplete(values);
        return { values, p: await api.ensembleDecide(features) };
      } catch (err) {
        console.warn('Baris papan gagal dihitung', err);
        return null;
      }
    }));
  });
  results.then((res) => { if (res[1]) route.setVerdict(DEC[res[1].p.decision]); });

  // Bagian di bawah layar pertama baru membalik saat terlihat; baris papan bergiliran.
  let nextAt = 0;
  const slot = () => { const now = performance.now(); nextAt = Math.max(now, nextAt) + 170; return nextAt - now - 170; };
  const later = new Map();
  board.rows.forEach((r, i) => later.set(r.el, () => results.then((res) => applyRow(r, res[i], slot()))));
  later.set(stmt.el, stmt.show);
  later.set(pass.el, () => reveal(pass.cells, { stagger: 30, steps: 4, dur: 70 }));
  later.set(proof.el, () => reveal(proof.cells, { stagger: 20, steps: 4, dur: 64 }));
  later.set(closing, () => reveal(closing.cells, { stagger: 22, steps: 3, dur: 56 }));
  blank([...pass.cells, ...proof.cells, ...closing.cells]);
  const io = new IntersectionObserver((ents) => ents.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    afterBoot().then(() => later.get(e.target)?.());
  }), { threshold: 0.35 });
  later.forEach((_, el) => io.observe(el));

  // Satu pendengar scroll untuk semua gerak yang mengikuti scroll; berhenti saat halaman diganti.
  const ac = new AbortController();
  let ticking = false;
  const onScroll = () => {
    if (!root.isConnected) { ac.abort(); io.disconnect(); return; }
    if (root.hidden || ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; route.update(); band.update(); });
  };
  addEventListener('scroll', onScroll, { passive: true, signal: ac.signal });
  addEventListener('resize', onScroll, { passive: true, signal: ac.signal });
  onScroll();
}

export function mountLogin(root, onDone) {
  const user = h('input', { id: 'lg-user', name: 'username', autocomplete: 'username', required: true });
  const pass = h('input', { id: 'lg-pass', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'lg-err', role: 'alert', hidden: true });
  const btn = h('button', { class: 'btn primary lg-btn', type: 'submit' }, 'Masuk');
  const form = h('form', { class: 'lg-form', novalidate: true },
    h('h1', null, 'Masuk ke dashboard teknis'),
    h('p', { class: 'muted' }, 'Alur modelling (EDA, preprocessing, modeling, evaluasi) hanya untuk tim internal dan penilai.'),
    h('div', { class: 'lg-field' }, h('label', { for: 'lg-user' }, 'Nama pengguna'), user),
    h('div', { class: 'lg-field' }, h('label', { for: 'lg-pass' }, 'Kata sandi'), pass),
    err, btn,
    h('p', { class: 'small muted' }, 'Hanya ingin mencoba penilaian? ', h('a', { href: '#/coba' }, 'Coba gratis tanpa masuk'), '.'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (!user.value.trim() || !pass.value) { err.textContent = 'Isi nama pengguna dan kata sandi.'; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = 'Memeriksa...';
    const ok = await check(user.value, pass.value);
    btn.disabled = false; btn.textContent = 'Masuk';
    if (!ok) { err.textContent = 'Nama pengguna atau kata sandi salah.'; err.hidden = false; pass.select(); return; }
    sessionStorage.setItem(AUTH_KEY, '1');
    pass.value = '';
    onDone();
  });
  const t = flapTitle('div', ['AKSES', 'TIM INTERNAL'], { class: 'lg-t' }, 'Akses tim internal');
  clear(root).append(h('div', { class: 'lg-wrap' },
    h('aside', { class: 'lg-side' },
      t,
      h('p', null, 'Dashboard teknis memuat alur pembuatan sistem penilaian, pengaturan, dan pemantauannya.'),
      h('p', { class: 'lg-note' }, 'Login di situs demo ini diperiksa di browser, tanpa server.')),
    form));
  rattleOnHover(t);
  setTimeout(() => user.focus(), 50);
}
