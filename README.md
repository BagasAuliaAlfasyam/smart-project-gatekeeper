---
title: Smart Project Gatekeeper
emoji: 🛡️
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# Smart Project Gatekeeper & Loss Prevention System

**Live demo:** https://smart-project-gatekeeper-web.vercel.app (situs statis: alur modelling dan inferensi ML + DL di browser)

Sistem penilai risiko proyek sebelum proyek dilepas ke delivery. Sistem ini memadukan **ML + DL + GenAI + MLOps Level 1** dalam satu aplikasi, bukan tiga proyek terpisah.

Penilaian dilakukan pada tahap **persetujuan pimpinan**, setelah rincian biaya (BoQ), proposal teknis, struktur organisasi, dan jadwal selesai disusun, dan sebelum proposal diajukan kepada klien. Ini titik terakhir sebelum perusahaan terikat komitmen. Sistem mendukung titik keputusan yang sudah ada dan tidak menambah langkah baru dalam proses bisnis.

Hasil asesmen:

| Kelas risiko | Keputusan gate |
|---|---|
| Low | GO |
| Medium | GO Bersyarat |
| High, Critical | NO-GO |

Setiap keputusan disertai probabilitas model, faktor pendorong risiko, memo gate, dan syarat yang harus dipenuhi.

## Komponen

- **ML:** model klasik (algoritma terbaik dipilih lewat cross-validation; pada run saat ini `logistic_regression`) memprediksi kelas risiko dari atribut proyek yang sudah diketahui saat gate.
- **DL:** MLP PyTorch (64-32, dropout 0,2) sebagai model pembanding; hasilnya digabung dengan ML menjadi ensemble.
- **GenAI (Claude API atau LLM lokal):** mengekstrak atribut dari dokumen marketing (BOQ, Berita Acara, KAK/TOR, kontrak, proposal) dan menyusun memo gate berbasis RAG yang mengutip knowledge base. Keputusan gate tetap berasal dari model, bukan dari LLM.
- **MLOps Level 1 (tanpa MLflow):** pipeline retraining otomatis, validasi data, model validation gate, model registry berbasis file, metadata store (SQLite), dan monitoring drift (PSI).

Provider LLM bisa dipilih: Claude API (`LLM_PROVIDER=anthropic`) atau LLM private/self-hosted yang kompatibel dengan OpenAI Chat Completions (`LLM_PROVIDER=openai`, mis. Qwen di llama.cpp/Ollama/vLLM). Demo proyek ini memakai LLM private (Qwen).

Tanpa LLM yang aktif, aplikasi tetap jalan: mode form memakai memo template, tetapi mode dokumen (ekstraksi) tidak tersedia.

## Metrik model (v001, data uji 835 proyek)

Dibaca dari `artifacts/registry/models/v001/model_card.json`:

| Model | ROC-AUC (OvR) | F1 macro | Akurasi |
|---|---|---|---|
| Baseline (kelas mayoritas) | 0,5000 | 0,1312 | 0,3557 |
| ML (logistic regression) | 0,8806 | 0,6351 | 0,6299 |
| DL (MLP) | 0,8725 | 0,5990 | 0,5952 |
| **Ensemble** | **0,8807** | **0,6491** | **0,6443** |

Model v001 lolos validation gate (ROC-AUC >= 0,80 dan F1 macro >= 0,55). Angka ini berlaku untuk data simulasi (lihat bagian Sumber data) dan akan sedikit berbeda jika model dilatih ulang.

## Struktur folder

```
backend/
  app/
    api/            endpoint FastAPI (/api/...)
    services/       use case: asesmen, MLOps, monitoring, batas panggilan LLM
    core/           config bersama: path, kontrak data, target, pembagian data
    preprocessing/  fitur turunan, validasi data, pemuatan dan split data
    ml/             ML (scikit-learn): config, kandidat model, training dengan CV, inferensi
    dl/             DL (PyTorch MLP): config, model, training dengan early stopping, inferensi
    ensemble/       gabungan ML + DL: config (bobot, keputusan gate), predictor, penjelasan
    evaluation/     metrik evaluasi dan skor risiko
    genai/          GenAI: config LLM, klien LLM, ekstraktor dokumen, retriever RAG, pembuat memo
    mlops/          MLOps: config gate dan drift, orkestrasi training, pipeline, registry, serving
  scripts/          run_pipeline.py (training dari command line)
  tests/            pytest
frontend/       UI statis (HTML/CSS/JS), disajikan FastAPI di /
web/            situs statis Vercel; model per proses di web/data/model/ dan web/js/model/
knowledge_base/ dokumen sumber RAG
data/raw/       dataset mentah
data/incoming/  batch data berlabel baru (memicu retraining)
artifacts/      model registry + metadata (hasil generate, tidak di-commit)
docs/api.md     referensi API
```

