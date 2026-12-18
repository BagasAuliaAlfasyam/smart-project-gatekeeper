// Kerangka situs statis: sidebar, router hash, dan navigasi antar langkah.
import { h, clear, icon } from './util.js';
import { mountGate } from './gate.js';
import { STEPS, mountStep } from './alur.js';

const ROUTES = [...STEPS.map((s) => s.id), 'inferensi'];
const TITLES = { ...Object.fromEntries(STEPS.map((s) => [s.id, s.title])), inferensi: 'Penilaian proyek' };
const ALIAS = { alur: 'eda', '': 'eda' };

const view = document.getElementById('view');
const side = document.getElementById('side');
const scrim = document.getElementById('scrim');
const menuBtn = document.getElementById('menu-btn');
const crumbs = document.getElementById('crumbs');
const progress = document.getElementById('progress');
const mounted = {};
const seen = new Set(JSON.parse(sessionStorage.getItem('gk-seen') || '[]'));

menuBtn.prepend(icon('menu'));
function setMenu(open) {
  document.body.classList.toggle('nav-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  scrim.hidden = !open;
}
menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('nav-open')));
scrim.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

function current() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  const name = ALIAS[raw] ?? raw;
  return ROUTES.includes(name) ? name : 'eda';
}

function render() {
  const key = current();
  const idx = STEPS.findIndex((s) => s.id === key);
  seen.add(key);
  sessionStorage.setItem('gk-seen', JSON.stringify([...seen]));

  side.querySelectorAll('.side-steps a').forEach((a) => {
    const r = a.dataset.route;
    if (r === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.classList.toggle('done', seen.has(r) && r !== key);
  });

  const group = idx >= 0 ? 'Alur modelling' : 'Inferensi';
  clear(crumbs).append(h('span', { class: 'muted' }, group), icon('arrowR'), h('b', null, TITLES[key]));
  clear(progress);
  if (idx >= 0) {
    progress.append(h('span', { class: 'ptxt' }, `Langkah ${idx + 1} dari ${STEPS.length}`),
      h('span', { class: 'pseg' }, ...STEPS.map((s, i) => h('i', { class: i < idx ? 'past' : i === idx ? 'now' : '' }))));
  }

  Array.from(view.children).forEach((c) => { c.hidden = true; });
  if (!mounted[key]) {
    mounted[key] = h('div', { class: 'page' });
    view.append(mounted[key]);
    if (key === 'inferensi') mountGate(mounted[key]); else mountStep(key, mounted[key]);
  }
  mounted[key].hidden = false;
  document.title = `${TITLES[key]} - Smart Project Gatekeeper`;
  setMenu(false);
  window.scrollTo(0, 0);
}

// Panah kiri/kanan berpindah langkah di Alur modelling (kecuali saat mengetik).
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const t = e.target;
  if (t.closest && t.closest('input, select, textarea, [contenteditable], .chartbox')) return;
  const idx = STEPS.findIndex((s) => s.id === current());
  if (idx < 0) return;
  const next = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
  if (next >= 0 && next < STEPS.length) location.hash = `#/${STEPS[next].id}`;
  else if (next === STEPS.length) location.hash = '#/inferensi';
});

window.addEventListener('hashchange', () => { if (location.hash.startsWith('#/') || !location.hash) render(); });
if (location.hash === '#/alur') history.replaceState(null, '', '#/eda');
render();
