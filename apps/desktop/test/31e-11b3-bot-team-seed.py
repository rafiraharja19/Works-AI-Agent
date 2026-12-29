"""Data Bot dan Team SEMENTARA untuk 31e-11b3-bot-team-interaksi.mjs. Wajib WORKS_DATA_DIR ke folder sementara.

Tanpa argumen: isi awal (cetak id). ``change <bot_id>``: Bot mengubah memorinya selagi layar terbuka.
"""
import json
import os
import sys
from pathlib import Path

data_dir = os.environ.get("WORKS_DATA_DIR", "")
if not data_dir or (os.environ.get("APPDATA") and Path(data_dir).resolve().is_relative_to(Path(os.environ["APPDATA"]).resolve() / "Works")):
    raise SystemExit("menolak: WORKS_DATA_DIR harus folder sementara")
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

import agent_memory  # noqa: E402
import bot_lines  # noqa: E402
from store import bot_teams, bots, db  # noqa: E402

db.init() if hasattr(db, "init") else None

if sys.argv[1:2] == ["change"]:
    doc = bots.get_bot_doc(sys.argv[2], "memory")
    bots.set_bot_doc(sys.argv[2], "memory", doc["content"] + "\nThe bot noted this just now.", source="bot_chat", summary="Added 1 memory")
    raise SystemExit

team = bot_teams.create_team("release-lab", "Release Lab")["id"]
bot = bots.create_bot(team, "forge", "Forge", memory="Run the tests before saying a fix is done.", doc_source="owner")["id"]
bots.set_bot_doc(bot, "memory", "Run the tests before saying a fix is done.\nThe staging build uses port 8137.", source="bot_chat", summary="Added 1 memory")
bots.set_bot_doc(bot, "memory", "Run the tests before saying a fix is done.\nThe staging build uses port 8137.\nOld logo files live in assets/legacy.", source="owner", summary="Added a line")
agent_memory.pin("bot", bot, bot_lines.line_key("Run the tests before saying a fix is done."))
bot_teams.set_team_notes(team, "Releases go out on Fridays.\nScreenshots belong in docs/design/screenshots.\nAsk before changing the public API.")
agent_memory.pin("team", team, bot_lines.line_key("Releases go out on Fridays."))
print(json.dumps({"team": team, "bot": bot}))
