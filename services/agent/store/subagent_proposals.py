"""Usulan profil subagen dari model utama (20.3 tahap C). Usulan hanya antrean: pemilik yang membuat profil (selalu dalam keadaan mati) atau menolaknya.

Invarian: tidak ada jalur dari agent ke ``create_profile``; ``create`` hanya dipanggil dari rute yang dipicu pemilik. Usulan divalidasi dengan aturan profil yang sama
(``store.subagents._validated``), tool harus dapat dipilih subagen, ``model`` dan ``enabled`` tidak boleh diusulkan, dan id yang sudah dipakai profil atau pernah ditolak ditolak.
"""

from __future__ import annotations

import json
import re
import uuid
from typing import Any, Optional

from store import db
from store import subagents as profiles

MAX_OPEN = 3
MIN_REASON, MAX_REASON = 10, 500
PROPOSABLE_FIELDS = ("name", "description", "instruction", "tools", "skills", "max_seconds", "max_steps", "max_result_chars")
SIMILARITY = 0.5
_STOP = frozenset("a an the and or of to for in on with is are be use when user this that your you from into".split())


class ProposalError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code, self.message = code, message


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{3,}", text.lower()) if w not in _STOP}


def similar_profile(fields: dict[str, Any]) -> Optional[str]:
    """Id profil yang sudah ada dengan deskripsi paling mirip (Jaccard >= 0.5), supaya pemilik melihat tumpang tindih sebelum membuat."""
    target = _words(f"{fields.get('name', '')} {fields.get('description', '')}")
    best, best_score = None, 0.0
    for profile in profiles.list_profiles():
        other = _words(f"{profile['name']} {profile['description']}")
        score = len(target & other) / len(target | other) if target and other else 0.0
        if score >= SIMILARITY and score > best_score:
            best, best_score = profile["id"], score
    return best


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    row["fields"] = json.loads(row["fields"]) if isinstance(row["fields"], str) else row["fields"]
    return row


def get(proposal_id: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM subagent_profile_proposals WHERE id = ?", (proposal_id,)))


def list_proposals(status: Optional[str] = "pending") -> list[dict[str, Any]]:
    if status:
        rows = db.rows("SELECT * FROM subagent_profile_proposals WHERE status = ? ORDER BY created_at DESC", (status,))
    else:
        rows = db.rows("SELECT * FROM subagent_profile_proposals ORDER BY created_at DESC")
    return [_decode(row) for row in rows]  # type: ignore[misc]


def count_open() -> int:
    return int(db.scalar("SELECT count(*) FROM subagent_profile_proposals WHERE status = 'pending'") or 0)


def propose(profile_id: str, fields: dict[str, Any], reason: str, valid_tools: set[str], conversation_id: Optional[str] = None) -> dict[str, Any]:
    if not profiles._ID.match(profile_id or ""):
        raise ProposalError("invalid_id", "The profile id must use lowercase letters, digits, or hyphens, at most 32 characters.")
    reason = str(reason or "").strip()
    if not MIN_REASON <= len(reason) <= MAX_REASON:
        raise ProposalError("invalid_reason", f"'reason' is required ({MIN_REASON}-{MAX_REASON} characters): say what repeated task this profile would serve.")
    unknown = set(fields) - set(PROPOSABLE_FIELDS)
    if unknown:
        raise ProposalError("invalid_arguments", f"These fields cannot be proposed: {', '.join(sorted(unknown))}.")
    for required in ("name", "instruction"):
        if required not in fields:
            raise ProposalError("invalid_arguments", f"'{required}' is required.")
    if profiles.get_profile(profile_id) is not None:
        raise ProposalError("profile_exists", "A profile with that id already exists. Propose a different id.")
    existing = db.row("SELECT status FROM subagent_profile_proposals WHERE profile_id = ? ORDER BY created_at DESC LIMIT 1", (profile_id,))
    if existing and existing["status"] == "pending":
        raise ProposalError("already_pending", "That profile is already waiting for the owner's decision.")
    if existing and existing["status"] == "dismissed":
        raise ProposalError("previously_dismissed", "The owner dismissed this profile before. Do not propose it again.")
    if count_open() >= MAX_OPEN:
        raise ProposalError("too_many_open", f"There are already {MAX_OPEN} suggestions waiting for the owner. Wait for a decision before proposing another.")
    try:
        clean = profiles._validated(fields, valid_tools)
    except profiles.SubagentConfigError as exc:
        raise ProposalError("invalid_arguments", str(exc)) from None
    row = {
        "id": uuid.uuid4().hex,
        "profile_id": profile_id,
        "fields": json.dumps(clean),
        "reason": reason,
        "similar_to": similar_profile(clean),
        "status": "pending",
        "conversation_id": conversation_id,
        "created_at": db.now_iso(),
    }
    db.insert("subagent_profile_proposals", row)
    return get(row["id"])  # type: ignore[return-value]


def dismiss(proposal_id: str) -> Optional[dict[str, Any]]:
    proposal = get(proposal_id)
    if proposal is None:
        return None
    if proposal["status"] != "pending":
        raise ProposalError("already_decided", "This suggestion was already decided.")
    db.execute("UPDATE subagent_profile_proposals SET status = 'dismissed', decided_at = ? WHERE id = ?", (db.now_iso(), proposal_id))
    return get(proposal_id)


def create(proposal_id: str, valid_tools: set[str], overrides: Optional[dict[str, Any]] = None, new_id: Optional[str] = None) -> dict[str, Any]:
    """Dipicu pemilik: buat profilnya (SELALU mati) dari usulan, dengan perubahan pemilik (``overrides``) bila ada ("Edit then create")."""
    proposal = get(proposal_id)
    if proposal is None:
        raise ProposalError("not_found", "Suggestion not found.")
    if proposal["status"] != "pending":
        raise ProposalError("already_decided", "This suggestion was already decided.")
    overrides = overrides or {}
    unknown = set(overrides) - set(profiles.PROFILE_FIELDS)
    if unknown:
        raise ProposalError("invalid_arguments", f"Unknown fields: {', '.join(sorted(unknown))}.")
    fields = {**proposal["fields"], **overrides, "enabled": False}
    target = new_id or proposal["profile_id"]
    try:
        with db.transaction():
            profile = profiles.create_profile(target, fields, valid_tools)
            db.execute("UPDATE subagent_profile_proposals SET status = 'created', decided_at = ? WHERE id = ?", (db.now_iso(), proposal_id))
    except profiles.SubagentConfigError as exc:
        raise ProposalError("invalid_arguments", str(exc)) from None
    return profile


def reset_dismissed() -> int:
    """Hapus ingatan penolakan supaya id yang pernah ditolak boleh diusulkan lagi. Mengembalikan jumlah yang dihapus."""
    return db.execute("DELETE FROM subagent_profile_proposals WHERE status = 'dismissed'").rowcount
