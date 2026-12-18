import { h } from './util.js';
import { mountGate } from './gate.js';
import { mountAlur } from './alur.js';

const view = document.getElementById('view');
const mounted = {};
const TITLES = { alur: 'Alur Modelling', inferensi: 'Inferensi' };
const MOUNT = { alur: mountAlur, inferensi: mountGate };

function render() {
  const name = (location.hash.replace(/^#\//, '') || 'alur').split('?')[0];
  const key = MOUNT[name] ? name : 'alur';
  document.querySelectorAll('.nav a').forEach((a) => {
    if (a.dataset.route === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  Array.from(view.children).forEach((c) => { c.hidden = true; });
  if (!mounted[key]) { mounted[key] = h('div'); view.append(mounted[key]); MOUNT[key](mounted[key]); }
  mounted[key].hidden = false;
  window.scrollTo(0, 0);
  document.title = `${TITLES[key]} - Smart Project Gatekeeper`;
}
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#/') || !location.hash) render(); });
render();
