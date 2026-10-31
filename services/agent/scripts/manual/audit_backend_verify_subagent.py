"""Verifikasi Fase 4 audit (Fase 21): probe hanya-baca, DB di memori, tanpa jaringan. Pakai: .venv/Scripts/python.exe -I <berkas>."""
import os, sys, tempfile
d = tempfile.mkdtemp()
os.environ.update(WORKS_DATA_DIR=d, WORKS_DB_PATH=":memory:", GEMINI_API_KEY="x", PYTHON_DOTENV_DISABLED="1")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
import run_context, approval_policy, tools_local
from store import db
db.reset(":memory:")
ran = []
tools_local._execute_approved = lambda tool, args: ran.append((tool, args)) or {"ok": True}
approval_policy.remember_session("write_file", {}, "conv1")   # pemilik pernah klik "Setujui sesi ini"
def attempt(subagent):
    ctx = run_context.RunContext(channel="desktop", task_id="t", conversation_id="conv1", subagent=subagent)
    tok = run_context.set_current(ctx)
    try:
        r = tools_local.request_approval("write_file", {"path": "C:/x/a.txt", "content": "hi", "overwrite": True}, "tulis", "p")
    finally:
        run_context._current.reset(tok)
    return r
print("induk :", attempt(False), "dieksekusi:", len(ran))
print("subagen:", attempt(True), "dieksekusi:", len(ran))
