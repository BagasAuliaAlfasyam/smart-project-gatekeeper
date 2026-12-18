// Kurs USD ke Rupiah untuk isian anggaran proyek.
// Model dilatih dengan anggaran dalam dolar AS, jadi isian Rupiah dikonversi ke USD dengan kurs terbaru
// sebelum dinilai. Tiga sumber kurs publik (tanpa kunci API) diminta bersamaan; jawaban sah pertama dipakai.
// Bila semuanya gagal dalam 3 detik, dipakai kurs tersimpan di bawah supaya penilaian tetap jalan.
import { h } from './util.js';

const dateOf = (unix) => (unix ? new Date(unix * 1000).toISOString().slice(0, 10) : null);
const SOURCES = [
  { url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
    name: 'Exchange API', href: 'https://github.com/fawazahmed0/exchange-api', pick: (j) => [j.usd?.idr, j.date] },
  { url: 'https://open.er-api.com/v6/latest/USD',
    name: 'ExchangeRate-API', href: 'https://www.exchangerate-api.com', pick: (j) => [j.rates?.IDR, dateOf(j.time_last_update_unix)] },
  { url: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR',
    name: 'Bank Sentral Eropa', href: 'https://frankfurter.dev', pick: (j) => [j.rates?.IDR, j.date] },
];
const FALLBACK = { rate: 18420, date: '2026-12-18', live: false };
const KEY = 'gk-kurs';

let cur = (() => {
  try { const c = JSON.parse(sessionStorage.getItem(KEY)); return c?.rate > 0 ? c : FALLBACK; } catch { return FALLBACK; }
})();
let pending = null;

export const kurs = () => cur;

async function ask(src, signal) {
  const r = await fetch(src.url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const [rate, date] = src.pick(await r.json());
  if (!(rate > 1000 && rate < 1e6)) throw new Error('kurs tidak wajar');
  return { rate: Math.round(rate * 100) / 100, date: date || new Date().toISOString().slice(0, 10), live: true, src: src.name, href: src.href };
}

/** Muat kurs terbaru sekali per sesi. Tidak pernah gagal; paling lama sekitar 3 detik. */
export function refreshKurs() {
  if (cur.live) return Promise.resolve(cur);
  pending ??= (async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 3000);
    try {
      cur = await Promise.any(SOURCES.map((s) => ask(s, ctl.signal)));
      try { sessionStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* mode privat */ }
    } catch { /* semua sumber gagal: tetap pakai kurs tersimpan */ } finally {
      clearTimeout(timer); ctl.abort();
    }
    return cur;
  })();
  return pending;
}

export const toUsd = (idr) => Math.round(idr / cur.rate);
export const toIdr = (usd) => Math.round(usd * cur.rate);
/** Rupiah untuk ditampilkan di isian: dibulatkan ke juta terdekat supaya mudah dibaca. */
export const toIdrRound = (usd) => Math.round((usd * cur.rate) / 1e6) * 1e6;

export const fmtRp = (v) => 'Rp' + Math.round(v).toLocaleString('id-ID');

/** Rupiah ringkas untuk dibaca cepat: Rp7,37 miliar, Rp184 juta, Rp1,84 triliun. */
export function fmtRpShort(v) {
  const a = Math.abs(v);
  const u = a >= 1e12 ? [1e12, 'triliun'] : a >= 1e9 ? [1e9, 'miliar'] : a >= 1e6 ? [1e6, 'juta'] : null;
  if (!u) return fmtRp(v);
  const n = v / u[0];
  return `Rp${n.toLocaleString('id-ID', { maximumFractionDigits: Math.abs(n) < 10 ? 2 : Math.abs(n) < 100 ? 1 : 0 })} ${u[1]}`;
}

const tgl = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

/** Keterangan kurs yang dipakai beserta sumbernya, untuk ditampilkan di bawah isian anggaran. */
export function kursNote() {
  const r = `Kurs ${fmtRp(cur.rate)} per USD`;
  return cur.live
    ? [`${r}, ${tgl(cur.date)}, sumber `, h('a', { href: cur.href, target: '_blank', rel: 'noopener' }, cur.src), '.']
    : [`${r}, kurs tersimpan ${tgl(cur.date)}. Kurs terbaru belum dapat dimuat.`];
}
