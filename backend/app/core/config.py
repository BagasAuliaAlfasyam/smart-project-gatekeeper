"""Konfigurasi bersama: path, kontrak data, target, dan pembagian data.

Pengaturan yang khusus untuk satu proses ada di config proses itu sendiri:
  app/ml/config.py         kandidat model ML dan cross-validation
  app/dl/config.py         arsitektur dan training MLP
  app/ensemble/config.py   bobot ensemble, pemetaan keputusan gate, penjelasan
  app/genai/config.py      LLM, RAG, batas biaya
  app/mlops/config.py      validation gate, monitoring drift, retraining

Use case: Smart Project Gatekeeper & Loss Prevention System. Pada gerbang
Initiate/Planning, model menilai risiko proyek (Low/Medium/High/Critical) dari
atribut yang sudah diketahui sebelum proyek berjalan, lalu dipetakan menjadi
keputusan GO / GO Bersyarat / NO-GO.
"""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]          # root repositori

DATA_DIR = ROOT / "data"
RAW_DATA = DATA_DIR / "raw" / "project_risk_raw_dataset.csv"
INCOMING_DIR = DATA_DIR / "incoming"               # batch data berlabel baru (memicu retraining)
FRONTEND_DIR = ROOT / "frontend"

ARTIFACTS_DIR = ROOT / "artifacts"                 # semua hasil generate (tidak di-commit)
REGISTRY_DIR = ARTIFACTS_DIR / "registry"          # model registry berbasis file
MODELS_DIR = REGISTRY_DIR / "models"
REGISTRY_INDEX = REGISTRY_DIR / "registry.json"
METADATA_DB = ARTIFACTS_DIR / "metadata.db"        # metadata store (SQLite)

RANDOM_SEED = 42
ID_COL = "Project_ID"
TARGET = "Risk_Level"

# ---------------------------------------------------------------------------
# Target (pemetaan kelas ke keputusan gate ada di app/ensemble/config.py)
# ---------------------------------------------------------------------------
CLASSES = ["Low", "Medium", "High", "Critical"]          # urut dari risiko terendah
RISK_CLASSES = ["High", "Critical"]                      # skor risiko = P(High) + P(Critical)

# ---------------------------------------------------------------------------
# Skema data (kontrak data) — hanya fitur yang sudah diketahui pada saat gate.
# Kolom yang baru diketahui saat proyek berjalan (Project_Phase, Change_Request_Frequency,
# Team_Turnover_Rate, Historical_Risk_Incidents, Schedule_Pressure, Budget_Utilization_Rate,
# Technical_Debt_Level, Current_Phase_Duration_Months, Communication_Frequency) sengaja dikeluarkan.
# ---------------------------------------------------------------------------
NUMERIC_FEATURES: dict[str, tuple[float, float]] = {
    # kolom: (min_wajar, max_wajar)
    "Team_Size": (1, 500),
    "Project_Budget_USD": (10_000, 100_000_000),
    "Estimated_Timeline_Months": (1, 120),
    "Complexity_Score": (1, 10),
    "Stakeholder_Count": (1, 200),
    "Past_Similar_Projects": (0, 100),
    "External_Dependencies_Count": (0, 50),
    "Vendor_Reliability_Score": (0, 1),
    "Geographical_Distribution": (1, 5),
    "Market_Volatility": (0, 1),
    "Integration_Complexity": (1, 10),
    "Resource_Availability": (0, 1),
    "Organizational_Change_Frequency": (0, 20),
    "Cross_Functional_Dependencies": (0, 50),
    "Previous_Delivery_Success_Rate": (0, 1),
    "Project_Start_Month": (1, 12),
    "Seasonal_Risk_Factor": (0.5, 2),
}

