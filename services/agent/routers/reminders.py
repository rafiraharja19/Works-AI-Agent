"""Endpoint pengingat cepat: `POST /api/reminders/quick-create` (Phase 266)."""

from fastapi import APIRouter
from api_errors import api_error
from fastapi import HTTPException
from schemas import QuickCreateReminderRequest
from tools_reminders import apply_operation

router = APIRouter()


@router.post("/api/reminders/quick-create")
def quick_create_reminder(
    body: QuickCreateReminderRequest,
):
    """Buat personal_reminder langsung atas inisiatif user (tombol
    'Simpan sebagai tugas' di artifact carousel) -- BUKAN lewat alur
    persetujuan action, karena tidak ada proposal AI yang perlu disetujui di sini."""

    title = body.title.strip()

    if not title:
        raise api_error(400, "title_required", "A title is required.")

    outcome = apply_operation(
        {
            "kind": "create",
            "resource": "personal_reminder",
            "payload": {
                "title": title,
                "detail": body.detail,
                "category": body.category,
                "due_at": body.due_at,
            },
        },
    )

    if outcome["status"] != "applied":
        raise api_error(400, "reminder_failed", str(outcome.get("detail") or "The reminder could not be created."))

    return outcome


# --- CRUD pengingat pribadi untuk UI (Fase 8-API-1) ---------------------------------------------------------------

import asyncio  # noqa: E402
from typing import Literal, Optional  # noqa: E402

from fastapi import Body, Query  # noqa: E402
from pydantic import BaseModel, ConfigDict, Field  # noqa: E402

from store import personal_reminders  # noqa: E402

_NOT_FOUND = {"code": "reminder_not_found", "message": "Reminder not found."}


class ReminderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=300)
    detail: Optional[str] = Field(default=None, max_length=5000)
    category: Optional[str] = Field(default=None, max_length=100)
    due_at: Optional[str] = Field(default=None, max_length=64)
    priority: Literal["low", "medium", "high"] = "medium"
    recurrence: Literal["none", "daily", "weekly", "monthly"] = "none"
    tags: list[str] = Field(default_factory=list, max_length=20)


class ReminderPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    detail: Optional[str] = Field(default=None, max_length=5000)
    category: Optional[str] = Field(default=None, max_length=100)
    due_at: Optional[str] = Field(default=None, max_length=64)
    priority: Optional[Literal["low", "medium", "high"]] = None
    recurrence: Optional[Literal["none", "daily", "weekly", "monthly"]] = None
    tags: Optional[list[str]] = Field(default=None, max_length=20)


class ReminderComplete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_completed: bool = True


def _bad_due(exc: ValueError) -> HTTPException:
    return api_error(422, "invalid_due_at", "due_at must be a valid ISO 8601 date-time.")


@router.get("/api/reminders")
async def list_reminders(
    status: Literal["all", "pending", "completed"] = "all",
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return await asyncio.to_thread(personal_reminders.list_reminders, status, limit, offset)


@router.post("/api/reminders", status_code=201)
async def create_reminder(body: ReminderCreate) -> dict:
    try:
        return {"reminder": await asyncio.to_thread(personal_reminders.create, body.model_dump())}
    except ValueError as exc:
        raise _bad_due(exc) from None


@router.get("/api/reminders/{reminder_id}")
async def read_reminder(reminder_id: str) -> dict:
    row = await asyncio.to_thread(personal_reminders.get, reminder_id)
    if row is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return {"reminder": row}


@router.patch("/api/reminders/{reminder_id}")
async def patch_reminder(reminder_id: str, body: ReminderPatch) -> dict:
    try:
        row = await asyncio.to_thread(personal_reminders.update, reminder_id, body.model_dump(exclude_unset=True))
    except ValueError as exc:
        raise _bad_due(exc) from None
    if row is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return {"reminder": row}


@router.post("/api/reminders/{reminder_id}/complete")
async def complete_reminder(reminder_id: str, body: ReminderComplete = Body(default_factory=ReminderComplete)) -> dict:
    row = await asyncio.to_thread(personal_reminders.set_completed, reminder_id, body.is_completed)
    if row is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return {"reminder": row}


@router.delete("/api/reminders/{reminder_id}")
async def delete_reminder(reminder_id: str) -> dict:
    if not await asyncio.to_thread(personal_reminders.delete, reminder_id):
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return {"deleted": True}
