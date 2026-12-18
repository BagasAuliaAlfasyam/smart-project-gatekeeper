"""Endpoint data: unggah batch berlabel baru dan unduh contoh batch."""
from fastapi import APIRouter, Query, Response, UploadFile

from app.services import mlops_service

router = APIRouter(prefix="/data", tags=["data"])


@router.post("/upload")
def upload(file: UploadFile):
    return mlops_service.upload_batch(file.file.read(), file.filename or "")


@router.get("/sample-batch")
def sample_batch(n: int = Query(80, ge=10, le=500)):
    return Response(
        content=mlops_service.sample_batch_csv(n),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="sample_batch.csv"'},
    )
