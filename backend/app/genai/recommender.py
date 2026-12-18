"""GenAI #2 — Memo gate (GO / GO Bersyarat / NO-GO) berbasis RAG.

Input : hasil prediksi ML + DL (probabilitas kelas, skor risiko, keputusan, faktor pendorong)
Proses: retrieve panduan dari knowledge base (faktor risiko + kriteria keputusan gate) -> LLM
        menyusun memo gate yang mengutip sumbernya. Keputusan berasal dari model, bukan LLM.
Fallback tanpa LLM: memo template dari potongan knowledge base.
"""
from __future__ import annotations

import json
import re

from app.core import config
from app.ensemble import config as ens_config
from app.genai import config as genai_config
from app.genai.llm_client import LLMUnavailable, llm_client
from app.genai.retriever import retriever

# Kata kunci retrieval untuk tiap faktor risiko
FEATURE_QUERIES = {
    "Technology_Familiarity": "kesiapan teknologi tim belum familiar teknologi baru proof of concept",
    "Tech_Environment_Stability": "kesiapan teknologi lingkungan legacy tidak stabil asesmen teknis",
    "Complexity_Score": "kompleksitas proyek tinggi pemecahan scope fase",
    "Integration_Complexity": "kompleksitas integrasi sistem lain interface API dependency",
    "Requirement_Stability": "stabilitas requirement scope creep change request kebutuhan belum jelas",
    "Documentation_Quality": "kualitas dokumentasi KAK BOQ spesifikasi tidak lengkap",
    "Contract_Type": "kontrak fixed-price risiko scope change control klausul",
    "Funding_Source": "pendanaan pemerintah pengadaan pembayaran termin regulasi",
    "Client_Experience_Level": "pengalaman klien first-time ekspektasi onboarding klien",
    "Executive_Sponsorship": "sponsor eksekutif dukungan manajemen eskalasi",
    "Stakeholder_Engagement_Level": "keterlibatan stakeholder komunikasi ekspektasi",
    "Stakeholder_Count": "jumlah stakeholder banyak pihak persetujuan keputusan",
    "Key_Stakeholder_Availability": "ketersediaan stakeholder kunci keputusan review",
    "Team_Experience_Level": "pengalaman tim kapabilitas skill delivery",
    "Project_Manager_Experience": "pengalaman project manager kompetensi PM",
    "Past_Similar_Projects": "pengalaman proyek serupa rekam jejak delivery",
    "Previous_Delivery_Success_Rate": "rekam jejak delivery keberhasilan proyek sebelumnya",
    "Resource_Availability": "ketersediaan resource kapasitas tim kekurangan orang",
    "Resource_Contention_Level": "rebutan resource bentrok alokasi antar proyek",
    "Team_Size": "ukuran tim kapasitas koordinasi",
    "Team_Colocation": "tim remote kolokasi koordinasi komunikasi",
    "Geographical_Distribution": "tim tersebar lokasi geografis zona waktu",
    "Vendor_Reliability_Score": "keandalan vendor subkontraktor pihak ketiga SLA",
    "External_Dependencies_Count": "dependency eksternal vendor pihak ketiga jadwal",
    "Cross_Functional_Dependencies": "dependency lintas fungsi koordinasi divisi",
    "Total_Dependencies": "dependency eksternal lintas fungsi koordinasi",
    "Regulatory_Compliance_Level": "regulasi kepatuhan compliance audit perizinan",
    "Data_Security_Requirements": "keamanan data privasi persyaratan security",
    "Org_Process_Maturity": "kematangan proses organisasi standar metodologi",
    "Change_Control_Maturity": "change control manajemen perubahan change request",
    "Risk_Management_Maturity": "manajemen risiko risk register mitigasi",
    "Market_Volatility": "volatilitas pasar ketidakpastian harga kebutuhan",
    "Industry_Volatility": "volatilitas industri perubahan regulasi teknologi",
    "Organizational_Change_Frequency": "perubahan organisasi klien reorganisasi pergantian",
    "Project_Budget_USD": "anggaran proyek margin kecukupan biaya",
    "Budget_per_Month": "anggaran per bulan burn rate kecukupan biaya",
    "Budget_per_Member": "anggaran per anggota tim kecukupan biaya margin",
    "Estimated_Timeline_Months": "estimasi durasi jadwal tidak realistis timeline",
    "Methodology_Used": "metodologi proyek waterfall agile kecocokan kontrak",
    "Priority_Level": "prioritas proyek tekanan eskalasi",
    "Project_Type": "jenis proyek karakteristik delivery",
}
GATE_QUERY = "kriteria keputusan gate GO GO Bersyarat NO-GO"

