# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vanilla HTML, CSS, and JavaScript ES modules with no framework, build step, or CDN, so it runs offline during presentations. The backend is FastAPI (Python), which serves the frontend at `/` and the API at `/api`. The user chose this stack ("JS + FastAPI", no Streamlit).

## Users

The primary users are **Project Managers and the PMO at Neuronworks**, together with the **Chief Divisi** who makes the gate decision. The assessment happens at "Review oleh Chief" in the RFP stage, before the proposal goes to the client. Its job is to decide whether the project may go ahead and later enter delivery, and to set conditions or mitigations when it may.

The marketing team owns the input documents (BOQ, Berita Acara, and others) but is not the primary user of the app.

## Product Purpose

**Smart Project Gatekeeper & Loss Prevention System.** In Neuronworks' business process (Bispro SDLC 3.1), the known pain point is at the Initiate + Planning stages: projects "just get in" to delivery without being assessed. The system assesses a project's delivery risk before handover and produces a gate decision: **GO / GO Bersyarat / NO-GO**. It is backed by an explanation, mitigations, and conditions that must be met.

It succeeds when problematic projects are stopped or handed over with clear conditions, rather than surfacing only once delivery is already losing money.

## Positioning

One complete system where three AI taxonomies are connected and complement each other, rather than three separate projects:

- **ML:** risk prediction from project attributes.
- **DL:** a deep learning model for risk assessment.
- **GenAI:** extracts information from marketing documents, and writes the gate memo plus RAG-based mitigations.

It runs on **MLOps Level 1** without MLflow: automated retraining pipeline, data validation, model validation gate, file-based model registry, a metadata store, and drift monitoring.

## Operating Context

- **Neuronworks business process (Bispro SDLC v3.1), public summary.**
  - The full internal process notes live in `PRODUCT.internal.md`, which is not committed.
  - Process groups: Initiating → Planning → Executing & Monitoring → Closing → Maintenance & Operation.
  - Initiating covers initiation and RFI, including an existing feasibility check with no written criteria.
  - Planning covers Aanwijzing, RFP (solution proposal, project organization, RFQ/BoQ with margin, internal review by the division chief), Negosiasi, and Sirkulir Kontrak.
  - Executing starts with Handover Clarification, which uses a checklist covering scope, requirement, risk and timeline.
  - After a deal in Negosiasi, the company commits formally to the client, so stopping a project later is costly.
- **Gate placement — DECIDED** (confirmed by the user on 18 Dec 2026):
  - **The app has one gate: "Review oleh Chief" in 1.2.2 RFP.**
    - It runs after BoQ V1.2, Proposal Teknis, Struktur Organisasi and Timeline are done, and before the proposal is sent to the client.
    - This is the last point with no commitment to the client. After a deal, the company has formally committed to the client, so a gate just before contract signing would be too late.
    - The app supports an existing decision point. It adds no new step to Bispro.
  - **Re-check at Negosiasi:**
    - Re-run the same assessment with updated data (BOQ 2.X, budget after discount) before the BA Negosiasi is signed.
    - It needs no new model and no new feature.
    - The demo story ("risk rises after negotiation, so the loss is prevented") may be used only after it is checked against the real model.
  - **RFI screening (Gate 1) is NOT built in the app.** It appears only on the slides as future work: criteria and a score for the existing "Feasibility OK?".
    - At RFI, most model inputs are unknown, so the score would rest on assumed values.
    - It would also need a second model.
  - **Data-completeness warning:**
    - When the GenAI extractor fills fields with assumed values (`assumed_fields`), the result must say so clearly, e.g. "12 dari 40 data diasumsikan".
    - With many assumptions, the result is labeled as suitable for early screening only, not a gate decision.
  - **Roles in the app (our proposal):**
    - The proposal team (PM / Technical Writer / sales) fills in the data and uploads the documents.
    - **Chief Divisi** reads the result and decides.
    - A NO-GO or an exception escalates to **Dir/Wadir**, who sign the SPH.
    - **PMO** tracks GO Bersyarat conditions until Handover Clarification, whose checklist already covers risk.
    - The PMO role is our addition, and the slides say so.
  - **Slide storyline:**
    - As-is: "Feasibility OK?" has no written criteria, and Review oleh Chief has no risk score, so projects get in unchecked.
    - To-be: a risk score + GO / GO Bersyarat / NO-GO + a mitigation memo at Review oleh Chief.
    - Future work: the RFI gate, and retraining on real Neuronworks project data.