Setiap proses (ML, DL, ensemble, GenAI, MLOps) punya `config.py` sendiri di foldernya; `core/config.py` hanya berisi pengaturan yang dipakai bersama. Urutan prosesnya disambung oleh `mlops/training.py` (training) dan `ensemble/predictor.py` (inferensi).

Nilai `config.py` semua proses juga bisa ditimpa dengan satu **profil konfigurasi** (file JSON, dibuat dari panel Konfigurasi per proses di situs, menu Ekspor JSON). Format, tipe, dan rentang tiap parameternya ditentukan di `core/profile.py`; profil yang tidak valid ditolak seluruhnya. Profil diterapkan saat paket `app` dimuat, dan profil yang dipakai ikut dicatat di model card:

```bash
CONFIG_PROFILE=gatekeeper-config-nama-profil.json .venv/bin/python backend/scripts/run_pipeline.py --force
```

### Penyeimbangan kelas

Pilihan `preprocessing.training.balancing` menentukan cara menangani kelas yang jumlahnya timpang (`preprocessing/balancing.py`, setara `web/js/mlops/balancing.js` untuk retraining di browser):

| Metode | Yang dilakukan |
|---|---|
| `class_weight` (bawaan) | Data tidak ditambah; kelas kecil diberi bobot lebih besar (`class_weight="balanced"` di ML, loss berbobot di DL). Model v001 dilatih dengan ini. |
| `none` | Tanpa penyeimbangan sama sekali. |
| `random_oversample` | Baris kelas kecil digandakan secara acak. |
| `smote` | Baris sintetis di antara satu baris kelas kecil dan salah satu dari `smote_k` tetangga sekelasnya; kolom one-hot tetap 0/1, kolom ordinal dibulatkan. |
| `augment_noise` | Salinan baris kelas kecil ditambah derau Gaussian kecil (`noise_scale` × simpangan baku kolom) pada kolom kontinu. |

Tiga metode terakhir menambah baris tiap kelas sampai `balancing_ratio` × jumlah kelas terbesar, lalu mematikan bobot kelas. Penambahan hanya terjadi pada data latih: data validasi dan holdout uji tidak pernah disentuh, dan pada cross-validation ML penambahan dilakukan di dalam tiap fold. Metode dan jumlah baris sebelum/sesudah dicatat di model card (`balancing`). Pada data ini ketimpangannya kecil (kelas terkecil 490, terbesar 879 baris latih), dan SMOTE atau oversampling tidak menaikkan AUC Logistic Regression di cross-validation (0,870 vs 0,871 dengan bobot kelas), jadi bawaan tetap `class_weight`.

Referensi API lengkap: [docs/api.md](docs/api.md). Konteks produk: [PRODUCT.md](PRODUCT.md).

## Menjalankan lokal

Butuh Python 3.12+ (dikembangkan dengan 3.14).

```bash
cp .env.example .env     # isi ANTHROPIC_API_KEY jika ingin GenAI aktif
make install             # buat .venv dan pasang dependensi
make train               # latih model v001 (sekitar 1-2 menit di CPU)
make run                 # http://localhost:8000
make test                # jalankan pytest
```

Jika `make train` dilewati, model dilatih otomatis di latar belakang saat server pertama kali start.

### Variabel lingkungan