# Ordinal: level diurutkan dari rendah ke tinggi, di-encode 0..n-1.
ORDINAL_FEATURES: dict[str, list[str]] = {
    "Team_Experience_Level": ["Junior", "Mixed", "Senior", "Expert"],
    "Requirement_Stability": ["Volatile", "Moderate", "Stable"],
    "Regulatory_Compliance_Level": ["Low", "Medium", "High", "Critical"],
    "Technology_Familiarity": ["New", "Familiar", "Expert"],
    "Stakeholder_Engagement_Level": ["Poor", "Low", "Medium", "High", "Excellent"],
    "Executive_Sponsorship": ["Weak", "Moderate", "Strong"],
    "Priority_Level": ["Low", "Medium", "High", "Critical"],
    "Project_Manager_Experience": ["Junior PM", "Mid-level PM", "Senior PM", "Certified PM"],
    "Org_Process_Maturity": ["Ad-hoc", "Defined", "Managed", "Optimizing"],
    "Data_Security_Requirements": ["Low", "Medium", "High", "Strict"],
    "Key_Stakeholder_Availability": ["Poor", "Limited", "Moderate", "Good", "Excellent"],
    "Tech_Environment_Stability": ["Legacy/Unstable", "Mixed", "Modern/Stable"],
    "Resource_Contention_Level": ["Low", "Medium", "High"],
    "Industry_Volatility": ["Stable", "Moderate", "High", "Extreme"],
    "Client_Experience_Level": ["First-time", "Occasional", "Regular", "Strategic"],
    "Change_Control_Maturity": ["Basic", "Formal", "Advanced"],
    "Risk_Management_Maturity": ["Basic", "Formal", "Advanced"],
    "Documentation_Quality": ["Poor", "Basic", "Good", "Excellent"],
    "Team_Colocation": ["Fully Remote", "Hybrid", "Partially Colocated", "Fully Colocated"],
}
# Boleh kosong: di dokumen marketing sering tidak disebutkan. Nilai kosong dipertahankan (NaN)
# dan ditandai indikator `<kolom>_Missing`.
NULLABLE_ORDINALS = ["Tech_Environment_Stability", "Change_Control_Maturity", "Risk_Management_Maturity"]

NOMINAL_FEATURES: dict[str, list[str]] = {
    "Project_Type": ["IT", "Construction", "R&D", "Manufacturing", "Marketing", "Healthcare"],
    "Methodology_Used": ["Agile", "Scrum", "Waterfall", "Kanban", "Hybrid"],
    "Funding_Source": ["External", "Internal", "Mixed", "Government"],
    "Contract_Type": ["Time & Materials", "Fixed-Price", "Cost-Plus", "Hybrid"],
}

RAW_FEATURES = list(NUMERIC_FEATURES) + list(ORDINAL_FEATURES) + list(NOMINAL_FEATURES)
MISSING_LABEL = "(kosong)"    # kategori khusus untuk nilai kosong pada monitoring & penjelasan

# Pengelompokan field pada form frontend.
FORM_GROUPS: list[tuple[str, list[str]]] = [
    ("Profil Proyek", [
        "Project_Type", "Project_Budget_USD", "Estimated_Timeline_Months", "Team_Size",
        "Methodology_Used", "Priority_Level", "Project_Start_Month", "Seasonal_Risk_Factor",
    ]),
    ("Kontrak & Pendanaan", ["Contract_Type", "Funding_Source"]),
    ("Klien & Stakeholder", [
        "Client_Experience_Level", "Stakeholder_Count", "Stakeholder_Engagement_Level",
        "Key_Stakeholder_Availability", "Executive_Sponsorship",
    ]),
    ("Scope & Kompleksitas", [
        "Requirement_Stability", "Complexity_Score", "Integration_Complexity",
        "Documentation_Quality", "Regulatory_Compliance_Level", "Data_Security_Requirements",
    ]),
    ("Kapabilitas Tim", [
        "Team_Experience_Level", "Project_Manager_Experience", "Past_Similar_Projects",
        "Previous_Delivery_Success_Rate", "Resource_Availability", "Resource_Contention_Level",
        "Team_Colocation", "Geographical_Distribution",
    ]),
    ("Teknologi & Dependency", [
        "Technology_Familiarity", "Tech_Environment_Stability", "External_Dependencies_Count",
        "Cross_Functional_Dependencies", "Vendor_Reliability_Score",
    ]),
    ("Organisasi & Pasar", [
        "Org_Process_Maturity", "Change_Control_Maturity", "Risk_Management_Maturity",
        "Organizational_Change_Frequency", "Market_Volatility", "Industry_Volatility",
    ]),
]

