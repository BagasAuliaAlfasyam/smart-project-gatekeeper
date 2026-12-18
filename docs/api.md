# API Reference — Smart Project Gatekeeper & Loss Prevention System

Base URL: `http://localhost:8000/api`. Semua body JSON kecuali unggah CSV. Teks yang tampil ke pengguna berbahasa Indonesia.

Pada gerbang Initiate/Planning, model menilai kelas risiko proyek (`Low | Medium | High | Critical`) dari atribut yang sudah diketahui sebelum proyek berjalan, lalu memetakannya menjadi keputusan gate.

| Kelas risiko | `decision` | `decision_label` |
|---|---|---|
| Low | `GO` | GO |
| Medium | `GO_BERSYARAT` | GO Bersyarat |
| High, Critical | `NO_GO` | NO-GO |

**Skor risiko** = P(High) + P(Critical), rentang 0-1. **Ensemble** = rata-rata probabilitas kelas model ML dan DL.

## Konvensi error

| Kode | Bentuk | Arti |
|---|---|---|
| 400 | `{"detail": "..."}` | permintaan tidak dapat diproses (mis. promote versi yang tidak ada, bukan CSV) |
| 404 | `{"detail": "..."}` | versi model / run tidak ditemukan |
| 422 | `{"detail": [{"loc": [...], "msg": "...", "type": "..."}]}` | validasi input (rentang angka, level kategori, field wajib) |
| 503 | `{"detail": "..."}` | belum ada model production, atau mode dokumen dipakai saat LLM tidak tersedia |

## Skema fitur (40 field)

Semua endpoint prediksi memakai nama field yang sama dengan kolom dataset. Ambil rentang, level, label, dan nilai tipikal dari `GET /meta/schema`.

- **Numerik (17)**: wajib, `float`, dengan `min`/`max` (di luar rentang -> 422).
- **Ordinal (19)**: wajib, salah satu dari `levels` (urut rendah ke tinggi). Tiga di antaranya **boleh `null` / dihilangkan** (`nullable: true`): `Tech_Environment_Stability`, `Change_Control_Maturity`, `Risk_Management_Maturity`. Kosong berarti "tidak disebutkan di dokumen" dan model menanganinya secara eksplisit.
- **Nominal (4)**: wajib, salah satu dari `levels`: `Project_Type`, `Methodology_Used`, `Funding_Source`, `Contract_Type`.

Contoh objek `features` lengkap:

```json
{
  "Project_Type": "IT", "Team_Size": 12, "Project_Budget_USD": 1200000, "Estimated_Timeline_Months": 18,
  "Complexity_Score": 8.0, "Stakeholder_Count": 12, "Methodology_Used": "Waterfall",
  "Team_Experience_Level": "Mixed", "Past_Similar_Projects": 2, "External_Dependencies_Count": 4,
  "Requirement_Stability": "Volatile", "Vendor_Reliability_Score": 0.6, "Regulatory_Compliance_Level": "High",
  "Technology_Familiarity": "New", "Geographical_Distribution": 3, "Stakeholder_Engagement_Level": "Low",
  "Executive_Sponsorship": "Weak", "Funding_Source": "Government", "Market_Volatility": 0.6,
  "Integration_Complexity": 7.0, "Resource_Availability": 0.6, "Priority_Level": "High",
  "Organizational_Change_Frequency": 2.0, "Cross_Functional_Dependencies": 3,
  "Previous_Delivery_Success_Rate": 0.5, "Project_Manager_Experience": "Junior PM",
  "Org_Process_Maturity": "Ad-hoc", "Data_Security_Requirements": "High",
  "Key_Stakeholder_Availability": "Limited", "Tech_Environment_Stability": null,
  "Contract_Type": "Fixed-Price", "Resource_Contention_Level": "High", "Industry_Volatility": "High",
  "Client_Experience_Level": "First-time", "Change_Control_Maturity": null,
  "Risk_Management_Maturity": "Basic", "Team_Colocation": "Hybrid", "Documentation_Quality": "Poor",
  "Project_Start_Month": 3, "Seasonal_Risk_Factor": 1.05
}
```