| Variabel | Default | Fungsi |
|---|---|---|
| `ANTHROPIC_API_KEY` | (kosong) | Kunci Claude API untuk GenAI |
| `LLM_ENABLED` | `true` | `false` memaksa memo template dan menonaktifkan mode dokumen |
| `LLM_PROVIDER` | `anthropic` | `anthropic` (Claude API) atau `openai` (server lokal kompatibel OpenAI) |
| `LLM_BASE_URL` | (kosong) | Alamat server untuk provider `openai`, mis. `http://host:8080/v1` |
| `LLM_MODEL` | `claude-opus-5-5` | Nama model (Claude, atau ID dari `/v1/models` server lokal) |
| `LLM_API_KEY` | (kosong) | Bearer token opsional untuk server lokal |
| `LLM_MAX_CALLS_PER_HOUR` | `60` | Batas panggilan LLM per jam untuk seluruh pengguna (0 = tanpa batas). Jika habis, memo memakai template dan mode dokumen mengembalikan HTTP 429 |
| `AUTO_RETRAIN_ON_DRIFT` | `false` | Retraining otomatis saat drift terdeteksi |
| `RETRAIN_INTERVAL_HOURS` | `0` | Interval retraining terjadwal (0 = mati) |
| `CONFIG_PROFILE` | (kosong) | Path file profil konfigurasi (hasil Ekspor JSON di situs) yang menimpa nilai `config.py` tiap proses |
| `USD_IDR_RATE` | `16000` | Kurs konversi nilai Rupiah ke USD pada ekstraksi dokumen |
| `PORT` | `7860` | Port server di dalam container |

## Deploy

Satu `Dockerfile` di root repo menjalankan semuanya dalam satu container (FastAPI + frontend). Model dilatih saat build, jadi container langsung siap tanpa training saat cold start. Container berjalan sebagai user non-root (uid 1000) dan mendengarkan `$PORT` (default 7860).

Uji lokal dengan Docker:

```bash
docker build -t gatekeeper .
docker run --rm -p 7860:7860 -e LLM_ENABLED=false gatekeeper
# tambahkan -e ANTHROPIC_API_KEY=... untuk mengaktifkan GenAI
```

### Hugging Face Spaces (target utama)

1. Buat akun di huggingface.co, lalu buat Space baru dengan SDK **Docker** (hardware: CPU basic gratis).
2. Tambahkan secret `ANTHROPIC_API_KEY` di Settings > Variables and secrets > New secret. Opsional: variabel `LLM_MAX_CALLS_PER_HOUR`.
3. Push repo ini ke Space (remote `https://huggingface.co/spaces/<user>/<nama-space>`). Header YAML di atas README ini yang dibaca Hugging Face.
4. Tunggu build selesai (pemasangan dependensi dan training model, beberapa menit). Aplikasi tersedia di `https://<user>-<nama-space>.hf.space`.

Jangan memasukkan API key atau file `.env` ke repo atau image.

### Render, Railway, atau VPS

Dockerfile yang sama bisa dipakai. Pada Render/Railway pilih deploy dari Dockerfile dan isi `ANTHROPIC_API_KEY` di environment variables; platform mengatur `PORT` sendiri. Pada VPS jalankan `docker run -d -p 80:7860 -e ANTHROPIC_API_KEY=... gatekeeper`.

Catatan: sistem file container bersifat sementara. Model baru hasil retraining, riwayat prediksi, dan data unggahan hilang saat container dibuat ulang; model v001 dari build tetap menjadi titik awal. Untuk menyimpannya, pasang volume pada `/app/artifacts` dan `/app/data/incoming` (di Hugging Face Spaces perlu persistent storage).

## Sumber data

Model dilatih dari dataset Kaggle **"Project management Risk Raw"** (4.000 proyek, lisensi CDLA-Permissive-1.0). Dataset ini **data simulasi, BUKAN data proyek riil Neuronworks**. Hasil model tidak boleh dianggap sebagai validasi terhadap proyek Neuronworks sebenarnya. Hanya fitur yang sudah diketahui saat gate yang dipakai; atribut yang baru muncul saat proyek berjalan sengaja dikeluarkan. Knowledge base RAG berisi draf praktik baik umum, bukan SOP resmi Neuronworks. Langkah berikutnya adalah retraining dengan data proyek riil Neuronworks.

## Situs statis (Vercel)

Folder `web/` adalah situs statis tanpa backend untuk live demo publik, terpasang di https://smart-project-gatekeeper-web.vercel.app:

