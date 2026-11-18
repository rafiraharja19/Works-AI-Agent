"""Sidecar WhatsApp (19.9, ADR-19.6b): satu-satunya tempat pustaka ``neonize`` (whatsmeow) dimuat. Dijalankan agent sebagai PROSES ANAK, tidak pernah diimpor.

Protokol JSON-lines (satu objek JSON per baris):

* stdout (sidecar -> agent): ``{"type": "ready"}``, ``{"type": "qr", "data": "<teks QR>"}``, ``{"type": "connected", "jid": "..."}``, ``{"type": "disconnected"}``,
  ``{"type": "logged_out"}``, ``{"type": "message", "id", "chat", "sender", "sender_alt", "is_group", "from_me", "text", "ts"}``, ``{"type": "error", "code"}``.
* stdin (agent -> sidecar): ``{"cmd": "send", "to": "<jid>", "text": "...", "req": "<opsional>"}`` (bila ada ``req``, dibalas ``{"type": "sent", "req", "id"}``), ``{"cmd": "edit", "to", "id", "text"}``, ``{"cmd": "revoke", "to", "id"}`` (hapus untuk semua; 14c-7b),
  ``{"cmd": "presence", "to", "state": "composing"|"paused"}``, ``{"cmd": "logout"}``, ``{"cmd": "stop"}``.

stdout dipakai HANYA untuk protokol (``print`` milik pustaka dialihkan ke stderr). Sidecar tidak membaca berkas apa pun selain folder sesinya, tidak membuka port,
dan hanya mengirim pesan teks ke JID yang diminta agent. Media diabaikan (hanya teks yang diteruskan).

Argumen: ``--session-dir <folder>`` (folder kerja; berkas sesi SQLite dibuat di sini) dan ``--packages <folder>`` (folder paket pustaka yang dipasang ``whatsapp_install``).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import threading
from typing import Any

PROTOCOL = sys.stdout
sys.stdout = sys.stderr  # print milik pustaka tidak boleh merusak protokol
_lock = threading.Lock()
SESSION_FILE = "session.sqlite3"


def emit(payload: dict[str, Any]) -> None:
    with _lock:
        PROTOCOL.write(json.dumps(payload, ensure_ascii=False) + "\n")
        PROTOCOL.flush()


def jid_text(jid: Any) -> str:
    try:
        user, server = str(jid.User or ""), str(jid.Server or "")
    except AttributeError:
        return ""
    return f"{user}@{server}" if user and server else ""


def message_text(event: Any) -> str:
    content = event.Message
    text = str(getattr(content, "conversation", "") or "")
    if not text:
        extended = getattr(content, "extendedTextMessage", None)
        text = str(getattr(extended, "text", "") or "")
    return text


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--session-dir", required=True)
    parser.add_argument("--packages", required=True)
    args = parser.parse_args()
    sys.path.insert(0, args.packages)
    os.makedirs(args.session_dir, exist_ok=True)
    os.chdir(args.session_dir)
    try:
        from neonize.client import NewClient
        from neonize.events import ConnectedEv, DisconnectedEv, LoggedOutEv, MessageEv
        from neonize.proto.waE2E.WAWebProtobufsE2E_pb2 import Message as WaMessage
        from neonize.utils import build_jid
        from neonize.utils.enum import ChatPresence, ChatPresenceMedia
    except Exception as exc:  # noqa: BLE001
        emit({"type": "error", "code": f"import_failed:{type(exc).__name__}"})
        return 2

    client = NewClient(SESSION_FILE)

    @client.event.qr
    def on_qr(_: Any, data: bytes) -> None:
        emit({"type": "qr", "data": data.decode("utf-8", errors="replace")})

    @client.event(ConnectedEv)
    def on_connected(c: Any, _: Any) -> None:
        try:
            me = jid_text(c.get_me().JID)
        except Exception:  # noqa: BLE001
            me = ""
        emit({"type": "connected", "jid": me})

    @client.event(DisconnectedEv)
    def on_disconnected(_: Any, __: Any) -> None:
        emit({"type": "disconnected"})

    @client.event(LoggedOutEv)
    def on_logged_out(_: Any, __: Any) -> None:
        emit({"type": "logged_out"})

    @client.event(MessageEv)
    def on_message(_: Any, event: Any) -> None:
        source = event.Info.MessageSource
        text = message_text(event)
        if not text:
            return  # media dan jenis lain diabaikan
        emit(
            {
                "type": "message",
                "id": str(event.Info.ID),
                "chat": jid_text(source.Chat),
                "sender": jid_text(source.Sender),
                "sender_alt": jid_text(getattr(source, "SenderAlt", None)),
                "is_group": bool(source.IsGroup),
                "from_me": bool(source.IsFromMe),
                "text": text[:8000],
                "ts": int(event.Info.Timestamp // 1000 if event.Info.Timestamp > 10**11 else event.Info.Timestamp),
            }
        )

    def read_commands() -> None:
        for line in sys.stdin:
            try:
                command = json.loads(line)
            except ValueError:
                continue
            kind = command.get("cmd")
            try:
                if kind == "send" and isinstance(command.get("to"), str) and isinstance(command.get("text"), str):
                    user, _, server = command["to"].partition("@")
                    if user and server:
                        response = client.send_message(build_jid(user, server), command["text"])
                        if isinstance(command.get("req"), str):
                            emit({"type": "sent", "req": command["req"], "id": str(getattr(response, "ID", "") or "")})
                elif kind in ("edit", "revoke", "presence") and isinstance(command.get("to"), str):
                    user, _, server = command["to"].partition("@")
                    if user and server:
                        chat = build_jid(user, server)
                        if kind == "edit" and isinstance(command.get("id"), str) and isinstance(command.get("text"), str):
                            client.edit_message(chat, command["id"], WaMessage(conversation=command["text"]))
                        elif kind == "revoke" and isinstance(command.get("id"), str):
                            client.revoke_message(chat, client.get_me().JID, command["id"])
                        elif kind == "presence":
                            state = ChatPresence.CHAT_PRESENCE_COMPOSING if command.get("state") == "composing" else ChatPresence.CHAT_PRESENCE_PAUSED
                            client.send_chat_presence(chat, state, ChatPresenceMedia.CHAT_PRESENCE_MEDIA_TEXT)
                elif kind == "logout":
                    client.logout()
                elif kind == "stop":
                    break
            except Exception as exc:  # noqa: BLE001
                emit({"type": "error", "code": f"{kind}_failed:{type(exc).__name__}"})
        try:
            client.disconnect()
        finally:
            os._exit(0)

    threading.Thread(target=read_commands, name="whatsapp-commands", daemon=True).start()
    emit({"type": "ready"})
    client.connect()  # memblokir sampai dihentikan
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
