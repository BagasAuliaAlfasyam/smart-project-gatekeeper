// Papan tenang: teks dan nilai yang berganti dengan halus, tanpa kotak per huruf dan tanpa efek balik papan skor.
// Nama fungsi lama (cell, word, flipTo, reveal, ...) dipertahankan supaya halaman pemanggil tidak berubah:
// - `cell` adalah potongan teks; dengan `wide` ia menjadi lencana status berwarna (selalu bertulisan).
// - `word` adalah satu potongan teks utuh, bukan deretan sel huruf.
// - `flipTo` mengganti isi dengan memudar singkat; argumen drum dan langkah dari versi lama diabaikan.
// Teks sebenarnya tetap tersedia untuk pembaca layar; potongan teks tampilan diberi aria-hidden.
import { h } from './util.js';

export const DIGITS = '0123456789';
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const EASE = 'cubic-bezier(.16, 1, .3, 1)';

function paint(el, text, tone) {
  el.textContent = text;
  if (tone) el.dataset.tone = tone; else delete el.dataset.tone;
  el.classList.toggle('fl-sp', !text.trim());
  el._v = { text, tone };
}

/** Potongan teks. `wide` dipakai untuk lencana status (GO, GO Bersyarat, NO-GO, Menilai, ...). */
export function cell(text = ' ', { tone = '', wide = false } = {}) {
  const el = h('span', { class: 'fl' + (wide ? ' fl-w' : ''), 'aria-hidden': 'true' });
  paint(el, text, tone);
  return el;
}

/** Ganti isi dengan memudar singkat: keluar sedikit ke atas, masuk dari bawah. */
async function swap(el, text, tone, dur) {
  const from = el._v;
  if (from.text === text && from.tone === tone) return;
  if (reduced() || dur <= 0 || !el.animate) { paint(el, text, tone); return; }
  const out = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-.12em)' }], { duration: dur * 0.4, easing: 'ease-in', fill: 'forwards' });
  await out.finished.catch(() => {});
  paint(el, text, tone);
  out.cancel();
  await el.animate([{ opacity: 0, transform: 'translateY(.18em)' }, { opacity: 1, transform: 'none' }], { duration: dur * 0.6, easing: EASE }).finished.catch(() => {});
}

/** Pasang nilai langsung tanpa animasi. */
export function setFlap(el, text, tone = '') {
  el._tok = (el._tok || 0) + 1;
  el._goal = { text, tone };
  paint(el, text, tone);
  return Promise.resolve();
}

/** Ikuti nilai terbaru tanpa animasi (untuk penghitung yang berubah cepat). */
export function follow(el, text, { tone = '' } = {}) {
  el._want = { text, tone };
  paint(el, text, tone);
  return Promise.resolve();
}

/** Ganti isi ke `text` dengan memudar. Panggilan yang lebih baru membatalkan yang lama. */
export async function flipTo(el, text, { tone = '', dur = 280, delay = 0 } = {}) {
  const token = (el._tok = (el._tok || 0) + 1);
  el._goal = { text, tone };
  if (delay && !reduced()) await wait(delay);
  if (el._tok !== token) return;
  await swap(el, text, tone, dur);
}

/** Satu potongan teks utuh. Mengembalikan elemen pembungkus; potongannya ada di `row.cells` (satu elemen). */
export function word(text, { cls = '' } = {}) {
  const c = cell(text);
  const row = h('span', { class: 'fw ' + cls, 'aria-hidden': 'true' }, c);
  row.cells = [c];
  return row;
}

/** Tulis ulang isi potongan teks. */
export function spell(row, text, opts = {}) {
  return flipTo(row.cells[0], text, opts);
}

