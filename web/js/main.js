// Router situs statis. Publik: beranda, coba gratis, masuk. Setelah masuk: alur modelling + inferensi dengan sidebar.
import { h, clear, icon } from './util.js';
import { mountGate } from './gate.js';
import { STEPS, mountStep } from './alur.js';
import { mountLanding, mountLogin, isAuthed, signOut } from './landing.js';
import { MLOPS_STEPS, mountMlops } from './mlops_pages.js';
import { onChange as onMlops, models as mlopsModels } from './mlops/service.js';
import { bootLoader, clock, cursorMark } from './flap.js';

const PUBLIC = new Set(['beranda', 'coba', 'masuk']);
const MLOPS = new Set(MLOPS_STEPS.map((s) => s.id));
const PRIVATE = new Set([...STEPS.map((s) => s.id), 'inferensi', ...MLOPS]);
const TITLES = { ...Object.fromEntries([...STEPS, ...MLOPS_STEPS].map((s) => [s.id, s.title])), inferensi: 'Penilaian proyek', beranda: 'Beranda', coba: 'Coba gratis', masuk: 'Masuk' };
const ALIAS = { '': 'beranda', alur: 'eda' };

const view = document.getElementById('view');
const side = document.getElementById('side');
const scrim = document.getElementById('scrim');
const menuBtn = document.getElementById('menu-btn');
const crumbs = document.getElementById('crumbs');
const progress = document.getElementById('progress');
const mounted = {};
const seen = new Set(JSON.parse(sessionStorage.getItem('gk-seen') || '[]'));
let pendingNext = 'eda';

menuBtn.prepend(icon('menu'));
function setMenu(open) {
  document.body.classList.toggle('nav-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  scrim.hidden = !open;
}
menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('nav-open')));
scrim.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
document.getElementById('logout').addEventListener('click', () => { signOut(); location.hash = '#/'; });

function routeName() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  const name = ALIAS[raw] ?? raw;
  return PUBLIC.has(name) || PRIVATE.has(name) ? name : 'beranda';
}

function show(key, build) {
  Array.from(view.children).forEach((c) => { c.hidden = true; });
  if (!mounted[key]) { mounted[key] = h('div', { class: 'page' }); view.append(mounted[key]); build(mounted[key]); }
  mounted[key].hidden = false;
}

function render() {
  let key = routeName();
  if (PRIVATE.has(key) && !isAuthed()) { pendingNext = key; history.replaceState(null, '', '#/masuk'); key = 'masuk'; }
  if (key === 'masuk' && isAuthed()) { history.replaceState(null, '', '#/eda'); key = 'eda'; }
  const pub = PUBLIC.has(key);
  document.body.classList.toggle('public', pub);
  document.body.dataset.route = key;
  document.title = `${TITLES[key]} - Smart Project Gatekeeper`;
  setMenu(false);

  if (pub) {
    const login = document.getElementById('pt-login');
    login.textContent = isAuthed() ? 'Dashboard teknis' : 'Masuk';
    login.setAttribute('href', isAuthed() ? '#/eda' : '#/masuk');
    document.querySelectorAll('.pt-nav a').forEach((a) => {
      if (a.dataset.pub === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    bootLoader();
    // Beranda dan halaman masuk dibangun ulang setiap dibuka (tautan bergantung status login); halaman lama dibuang.
    if (key === 'beranda') { mounted.beranda?.remove(); delete mounted.beranda; show('beranda', mountLanding); }
    else if (key === 'masuk') { mounted.masuk?.remove(); delete mounted.masuk; show('masuk', (el) => mountLogin(el, () => { location.hash = `#/${pendingNext}`; })); }
    else show('gate', mountGate);
    window.scrollTo(0, 0);
    return;
  }

  const idx = STEPS.findIndex((s) => s.id === key);
  seen.add(key);
  sessionStorage.setItem('gk-seen', JSON.stringify([...seen]));
  side.querySelectorAll('.side-steps a').forEach((a) => {
    const r = a.dataset.route;
    if (r === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.classList.toggle('done', seen.has(r) && r !== key);
  });
  clear(crumbs).append(h('span', { class: 'muted' }, idx >= 0 ? 'Alur modelling' : MLOPS.has(key) ? 'MLOps' : 'Inferensi'), icon('arrowR'), h('b', null, TITLES[key]));
  clear(progress);
  if (idx >= 0) {
    progress.append(h('span', { class: 'ptxt' }, `Langkah ${idx + 1} dari ${STEPS.length}`),
      h('span', { class: 'pseg' }, ...STEPS.map((s, i) => h('i', { class: i < idx ? 'past' : (i === idx ? 'now' : '') }))));
  }
  if (key === 'inferensi') show('gate', mountGate);
  else if (MLOPS.has(key)) show(key, (el) => mountMlops(key, el));
  else show(key, (el) => mountStep(key, el));
  window.scrollTo(0, 0);
}

// Panah kiri/kanan berpindah langkah di Alur modelling (kecuali saat mengetik).
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  if (e.target.closest?.('input, select, textarea, [contenteditable], .chartbox')) return;
  const idx = STEPS.findIndex((s) => s.id === routeName());
  if (idx < 0) return;
  const next = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
  if (next >= 0 && next < STEPS.length) location.hash = `#/${STEPS[next].id}`;
  else if (next === STEPS.length) location.hash = '#/inferensi';
});

// Versi model production di sidebar (registry MLOps di browser ini).
async function showModel() {
  try {
    const m = await mlopsModels();
    const v = m.versions.find((x) => x.version === m.production);
    document.getElementById('side-model').textContent = `Production ${m.production} · ${v?.origin === 'browser' ? 'dilatih di browser ini' : 'pipeline Python'}`;
    document.getElementById('side-inf').textContent = `Memakai model ${m.production}`;
  } catch { /* IndexedDB tidak tersedia: tetap v001 */ }
}
onMlops((w) => { if (w === 'registry') showModel(); });
showModel();

clock(document.getElementById('pt-clock'));
cursorMark();
window.addEventListener('hashchange', render);
if (location.hash === '#/alur') history.replaceState(null, '', '#/eda');
render();
