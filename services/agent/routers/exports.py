"""Endpoint ekspor dokumen/tabel: `POST /api/export/document|table` (Phase 266)."""

import logging
import os
import re
import unicodedata
from auth import get_current_user
from document_export import DocumentExportError, markdown_to_docx_bytes
from fastapi import APIRouter
from fastapi import Depends, HTTPException
from fastapi.responses import Response
from pdf_isolation import PdfContentTooLarge, PdfRenderBusy, PdfRenderTimeout, render_pdf_isolated
from schemas import DocumentExportRequest, TableExportRequest
from table_export import table_to_xlsx_bytes
from urllib.parse import quote

logger = logging.getLogger(__name__)

router = APIRouter()


_EXPORT_MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def _safe_export_filename(title: str, extension: str) -> str:
    cleaned = re.sub(r'[\\\\/:*?"<>|]+', "_", title).strip()
    return f"{cleaned or 'dokumen'}.{extension}"


def _content_disposition(filename: str) -> str:
    """Header unduhan dengan nama Unicode dan fallback ASCII tanpa kontrol."""
    normalized = unicodedata.normalize("NFKD", filename)
    fallback = re.sub(r'["\x00-\x1f\x7f]', "", normalized.encode("ascii", "ignore").decode("ascii"))
    extension = os.path.splitext(filename)[1]
    if not fallback or fallback == extension:
        fallback = f"dokumen{extension}"
    return f'attachment; filename="{fallback}"; filename*=UTF-8\'\'{quote(filename, safe="")}'


@router.post("/api/export/document")
def export_document(
    body: DocumentExportRequest,
    current_user: dict = Depends(get_current_user),
) -> Response:
    """Konversi artifact document (markdown) ke PDF/Word. Ephemeral --
    hasil TIDAK disimpan ke Storage/DB, langsung dikembalikan di response."""

    try:
        if body.format == "pdf":
            file_bytes = render_pdf_isolated(body.title, body.content)
        else:
            file_bytes = markdown_to_docx_bytes(body.title, body.content)
    except PdfContentTooLarge as exc:
        raise HTTPException(status_code=413, detail=str(exc))
    except PdfRenderTimeout as exc:
        raise HTTPException(status_code=504, detail=str(exc))
    except PdfRenderBusy as exc:
        raise HTTPException(status_code=503, detail=str(exc), headers={"Retry-After": "5"})
    except DocumentExportError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except Exception as exc:
        logger.error(f"DOCUMENT EXPORT ERROR: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail="Gagal mengekspor dokumen.")

    filename = _safe_export_filename(body.title, body.format)
    return Response(
        content=file_bytes,
        media_type=_EXPORT_MEDIA_TYPES[body.format],
        headers={"Content-Disposition": _content_disposition(filename)},
    )


@router.post("/api/export/table")
def export_table(
    body: TableExportRequest,
    current_user: dict = Depends(get_current_user),
) -> Response:
    """Konversi artifact table ke Excel (.xlsx). Ephemeral -- hasil TIDAK
    disimpan ke Storage/DB, langsung dikembalikan di response."""

    try:
        file_bytes = table_to_xlsx_bytes(body.title, body.columns, body.rows)
    except Exception as exc:
        logger.error(f"TABLE EXPORT ERROR: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail="Gagal mengekspor tabel.")

    filename = _safe_export_filename(body.title, "xlsx")
    return Response(
        content=file_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": _content_disposition(filename)},
    )