---

## Sistem

### `GET /health`

```json
{"status": "ok", "model_version": "v001", "llm_enabled": true, "llm_model": "claude-opus-5-5", "pipeline_running": false}
```

`model_version` bernilai `null` selama belum ada model production (pipeline bootstrap berjalan otomatis saat server pertama kali start).

### `GET /meta/schema`

Dipakai untuk membangun form dan memberi nilai default. `typical` = median (numerik) atau modus nilai terisi (kategorikal) dari data training model production; `null` jika belum ada model.

```json
{
  "numeric": {"Team_Size": {"min": 1, "max": 500, "label": "Ukuran tim", "typical": 13.0,
                            "required": true, "source": "Project Effort Estimation"}},
  "ordinal": {
    "Requirement_Stability": {"levels": ["Volatile", "Moderate", "Stable"], "label": "Stabilitas requirement",
                              "typical": "Moderate", "nullable": false, "required": true, "source": "BRD"},
    "Tech_Environment_Stability": {"levels": ["Legacy/Unstable", "Mixed", "Modern/Stable"],
                                   "label": "Stabilitas lingkungan teknologi", "typical": "Modern/Stable", "nullable": true,
                                   "required": false, "source": "Project Mgt Assessment Matriks"}
  },
  "nominal": {"Contract_Type": {"levels": ["Time & Materials", "Fixed-Price", "Cost-Plus", "Hybrid"],
                                "label": "Jenis kontrak", "typical": "Time & Materials",
                                "required": true, "source": "BoQ V1.2"}},
  "groups": [
    {"title": "Profil Proyek", "fields": ["Project_Type", "Project_Budget_USD", "..."]},
    {"title": "Kontrak & Pendanaan", "fields": ["Contract_Type", "Funding_Source"]}
  ],
  "optional_features": ["Market_Volatility", "Industry_Volatility", "Seasonal_Risk_Factor", "Organizational_Change_Frequency",
                        "Vendor_Reliability_Score", "Tech_Environment_Stability", "Change_Control_Maturity", "Risk_Management_Maturity"],
  "classes": ["Low", "Medium", "High", "Critical"],
  "decision_map": {"Low": "GO", "Medium": "GO_BERSYARAT", "High": "NO_GO", "Critical": "NO_GO"},
  "decision_labels": {"GO": "GO", "GO_BERSYARAT": "GO Bersyarat", "NO_GO": "NO-GO"}
}
```

Setiap field memuat `required` (bool) dan `source` (dokumen Bispro asal datanya, label Indonesia untuk UI). Aturannya mengikuti Bispro: field wajib berasal dari dokumen yang wajib pada gate "Review oleh Chief" (32 field); field opsional (8, daftar di `optional_features`) berasal dari dokumen opsional atau kondisional (Analisa Balance Scorecard, Vendor_Reliability_Score yang hanya relevan bila memakai vendor) atau memang boleh tidak disebut (3 ordinal `nullable`).

`groups` (urut tampil): Profil Proyek, Kontrak & Pendanaan, Klien & Stakeholder, Scope & Kompleksitas, Kapabilitas Tim, Teknologi & Dependency, Organisasi & Pasar. Setiap field skema muncul tepat di satu grup; tipe field (numeric/ordinal/nominal) dicari lewat nama.

---

## Asesmen

### `POST /predict`

Request: `{"records": [<features>, ...]}` (1-500 record).

Response: `{"predictions": [<Prediction>, ...]}` dengan urutan sama.

**Prediction**

