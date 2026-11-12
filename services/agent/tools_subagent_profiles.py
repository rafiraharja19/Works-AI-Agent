"""Tool ``propose_subagent_profile`` (20.3 tahap C): model utama MENGUSULKAN profil subagen; pemilik yang membuatnya.

* Hanya model utama di aplikasi desktop: tidak untuk subagen, Telegram, WhatsApp, email, webhook, jadwal, atau incognito/side chat (``capabilities.gather(enabled=False)``).
* Tidak pernah membuat atau menyalakan profil. Usulan masuk antrean (``store/subagent_proposals``) dan tampil di Inbox dan Settings > Subagents; profil yang dibuat pemilik masuk dalam keadaan mati.
* Tool, batas, dan panjang divalidasi dengan aturan profil yang sama; ``model`` dan ``enabled`` tidak bisa diusulkan; maksimum 3 usulan terbuka; id yang pernah ditolak tidak diusulkan ulang.
* Hasil tool dan isi usulan adalah teks buatan model: UI menampilkannya sebagai teks polos dan tidak pernah mengeksekusinya.
"""

from __future__ import annotations

from typing import Any

import channels
import run_context
from providers.tools import FunctionDeclaration, Tool
from store import audit
from store import subagent_proposals as proposals

ALLOWED_ARGS = frozenset({"id", "reason", *proposals.PROPOSABLE_FIELDS})

PROPOSE_SUBAGENT_PROFILE = FunctionDeclaration(
    name="propose_subagent_profile",
    description=(
        "Usulkan profil subagen baru bila ada pola tugas yang berulang dan tidak ada profil yang cocok (lihat daftar profil di tool delegate). "
        "Ini HANYA usulan: pemilik yang memutuskan membuatnya, dan profilnya mulai dalam keadaan mati. Pilih tool seminimal mungkin, "
        "utamakan tool baca, jangan campur baca berkas lokal dengan web, dan tulis instruksi yang menyebut konten luar tidak tepercaya. Maksimal 3 usulan terbuka; "
        "usulan yang pernah ditolak jangan diajukan lagi."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "id": {"type": "STRING", "description": "Id profil: huruf kecil, angka, tanda minus; maksimal 32 karakter."},
            "name": {"type": "STRING", "description": "Nama profil (maks 80 karakter)."},
            "description": {"type": "STRING", "description": "Kapan profil ini dipakai (maks 300 karakter); tampil di tool delegate."},
            "instruction": {"type": "STRING", "description": "Instruksi sistem untuk subagen (maks 4000 karakter)."},
            "tools": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Nama tool yang boleh dipakai subagen (hanya yang dapat dipilih)."},
            "skills": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Nama skill terpasang yang dimuat ke instruksi subagen."},
            "max_seconds": {"type": "INTEGER", "description": "10-900."},
            "max_steps": {"type": "INTEGER", "description": "1-20."},
            "max_result_chars": {"type": "INTEGER", "description": "200-8000."},
            "reason": {"type": "STRING", "description": "Wajib: pola tugas berulang yang dilayani profil ini (10-500 karakter)."},
        },
        "required": ["id", "name", "instruction", "reason"],
    },
)
PROPOSE_SUBAGENT_PROFILE_TOOL = Tool(function_declarations=[PROPOSE_SUBAGENT_PROFILE])
PROPOSE_SUBAGENT_PROFILE_TOOL_NAMES = {"propose_subagent_profile"}


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _audit(decision: str, summary: str, detail: dict[str, Any]) -> None:
    context = run_context.current()
    try:
        audit.record("propose_subagent_profile", "write", decision, summary=summary[:200], detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id, actor="agent")
    except Exception:  # noqa: BLE001 - audit gagal tidak boleh menutupi hasil tool
        pass


def _offered_here() -> bool:
    context = run_context.current()
    return not context.subagent and context.channel == channels.CHANNEL_DESKTOP and context.envelope is None and context.work_mode is None


def available() -> bool:
    """Ditawarkan hanya untuk model utama di desktop, bukan di run jadwal (envelope/mode job), dan bila fitur subagen menyala."""
    if not _offered_here():
        return False
    try:
        from store import subagents as store

        return bool(store.get_settings()["enabled"])
    except Exception:  # noqa: BLE001 - DB tidak boleh menjatuhkan chat
        return False


def dispatch_propose_subagent_profile_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    if name != "propose_subagent_profile":
        return _error("unknown_tool", f"Unknown tool: {name}"), None
    context = run_context.current()
    if context.subagent:
        return _error("not_available", "Subagents cannot propose profiles."), None
    if not _offered_here():
        return _error("not_available", "Profile suggestions can only be made by the main assistant in the desktop app."), None
    args = args if isinstance(args, dict) else {}
    unknown = set(args) - ALLOWED_ARGS
    if unknown:
        return _error("invalid_arguments", f"Unknown arguments: {', '.join(sorted(str(item) for item in unknown)[:5])}. A profile's model and on/off switch are the owner's choice."), None
    import subagents
    from store import subagents as store

    fields = {key: value for key, value in args.items() if key in proposals.PROPOSABLE_FIELDS}
    try:
        store.ensure_defaults()
        row = proposals.propose(str(args.get("id") or ""), fields, str(args.get("reason") or ""), subagents.selectable_tool_names(), context.conversation_id)
    except proposals.ProposalError as exc:
        _audit("blocked", f"{args.get('id')}: {exc.code}", {"code": exc.code})
        return _error(exc.code, exc.message), None
    _audit("asked", f"proposed profile {row['profile_id']}", {"proposal": row["id"], "tools": row["fields"].get("tools", [])})
    return {
        "status": "pending_owner_decision",
        "proposal_id": row["id"],
        "profile_id": row["profile_id"],
        "similar_to": row["similar_to"],
        "note": "Suggestion saved. Nothing was created: the owner decides in Inbox or Settings > Subagents, and the profile starts turned off. Do not ask again or call this tool again for the same profile.",
    }, None
