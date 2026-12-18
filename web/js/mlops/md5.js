// MD5 (RFC 1321) untuk string UTF-8, keluaran hex. Dipakai menentukan baris uji yang sama dengan Python:
// int(md5(Project_ID).hexdigest(), 16) % n == 0  (backend/app/preprocessing/dataset.py).
const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
const enc = new TextEncoder();

export function md5hex(str) {
  const msg = enc.encode(str);
  const n = (((msg.length + 8) >>> 6) + 1) * 16;
  const w = new Uint32Array(n);
  for (let i = 0; i < msg.length; i++) w[i >> 2] |= msg[i] << ((i % 4) * 8);
  w[msg.length >> 2] |= 0x80 << ((msg.length % 4) * 8);
  const bits = msg.length * 8;
  w[n - 2] = bits >>> 0;
  w[n - 1] = Math.floor(bits / 2 ** 32) >>> 0;
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let blk = 0; blk < n; blk += 16) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const t = d; d = c; c = b;
      const x = (a + f + K[i] + w[blk + g]) >>> 0;
      b = (b + ((x << S[i]) | (x >>> (32 - S[i])))) >>> 0;
      a = t;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map((v) => Array.from({ length: 4 }, (_, i) => ((v >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')).join('')).join('');
}

/** Baris uji deterministik, identik dengan holdout_mask di Python. */
export const isHoldout = (id, modulo) => BigInt(`0x${md5hex(String(id))}`) % BigInt(modulo) === 0n;

/** Pecahan [0, 1) yang stabil per (seed, id): dipakai memilih baris validasi tanpa bergantung urutan data. */
export const unitHash = (seed, id) => parseInt(md5hex(`${seed}:${id}`).slice(0, 8), 16) / 2 ** 32;