```json
{
  "model_version": "v001",
  "ml_algorithm": "logistic_regression",
  "classes": ["Low", "Medium", "High", "Critical"],
  "proba": {
    "ml":       {"Low": 0.0, "Medium": 0.0, "High": 0.0008, "Critical": 0.9992},
    "dl":       {"Low": 0.0, "Medium": 0.0, "High": 0.008,  "Critical": 0.9919},
    "ensemble": {"Low": 0.0, "Medium": 0.0, "High": 0.0044, "Critical": 0.9956}
  },
  "label_ml": "Critical",
  "label_dl": "Critical",
  "label": "Critical",
  "confidence": 0.9956,
  "risk_score": {"ml": 1.0, "dl": 1.0, "ensemble": 1.0},
  "decision": "NO_GO",
  "decision_label": "NO-GO",
  "models_agree": true,
  "drivers": [
    {"feature": "Technology_Familiarity", "label": "Kesiapan/keakraban teknologi", "value": "New",
     "typical_value": "Familiar", "impact": 0.1234, "direction": "menaikkan risiko"}
  ]
}
```

- `label_*` = kelas dengan probabilitas tertinggi; `label` = kelas ensemble; `confidence` = probabilitas tertinggi ensemble; `models_agree` = `label_ml == label_dl`.
- `drivers` (maks 6, urut `|impact|` menurun): `impact` = perubahan skor risiko ensemble jika fitur diganti nilai tipikal data training (positif = fitur itu menaikkan risiko). `value` bisa `"(kosong)"` untuk ordinal nullable yang tidak diisi; `value`/`typical_value` bertipe `number | string`. Pada prediksi yang sudah jenuh (probabilitas mendekati 0/1), impact dapat mendekati 0.

### `POST /assess`

Satu proyek -> prediksi + memo gate. Isi **tepat salah satu**: `features` atau `report_text`.

```json
{"features": { "...": "..." }, "use_llm": true}
```
```json
{"report_text": "<teks dokumen marketing: BOQ, Berita Acara, KAK/TOR, kontrak, proposal; maks 40000 karakter>", "use_llm": true}
```

- Mode form (`features`) selalu bisa dipakai; bila LLM tidak tersedia, memo dibuat dari template (`generated_by: "template"`).
- Pada mode form, **32 field wajib harus terisi**; kekurangannya ditolak **422** dengan pesan Indonesia, mis. `"Data wajib belum diisi (2 field): Ukuran tim, Jenis kontrak"` (di `detail[0].msg`; `null` dianggap kosong). Field opsional boleh dihilangkan atau `null`; nilai yang diisi tetap divalidasi rentangnya. 5 field opsional "isi tipikal" (`Market_Volatility`, `Industry_Volatility`, `Seasonal_Risk_Factor`, `Organizational_Change_Frequency`, `Vendor_Reliability_Score`) yang kosong diisi nilai tipikal training dan masuk `assumed_fields` (sama seperti mode dokumen). 3 ordinal nullable yang kosong tetap `null` dan masuk `not_stated_fields`. `/predict` tidak berubah (tetap mewajibkan semua field kecuali 3 ordinal nullable).
- Mode dokumen (`report_text`) membutuhkan LLM (provider dapat dikonfigurasi, mis. Qwen lokal atau Claude): LLM mengekstrak atribut (nilai Rupiah dikonversi ke USD dengan `USD_IDR_RATE`, default 16000). Tanpa LLM -> **503**.
- `use_llm: false` memaksa memo template.

Response:

