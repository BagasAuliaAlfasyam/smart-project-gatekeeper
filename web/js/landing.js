// Halaman publik: beranda (branding) dan halaman masuk. Login di situs statis ini hanya gerbang tampilan
// di browser (tanpa server); bagian teknis tetap berupa berkas statis publik.
import { h, clear, icon, pct, CLASS_COLOR, CLASS_LABEL } from './util.js';
import { lvl } from './gate.js';

const AUTH_KEY = 'gk-auth';
const AUTH_HASH = 'b320b21b2d55a4f44ced6f33bcd89f244424eed2b6415bf326f318c7c2f9c57a';
export const isAuthed = () => sessionStorage.getItem(AUTH_KEY) === '1';
export const signOut = () => sessionStorage.removeItem(AUTH_KEY);
async function check(user, pass) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`gatekeeper-demo:${user.trim().toLowerCase()}:${pass}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('') === AUTH_HASH;
}

const CLASSES = ['Low', 'Medium', 'High', 'Critical'];
const dec2 = (v) => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function sampleCard(rec) {
  const p = rec.prediction;
  const top = p.drivers.filter((d) => d.impact > 0).slice(0, 3);
  return h('figure', { class: 'sample' },
    h('div', { class: 'sc-head' },
      h('span', { class: 'sc-dec nogo' }, icon('x'), p.decision_label),
      h('div', { class: 'sc-score' }, h('span', null, 'Skor risiko'), h('b', { class: 'tnum' }, dec2(p.risk_score.ensemble)))),
    h('p', { class: 'sc-proj' }, 'Contoh: platform omnichannel ritel, kontrak harga tetap, tim junior.'),
    h('div', { class: 'sc-level' }, h('span', null, 'Tingkat risiko'), h('span', { class: 'sc-bar' }, ...CLASSES.map((c) => h('i', { style: `width:${(p.proba.ensemble[c] * 100).toFixed(1)}%;background:${CLASS_COLOR[c]}`, title: `${CLASS_LABEL[c]} ${pct(p.proba.ensemble[c], 1)}` }))), h('b', null, CLASS_LABEL[p.label])),
    h('div', { class: 'sc-why' }, h('span', null, 'Penyebab utama'),
      h('ul', null, ...top.map((d) => h('li', null, h('b', null, d.label.replace(/ \(0-1\)$/, '')), ` ${String(lvl(d.value))}, biasanya ${String(lvl(d.typical_value))}`)))),
    h('figcaption', null, 'Contoh hasil penilaian untuk satu dokumen proyek fiktif.'));
}

export async function mountLanding(root) {
  const [m, rec] = await Promise.all([
    fetch('data/modelling.json').then((r) => r.json()),
    fetch('data/demo/nogo.json').then((r) => r.json()),
  ]);
  const cc = m.eda.class_counts, n = m.eda.n_rows;
  const risky = (cc.High + cc.Critical) / n;
  const cm = m.evaluation.confusion.matrix;
  const hcN = cm[2].reduce((x, y) => x + y, 0) + cm[3].reduce((x, y) => x + y, 0);
  const caught = (hcN - cm[2][0] - cm[3][0]) / hcN;
  const lowFlag = cm[0][2] + cm[0][3], critLow = cm[3][0];
  const go = (href) => () => { location.hash = href; };

  clear(root).append(
    h('section', { class: 'hero' }, h('div', { class: 'hero-in' },
      h('div', { class: 'hero-copy' },
        h('h1', null, 'Ketahui risiko proyek sebelum proposal diajukan.'),
        h('p', { class: 'hero-sub' }, 'Smart Project Gatekeeper menilai kelayakan proyek dari dokumen proposal, lalu memberi rekomendasi GO, GO Bersyarat, atau NO-GO lengkap dengan alasan dan rencana mitigasi.'),
        h('div', { class: 'hero-cta' },
          h('a', { class: 'btn brand', href: '#/coba' }, 'Coba gratis', icon('arrowR')),
          h('a', { class: 'btn ghost', href: isAuthed() ? '#/eda' : '#/masuk' }, isAuthed() ? 'Buka dashboard teknis' : 'Masuk')),
        h('p', { class: 'hero-note' }, 'Tanpa daftar. Penilaian berjalan di browser Anda; data yang Anda isi tidak dikirim ke server.')),
      sampleCard(rec))),

    h('section', { class: 'band' }, h('div', { class: 'band-in' },
      h('h2', null, 'Masalahnya: risiko baru terlihat setelah perusahaan terikat kontrak.'),
      h('p', null, `Pada ${n.toLocaleString('id-ID')} proyek simulasi yang kami pelajari, ${pct(risky, 0)} berakhir dengan risiko tinggi atau kritis. Keputusan untuk mengajukan proposal sering diambil tanpa ukuran risiko yang konsisten, sehingga masalah baru muncul saat delivery sudah berjalan.`))),

    h('section', { class: 'how' }, h('div', { class: 'how-in' },
      h('h2', null, 'Cara kerja'),
      h('ol', { class: 'steps3' },
        h('li', null, h('span', { class: 'sn' }, '1'), h('div', null, h('h3', null, 'Masukkan data proyek'), h('p', null, 'Unggah dokumen proposal (TOR, BRD, BoQ, estimasi effort) atau isi form 40 atribut: 32 wajib dan 8 opsional.'))),
        h('li', null, h('span', { class: 'sn' }, '2'), h('div', null, h('h3', null, 'Sistem menilai risiko'), h('p', null, 'Penilaian belajar dari pola 4.000 proyek untuk memperkirakan tingkat risiko delivery dan faktor penyebabnya.'))),
        h('li', null, h('span', { class: 'sn' }, '3'), h('div', null, h('h3', null, 'Rekomendasi siap dibahas'), h('p', null, 'Hasilnya berupa keputusan, syarat yang harus dipenuhi, dan memo mitigasi yang merujuk praktik pengelolaan proyek.')))))),

    h('section', { class: 'proof' }, h('div', { class: 'proof-in' },
      h('div', null, h('h2', null, 'Terukur, bukan tebakan'),
        h('p', null, `Diuji pada ${m.evaluation.n_test} proyek yang tidak pernah dipakai saat pelatihan. Setiap pembaruan harus lolos uji mutu sebelum dipakai.`)),
      h('dl', { class: 'proof-list' },
        h('div', null, h('dt', null, 'Proyek berisiko tinggi/kritis yang tidak lolos sebagai GO'), h('dd', { class: 'tnum' }, pct(caught, 1))),
        h('div', null, h('dt', null, 'Proyek aman yang salah ditandai berisiko tinggi'), h('dd', { class: 'tnum' }, String(lowFlag))),
        h('div', null, h('dt', null, 'Proyek kritis yang dinilai aman'), h('dd', { class: 'tnum' }, String(critLow))),
        h('div', null, h('dt', null, 'Waktu penilaian satu proyek'), h('dd', null, 'hitungan detik'))))),

    h('section', { class: 'cta-band' }, h('div', { class: 'cta-in' },
      h('div', null, h('h2', null, 'Coba nilai satu proyek sekarang.'), h('p', null, 'Pilih dokumen contoh atau isi form sendiri. Hasilnya muncul dalam hitungan detik.')),
      h('div', { class: 'hero-cta' },
        h('a', { class: 'btn brand', href: '#/coba' }, 'Coba gratis', icon('arrowR')),
        h('button', { class: 'btn ghost', type: 'button', onclick: go(isAuthed() ? '#/eda' : '#/masuk') }, 'Masuk untuk tim internal')))),

    h('footer', { class: 'pub-foot' }, h('div', { class: 'pf-in' },
      h('img', { src: 'assets/brand/neuronworks-logo.webp', alt: 'Neuronworks', width: '110', height: '25' }),
      h('p', null, 'Prototipe Tugas Besar ILT 5 (pelatihan AI internal Neuronworks), bukan produk komersial. Data latih adalah data simulasi dari Kaggle (CDLA-Permissive-1.0), bukan data proyek Neuronworks.'),
      h('a', { href: 'https://github.com/BagasAuliaAlfasyam/smart-project-gatekeeper', rel: 'noopener' }, 'Kode sumber di GitHub'))),
  );
}

export function mountLogin(root, onDone) {
  const user = h('input', { id: 'lg-user', name: 'username', autocomplete: 'username', required: true });
  const pass = h('input', { id: 'lg-pass', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'lg-err', role: 'alert', hidden: true });
  const btn = h('button', { class: 'btn primary lg-btn', type: 'submit' }, 'Masuk');
  const form = h('form', { class: 'lg-form', novalidate: true },
    h('h1', null, 'Masuk ke dashboard teknis'),
    h('p', { class: 'muted' }, 'Alur modelling (EDA, preprocessing, modeling, evaluasi) hanya untuk tim internal dan penilai.'),
    h('div', { class: 'lg-field' }, h('label', { for: 'lg-user' }, 'Nama pengguna'), user),
    h('div', { class: 'lg-field' }, h('label', { for: 'lg-pass' }, 'Kata sandi'), pass),
    err, btn,
    h('p', { class: 'small muted' }, 'Hanya ingin mencoba penilaian? ', h('a', { href: '#/coba' }, 'Coba gratis tanpa masuk'), '.'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (!user.value.trim() || !pass.value) { err.textContent = 'Isi nama pengguna dan kata sandi.'; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = 'Memeriksa...';
    const ok = await check(user.value, pass.value);
    btn.disabled = false; btn.textContent = 'Masuk';
    if (!ok) { err.textContent = 'Nama pengguna atau kata sandi salah.'; err.hidden = false; pass.select(); return; }
    sessionStorage.setItem(AUTH_KEY, '1');
    pass.value = '';
    onDone();
  });
  clear(root).append(h('div', { class: 'lg-wrap' },
    h('aside', { class: 'lg-side' },
      h('img', { src: 'assets/brand/neuronworks-logo.webp', alt: 'Neuronworks', width: '130', height: '29' }),
      h('div', null, h('b', null, 'Smart Project Gatekeeper'), h('p', null, 'Penilaian kelayakan proyek sebelum proposal diajukan.')),
      h('p', { class: 'lg-note' }, 'Login di situs demo ini diperiksa di browser, tanpa server.')),
    form));
  setTimeout(() => user.focus(), 50);
}
