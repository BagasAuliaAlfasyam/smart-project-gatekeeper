import { api } from './api.js';
import { h, clear } from './util.js';
import { mountGate } from './gate.js';
import { mountMlops } from './mlops.js';
import { mountMonitoring } from './monitoring.js';

const view = document.getElementById('view');
const routes = { gate: mountGate, mlops: mountMlops, monitoring: mountMonitoring };
let cleanup = null;
const mounted = {};   // simpan state tampilan gate agar hasil tidak hilang saat pindah tab

async function render() {
  const name = (location.hash.replace(/^#\//, '') || 'gate').split('?')[0];
  const key = routes[name] ? name : 'gate';
  document.querySelectorAll('.nav a').forEach((a) => {
    if (a.dataset.route === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (cleanup) { cleanup(); cleanup = null; }
  // gate disimpan di DOM terpisah supaya input & hasil tetap ada
  Array.from(view.children).forEach((c) => { c.hidden = true; });
  if (key === 'gate') {
    if (!mounted.gate) { mounted.gate = h('div'); view.append(mounted.gate); mountGate(mounted.gate); }
    mounted.gate.hidden = false;
  } else {
    const box = h('div'); view.append(box);
    Array.from(view.children).forEach((c) => { if (c !== box && c !== mounted.gate) c.remove(); });
    cleanup = await routes[key](box);
  }
  document.title = `${{ gate: 'Penilaian Gate', mlops: 'MLOps', monitoring: 'Monitoring' }[key]} - Smart Project Gatekeeper`;
}

async function health() {
  const box = document.getElementById('health');
  try {
    const hl = await api.health();
    clear(box).append(
      h('span', null, h('i', { class: 'dot ' + (hl.model_version ? 'ok' : 'bad') }), hl.model_version ? `Model ${hl.model_version}` : 'Belum ada model'),
      h('span', null, h('i', { class: 'dot ' + (hl.llm_enabled ? 'ok' : 'bad') }), hl.llm_enabled ? 'LLM aktif' : 'LLM nonaktif'),
      hl.pipeline_running ? h('span', null, h('i', { class: 'dot bad' }), 'Pipeline berjalan') : '',
    );
  } catch {
    clear(box).append(h('span', null, h('i', { class: 'dot bad' }), 'Backend tidak terjangkau'));
  }
}
window.addEventListener('hashchange', render);
window.addEventListener('nw:health', health);
health(); setInterval(health, 15000);
render();
