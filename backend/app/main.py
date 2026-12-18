"""Composition root: membuat aplikasi FastAPI dan merangkai komponen saat startup."""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.errors import register_exception_handlers
from app.api.router import api_router
from app.core import config
from app.genai.retriever import retriever
from app.mlops import metadata_store, pipeline, triggers
from app.mlops.serving import model_server


@asynccontextmanager
async def lifespan(_: FastAPI):
    metadata_store.init_db()
    retriever.build()
    model_server.reload()
    if model_server.reload not in pipeline.on_promoted:
        pipeline.on_promoted.append(model_server.reload)   # hot-reload saat model baru dipromosikan
    if model_server.version is None:
        pipeline.run_in_background("bootstrap", force=True)   # training model pertama otomatis
    scheduler = asyncio.create_task(triggers.scheduled_retraining()) if config.RETRAIN_INTERVAL_HOURS > 0 else None
    yield
    if scheduler:
        scheduler.cancel()


def create_app() -> FastAPI:
    app = FastAPI(title="Smart Project Gatekeeper & Loss Prevention System", version="2.0.0", lifespan=lifespan)
    register_exception_handlers(app)
    app.include_router(api_router)
    if config.FRONTEND_DIR.exists():   # dipasang terakhir agar tidak menimpa /api
        app.mount("/", StaticFiles(directory=config.FRONTEND_DIR, html=True), name="frontend")
    return app


app = create_app()
