# Smart Project Gatekeeper: satu container (FastAPI + frontend statis).
# Target utama: Hugging Face Spaces (Docker SDK). Portabel ke Render / Railway / VPS.
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# HF Spaces menjalankan container sebagai uid 1000
RUN useradd -m -u 1000 user
WORKDIR /app

# Dependensi: torch CPU-only dulu (image kecil), lalu sisanya dari requirements.txt (layer ter-cache)
COPY requirements.txt .
RUN pip install --index-url https://download.pytorch.org/whl/cpu "torch==$(grep -E '^torch==' requirements.txt | cut -d= -f3)" \
    && pip install -r requirements.txt

# Kode, knowledge base, frontend, dan data mentah
COPY backend/ backend/
COPY knowledge_base/ knowledge_base/
COPY frontend/ frontend/
COPY data/raw/ data/raw/
RUN mkdir -p data/incoming artifacts

# Latih model saat build agar container start dengan v001 (tanpa training di cold start)
RUN python backend/scripts/run_pipeline.py --force

RUN chown -R user:user /app
USER user

# LLM aktif; ANTHROPIC_API_KEY diisi platform lewat secret saat runtime (jangan di-bake ke image)
ENV LLM_ENABLED=true \
    PORT=7860
EXPOSE 7860

WORKDIR /app/backend
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
