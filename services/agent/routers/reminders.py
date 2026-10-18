"""Endpoint pengingat cepat: `POST /api/reminders/quick-create` (Phase 266)."""

from auth import get_current_user
from fastapi import APIRouter
from fastapi import Depends, HTTPException
from schemas import QuickCreateReminderRequest
from tools_reminders import apply_operation

router = APIRouter()


@router.post("/api/reminders/quick-create")
def quick_create_reminder(
    body: QuickCreateReminderRequest,
    current_user: dict = Depends(get_current_user),
):
    """Buat personal_reminder langsung atas inisiatif user (tombol
    'Simpan sebagai tugas' di artifact carousel) -- BUKAN lewat alur
    persetujuan action, karena tidak ada proposal AI yang perlu disetujui di sini."""

    title = body.title.strip()

    if not title:
        raise HTTPException(status_code=400, detail="title wajib diisi.")

    outcome = apply_operation(
        current_user["user_id"],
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
        raise HTTPException(
            status_code=400,
            detail=outcome.get("detail", "Gagal membuat reminder."),
        )

    return outcome
