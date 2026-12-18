// Pembangkit acak dengan seed (mulberry32) agar training dan data contoh bisa diulang.
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  next.normal = () => {   // Box-Muller
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u = 0; while (u === 0) u = next();
    const r = Math.sqrt(-2 * Math.log(u)), t = 2 * Math.PI * next();
    spare = r * Math.sin(t);
    return r * Math.cos(t);
  };
  next.int = (n) => Math.floor(next() * n);
  next.shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  return next;
}
