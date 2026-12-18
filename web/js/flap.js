// Papan split-flap: sel huruf yang membalik seperti papan keberangkatan bandara.
// Setiap sel punya empat bagian: setengah atas dan bawah yang diam, serta daun atas dan bawah yang berputar.
// Teks sebenarnya selalu tersedia untuk pembaca layar; sel flap hanya tampilan (aria-hidden).
import { h } from './util.js';

const DRUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const DIGITS = '0123456789';
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pick = () => DRUM[Math.floor(Math.random() * DRUM.length)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function half(cls, text, tone) {
  return h('span', { class: cls, 'data-tone': tone || null }, h('span', null, text));
}
function setHalf(el, text, tone) {
  el.firstChild.textContent = text;
  if (tone) el.dataset.tone = tone; else delete el.dataset.tone;
}

/** Satu sel flap. `wide` dipakai untuk flap kata (status) alih-alih satu huruf. */
export function cell(text = ' ', { tone = '', wide = false } = {}) {
  const el = h('span', { class: 'fl' + (wide ? ' fl-w' : '') + (text === ' ' ? ' fl-sp' : ''), 'aria-hidden': 'true' },
    half('fl-t', text, tone), half('fl-b', text, tone), half('fl-lt', text, tone), half('fl-lb', text, tone));
  el._v = { text, tone };
  return el;
}

/** Balik satu langkah ke nilai baru (teks + warna). */
async function step(el, text, tone, dur) {
  const from = el._v;
  if (from.text === text && from.tone === tone) return;
  const [t, b, lt, lb] = el.children;
  el.classList.toggle('fl-sp', text === ' ');
  if (reduced() || dur <= 0 || !lt.animate) {
    for (const x of el.children) setHalf(x, text, tone);
    el._v = { text, tone }; return;
  }
  setHalf(t, text, tone); setHalf(b, from.text, from.tone);
  setHalf(lt, from.text, from.tone); setHalf(lb, text, tone);
  lt.style.visibility = 'visible';
  const a = lt.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], { duration: dur * 0.5, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' });
  await a.finished.catch(() => {});
  lt.style.visibility = 'hidden'; a.cancel();
  lb.style.visibility = 'visible';
  const c = lb.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }], { duration: dur * 0.5, easing: 'cubic-bezier(0,.4,.5,1)', fill: 'forwards' });
  await c.finished.catch(() => {});
  setHalf(b, text, tone);
  lb.style.visibility = 'hidden'; c.cancel();
  el._v = { text, tone };
}

/** Pasang nilai langsung tanpa animasi. */
export function setFlap(el, text, tone = '') {
  el._tok = (el._tok || 0) + 1;
  el._goal = { text, tone };
  return step(el, text, tone, 0);
}

/** Ikuti nilai terbaru tanpa menumpuk animasi: sel menyelesaikan baliknya dulu, lalu mengambil nilai paling akhir. */
export async function follow(el, text, { tone = '', dur = 40 } = {}) {
  el._want = { text, tone };
  if (el._run) return;
  el._run = true;
  try {
    while (el._want.text !== el._v.text || el._want.tone !== el._v.tone) await step(el, el._want.text, el._want.tone, dur);
  } finally { el._run = false; }
}

/** Balik sel ke `text`, melewati beberapa nilai acak dulu seperti drum papan sungguhan. */
export async function flipTo(el, text, { tone = '', steps = 4, dur = 70, drum = null, delay = 0 } = {}) {
  const token = (el._tok = (el._tok || 0) + 1);
  el._goal = { text, tone };
  if (delay && !reduced()) await wait(delay);
  if (!reduced()) {
    for (let i = 0; i < steps; i++) {
      if (el._tok !== token) return;
      const next = drum ? drum[(drum.indexOf(el._v.text) + 1 + drum.length) % drum.length] : (text === ' ' && i === steps - 1 ? ' ' : pick());
      await step(el, next, drum ? el._v.tone : '', dur);
    }
  }
  if (el._tok !== token) return;
  await step(el, text, tone, dur);
}

/** Baris sel huruf untuk teks pendek. Mengembalikan elemen baris; sel ada di `row.cells`. */
export function word(text, { cls = '', pad = 0 } = {}) {
  const row = h('span', { class: 'fw ' + cls, 'aria-hidden': 'true' });
  row.cells = [...text.toUpperCase().padEnd(pad, ' ')].map((ch) => cell(ch));
  row.append(...row.cells);
  return row;
}

