"""Feature engineering bersama (shared) untuk training DAN serving.

Prinsip MLOps Level 1: transformasi fitur yang identik di training dan serving
untuk mencegah training-serving skew. Backend hanya boleh memakai fungsi ini.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.core import config

ENGINEERED_FEATURES = ["Budget_per_Month", "Budget_per_Member", "Total_Dependencies"]


def missing_indicator(col: str) -> str:
    return f"{col}_Missing"


def onehot_name(col: str, level: str) -> str:
    return f"{col}__{level}"


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Ubah data mentah (kolom RAW_FEATURES) menjadi matriks fitur numerik.

    Ordinal di-encode 0..n-1; nilai kosong tetap NaN (+ indikator `_Missing` untuk kolom
    yang boleh kosong); nominal di-one-hot; ditambah fitur turunan.
    """
    X = pd.DataFrame(index=df.index)
    for col in config.NUMERIC_FEATURES:
        X[col] = pd.to_numeric(df[col], errors="coerce").astype(float)
    for col, levels in config.ORDINAL_FEATURES.items():
        X[col] = df[col].map({lvl: float(i) for i, lvl in enumerate(levels)}).astype(float)
    for col in config.NULLABLE_ORDINALS:
        X[missing_indicator(col)] = X[col].isna().astype(float)
    for col, levels in config.NOMINAL_FEATURES.items():
        for lvl in levels:
            X[onehot_name(col, lvl)] = (df[col] == lvl).astype(float)

    X["Budget_per_Month"] = X["Project_Budget_USD"] / X["Estimated_Timeline_Months"]
    X["Budget_per_Member"] = X["Project_Budget_USD"] / X["Team_Size"]
    X["Total_Dependencies"] = X["External_Dependencies_Count"] + X["Cross_Functional_Dependencies"]
    return X.replace([np.inf, -np.inf], np.nan)


def feature_names() -> list[str]:
    sample = {c: [lo] for c, (lo, _) in config.NUMERIC_FEATURES.items()}
    sample.update({c: [levels[0]] for c, levels in config.ORDINAL_FEATURES.items()})
    sample.update({c: [levels[0]] for c, levels in config.NOMINAL_FEATURES.items()})
    return list(build_features(pd.DataFrame(sample)).columns)


def encode_target(series: pd.Series) -> np.ndarray:
    """Label kelas -> indeks 0..3 sesuai urutan config.CLASSES."""
    return series.map({c: i for i, c in enumerate(config.CLASSES)}).to_numpy(dtype=int)


# Label yang mudah dibaca untuk form, penjelasan, dan laporan (dipakai GenAI & frontend)
FEATURE_LABELS = {
    "Team_Size": "Ukuran tim",
    "Project_Budget_USD": "Anggaran proyek (USD)",
    "Estimated_Timeline_Months": "Estimasi durasi (bulan)",
    "Complexity_Score": "Skor kompleksitas (1-10)",
    "Stakeholder_Count": "Jumlah stakeholder",
    "Past_Similar_Projects": "Jumlah proyek serupa sebelumnya",
    "External_Dependencies_Count": "Jumlah dependency eksternal",
    "Vendor_Reliability_Score": "Skor keandalan vendor (0-1)",
    "Geographical_Distribution": "Sebaran geografis tim (1-5)",
    "Market_Volatility": "Volatilitas pasar (0-1)",
    "Integration_Complexity": "Kompleksitas integrasi (1-10)",
    "Resource_Availability": "Ketersediaan resource (0-1)",
    "Organizational_Change_Frequency": "Frekuensi perubahan organisasi",
    "Cross_Functional_Dependencies": "Jumlah dependency lintas fungsi",
    "Previous_Delivery_Success_Rate": "Tingkat keberhasilan delivery sebelumnya (0-1)",
    "Project_Start_Month": "Bulan mulai proyek (1-12)",
    "Seasonal_Risk_Factor": "Faktor risiko musiman",
    "Team_Experience_Level": "Pengalaman tim",
    "Requirement_Stability": "Stabilitas requirement",
    "Regulatory_Compliance_Level": "Tingkat kepatuhan regulasi",
    "Technology_Familiarity": "Kesiapan/keakraban teknologi",
    "Stakeholder_Engagement_Level": "Keterlibatan stakeholder",
    "Executive_Sponsorship": "Sponsor eksekutif",
    "Priority_Level": "Prioritas proyek",
    "Project_Manager_Experience": "Pengalaman Project Manager",
    "Org_Process_Maturity": "Kematangan proses organisasi",
    "Data_Security_Requirements": "Tuntutan keamanan data",
    "Key_Stakeholder_Availability": "Ketersediaan stakeholder kunci",
    "Tech_Environment_Stability": "Stabilitas lingkungan teknologi",
    "Resource_Contention_Level": "Tingkat rebutan resource",
    "Industry_Volatility": "Volatilitas industri",
    "Client_Experience_Level": "Pengalaman klien",
    "Change_Control_Maturity": "Kematangan change control",
    "Risk_Management_Maturity": "Kematangan manajemen risiko",
    "Documentation_Quality": "Kualitas dokumentasi",
    "Team_Colocation": "Kolokasi tim",
    "Project_Type": "Jenis proyek",
    "Methodology_Used": "Metodologi",
    "Funding_Source": "Sumber pendanaan",
    "Contract_Type": "Jenis kontrak",
    "Budget_per_Month": "Anggaran per bulan (USD)",
    "Budget_per_Member": "Anggaran per anggota tim (USD)",
    "Total_Dependencies": "Total dependency (eksternal + lintas fungsi)",
}
