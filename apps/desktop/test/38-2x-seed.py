"""Seed uji 38.2x (folder data SEMENTARA): model palsu + percakapan untuk tiap kondisi mockup jawaban bubble.

    .venv/Scripts/python.exe -I apps/desktop/test/38-2x-seed.py <data-dir> <base-url> <work-dir>

Mencetak satu baris JSON {nama_kondisi: {id, anchor, sideId}}.
"""
import json
import os
import sys
from pathlib import Path

data_dir, base_url, work_dir = Path(sys.argv[1]).resolve(), sys.argv[2], sys.argv[3]
if "appdata" in str(data_dir).lower() and (data_dir.name.lower() == "works"):
    raise SystemExit("menolak: folder data nyata")
os.environ["WORKS_DATA_DIR"] = str(data_dir)
os.environ.pop("WORKS_DB_PATH", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import conversations  # noqa: E402
import provider_router  # noqa: E402
from store import audit, chat_data, db  # noqa: E402

db.reset()
assert Path(db.db_path()).resolve().parent == data_dir
provider_router.upsert_provider("fake", "openai_compat", "Fake", base_url, None, True, None)
provider_router.upsert_model("fake-1", "fake", capabilities={"tools": True})
for role in ("agent_step", "light", "chat", "default", "fast", "smart"):
    provider_router.set_role_route(role, ["fake-1"])
audit.add_folder(work_dir, "readwrite")

SVG = "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='240'%3E%3Crect width='640' height='240' fill='%23336699'/%3E%3Ctext x='30' y='130' font-size='40' fill='white'%3ERoom map%3C/text%3E%3C/svg%3E"
TABLE = "| Plan | Price | Seats |\n|---|---|---|\n| Starter | 5 | 1 |\n| Team | 20 | 10 |\n| Business | 60 | 50 |"
CODE = "```python\ndef total(prices):\n    return sum(prices)  # simple on purpose\n```"


def md(text: str) -> dict:
    return {"type": "markdown", "text": text}


def chat(title: str, turns: list, bot_id: str | None = None) -> dict:
    """turns: (pertanyaan, jawaban) dengan jawaban = teks, atau (segments tanpa id, artifacts)."""
    conv = chat_data.create_conversation(bot_id=bot_id)
    conversations.set_conversation_title(conv["id"], title)
    parent = None
    anchor = None
    for question, answer in turns:
        extra_user = {}
        if isinstance(question, tuple):
            question, extra_user = question
        user = conversations.insert_message(conv["id"], "user", question, parent_id=parent, **extra_user)
        conversations.advance_active_leaf(conv["id"], parent, user["id"])
        if isinstance(answer, str):
            segments, artifacts = [md(answer)], []
        else:
            segments, artifacts = answer
        segments = [{"id": f"s{i + 1}", "status": "complete", "warnings": [], **seg} for i, seg in enumerate(segments)]
        content = "\n\n".join(s["text"] for s in segments if s["type"] == "markdown")
        bot = conversations.insert_message(conv["id"], "assistant", content, model="fake-1", segments=segments, artifacts=artifacts, response_protocol_version=2, parent_id=user["id"])
        conversations.advance_active_leaf(conv["id"], user["id"], bot["id"])
        parent = anchor = bot["id"]
    return {"id": conv["id"], "anchor": anchor}


MIXED = (
    "## Summary\n\nHere is the **short answer**: the team plan fits, with one note[^1] and a [link](https://example.com).\n\n"
    "- First point with `inline code`\n- Second point\n\n> A quote that stays in the bubble.\n\n" + TABLE + "\n\n"
    "Text between the table and the code.\n\n" + CODE + "\n\n## Steps\n\n1. A list item with a code block:\n\n   " + CODE.replace("\n", "\n   ") + "\n2. A second item.\n\n"
    "> [!NOTE]\n> A callout stands alone.\n\n```mermaid\nflowchart LR\n  A[Ask] --> B[Answer]\n```\n\n---\n\nThe last line.\n\n[^1]: A footnote."
)

out = {
    "short": chat("Short answer", [("What time is tomorrow's meeting?", "10:00, in the Melati room."), ("Remind me 15 minutes before", "Done. I will remind you tomorrow at 09:45.")]),
    "long": chat("Long chat", [(f"Question {i}: how does step {i} work?", "Step %d reads the input and checks it.\n\n### Why\n\nA longer paragraph that wraps over more than one line so the bubble takes the full column width, then goes on for a little while longer to be sure." % i) for i in range(1, 6)]),
    "table": chat("Table", [("Compare the plans", "Here are the three plans.\n\n" + TABLE + "\n\nThe team plan fits best.")]),
    "code": chat("Code", [("Sum a list in Python", "Use the built-in:\n\n" + CODE + "\n\nCall it with `total([1, 2])`.")]),
    "media": chat("Images and files", [("Show the room map and the report", ([md("Here is the map."), {"type": "artifact_ref", "artifact_type": "image", "artifact_index": 0, "title": "Room map"}, md("And the report file."), {"type": "artifact_ref", "artifact_type": "file", "artifact_index": 1, "title": "report.md"}, md("Tell me if you need more.")],
                  [{"type": "image", "title": "Room map", "url": SVG, "alt": "room map"}, {"type": "file", "name": "report.md", "size": 1200, "mime_type": "text/markdown", "storage_path": "ai-generated/x/report.md"}]))]),
    "mixed": chat("Mixed", [("Give me everything", MIXED)]),
    "user": chat("User bubble", [(("Check `npm run build`, https://example.com/docs and @notes please.\n\nSecond line of the message that is long enough to wrap onto another line inside the bubble.", {"attachments": [{"name": "budget-2026.xlsx", "size": 2048, "mime_type": "application/vnd.ms-excel", "storage_path": "uploads/budget-2026.xlsx"}]}), "Done. Both links work.")]),
    "bot": chat("Bot chat", [("Hello bot", "Hello. Here is a table.\n\n" + TABLE + "\n\nAnything else?")], bot_id="works-ui"),
    "perf": chat("Perf 200", [(f"Question {i}", "Answer %d with **bold** and `code`.\n\n- one\n- two\n\n%s" % (i, TABLE if i % 10 == 0 else (CODE if i % 7 == 0 else "A closing paragraph."))) for i in range(1, 101)]),
}
chat_data._write_explain_notes(out["code"]["anchor"], [{"id": "n1", "block_index": 0, "anchor_quote": "Use the built-in", "kind": "reason", "title": "Why sum", "body": "It is the shortest and fastest way."}])
print(json.dumps(out))