/** Tulis ulang isi baris sel (panjang baris tetap). */
export function spell(row, text, opts = {}) {
  const chars = [...text.toUpperCase().padEnd(row.cells.length, ' ')];
  return Promise.all(row.cells.map((c, i) => flipTo(c, chars[i] ?? ' ', { ...opts, delay: (opts.delay || 0) + i * (opts.stagger ?? 0) })));
}

/** Judul flap yang tetap terbaca: teks asli untuk pembaca layar, sel flap untuk mata. Kata boleh turun baris di layar sempit. */
export function flapTitle(tag, lines, attrs = {}, text = null) {
  const rows = lines.map((l) => h('span', { class: 'fw-line', 'aria-hidden': 'true' }, ...l.split(' ').map((w) => word(w))));
  const el = h(tag, { ...attrs, class: 'ft ' + (attrs.class || '') }, h('span', { class: 'sr' }, text ?? lines.join(' ')), ...rows);
  el.cells = rows.flatMap((r) => [...r.children].flatMap((w) => w.cells));
  return el;
}

/** Tampilkan judul dari sel kosong ke huruf akhirnya, berurutan dari kiri. */
/** Kosongkan sel (huruf akhirnya diingat) supaya `reveal` bisa mengisinya nanti. */
export function blank(cells) {
  if (reduced()) return;
  for (const c of cells) {
    c._target ??= { ...c._v };
    for (const x of c.children) setHalf(x, ' ', '');
    c._v = { text: ' ', tone: '' };
    c.classList.add('fl-sp');
  }
}

export function reveal(cells, { stagger = 22, steps = 5, dur = 64 } = {}) {
  if (reduced()) return Promise.resolve();
  blank(cells);
  return Promise.all(cells.map((c, i) => {
    const { text, tone } = c._target;
    delete c._target;
    return flipTo(c, text, { tone, steps: text === ' ' ? 0 : steps, dur, delay: i * stagger });
  }));
}

/** Kursor melintas: sel di bawahnya bergetar sebentar lalu kembali ke hurufnya. */
export function rattleOnHover(root) {
  if (reduced()) return;
  root.addEventListener('pointerover', (e) => {
    const c = e.target.closest?.('.fl');
    if (!c || !root.contains(c) || c._busy || c._run || c.classList.contains('fl-w')) return;
    const goal = c._goal ?? c._v;
    if (goal.text === ' ' || c._target !== undefined) return;
    c._busy = true;
    flipTo(c, goal.text, { tone: goal.tone, steps: 2, dur: 56, drum: DIGITS.includes(goal.text) ? DIGITS : null })
      .finally(() => { setTimeout(() => { c._busy = false; }, 140); });
  });
}

/** Label tombol yang membalik saat kursor masuk. Lebar label dikunci supaya tombol tidak bergoyang. */
export function flapButton(btn) {
  if (reduced()) return btn;
  const label = btn.querySelector('.bl');
  if (!label) return btn;
  const text = label.textContent;
  if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', text);
  let busy = false;
  btn.addEventListener('pointerenter', async () => {
    if (busy) return;
    busy = true;
    label.style.minWidth = `${label.getBoundingClientRect().width}px`;
    const chars = [...text];
    for (let k = 0; k < 3; k++) {
      label.textContent = chars.map((ch, i) => (ch === ' ' || i < k * (chars.length / 3) ? ch : pick())).join('');
      await wait(45);
    }
    label.textContent = text; busy = false;
  });
  return btn;
}

/** Jam WIB berflap di strip rambu. */
export function clock(host) {
  const fmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
  const cells = [cell('0'), cell('0'), h('span', { class: 'fl-colon', 'aria-hidden': 'true' }, ':'), cell('0'), cell('0')];
  const sr = h('span', { class: 'sr' });
  host.replaceChildren(sr, ...cells, h('span', { class: 'clk-z', 'aria-hidden': 'true' }, 'WIB'));
  const digits = [cells[0], cells[1], cells[3], cells[4]];
  const tick = (first) => {
    const s = fmt.format(new Date()).replace(/\D/g, '').padStart(4, '0');
    sr.textContent = `Pukul ${s.slice(0, 2)}.${s.slice(2)} WIB`;
    digits.forEach((c, i) => { if (c._v.text !== s[i]) flipTo(c, s[i], { steps: first ? 3 : 1, dur: 90, drum: DIGITS, delay: first ? i * 60 : 0 }); });
  };
  tick(true);
  setInterval(() => tick(false), 15000);
}