```json
{
  "input_mode": "form",
  "features": { "...40 field nilai final; hanya 3 ordinal nullable yang bisa null...": "..." },
  "extraction": {"assumed_fields": ["Seasonal_Risk_Factor"], "not_stated_fields": ["Tech_Environment_Stability"], "project_name": null},
  "prediction": { "...Prediction seperti di atas..." },
  "recommendation": {
    "generated_by": "llm",
    "model": "claude-opus-5-5",
    "report": {
      "executive_summary": "Keputusan gate: NO-GO. ...",
      "key_issues": [{"issue": "Kesiapan teknologi", "evidence": "Technology_Familiarity = New"}],
      "gate_conditions": ["Lakukan proof of concept sebelum Handover Clarification (sumber: 04_kesiapan_teknologi_kompleksitas#3)"],
      "recommendations": [{"action": "...", "priority": "Tinggi", "owner": "PMO", "timeframe": "Sebelum Handover Clarification",
                           "rationale": "...", "sources": ["04_kesiapan_teknologi_kompleksitas#3"]}],
      "kpis_to_monitor": ["..."],
      "caveats": ["..."]
    },
    "retrieved": [{"id": "04_kesiapan_teknologi_kompleksitas#3", "source": "04_kesiapan_teknologi_kompleksitas.md",
                   "title": "...", "section": "...", "text": "...", "score": 0.31}]
  }
}
```

- `generated_by`: `"llm"` atau `"template"` (`model` hanya terisi untuk `llm`). Pada fallback karena LLM gagal, `caveats[0]` menjelaskan alasannya.
- `priority` ∈ `Tinggi | Sedang | Rendah`. `gate_conditions` = syarat dengan tenggat (sebelum proposal dikirim, sebelum BA Negosiasi, atau paling lambat sebelum Handover Clarification); **kosong untuk `GO`**.
- `retrieved` selalu menyertakan potongan knowledge base tentang kriteria keputusan gate; `sources` merujuk `retrieved[].id`.
- `extraction` selalu terisi (mode form dan dokumen): `{"assumed_fields": [...], "not_stated_fields": [...], "project_name": "..." | null}`. `assumed_fields` = field yang kosong/tidak disebut dan diisi nilai tipikal training (tampilkan sebagai asumsi; mode form maksimal 5, mode dokumen sampai 37). `not_stated_fields` = ordinal nullable (`Tech_Environment_Stability`, `Change_Control_Maturity`, `Risk_Management_Maturity`) yang kosong dan dibiarkan `null`, bukan asumsi. `project_name` hanya terisi pada mode dokumen. `features` berisi nilai final yang dipakai model.

### Alur bertahap (dipakai frontend)

`/assess` menjalankan semuanya dalam satu panggilan. Halaman Gate memanggil tahapan yang sama sebagai endpoint terpisah secara berurutan, sehingga ML, DL, dan GenAI terlihat sebagai komponen terpisah yang saling tersambung:

```
 form:     POST /features/complete ──┐
 dokumen:  POST /genai/extract     ──┴─> features ─> POST /ml/predict ─┐
                                                    POST /dl/predict ─┴─> POST /ensemble/decide ─> POST /genai/memo
```

Semua endpoint di bawah membutuhkan model production (**503** bila belum ada). Hanya `/ensemble/decide` yang mencatat prediksi ke monitoring (`source: "assessment"`); `/ml/predict`, `/dl/predict`, dan `/genai/memo` tidak mencatat apa pun, sehingga satu asesmen dihitung satu kali. `/ensemble/decide` dan `/genai/memo` menghitung ulang ML + DL di server dari `features`; hasil tahap ML/DL dari browser tidak dipercaya, jadi keputusan tidak dapat dimanipulasi klien.

| Endpoint | Body | Response |
|---|---|---|
| `POST /genai/extract` | `{"report_text": "..."}` (1 sampai 40000 karakter) | `{"features": {40 field}, "extraction": {assumed_fields, not_stated_fields, project_name}, "model": "<nama model LLM>"}` |
| `POST /features/complete` | `{"features": {...}}` (aturan field wajib sama dengan `/assess`: **422** bila kurang) | `{"features": {40 field}, "extraction": {..., "project_name": null}}` |
| `POST /ml/predict` | `{"features": {40 field lengkap}}` | `{"model_version", "algorithm": "Logistic Regression", "proba": {"Low","Medium","High","Critical"}, "label", "risk_score"}` |
| `POST /dl/predict` | sama | sama, `"algorithm": "MLP (PyTorch)"` |
| `POST /ensemble/decide` | `{"features": {...}}` | blok `Prediction` lengkap (proba ml/dl/ensemble, label, `risk_score`, `decision`, `decision_label`, `models_agree`, `drivers`) |
| `POST /genai/memo` | `{"features": {...}, "assumed_fields": [...], "use_llm": true}` | blok `recommendation` seperti pada `/assess` |

