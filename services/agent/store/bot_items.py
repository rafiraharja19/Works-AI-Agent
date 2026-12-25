"""Item papan Bot (Needs you / Working / Stale / Done) dan antrean tindak lanjut (Fase 35.5b).

Item dibuat/diubah oleh tool ``bot_item`` (``tools_bot_items``); pemilik menjawab, Resume, dan Mark done lewat API.
Status ``stale`` tidak disimpan sebagai transisi: dihitung saat baca dari ``bots.stale_after_hours``.
Antrean: ``queued`` -> ``sending`` (diklaim satu klien) -> dihapus; gagal/Stop/restart -> ``held``.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Any, Optional
from urllib.parse import urlsplit

from store import db

QUEUE_LIMIT = 10
CONTENT_LIMIT = 8000
TITLE_LIMIT = 120
QUESTION_LIMIT = 500
OPTION_LIMIT = 80
MAX_OPTIONS = 4
LINK_LIMIT = 500
MAX_LINKS = 5
MAX_OPEN_ITEMS = 20
DONE_SHOWN = 20


class ItemError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


# --- validasi ------------------------------------------------------------------------------------------------------


def _text(value: Any, field: str, limit: int) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text or len(text) > limit:
        raise ItemError(422, "invalid_field", f"{field} must be 1 to {limit} characters.")
    return text


def _links(value: Any) -> list[str]:
    if not isinstance(value, list) or len(value) > MAX_LINKS:
        raise ItemError(422, "invalid_field", f"links must be a list of at most {MAX_LINKS}.")
    links = []
    for entry in value:
        link = _text(entry, "link", LINK_LIMIT)
        try:
            parts = urlsplit(link)
        except ValueError:
            parts = None
        if parts is None or parts.scheme != "https" or not parts.hostname or parts.username is not None or any(c.isspace() for c in link):
            raise ItemError(422, "invalid_link", "Only https links are allowed.")
        links.append(link)
    return links


def _bot_of_conversation(conversation_id: str) -> dict[str, Any]:
    """Bot + Team pemilik percakapan; 404 untuk percakapan yang bukan milik Bot."""
    found = db.row(
        "SELECT b.id AS bot_id, b.team_id FROM conversations c JOIN bots b ON b.id = c.bot_id AND b.team_id = c.team_id WHERE c.id = ?",
        (conversation_id,),
    )
    if found is None:
        raise ItemError(404, "bot_conversation_not_found", "Bot conversation not found.")
    return found


# --- item ----------------------------------------------------------------------------------------------------------


def _own_item(item_id: Any, bot_id: str) -> dict[str, Any]:
    item = db.row("SELECT * FROM bot_items WHERE id = ? AND bot_id = ?", (str(item_id), bot_id))
    if item is None:
        raise ItemError(404, "item_not_found", "Item not found.")
    if item["status"] == "done":
        raise ItemError(409, "item_closed", "This item is already done.")
    return item


def _team_item(team_id: str, item_id: str) -> dict[str, Any]:
    item = db.row("SELECT * FROM bot_items WHERE id = ? AND team_id = ?", (item_id, team_id))
    if item is None:
        raise ItemError(404, "item_not_found", "Item not found.")
    return item


def _stale_at(bot_id: str, since: str) -> str:
    hours = db.scalar("SELECT stale_after_hours FROM bots WHERE id = ?", (bot_id,)) or 72
    return (datetime.fromisoformat(since) + timedelta(hours=hours)).isoformat(timespec="microseconds")


def _open_item(bot_id: str, conversation_id: str, title: str, links: list[str]) -> str:
    owner = _bot_of_conversation(conversation_id)
    if owner["bot_id"] != bot_id:
        raise ItemError(404, "bot_conversation_not_found", "Bot conversation not found.")
    if db.scalar("SELECT count(*) FROM bot_items WHERE bot_id = ? AND status != 'done'", (bot_id,)) >= MAX_OPEN_ITEMS:
        raise ItemError(409, "too_many_items", f"This bot already has {MAX_OPEN_ITEMS} open items. Mark some done first.")
    item_id, now = db.new_id(), db.now_iso()
    db.execute(
        "INSERT INTO bot_items (id, team_id, bot_id, conversation_id, title, status, links_json, stale_at, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, 'working', ?, ?, ?, ?)",
        (item_id, owner["team_id"], bot_id, conversation_id, title, json.dumps(links), _stale_at(bot_id, now), now, now),
    )
    return item_id


def _touch(item: dict[str, Any], status: str, question: Optional[dict[str, Any]], links: Optional[list[str]] = None) -> None:
    now = db.now_iso()
    db.execute(
        "UPDATE bot_items SET status = ?, question_json = ?, links_json = coalesce(?, links_json), stale_at = ?, updated_at = ? WHERE id = ?",
        (status, json.dumps(question) if question else None, None if links is None else json.dumps(links), _stale_at(item["bot_id"], now), now, item["id"]),
    )


def bot_create(bot_id: str, conversation_id: str, title: Any, links: Any = None) -> str:
    title, links = _text(title, "title", TITLE_LIMIT), _links(links or [])
    with db.transaction():
        return _open_item(bot_id, conversation_id, title, links)


def bot_ask(bot_id: str, conversation_id: str, question: Any, options: Any, item_id: Any = None, title: Any = None, links: Any = None) -> str:
    question = _text(question, "question", QUESTION_LIMIT)
    if options is None:
        options = []
    if not isinstance(options, list) or len(options) > MAX_OPTIONS:
        raise ItemError(422, "invalid_field", f"options must be a list of at most {MAX_OPTIONS}.")
    options = [_text(option, "option", OPTION_LIMIT) for option in options]
    links = None if links is None else _links(links)
    with db.transaction():
        if item_id is None:
            item_id = _open_item(bot_id, conversation_id, _text(title, "title", TITLE_LIMIT), links or [])
        item = _own_item(item_id, bot_id)
        # id pertanyaan: klik dari jendela yang masih memegang pertanyaan lama tidak boleh menjawab yang baru.
        _touch(item, "needs_you", {"id": db.new_id(), "text": question, "options": options, "asked_at": db.now_iso()}, links)
    return item["id"]


def bot_done(bot_id: str, item_id: Any, links: Any = None) -> str:
    links = None if links is None else _links(links)
    with db.transaction():
        item = _own_item(item_id, bot_id)
        if item["status"] == "needs_you":
            raise ItemError(409, "waiting_for_owner", "The owner has not answered this question yet.")
        _touch(item, "done", None, links)
    return item["id"]


def answer(team_id: str, item_id: str, question_id: str, option: Optional[int], text: Optional[str]) -> None:
    """Sekali per pertanyaan: transaksi + cek status/id; jawaban masuk antrean percakapan asal."""
    with db.transaction():
        item = _team_item(team_id, item_id)
        question = json.loads(item["question_json"]) if item.get("question_json") else None
        if item["status"] != "needs_you" or not question or question["id"] != question_id:
            raise ItemError(409, "already_answered", "This question was already answered.")
        if (option is None) == (text is None):
            raise ItemError(422, "invalid_field", "Send either an option or your own answer.")
        if option is not None:
            if not 0 <= option < len(question["options"]):
                raise ItemError(422, "invalid_field", "Unknown option.")
            reply = question["options"][option]
        else:
            reply = _text(text, "answer", CONTENT_LIMIT - 1000)
        enqueue(item["conversation_id"], f'Answer for "{item["title"]}" ({question["text"]}):\n{reply}')
        _touch(item, "working", None)


def resume(team_id: str, item_id: str) -> None:
    with db.transaction():
        item = _team_item(team_id, item_id)
        if _view_status(team_id, item_id) != "stale":
            raise ItemError(409, "not_stale", "This item is not stale.")
        enqueue(item["conversation_id"], f'Please resume the work on "{item["title"]}".')
        _touch(item, "working", None)


def mark_done(team_id: str, item_id: str) -> None:
    with db.transaction():
        item = _team_item(team_id, item_id)
        if item["status"] == "needs_you":
            raise ItemError(409, "waiting_for_owner", "Answer the question first.")
        if item["status"] != "done":
            _touch(item, "done", None)


_ITEMS_SQL = (
    "SELECT i.*, b.name AS bot_name, b.stale_after_hours, max(i.updated_at, coalesce(c.last_message_at, i.updated_at)) AS active_at, "
    "(SELECT count(*) FROM bot_item_queue q WHERE q.conversation_id = i.conversation_id) AS queued "
    "FROM bot_items i JOIN bots b ON b.id = i.bot_id JOIN conversations c ON c.id = i.conversation_id "
    "WHERE i.team_id = ? AND b.team_id = i.team_id"
)


def _effective_status(item: dict[str, Any]) -> str:
    if item["status"] == "working":
        limit = db.now_iso(-3600 * item["stale_after_hours"])
        if item["active_at"] < limit:
            return "stale"
    return item["status"]


def _view_status(team_id: str, item_id: str) -> str:
    return _effective_status(db.row(f"{_ITEMS_SQL} AND i.id = ?", (team_id, item_id)))


def _view(item: dict[str, Any]) -> dict[str, Any]:
    question = json.loads(item["question_json"]) if item.get("question_json") else None
    return {
        "id": item["id"],
        "bot_id": item["bot_id"],
        "bot_name": item["bot_name"],
        "conversation_id": item["conversation_id"],
        "title": item["title"],
        "status": _effective_status(item),
        "question": question,
        "links": json.loads(item["links_json"]),
        "queued": item["queued"],
        "created_at": item["created_at"],
        "active_at": item["active_at"],
        "updated_at": item["updated_at"],
    }


def list_items(team_id: str, bot_id: Optional[str] = None) -> list[dict[str, Any]]:
    sql, params = _ITEMS_SQL, [team_id]
    if bot_id:
        sql, params = f"{sql} AND i.bot_id = ?", [*params, bot_id]
    open_rows = db.rows(f"{sql} AND i.status != 'done' ORDER BY i.updated_at DESC", params)
    done_rows = db.rows(f"{sql} AND i.status = 'done' ORDER BY i.updated_at DESC LIMIT {DONE_SHOWN}", params)
    return [_view(item) for item in [*open_rows, *done_rows]]


# --- antrean -------------------------------------------------------------------------------------------------------


def list_queue(conversation_id: str) -> list[dict[str, Any]]:
    _bot_of_conversation(conversation_id)
    return db.rows("SELECT id, content, status FROM bot_item_queue WHERE conversation_id = ? ORDER BY position", (conversation_id,))


def pending_conversations() -> list[str]:
    """Percakapan yang kepala antreannya siap dikirim."""
    found = db.rows(
        "SELECT conversation_id FROM bot_item_queue q WHERE status = 'queued' "
        "AND position = (SELECT min(position) FROM bot_item_queue h WHERE h.conversation_id = q.conversation_id)"
    )
    return [item["conversation_id"] for item in found]


def enqueue(conversation_id: str, content: Any) -> str:
    content = _text(content, "content", CONTENT_LIMIT)
    with db.transaction():
        owner = _bot_of_conversation(conversation_id)
        if db.scalar("SELECT count(*) FROM bot_item_queue WHERE conversation_id = ?", (conversation_id,)) >= QUEUE_LIMIT:
            raise ItemError(409, "queue_full", f"The queue is full ({QUEUE_LIMIT} messages).")
        queue_id = db.new_id()
        db.execute(
            "INSERT INTO bot_item_queue (id, bot_id, conversation_id, content, position, created_at) VALUES (?, ?, ?, ?, "
            "(SELECT coalesce(max(position), 0) + 1 FROM bot_item_queue WHERE conversation_id = ?), ?)",
            (queue_id, owner["bot_id"], conversation_id, content, conversation_id, db.now_iso()),
        )
    return queue_id


def _changed(cursor: Any) -> None:
    if cursor.rowcount == 0:
        raise ItemError(409, "queue_entry_gone", "That message was already sent or removed.")


def edit_queued(conversation_id: str, queue_id: str, content: Any) -> None:
    _changed(db.execute(
        "UPDATE bot_item_queue SET content = ? WHERE id = ? AND conversation_id = ? AND status != 'sending'",
        (_text(content, "content", CONTENT_LIMIT), queue_id, conversation_id),
    ))


def remove_queued(conversation_id: str, queue_id: str) -> None:
    _changed(db.execute("DELETE FROM bot_item_queue WHERE id = ? AND conversation_id = ? AND status != 'sending'", (queue_id, conversation_id)))


def claim(conversation_id: str) -> Optional[dict[str, Any]]:
    """Ambil kepala antrean (FIFO). ``None`` bila kosong, ditahan, atau sedang dikirim jendela lain."""
    with db.transaction():
        _bot_of_conversation(conversation_id)
        head = db.row("SELECT id, content, status FROM bot_item_queue WHERE conversation_id = ? ORDER BY position LIMIT 1", (conversation_id,))
        if head is None or head["status"] != "queued":
            return None
        db.execute("UPDATE bot_item_queue SET status = 'sending' WHERE id = ?", (head["id"],))
    return {"id": head["id"], "content": head["content"]}


def sent(conversation_id: str, queue_id: str) -> None:
    db.execute("DELETE FROM bot_item_queue WHERE id = ? AND conversation_id = ?", (queue_id, conversation_id))


def hold(conversation_id: str) -> None:
    db.execute("UPDATE bot_item_queue SET status = 'held' WHERE conversation_id = ?", (conversation_id,))


def release(conversation_id: str) -> None:
    db.execute("UPDATE bot_item_queue SET status = 'queued' WHERE conversation_id = ? AND status = 'held'", (conversation_id,))


def recover_queue() -> None:
    """Saat startup: entri yang pesannya sudah tersimpan dibuang (tidak dikirim ganda); sisanya ditahan."""
    with db.transaction():
        db.execute(
            "DELETE FROM bot_item_queue WHERE status = 'sending' AND EXISTS (SELECT 1 FROM messages m "
            "WHERE m.conversation_id = bot_item_queue.conversation_id AND m.role = 'user' "
            "AND m.content = bot_item_queue.content AND m.created_at >= bot_item_queue.created_at)"
        )
        db.execute("UPDATE bot_item_queue SET status = 'held'")
