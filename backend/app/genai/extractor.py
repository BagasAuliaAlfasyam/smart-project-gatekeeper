"""GenAI #1 — Ekstraksi terstruktur: dokumen marketing (teks bebas) -> atribut proyek untuk gate.

LLM membaca dokumen (BOQ, Berita Acara, KAK/TOR, kontrak, proposal) dan mengisi skema
fitur. Nilai yang tidak disebutkan dikembalikan null. Field wajib yang null diisi nilai
tipikal data training dan ditandai sebagai asumsi agar transparan; field yang boleh kosong
tetap null.
"""
from __future__ import annotations

from app.core import config
from app.genai import config as genai_config
from app.genai.llm_client import llm_client

SYSTEM_PROMPT = (
    "Anda adalah analis PMO yang mengekstrak atribut proyek dari dokumen internal tim marketing/sales "
    "(BOQ, Berita Acara, KAK/TOR, kontrak, proposal) berbahasa Indonesia, sebelum proyek diserahkan ke tim delivery. "
    "Petakan bukti di dokumen ke field yang tersedia. Isi field HANYA jika nilainya disebutkan atau dapat "
    "disimpulkan langsung dari teks; jika tidak ada buktinya, isi null — jangan menebak. "
    f"Nilai uang dalam Rupiah harus dikonversi ke USD dengan kurs 1 USD = Rp {genai_config.USD_IDR_RATE:.0f}. "
    "Durasi ditulis dalam bulan. Skor ditulis sesuai skala pada deskripsi field (0-1 atau 1-10)."
)

# Petunjuk per field (Bahasa Indonesia) agar LLM memetakan bukti dokumen dengan benar.
FIELD_HINTS = {
    "Team_Size": "jumlah anggota tim delivery yang direncanakan (orang)",
    "Project_Budget_USD": f"nilai proyek/anggaran dalam USD (konversi dari Rupiah dengan kurs {genai_config.USD_IDR_RATE:.0f})",
    "Estimated_Timeline_Months": "estimasi durasi proyek (bulan)",
    "Complexity_Score": "kompleksitas keseluruhan skala 1-10 (10 = sangat kompleks) berdasarkan lingkup dan teknologi",
    "Stakeholder_Count": "jumlah pihak/stakeholder yang terlibat atau menyetujui",
    "Past_Similar_Projects": "jumlah proyek serupa yang pernah diselesaikan perusahaan/tim",
    "External_Dependencies_Count": "jumlah dependency pihak eksternal (vendor, instansi, subkontraktor)",
    "Vendor_Reliability_Score": "keandalan vendor/mitra skala 0-1 (1 = sangat andal)",
    "Geographical_Distribution": "sebaran lokasi tim/proyek skala 1-5 (1 = satu lokasi, 5 = sangat tersebar)",
    "Market_Volatility": "volatilitas pasar skala 0-1 (1 = sangat bergejolak)",
    "Integration_Complexity": "kompleksitas integrasi dengan sistem lain skala 1-10",
    "Resource_Availability": "ketersediaan resource/personel skala 0-1 (1 = sepenuhnya tersedia)",
    "Organizational_Change_Frequency": "frekuensi perubahan organisasi klien/internal (mis. jumlah perubahan per tahun)",
    "Cross_Functional_Dependencies": "jumlah dependency lintas fungsi/divisi",
    "Previous_Delivery_Success_Rate": "rekam jejak keberhasilan delivery sebelumnya skala 0-1",
    "Project_Start_Month": "bulan rencana mulai proyek (1-12)",
    "Seasonal_Risk_Factor": "faktor risiko musiman (1.0 normal sampai 1.1 tinggi)",
    "Team_Experience_Level": "pengalaman tim delivery",
    "Requirement_Stability": "stabilitas requirement/lingkup (Volatile = sering berubah/belum jelas)",
    "Regulatory_Compliance_Level": "tingkat tuntutan kepatuhan regulasi",
    "Technology_Familiarity": "keakraban tim dengan teknologi yang dipakai (New = baru bagi tim)",
    "Stakeholder_Engagement_Level": "tingkat keterlibatan stakeholder klien",
    "Executive_Sponsorship": "kekuatan dukungan sponsor eksekutif",
    "Priority_Level": "prioritas proyek bagi organisasi",
    "Project_Manager_Experience": "pengalaman/sertifikasi Project Manager",
    "Org_Process_Maturity": "kematangan proses organisasi pelaksana",
    "Data_Security_Requirements": "tuntutan keamanan data",
    "Key_Stakeholder_Availability": "ketersediaan stakeholder kunci untuk keputusan dan review",
    "Tech_Environment_Stability": "stabilitas lingkungan teknologi klien (Legacy/Unstable = sistem lama/rapuh)",
    "Resource_Contention_Level": "tingkat rebutan resource dengan proyek lain",
    "Industry_Volatility": "volatilitas industri klien",
    "Client_Experience_Level": "pengalaman klien bekerja sama dengan vendor/proyek serupa",
    "Change_Control_Maturity": "kematangan proses change control (mis. mekanisme change request di kontrak)",
    "Risk_Management_Maturity": "kematangan manajemen risiko proyek",
    "Documentation_Quality": "kualitas dokumen requirement/spesifikasi (KAK, BOQ, SoW)",
    "Team_Colocation": "pola kerja tim (satu lokasi atau remote)",
    "Project_Type": "jenis proyek",
    "Methodology_Used": "metodologi pelaksanaan",
    "Funding_Source": "sumber pendanaan proyek",
    "Contract_Type": "jenis kontrak (mis. Fixed-Price, Time & Materials)",
}


def _nullable(schema: dict) -> dict:
    return {"anyOf": [schema, {"type": "null"}]}


def _schema() -> dict:
    props: dict = {}
    for col in config.NUMERIC_FEATURES:
        props[col] = {**_nullable({"type": "number"}), "description": FIELD_HINTS[col]}
    for col, levels in {**config.ORDINAL_FEATURES, **config.NOMINAL_FEATURES}.items():
        props[col] = {**_nullable({"type": "string", "enum": levels}), "description": FIELD_HINTS[col]}
    props["project_name"] = {**_nullable({"type": "string"}), "description": "nama proyek jika disebutkan"}
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


def typical_value(reference: dict, col: str):
    """Nilai tipikal data training: median (numerik) atau modus (kategorikal)."""
    ref = reference["numeric"].get(col) or reference["categorical"][col]
    return ref.get("median", ref.get("mode"))


def extract_features(report_text: str, reference: dict) -> dict:
    data = llm_client.generate_json(
        system=SYSTEM_PROMPT,
        prompt=f"Ekstrak atribut proyek dari dokumen berikut:\n\n<dokumen>\n{report_text}\n</dokumen>",
        schema=_schema(),
        effort="low",
        max_tokens=4000,
    )
    features, assumed = {}, []
    for col in config.RAW_FEATURES:
        value = data.get(col)
        if value is None and col not in config.NULLABLE_ORDINALS:
            value = typical_value(reference, col)
            assumed.append(col)
        features[col] = value
    return {"features": features, "assumed_fields": assumed, "project_name": data.get("project_name")}