- `/genai/extract`: LLM tidak tersedia -> **503**; kuota panggilan LLM per jam habis -> **429**.
- `risk_score` = P(High) + P(Critical). `/ml/predict` dan `/dl/predict` memakai definisi yang sama dengan blok `prediction` di `/assess`.
- `/genai/memo`: bila kuota LLM habis, memo dibuat dari template dan `caveats[0]` menjelaskannya (sama seperti `/assess`).

---

## Model registry

### `GET /models`

```json
{
  "production": "v001",
  "versions": [{"version": "v001", "status": "production", "created_at": "2026-12-18T13:03:24+00:00", "run_id": 1,
                "ml_algorithm": "logistic_regression", "test_roc_auc_ovr": 0.8807, "test_f1_macro": 0.6491,
                "promoted_at": "2026-12-18T13:03:24+00:00"}],
  "history": [{"ts": "...", "from": null, "to": "v001", "reason": "auto (cli)"}]
}
```

`status` ∈ `production | staging | archived | rejected` (rejected = gagal gate). `reason` ∈ `auto (<trigger>) | manual | rollback`.

### `GET /models/{version}`  -> model card

```json
{
  "version": "v001", "created_at": "...", "run_id": 1, "trigger": "cli",
  "data_hash": "…", "data_sources": ["project_risk_raw_dataset.csv"], "n_rows": 4000,
  "split_sizes": {"train": 2532, "val": 633, "test": 835},
  "ml_algorithm": "logistic_regression",
  "ml_cv_scores": {"logistic_regression": {"mean": 0.8708, "std": 0.011}, "random_forest": {"mean": 0.8162, "std": 0.0118},
                   "hist_gradient_boosting": {"mean": 0.8596, "std": 0.0068}},
  "dl_architecture": {"type": "MLP (PyTorch)", "hidden_layers": [64, 32], "dropout": 0.2, "lr": 0.001,
                      "weight_decay": 0.0001, "batch_size": 64, "max_epochs": 300, "patience": 25, "best_epoch": 7},
  "dl_history": [{"epoch": 1, "train_loss": 1.31, "val_auc": 0.82}],
  "classes": ["Low", "Medium", "High", "Critical"],
  "decision_map": {"Low": "GO", "Medium": "GO_BERSYARAT", "High": "NO_GO", "Critical": "NO_GO"},
  "test_metrics": {
    "baseline_majority": {"majority_class": "Medium", "accuracy": 0.3557, "f1_macro": 0.1312, "roc_auc_ovr": 0.5},
    "ml":       "<ModelMetrics>",
    "dl":       "<ModelMetrics>",
    "ensemble": "<ModelMetrics>"
  },
  "feature_names": ["Team_Size", "...61 nama..."],
  "gate": {"passed": true,
           "checks": {"roc_auc_ovr >= 0.8": true, "f1_macro >= 0.55": true, "lebih baik dari baseline": true},
           "champion_version": null, "champion_roc_auc_ovr": null, "challenger_roc_auc_ovr": 0.8807},
  "seed": 42
}
```

**ModelMetrics** (dihitung di holdout; kelas = argmax probabilitas):