- **Documents available at Gate 2:**
  - Dokumen RFI Client and Laporan Visiting Customer.
  - BA Rapat Penjelasan.
  - TOR Client, BRD, Project Mgt Assessment Matriks and Project Effort Estimation.
  - BoQ V1.2 (Excel), plus Proposal Teknis + Administrasi with the organization chart and CVs.
- Inputs at the gate are project attributes (form) or marketing documents (BOQ, Berita Acara, KAK/TOR, contract, proposal), from which the LLM extracts attributes.
- The decision follows the risk class: Low → GO, Medium → GO Bersyarat, High/Critical → NO-GO (escalation or revision path).
- The app is used for a final-project demo of Neuronworks' AI training (ILT 5):
  - a 20-minute presentation plus 10 minutes of Q&A, and a demo video showing the system running from input to output;
  - every methodology stage (data, preprocessing, modeling, evaluation, deployment) must be visible.
- It is shown on a projector or laptop screen and recorded as video.

## Capabilities and Constraints

- **Model data:** the Kaggle dataset "Project management Risk Raw" (4,000 projects, simulated, CDLA-Permissive-1.0).
  - Only gate-time features are used; attributes that exist only once a project is running are dropped.
  - Target: Risk_Level Low/Medium/High/Critical.
  - The data is synthetic and must not be claimed as Neuronworks' real data.
- **Knowledge base:** the RAG documents are general good-practice drafts, not official Neuronworks SOPs.
- **Business process:** some steps, such as the feasibility check, have no written criteria in the process documentation. Do not invent criteria and present them as official.
- **GenAI** needs Claude API access. Without it, recommendations fall back to a template and text-document extraction is unavailable.
- **Undecided:**
  - whether the DL model stays on tabular data or moves to text documents (that needs synthetic document generation);
  - the deployment target.

## Brand Commitments

- Uses the **Neuronworks** brand: name, logo, and colors.
- **Logo:** `frontend/assets/brand/neuronworks-logo.webp`, the official nav logo from neuronworks.co.id.
  - It is a white wordmark on a transparent background (480×107), so it must sit on a dark surface.
  - Never recreate or recolor it.
- **Colors** sampled from the official mark: red `#E4301F`, dark red `#7C1810`, near-black `#0E0E0E`, and white.
  - Brand red must stay distinct from the NO-GO status.
- UI language: Bahasa Indonesia.

## Evidence on Hand

- Dataset: `data/raw/project_risk_raw_dataset.csv`.
- Model metrics come from the pipeline run (`artifacts/registry/`).
- RAG documents: `knowledge_base/`.
- There is no real Neuronworks project data, no user testimonials, and no field-validation results. Do not fabricate any of these.

## Product Principles

1. **The decision comes first.** A PM must see GO / GO Bersyarat / NO-GO, and why, within seconds.
2. **Every decision can be traced.** Model probabilities, risk drivers, and the knowledge-base sources cited by the memo must be openly visible.
3. **Be honest about uncertainty.** ML–DL disagreement, assumed fields, and the synthetic data are shown, not hidden.
4. **Every AI component is visible.** ML, DL, GenAI, and MLOps each have a clear place in the interface, because the system is evaluated as a whole.

## Accessibility & Inclusion

- Readable on a projector: enough contrast and text size, and risk status is never conveyed by color alone (always paired with a text label).
