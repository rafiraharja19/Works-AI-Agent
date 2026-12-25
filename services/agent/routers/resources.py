"""36.10a: ``GET /api/resources``, angka CPU dan memori untuk panel resource (tampilan "Works" dan "This PC").
36.10b: Stop per baris dan Stop all untuk "Not in use".

Hanya untuk layar di PC ini: tidak ada di daftar izin remote (``remote_access.ALLOWED``) dan bukan tool agen."""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

import process_table
import resource_stop
import resource_usage
from api_errors import api_error

router = APIRouter()

_UNREADABLE = (503, "process_list_unavailable", "Works could not read the process list on this PC.")


class StopBody(BaseModel):
    model_config = ConfigDict(extra="forbid")  # PID dari klien tidak pernah diterima

    id: str = Field(pattern=r"^[0-9a-f]{16}$")
    confirm: bool = False


class StopUnusedBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm: bool = False
    ids: list[Annotated[str, Field(pattern=r"^[0-9a-f]{16}$")]] = Field(max_length=500)  # yang disebut dialog


@router.get("/api/resources")
def read_resources(request: Request, view: Literal["works", "pc"] = "works") -> dict[str, Any]:
    try:
        return resource_usage.snapshot(view, getattr(request.app.state, "whatsapp_service", None))
    except process_table.LayoutError:
        raise api_error(*_UNREADABLE) from None


@router.post("/api/resources/stop")
async def stop_resource(request: Request, body: StopBody) -> dict[str, Any]:
    try:
        await resource_stop.stop(body.id, body.confirm, getattr(request.app.state, "whatsapp_service", None))
    except resource_stop.Refused as exc:
        raise api_error(exc.status, exc.code, exc.message) from None
    except process_table.LayoutError:
        raise api_error(*_UNREADABLE) from None
    return {"stopped": True}


@router.post("/api/resources/stop-unused")
async def stop_unused_resources(request: Request, body: StopUnusedBody) -> dict[str, Any]:
    if not body.confirm:
        raise api_error(409, "confirmation_required", "Confirm to stop everything that is not in use.")
    try:
        return await resource_stop.stop_unused(body.ids, getattr(request.app.state, "whatsapp_service", None))
    except process_table.LayoutError:
        raise api_error(*_UNREADABLE) from None