- **Alur Modelling**: EDA, preprocessing, modeling, dan evaluasi model v001, dengan angka dari `web/data/modelling.json`.
- **Inferensi**: preprocessing, ML (Logistic Regression), DL (MLP), dan ensemble dijalankan langsung di browser. Setiap proses punya modul sendiri di `web/js/model/` dan parameter sendiri di `web/data/model/` (`preprocessing.json`, `ml.json`, `dl.json`, `ensemble.json`); `web/js/engine.js` hanya menyambungkan urutannya. Hasilnya identik dengan backend Python (uji: `scripts/check_web_parity.mjs`, 320 baris, selisih 0). Panel *Konfigurasi per proses* di halaman Modeling menampilkan file backend, file parameter, dan modul browser tiap proses, termasuk GenAI (`genai.json`: pengaturan RAG dan knowledge base; memo di situs memakai rekaman LLM lokal) dan MLOps (`mlops.json`: validation gate, drift, retraining). Semua parameter tiap proses bisa diubah di panel itu, lewat formulir atau editor JSON, dan disimpan sebagai profil (buat, ubah, ganti nama, hapus, ekspor, impor; `web/js/config.js`). Bawaan dan aturan validasinya dibaca dari blok `config` dan `config_spec` di file JSON tiap proses, yang diekspor dari `backend/app/core/profile.py`. Bagian *inference* (isi otomatis isian opsional, ML/DL aktif, bobot ensemble, peta keputusan per kelas, kelas skor risiko, jumlah faktor penentu) langsung berlaku di browser; dampaknya terlihat di tabel proyek contoh dan ikut dipakai halaman Penilaian proyek. Bagian *training* (split data, hyperparameter ML, arsitektur dan training MLP) dan parameter MLOps (validation gate, drift) dipakai saat retraining, baik di halaman Retraining situs ini maupun di backend lokal lewat `CONFIG_PROFILE`; parameter GenAI hanya dipakai backend lokal. Profil disimpan di browser (localStorage), bukan di server, dan halaman publik selalu memakai nilai bawaan.
- **GenAI**: ekstraksi dokumen dan memo untuk 3 dokumen contoh adalah rekaman keluaran LLM lokal (`web/data/demo/*.json`). Input form tidak mendapat memo di situs statis karena memo butuh LLM yang berjalan di server.
- **MLOps di browser** (grup MLOps di dashboard teknis, modul `web/js/mlops/`): siklus Level 1 yang sama dengan pipeline Python, berjalan seluruhnya di browser.
  - *Data baru*: unggah CSV berlabel atau buat batch contoh (normal atau sengaja rusak). Batch divalidasi terhadap kontrak data (`web/data/mlops/contract.json`: kolom, rentang, kategori, ID ganda) dan dibandingkan dengan data latih model production memakai PSI. Batch yang diterima memicu retraining.
  - *Retraining*: pipeline tujuh tahap (ingesti, validasi, training ML + DL, evaluasi, validation gate, registrasi, deployment). Training berjalan di Web Worker: Logistic Regression dengan L-BFGS pada objektif yang sama dengan scikit-learn, dan MLP 64-32 dengan BatchNorm, Dropout, AdamW, dan early stopping seperti PyTorch. Data uji memakai holdout md5(Project_ID) yang sama dengan Python, dan evaluasi memakai modul serving `web/js/model/`, jadi tidak ada beda antara training dan serving. Versi yang lolos gate otomatis menjadi production.
  - *Registry model*: daftar versi dengan model card, promosi manual, rollback, dan riwayat promosi.
  - *Monitoring*: setiap penilaian di dashboard teknis dicatat; drift input dihitung dengan PSI pada 200 prediksi terakhir, dengan simulasi trafik normal dan drift untuk demo.
  - Registry, batch, riwayat run, dan log tersimpan di IndexedDB browser masing-masing, tidak di server. Halaman publik selalu memakai v001. Data dasar dan v001 diekspor oleh `scripts/export_web_mlops.py`; kesetaraannya dengan Python diuji oleh `scripts/check_web_mlops.mjs` (baris uji, imputer, scaler, objektif LR, statistik referensi, PSI).

Deploy: import repo ke Vercel, Root Directory `web`, Framework Preset `Other`, tanpa build command. Backend dan LLM tidak diekspos ke internet.

Membangun ulang data situs (dari root repo):

```bash
cd backend
PYTHONPATH=. ../.venv/bin/python ../scripts/export_web_model.py
PYTHONPATH=. ../.venv/bin/python ../scripts/build_web_data.py
PYTHONPATH=. ../.venv/bin/python ../scripts/export_web_mlops.py
PYTHONPATH=. ../.venv/bin/python ../scripts/web_parity_reference.py /tmp/acuan.json
PYTHONPATH=. ../.venv/bin/python ../scripts/web_mlops_reference.py /tmp/acuan_mlops.json
cd .. && node scripts/check_web_parity.mjs /tmp/acuan.json
node scripts/check_web_mlops.mjs /tmp/acuan_mlops.json
```
