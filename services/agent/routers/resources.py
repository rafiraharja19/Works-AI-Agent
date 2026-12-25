"""36.10a: ``GET /api/resources``, angka CPU dan memori untuk panel resource (tampilan "Works" dan "This PC").

Baca saja, hanya untuk layar di PC ini: tidak ada di daftar izin remote (``remote_access.ALLOWED``) dan bukan tool agen."""

from typing import Any, Literal

from fastapi import APIRouter, Request

import process_table
import resource_usage
from api_errors import api_error

router = APIRouter()


@router.get("/api/resources")
def read_resources(request: Request, view: Literal["works", "pc"] = "works") -> dict[str, Any]:
    try:
        return resource_usage.snapshot(view, getattr(request.app.state, "whatsapp_service", None))
    except process_table.LayoutError:
        raise api_error(503, "process_list_unavailable", "Works could not read the process list on this PC.") from None