/**
 * Penanda kursor: kotak kecil yang mengikuti penunjuk di beranda, melebar dan memberi label
 * di atas elemen bertanda `data-cur`. Kursor asli tetap tampil; hanya untuk mouse, tidak saat gerak-dikurangi.
 */
export function cursorMark() {
  if (reduced() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const el = h('div', { class: 'cur', 'aria-hidden': 'true' }, h('span'));
  document.body.append(el);
  let x = -100, y = -100, tx = -100, ty = -100, raf = 0, label = '';
  const on = () => document.body.dataset.route === 'beranda';
  const loop = () => {
    x += (tx - x) * 0.24; y += (ty - y) * 0.24;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(loop) : 0;
  };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !on()) { el.classList.remove('on'); return; }
    tx = e.clientX; ty = e.clientY;
    if (!el.classList.contains('on')) { x = tx; y = ty; el.classList.add('on'); }
    const t = e.target.closest?.('[data-cur], a, button');
    const want = t?.dataset.cur || '';
    el.classList.toggle('big', !!want);
    el.classList.toggle('hot', !want && !!t);
    if (want !== label) { label = want; el.firstChild.textContent = want; }
    if (!raf) raf = requestAnimationFrame(loop);
  }, { passive: true });
  document.addEventListener('pointerleave', () => el.classList.remove('on'));
  addEventListener('hashchange', () => el.classList.remove('on', 'big', 'hot'));
}

let bootP = Promise.resolve();
/** Selesai setelah loader pembuka hilang (atau langsung bila loader tidak tampil). */
export const afterBoot = () => bootP;

/**
 * Loader pembuka: flap mengeja nama produk sambil menghitung 000 sampai 100.
 * Sekali per sesi, bisa dilewati dengan klik atau tombol apa pun; gerak-dikurangi melewatinya.
 */
export function bootLoader() {
  if (sessionStorage.getItem('gk-boot') || reduced()) return bootP;
  sessionStorage.setItem('gk-boot', '1');
  const title = flapTitle('div', ['SMART PROJECT', 'GATEKEEPER'], { class: 'ld-title' });
  const num = word('000', { cls: 'ld-num' });
  const bar = h('i');
  const el = h('div', { class: 'loader', role: 'status', 'aria-label': 'Memuat Smart Project Gatekeeper' },
    h('div', { class: 'ld-in' },
      title,
      h('div', { class: 'ld-foot' },
        h('span', { class: 'ld-l' }, 'Menyiapkan papan penilaian'),
        h('span', { class: 'ld-n' }, num, h('span', { class: 'ld-pct', 'aria-hidden': 'true' }, '%')),
        h('span', { class: 'ld-bar', 'aria-hidden': 'true' }, bar))),
    h('span', { class: 'ld-skip' }, 'Klik atau tekan tombol apa pun untuk melewati'));
  document.body.append(el);
  document.documentElement.classList.add('booting');
  let done = false;
  bootP = new Promise((resolve) => {
    const finish = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      document.documentElement.classList.remove('booting');
      setTimeout(() => { el.remove(); }, 380);
      resolve();
    };
    el.addEventListener('click', finish);
    addEventListener('keydown', finish, { once: true });
    reveal(title.cells, { stagger: 20, steps: 3, dur: 56 });
    const T = 800, t0 = performance.now();
    let shown = 0;
    const loop = (now) => {
      if (done) return;
      const p = Math.min(1, (now - t0) / T);
      const v = Math.round(100 * (1 - Math.pow(1 - p, 3)));
      bar.style.transform = `scaleX(${v / 100})`;
      if (v !== shown) {
        shown = v;
        const s = String(v).padStart(3, '0');
        num.cells.forEach((c, i) => follow(c, s[i], { dur: 44 }));
      }
      if (p < 1) requestAnimationFrame(loop); else setTimeout(finish, 100);
    };
    requestAnimationFrame(loop);
  });
  return bootP;
}