SYSTEM_PROMPT = (
    "Anda adalah analis PMO senior yang menyusun memo gate (Smart Project Gatekeeper & Loss Prevention). "
    "Gate berada pada tahap Review oleh Chief di RFP, sebelum proposal teknis dan BoQ dikirim ke klien: "
    "titik terakhir sebelum perusahaan terikat komitmen. Memo dibaca Chief Divisi sebagai pengambil "
    "keputusan; NO-GO atau pengecualian dieskalasi ke Direktur/Wakil Direktur. Dasar memo adalah hasil "
    "model prediktif dan panduan internal (knowledge base). "
    "Aturan: (1) jangan mengubah keputusan gate (GO / GO Bersyarat / NO-GO) dan kelas risiko dari model; "
    "(2) setiap rekomendasi dan syarat harus didasarkan pada potongan knowledge base yang diberikan dan "
    "mencantumkan ID sumbernya (field sources); (3) tulis dalam Bahasa Indonesia yang ringkas dan dapat "
    "ditindaklanjuti; (4) gate_conditions berisi syarat dengan tenggat yang jelas — sebelum proposal dikirim, "
    "sebelum BA Negosiasi ditandatangani, atau paling lambat sebelum Handover Clarification — "
    "kosongkan jika keputusan GO; (5) jika model ML dan DL tidak sepakat atau ada data asumsi, sebutkan "
    "ketidakpastian itu di caveats."
)

OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "executive_summary": {"type": "string"},
        "key_issues": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"issue": {"type": "string"}, "evidence": {"type": "string"}},
                "required": ["issue", "evidence"],
                "additionalProperties": False,
            },
        },
        "gate_conditions": {"type": "array", "items": {"type": "string"}},
        "recommendations": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "action": {"type": "string"},
                    "priority": {"type": "string", "enum": ["Tinggi", "Sedang", "Rendah"]},
                    "owner": {"type": "string"},
                    "timeframe": {"type": "string"},
                    "rationale": {"type": "string"},
                    "sources": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["action", "priority", "owner", "timeframe", "rationale", "sources"],
                "additionalProperties": False,
            },
        },
        "kpis_to_monitor": {"type": "array", "items": {"type": "string"}},
        "caveats": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["executive_summary", "key_issues", "gate_conditions", "recommendations", "kpis_to_monitor",
                 "caveats"],
    "additionalProperties": False,
}


def build_query(prediction: dict) -> str:
    risky = [d for d in prediction["drivers"] if d["impact"] > 0] or prediction["drivers"]
    terms = [FEATURE_QUERIES.get(d["feature"], d["label"]) for d in risky[:4]]
    return " ".join(terms) or "manajemen risiko proyek"


def retrieve_context(prediction: dict) -> list[dict]:
    """Potongan knowledge base untuk faktor risiko utama + kriteria keputusan gate (tanpa duplikat)."""
    chunks = retriever.search(build_query(prediction)) + retriever.search(GATE_QUERY, top_k=genai_config.RAG_GATE_TOP_K)
    return list({c["id"]: c for c in chunks}.values())


def recommend(features: dict, prediction: dict, assumed_fields: list[str] | None = None,
              use_llm: bool = True) -> dict:
    assumed = assumed_fields or []
    context = retrieve_context(prediction)
    if use_llm:
        try:
            report = llm_client.generate_json(
                system=SYSTEM_PROMPT,
                prompt=_build_prompt(features, prediction, context, assumed),
                schema=OUTPUT_SCHEMA,
                effort="medium",
            )
            return {"generated_by": "llm", "model": llm_client.model, "report": report, "retrieved": context}
        except LLMUnavailable as exc:
            fallback = _template_report(prediction, context, assumed)
            fallback["caveats"].insert(0, f"LLM tidak tersedia ({exc}); memo gate dibuat dari template.")
            return {"generated_by": "template", "report": fallback, "retrieved": context}
    return {"generated_by": "template", "report": _template_report(prediction, context, assumed),
            "retrieved": context}