```json
{
  "roc_auc_ovr": 0.8807, "f1_macro": 0.6491, "accuracy": 0.6443, "balanced_accuracy": 0.6696, "risk_auc": 0.943,
  "per_class": {"Low": {"precision": 0.67, "recall": 0.84, "f1": 0.75, "support": 177}, "Medium": {"...": "..."},
                "High": {"...": "..."}, "Critical": {"...": "..."}},
  "confusion_matrix": {"labels": ["Low", "Medium", "High", "Critical"], "matrix": [[148, 29, 0, 0], [72, 163, 52, 10], [1, 38, 114, 58], [0, 4, 33, 113]]}
}
```

`confusion_matrix.matrix[i][j]` = jumlah kelas aktual `labels[i]` yang diprediksi `labels[j]`. `risk_auc` = AUC biner skor risiko vs {High, Critical}. Model card yang gagal gate tetap bisa dibaca.

Holdout: baris dengan `md5(Project_ID) % 5 == 0` (~20%); tidak pernah dipakai untuk training, sehingga champion vs challenger dibandingkan pada baris yang sama.

### `POST /models/{version}/promote`  -> `{"previous": "v001", "production": "v002"}`

400 jika versi tidak ada atau berstatus `rejected`. Model yang dilayani langsung di-reload.

### `POST /models/rollback`  -> `{"previous": "v002", "production": "v001"}`

400 jika tidak ada versi sebelumnya.

---

## Pipeline (Continuous Training)

Langkah (`steps`): `ingestion, validation, training, evaluation, model_validation, registration, deployment`.

### `POST /pipeline/run`

Body opsional `{"force": true}` (default `true`; `false` = lewati jika data tidak berubah). Berjalan di background.

Response: `{"status": "started", "trigger": "manual"}` atau `{"status": "busy", "run_id": 3}`.

### `GET /pipeline/status`

```json
{"running": true, "run_id": 3, "step": "training", "trigger": "manual",
 "steps": ["ingestion", "validation", "training", "evaluation", "model_validation", "registration", "deployment"]}
```

Saat idle: `running: false`, `step: null`. Catatan: setelah `POST /pipeline/run` atau unggah data, bisa ada jeda singkat sebelum `running` bernilai `true`; untuk menunggu selesai, polling `GET /pipeline/runs?limit=1` sampai `status != "running"`.

### `GET /pipeline/runs?limit=20`  dan  `GET /pipeline/runs/{id}`

```json
{
  "id": 2, "started_at": "...", "finished_at": "...", "trigger": "new_data",
  "status": "succeeded",
  "data_hash": "…", "data_sources": ["project_risk_raw_dataset.csv", "batch_20261218_200249.csv"], "n_rows": 4080,
  "validation": {"passed": true, "n_rows": 4080, "errors": [], "warnings": [], "stats": {"label_distribution": {"Medium": 0.35}, "n_rows": 4080}},
  "metrics": {"baseline_majority": {}, "ml": {}, "dl": {}, "ensemble": {}},
  "gate": {"passed": true, "checks": {"...": true, "roc_auc_ovr >= champion - 0.01": true},
           "champion_version": "v001", "champion_roc_auc_ovr": 0.8805, "challenger_roc_auc_ovr": 0.8784},
  "model_version": "v002",
  "logs": ["[2026-12-18T13:02:30+00:00] == INGESTION ==", "..."],
  "error": null
}
```

`trigger` ∈ `manual | cli | bootstrap | new_data | drift | schedule`. `status` ∈ `running | succeeded | rejected_by_gate | failed_validation | skipped | error`. `metrics`/`gate`/`model_version` null bila belum sampai tahap itu. 404 jika `id` tidak ada. Daftar diurutkan terbaru dulu.

---

## Data

### `GET /data/sample-batch?n=80`  (10-500)

CSV berlabel (`Content-Disposition: attachment; filename="sample_batch.csv"`), kolom: `Project_ID`, 40 fitur, `Risk_Level`. Baris diambil dari data mentah dengan derau numerik kecil dan `Project_ID` baru unik `NEW_<timestamp>_<nnn>`; lolos validasi.

