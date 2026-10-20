"""Klien uji CLI untuk backend Works (tanpa UI): kirim pesan, ikuti/sambung ulang event tugas, hentikan, daftar.

    WORKS_API_TOKEN=... python scripts/works_cli.py chat "halo" [--conversation ID] [--incognito] [--detach]
    WORKS_API_TOKEN=... python scripts/works_cli.py events TASK_ID [--after N]
    WORKS_API_TOKEN=... python scripts/works_cli.py stop TASK_ID
    WORKS_API_TOKEN=... python scripts/works_cli.py tasks [--conversation ID]

Alamat dari WORKS_URL (default http://127.0.0.1:8000). ``--detach`` memutus koneksi setelah id tugas diterima, lalu
sambung ulang dengan ``events`` untuk membuktikan tugas tetap berjalan tanpa klien.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Iterator

import httpx

BASE_URL = os.getenv("WORKS_URL", "http://127.0.0.1:8000").rstrip("/")


def headers() -> dict[str, str]:
    token = os.getenv("WORKS_API_TOKEN", "")
    if not token:
        sys.exit("WORKS_API_TOKEN belum diset.")
    return {"Authorization": f"Bearer {token}"}


def sse_lines(response: httpx.Response) -> Iterator[tuple[str | None, dict | None]]:
    event_id: str | None = None
    for line in response.iter_lines():
        if line.startswith("id:"):
            event_id = line[3:].strip()
        elif line.startswith("data:"):
            try:
                yield event_id, json.loads(line[5:])
            except ValueError:
                yield event_id, None


def show(event_id: str | None, payload: dict | None) -> None:
    if payload is None:
        return
    kind = payload.get("type", "?")
    if kind in ("token", "chunk", "text") and "text" in payload:
        print(payload["text"], end="", flush=True)
    else:
        print(f"\n[{event_id}] {kind}: {json.dumps(payload, ensure_ascii=False)[:200]}")




def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    chat = sub.add_parser("chat")
    chat.add_argument("message")
    chat.add_argument("--conversation")
    chat.add_argument("--incognito", action="store_true")
    chat.add_argument("--detach", action="store_true", help="putus setelah task_id diterima")
    events = sub.add_parser("events")
    events.add_argument("task_id")
    events.add_argument("--after", type=int, default=0)
    stop = sub.add_parser("stop")
    stop.add_argument("task_id")
    tasks = sub.add_parser("tasks")
    tasks.add_argument("--conversation")
    args = parser.parse_args()

    with httpx.Client(base_url=BASE_URL) as client:
        if args.command == "chat":
            data = {"message": args.message, "incognito": "true" if args.incognito else "false"}
            if args.conversation:
                data["conversation_id"] = args.conversation
            with client.stream("POST", "/api/chat/stream", data=data, headers={**headers(), "X-Response-Protocol": "2"}, timeout=None) as response:
                response.raise_for_status()
                print(f"task_id={response.headers.get('x-task-id')}", file=sys.stderr)
                if args.detach:
                    return 0
                for event_id, payload in sse_lines(response):
                    show(event_id, payload)
            print()
        elif args.command == "events":
            with client.stream("GET", f"/api/tasks/{args.task_id}/events", headers={**headers(), "Last-Event-ID": str(args.after)}, timeout=None) as response:
                response.raise_for_status()
                for event_id, payload in sse_lines(response):
                    show(event_id, payload)
            print()
        elif args.command == "stop":
            response = client.post(f"/api/tasks/{args.task_id}/stop", headers=headers())
            print(response.status_code, response.text)
        elif args.command == "tasks":
            params = {"conversation_id": args.conversation} if args.conversation else {}
            response = client.get("/api/tasks", headers=headers(), params=params)
            for task in response.json().get("tasks", []):
                print(task["id"], task["status"], task["kind"], task["channel"], task["last_seq"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