def _build_prompt(features: dict, prediction: dict, context: list[dict], assumed: list[str]) -> str:
    kb = "\n\n".join(f"[{c['id']}] {c['title']} — {c['section']}\n{c['text']}" for c in context)
    result = {k: prediction[k] for k in ("decision", "decision_label", "label", "confidence", "proba", "risk_score",
                                         "label_ml", "label_dl", "models_agree", "ml_algorithm")}
    return (
        f"<data_proyek>\n{json.dumps(features, ensure_ascii=False, indent=2)}\n</data_proyek>\n\n"
        f"<hasil_model>\n{json.dumps(result, ensure_ascii=False, indent=2)}\n</hasil_model>\n\n"
        f"<pemetaan_keputusan>\n{json.dumps(ens_config.DECISION_MAP)}\n</pemetaan_keputusan>\n\n"
        "<faktor_pendorong>\n"
        "Impact = perubahan skor risiko (P(High)+P(Critical)) jika fitur diganti nilai tipikal "
        "(positif = menaikkan risiko).\n"
        f"{json.dumps(prediction['drivers'], ensure_ascii=False, indent=2)}\n</faktor_pendorong>\n\n"
        f"<field_asumsi>{', '.join(assumed) or 'tidak ada'}</field_asumsi>\n\n"
        f"<knowledge_base>\n{kb}\n</knowledge_base>\n\n"
        "Susun memo gate: ringkasan eksekutif (2-3 kalimat, sebut keputusan gate), 2-4 isu utama dengan bukti "
        "angka, syarat gate (gate_conditions; kosong jika GO), 3-5 rekomendasi berprioritas (sertakan ID sumber "
        "knowledge base), KPI yang perlu dipantau, dan caveats."
    )


def _template_report(prediction: dict, context: list[dict], assumed: list[str]) -> dict:
    decision = prediction["decision"]
    risky = [d for d in prediction["drivers"] if d["impact"] > 0][:3]
    priority = {"NO_GO": "Tinggi", "GO_BERSYARAT": "Sedang", "GO": "Rendah"}[decision]
    recs = []
    for chunk in context[:4]:
        bullets = re.findall(r"^- (.+)$", chunk["text"], flags=re.MULTILINE)
        if bullets:
            recs.append({
                "action": bullets[0], "priority": priority,
                "owner": "PMO", "timeframe": "Sebelum Handover Clarification",
                "rationale": f"Panduan: {chunk['title']} — {chunk['section']}", "sources": [chunk["id"]],
            })

    conditions = []
    if decision != "GO":
        conditions = [f"Mitigasi {d['label']} (saat ini {d['value']}, tipikal {d['typical_value']}) "
                      "dan buktikan perbaikannya sebelum Handover Clarification." for d in risky]
    if decision == "NO_GO":
        conditions.append("Proposal belum dikirim ke klien; ajukan ulang ke gate setelah scope, BoQ, dan "
                          "kesiapan tim direvisi, dengan eskalasi ke Dir/Wadir.")

    caveats = []
    if not prediction["models_agree"]:
        caveats.append("Model ML dan DL memberikan kelas risiko berbeda; tinjau manual.")
    if assumed:
        caveats.append(f"Field diisi nilai tipikal karena tidak ada di input: {', '.join(assumed)}.")
    return {
        "executive_summary": (
            f"Keputusan gate: {prediction['decision_label']}. Kelas risiko {prediction['label']} dengan "
            f"keyakinan {prediction['confidence']:.0%}; skor risiko (High+Critical) "
            f"{prediction['risk_score']['ensemble']:.0%}."
        ),
        "key_issues": [{"issue": d["label"], "evidence": f"nilai {d['value']} vs tipikal {d['typical_value']}"}
                       for d in risky],
        "gate_conditions": conditions,
        "recommendations": recs,
        "kpis_to_monitor": [d["label"] for d in risky],
        "caveats": caveats,
    }
