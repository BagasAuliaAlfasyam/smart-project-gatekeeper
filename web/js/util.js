// Pembantu DOM, ikon SVG, dan pemformat.
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return e;
}
export const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };

const PATHS = {
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  warn: '<path d="M12 4l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.6v.1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>',
  spin: '<path d="M12 3a9 9 0 1 0 9 9"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.6v.1"/>',
  minus: '<path d="M5 12h14"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowL: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  gate: '<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = PATHS[name] || '';
  return s;
}

const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export const fmtNum = (v) => (typeof v === 'number' ? nf.format(v) : v == null ? '-' : String(v));
export const pct = (v, d = 1) => (v == null ? '-' : (v * 100).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%');
export const f3 = (v) => (v == null ? '-' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
export function fmtDate(s) {
  if (!s) return '-';
  const d = new Date(s);
  if (isNaN(d)) return s;
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export const DECISION = {
  GO: { cls: 'go', label: 'GO', icon: 'check' },
  GO_BERSYARAT: { cls: 'cond', label: 'GO Bersyarat', icon: 'warn' },
  NO_GO: { cls: 'nogo', label: 'NO-GO', icon: 'x' },
};
export const CLASS_LABEL = { Low: 'Rendah (Low)', Medium: 'Sedang (Medium)', High: 'Tinggi (High)', Critical: 'Kritis (Critical)' };
export const CLASS_COLOR = { Low: 'var(--c-low)', Medium: 'var(--c-med)', High: 'var(--c-high)', Critical: 'var(--c-crit)' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function errorBox(err, extra) {
  let title = 'Terjadi kesalahan';
  let body = err.message || String(err);
  if (err.status === 503) { title = 'Layanan belum tersedia (503)'; }
  else if (err.status === 422) { title = 'Input tidak valid (422)'; }
  else if (err.status === 0) { title = 'Server tidak terjangkau'; }
  else if (err.status) { title = `Permintaan gagal (${err.status})`; }
  return h('div', { class: 'alert err', role: 'alert' }, icon('alert'),
    h('div', null, h('strong', null, title), h('div', { style: 'white-space:pre-line' }, body), extra));
}
