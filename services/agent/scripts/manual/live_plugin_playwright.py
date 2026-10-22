"""Uji nyata plugin Playwright (Fase 12, D10). Tanpa kunci LLM.

Memasang `plugins/playwright` dari repo (sementara, data di folder sementara), menyetujuinya, menyambungkan server MCP Playwright
(`npx @playwright/mcp`, Edge headless), membuka halaman lokal, membaca isinya lewat snapshot, lalu mencabut plugin.
Butuh Node, jaringan npm (unduhan pertama), dan Microsoft Edge.

Pemakaian:  .venv/Scripts/python.exe scripts/manual/live_plugin_playwright.py
"""

import http.server
import json
import os
import shutil
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

scratch = Path(tempfile.mkdtemp(prefix="works-live-playwright-"))
os.environ["WORKS_DATA_DIR"] = str(scratch / "data")
os.environ["WORKS_DB_PATH"] = str(scratch / "data" / "works.db")
os.environ["WORKS_DISABLE_LOCAL_ACCESS"] = "1"

import mcp_manager  # noqa: E402
import plugin_store  # noqa: E402
from store import db  # noqa: E402
from store import mcp as mcp_store  # noqa: E402

PLUGIN = ROOT.parents[1] / "plugins" / "playwright"
MARKER = "Halaman uji Works 4711"
failures = 0


def check(label: str, ok: bool, detail: str = "") -> bool:
    global failures
    failures += 0 if ok else 1
    print(f"[{'OK' if ok else 'GAGAL'}] {label}" + (f" - {detail}" if detail else ""))
    return ok


def serve() -> tuple[http.server.HTTPServer, str]:
    page = scratch / "site"
    page.mkdir()
    (page / "index.html").write_text(f"<html><body><h1>{MARKER}</h1><button>Klik saya</button></body></html>", encoding="utf-8")

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(page), **kwargs)

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}/index.html"


def main() -> int:
    if not shutil.which("npx.cmd") and not shutil.which("npx"):
        print("npx tidak ditemukan (butuh Node).")
        return 2
    if not PLUGIN.exists():
        print(f"folder plugin tidak ada: {PLUGIN}")
        return 2
    db.reset(os.environ["WORKS_DB_PATH"])
    web, url = serve()
    server_id = "playwright-browser"
    try:
        staged = plugin_store.install("folder", str(PLUGIN))
        check("plugin masuk antrean, belum aktif", plugin_store.get("playwright") is None and bool(plugin_store.get_proposal("playwright")), str(staged.get("name", "")))
        plugin_store.approve("playwright")
        server = mcp_store.get(server_id)
        check("server terdaftar approved dengan trust=ask", bool(server) and server["status"] == "approved" and server.get("trust") == "ask")
        check("tersambung ke Playwright MCP", mcp_manager.manager.connect(server_id) is True)
        status = {s["id"]: s for s in mcp_manager.manager.status()}
        names = status.get(server_id, {})
        check("tool browser terdaftar", names.get("tools", 0) > 5, f"{names.get('tools', 0)} tool; error={names.get('error')}")
        nav = mcp_manager.manager.call(server_id, "browser_navigate", {"url": url})
        check("browser_navigate berhasil", isinstance(nav, dict) and nav.get("is_error") is False, json.dumps(nav, ensure_ascii=False)[:100])
        snap = mcp_manager.manager.call(server_id, "browser_snapshot", {})
        check("snapshot memuat isi halaman", MARKER in json.dumps(snap, ensure_ascii=False), json.dumps(snap, ensure_ascii=False)[:140])
        mcp_manager.manager.call(server_id, "browser_close", {})
        mcp_manager.manager.disconnect(server_id)
        plugin_store.remove("playwright")
        check("plugin dicabut: server hilang", mcp_store.get(server_id) is None)
    finally:
        web.shutdown()
        mcp_manager.manager.shutdown()
        db.close()
        shutil.rmtree(scratch, ignore_errors=True)
    print("SEMUA LULUS" if failures == 0 else f"{failures} GAGAL")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