### `POST /data/upload`  (multipart, field `file`, `.csv`, maks 5 MB)

CSV wajib memuat kolom `Project_ID`, seluruh fitur, dan `Risk_Level` (`Low|Medium|High|Critical`). `Project_ID` wajib terisi, unik di dalam berkas, dan belum dipakai oleh data training. Kosong hanya diperbolehkan pada tiga ordinal nullable.

Diterima (retraining dipicu di background):

```json
{"accepted": true, "stored_as": "batch_20261218_200249.csv", "rows": 80,
 "validation": {"passed": true, "n_rows": 80, "errors": [], "warnings": [], "stats": {}},
 "pipeline": {"status": "started", "trigger": "new_data"}}
```

Ditolak (HTTP 200): `{"accepted": false, "validation": {"passed": false, "errors": ["..."], "warnings": [], ...}}`. HTTP 400 jika bukan `.csv`, terlalu besar, atau tidak terbaca.

---

## Monitoring

### `GET /monitoring/stats`

```json
{"total": 183, "by_label": {"Low": 22, "Medium": 31, "High": 48, "Critical": 82},
 "by_decision": {"GO": 22, "GO_BERSYARAT": 31, "NO_GO": 130},
 "by_model_version": [{"model_version": "v001", "n": 183, "avg_risk_score": 0.6953}]}
```

Setiap prediksi (`/predict`, `/assess`, `/ensemble/decide`, simulasi) dicatat. `by_label`/`by_decision` hanya memuat kunci yang punya data.

### `GET /monitoring/drift`

Membandingkan fitur dari maks 200 prediksi terakhir model production terhadap distribusi data training (PSI; nilai kosong dihitung sebagai kategori `"(kosong)"`).

Data kurang (< 30 prediksi): `{"status": "insufficient_data", "n_samples": 12, "min_samples": 30, "features": []}`. Tanpa model: `{"status": "no_model"}`.

```json
{
  "status": "drift_detected",
  "n_samples": 200, "n_alert_features": 12, "alert_ratio": 0.3,
  "thresholds": {"psi_warn": 0.1, "psi_alert": 0.25, "alert_feature_ratio": 0.2},
  "prediction_drift": {"current_mean_risk_score": 0.695,
                       "current_decision_rates": {"GO": 0.12, "GO_BERSYARAT": 0.169, "NO_GO": 0.71}},
  "features": [
    {"feature": "Vendor_Reliability_Score", "type": "numeric", "psi": 0.4952, "level": "alert", "ref_mean": 0.66, "cur_mean": 0.48},
    {"feature": "Requirement_Stability", "type": "categorical", "psi": 0.3014, "level": "alert", "ref_mode": "Moderate", "cur_mode": "Volatile"}
  ]
}
```

`status` ∈ `ok | warning | drift_detected` (terdeteksi bila >= 20% fitur berlevel `alert`). `level` ∈ `ok | warning | alert`. `features` urut `psi` menurun. Jika `AUTO_RETRAIN_ON_DRIFT=true`, respons menyertakan `retrain`.

### `POST /monitoring/simulate`

Body: `{"n": 60, "scenario": "normal"}` — `n` 1-500 (default 60), `scenario` ∈ `normal | drift`. `drift` menggeser fitur gate (lebih banyak teknologi baru, requirement volatile, klien first-time, kompleksitas naik, keandalan vendor dan rekam jejak delivery turun, dst.).

```json
{"logged": 60, "scenario": "drift",
 "decision_rates": {"GO": 0.058, "GO_BERSYARAT": 0.142, "NO_GO": 0.8}, "mean_risk_score": 0.789}
```

### `GET /monitoring/events?limit=30`

`[{"id": 5, "ts": "...", "type": "promote", "detail": {"from": null, "to": "v001", "reason": "auto (cli)"}}]`, terbaru dulu. `type` ∈ `promote | data_accepted | data_rejected | drift_alert`.