/** Hitung naik dari 0 ke `to` (bilangan bulat), lalu berhenti di nilai akhirnya. */
export function countUp(row, to, { ms = 900 } = {}) {
  const c = row.cells[0];
  if (reduced()) { paint(c, String(to), ''); return; }
  const t0 = performance.now();
  const loop = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    paint(c, String(Math.round(to * (1 - Math.pow(1 - p, 3)))), '');
    if (p < 1) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/** Judul yang muncul kata demi kata. Teks asli untuk pembaca layar; tiap kata satu potongan teks. */
export function flapTitle(tag, lines, attrs = {}, text = null) {
  const cells = [];
  const rows = lines.map((l) => {
    const words = l.split(' ').map((w) => { const c = cell(w); cells.push(c); return c; });
    return h('span', { class: 'fw-line', 'aria-hidden': 'true' }, ...words.flatMap((c, i) => (i ? [' ', c] : [c])));
  });
  const el = h(tag, { ...attrs, class: 'ft ' + (attrs.class || '') }, h('span', { class: 'sr' }, text ?? lines.join(' ')), ...rows);
  el.cells = cells;
  return el;
}

/** Sembunyikan potongan teks (tetap memakan tempat, jadi tata letak tidak bergeser) sampai `reveal` dipanggil. */
export function blank(cells) {
  if (reduced()) return;
  for (const c of cells) { c._target = true; c.style.opacity = '0'; }
}

/** Munculkan potongan teks berurutan: memudar masuk sambil naik sedikit. */
export function reveal(cells, { stagger = 70 } = {}) {
  if (reduced()) { cells.forEach((c) => { c.style.opacity = ''; delete c._target; }); return Promise.resolve(); }
  return Promise.all(cells.map(async (c, i) => {
    await wait(i * stagger);
    c.style.opacity = '';
    delete c._target;
    if (!c.animate) return;
    await c.animate([{ opacity: 0, transform: 'translateY(.22em)' }, { opacity: 1, transform: 'none' }], { duration: 560, easing: EASE }).finished.catch(() => {});
  }));
}

/** Dulu menggetarkan huruf saat kursor melintas; kini sengaja tidak melakukan apa pun supaya tampilan tenang. */
export function rattleOnHover() {}

/** Dulu mengacak label tombol saat hover; kini tombol cukup memberi umpan balik lewat warna dan panah. */
export function flapButton(btn) {
  return btn;
}

/** Jam WIB di strip atas; menit berganti dengan memudar halus. */
export function clock(host) {
  const fmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' });
  const c = cell('--:--');
  const sr = h('span', { class: 'sr' });
  host.replaceChildren(sr, c, h('span', { class: 'clk-z', 'aria-hidden': 'true' }, 'WIB'));
  const tick = () => {
    const s = fmt.format(new Date()).replace(/\D/g, '').padStart(4, '0');
    sr.textContent = `Pukul ${s.slice(0, 2)}.${s.slice(2)} WIB`;
    flipTo(c, `${s.slice(0, 2)}:${s.slice(2)}`, { dur: 320 });
  };
  tick();
  setInterval(tick, 15000);
}

/**
 * Penanda kursor: cincin kecil yang mengikuti penunjuk di beranda, melebar dan memberi label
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
 * Loader pembuka: nama produk muncul kata demi kata sambil persentase naik ke 100.
 * Sekali per sesi, bisa dilewati dengan klik atau tombol apa pun; gerak-dikurangi melewatinya.
 */
export function bootLoader() {
  if (sessionStorage.getItem('gk-boot') || reduced()) return bootP;
  sessionStorage.setItem('gk-boot', '1');
  const title = flapTitle('div', ['Smart Project', 'Gatekeeper'], { class: 'ld-title' });
  const num = word('0', { cls: 'ld-num' });
  const bar = h('i');
  const el = h('div', { class: 'loader', role: 'status', 'aria-label': 'Memuat Smart Project Gatekeeper' },
    h('div', { class: 'ld-in' },
      title,
      h('div', { class: 'ld-foot' },
        h('span', { class: 'ld-l' }, 'Menyiapkan penilaian'),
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
      setTimeout(() => { el.remove(); }, 420);
      resolve();
    };
    el.addEventListener('click', finish);
    addEventListener('keydown', finish, { once: true });
    blank(title.cells);
    reveal(title.cells, { stagger: 90 });
    const T = 800, t0 = performance.now();
    const loop = (now) => {
      if (done) return;
      const p = Math.min(1, (now - t0) / T);
      const v = Math.round(100 * (1 - Math.pow(1 - p, 3)));
      bar.style.transform = `scaleX(${v / 100})`;
      follow(num.cells[0], String(v));
      if (p < 1) requestAnimationFrame(loop); else setTimeout(finish, 120);
    };
    requestAnimationFrame(loop);
  });
  return bootP;
}
