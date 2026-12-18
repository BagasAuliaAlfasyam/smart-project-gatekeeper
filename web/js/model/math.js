// Fungsi bantu numerik yang dipakai bersama modul model di browser.
export const r4 = (x) => Math.round(x * 1e4) / 1e4;
export const r2 = (x) => Math.round(x * 1e2) / 1e2;
export const isMissing = (v) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

export function softmax(z) {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}