# Dokumen sumber tiap field (ditampilkan di UI). Dokumen yang wajib pada penilaian sebelum proposal
# diajukan membuat fieldnya wajib; dokumen opsional/kondisional membuat fieldnya opsional.
_SOURCE_FIELDS: dict[str, list[str]] = {
    "Rincian biaya (BoQ)": ["Project_Budget_USD", "Contract_Type"],
    "Kerangka acuan kerja (TOR) klien": [
        "Project_Type", "Funding_Source", "Methodology_Used", "Priority_Level",
        "Regulatory_Compliance_Level", "Data_Security_Requirements", "Project_Start_Month",
    ],
    "Dokumen kebutuhan bisnis (BRD)": [
        "Requirement_Stability", "Complexity_Score", "Integration_Complexity",
        "External_Dependencies_Count", "Cross_Functional_Dependencies", "Stakeholder_Count",
    ],
    "Estimasi effort proyek": ["Estimated_Timeline_Months", "Team_Size"],
    "Struktur organisasi proyek dan CV tim": [
        "Team_Experience_Level", "Project_Manager_Experience", "Team_Colocation", "Geographical_Distribution",
        "Resource_Availability", "Resource_Contention_Level", "Vendor_Reliability_Score",
    ],
    "Matriks penilaian proyek": [
        "Technology_Familiarity", "Org_Process_Maturity", "Documentation_Quality", "Past_Similar_Projects",
        "Previous_Delivery_Success_Rate", "Tech_Environment_Stability", "Change_Control_Maturity",
        "Risk_Management_Maturity",
    ],
    "Laporan kunjungan klien / berita acara rapat penjelasan": [
        "Client_Experience_Level", "Stakeholder_Engagement_Level", "Key_Stakeholder_Availability",
        "Executive_Sponsorship",
    ],
    "Analisis balanced scorecard (opsional)": [
        "Market_Volatility", "Industry_Volatility", "Seasonal_Risk_Factor", "Organizational_Change_Frequency",
    ],
}
FIELD_SOURCES: dict[str, str] = {col: doc for doc, cols in _SOURCE_FIELDS.items() for col in cols}
assert set(FIELD_SOURCES) == set(RAW_FEATURES) and sum(map(len, _SOURCE_FIELDS.values())) == len(RAW_FEATURES), \
    "FIELD_SOURCES harus mencakup RAW_FEATURES tepat satu kali"

# Opsional (form boleh kosong). Dua jenis:
#  - FILLABLE_OPTIONAL: kosong -> diisi nilai tipikal data training dan dicatat sebagai asumsi (`assumed_fields`).
#  - NULLABLE_ORDINALS: kosong -> tetap kosong (model dilatih dengan indikator `_Missing`); dilaporkan
#    sebagai `not_stated_fields`, bukan asumsi.
# Field lain wajib.
FILLABLE_OPTIONAL = [
    "Market_Volatility", "Industry_Volatility", "Seasonal_Risk_Factor", "Organizational_Change_Frequency",
    "Vendor_Reliability_Score",
]
# Form: isi FILLABLE_OPTIONAL yang kosong dengan nilai tipikal. False = biarkan kosong, lalu tiap model
# mengimputasinya sendiri (median untuk ML, nilai fill untuk DL).
FILL_OPTIONAL = True
OPTIONAL_FEATURES: list[str] = FILLABLE_OPTIONAL + NULLABLE_ORDINALS
REQUIRED_FEATURES: list[str] = [c for c in RAW_FEATURES if c not in OPTIONAL_FEATURES]
assert set(OPTIONAL_FEATURES) <= set(RAW_FEATURES) and len(REQUIRED_FEATURES) == 32

# ---------------------------------------------------------------------------
# Pembagian data (dipakai bersama oleh ML dan DL)
# ---------------------------------------------------------------------------
HOLDOUT_MODULO = 5       # baris uji = hash(Project_ID) % 5 == 0 (~20%), deterministik antar-run
VAL_SIZE = 0.20          # porsi dari sisa data (di luar holdout), untuk early stopping DL

# Penyeimbangan kelas, hanya pada data latih (app/preprocessing/balancing.py). Bawaan class_weight:
# data tidak ditambah, ketimpangan kelas ditangani bobot kelas (model v001 dilatih dengan ini).
BALANCING = "class_weight"   # class_weight | none | random_oversample | smote | augment_noise
BALANCING_RATIO = 1.0        # target tiap kelas = ceil(rasio x jumlah kelas terbesar); 1 = seimbang penuh
SMOTE_K = 5                  # jumlah tetangga sekelas untuk SMOTE
NOISE_SCALE = 0.05           # simpangan baku derau augment_noise = nilai ini x simpangan baku kolom

# ---------------------------------------------------------------------------
# Aplikasi
# ---------------------------------------------------------------------------
# Origin frontend lain yang boleh memanggil API (dipisah koma), mis. domain Vercel. Kosong = tanpa CORS.
CORS_ORIGINS = [o.strip().rstrip("/") for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
