"""Server MCP palsu (stdio, JSON-RPC per baris) dengan 100 tool untuk sapuan UI (14b.T). Tidak melakukan apa pun, tanpa jaringan.

Satu tool bernama 120 karakter (uji pemotongan K7); tool berawalan get/list/search ditandai ``readOnlyHint``.
"""
import json
import sys

PREFIX = sys.argv[1] if len(sys.argv) > 1 else "google_workspace"
VERBS = ["get", "list", "search", "create", "update", "delete", "share", "export", "download", "upload"]
NOUNS = ["drive_file_download_url", "drive_shareable_link", "calendar_event_attendees", "gmail_thread_labels", "docs_document_comments",
         "sheets_range_values", "slides_presentation_pages", "contacts_directory_entries", "tasks_list_items", "meet_recording_transcripts"]

TOOLS = []
for i, v in enumerate(VERBS):
    for j, n in enumerate(NOUNS):
        TOOLS.append({
            "name": f"{v}_{n}",
            "description": f"{v.capitalize()} {n.replace('_', ' ')} (fake tool {i * 10 + j}). " + "Deskripsi tool yang cukup panjang untuk menguji pembungkusan baris. " * (1 + (i + j) % 3),
            "inputSchema": {"type": "object", "properties": {"id": {"type": "string"}}},
            "annotations": {"readOnlyHint": v in ("get", "list", "search")},
        })

TOOLS[-1]["name"] = ("delete_" + "meet_recording_transcripts_with_an_extremely_long_name_" * 3)[:120]


def send(msg):
    sys.stdout.write(json.dumps(msg) + "\n")
    sys.stdout.flush()


for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        req = json.loads(line)
    except ValueError:
        continue
    method, rid = req.get("method"), req.get("id")
    if method == "initialize":
        send({"jsonrpc": "2.0", "id": rid, "result": {"protocolVersion": req["params"].get("protocolVersion", "2024-11-05"),
              "capabilities": {"tools": {}}, "serverInfo": {"name": "fake", "version": "0.0.1"}}})
    elif method == "tools/list":
        send({"jsonrpc": "2.0", "id": rid, "result": {"tools": TOOLS}})
    elif method == "tools/call":
        send({"jsonrpc": "2.0", "id": rid, "result": {"content": [{"type": "text", "text": "ok"}]}})
    elif rid is not None:
        send({"jsonrpc": "2.0", "id": rid, "result": {}})
