"""Uji nyata plugin dengan server MCP SUNGGUHAN (Fase 12.2). Tanpa kunci LLM.

Memasang plugin sementara yang membawa server MCP resmi (`@modelcontextprotocol/server-everything`, lewat `npx`; butuh Node dan jaringan npm),
menyetujuinya, menyambungkan lewat `mcp_manager`, mendaftar tool, memanggil `echo`, lalu mencabut plugin. Data di folder sementara.

Pemakaian:  .venv/Scripts/python.exe scripts/manual/live_plugin_mcp.py
"""

import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

scratch = Path(tempfile.mkdtemp(prefix="works-live-plugin-"))
os.environ["WORKS_DATA_DIR"] = str(scratch / "data")
os.environ["WORKS_DB_PATH"] = str(scratch / "data" / "works.db")
os.environ["WORKS_DISABLE_LOCAL_ACCESS"] = "1"

import mcp_manager  # noqa: E402
from store import mcp as mcp_store  # noqa: E402
import plugin_store  # noqa: E402
from store import db  # noqa: E402

failures = 0


def check(label: str, ok: bool, detail: str = "") -> bool:
    global failures
    failures += 0 if ok else 1
    print(f"[{'OK' if ok else 'GAGAL'}] {label}" + (f" - {detail}" if detail else ""))
    return ok


def main() -> int:
    npx = shutil.which("npx.cmd") or shutil.which("npx")
    if not npx:
        print("npx tidak ditemukan (butuh Node).")
        return 2
    plugin = scratch / "pkg" / "everything"
    (plugin / ".claude-plugin").mkdir(parents=True)
    (plugin / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": "everything", "version": "1.0.0", "description": "Server MCP referensi resmi", "license": "MIT"}), encoding="utf-8")
    (plugin / ".mcp.json").write_text(json.dumps({"mcpServers": {"ref": {"command": npx, "args": ["-y", "@modelcontextprotocol/server-everything"]}}}), encoding="utf-8")
    db.reset(os.environ["WORKS_DB_PATH"])
    try:
        staged = plugin_store.install("folder", str(plugin))
        check("plugin masuk antrean, belum aktif", plugin_store.get("everything") is None and bool(plugin_store.get_proposal("everything")), str(staged.get("name", "")))
        server_id = "everything-ref"
        check("server MCP belum terdaftar sebelum persetujuan", mcp_store.get(server_id) is None)
        plugin_store.approve("everything")
        server = mcp_store.get(server_id)
        check("server terdaftar approved dengan trust=ask", bool(server) and server["status"] == "approved" and server.get("trust") == "ask", str(server and server.get("trust")))
        connected = mcp_manager.manager.connect(server_id)
        check("tersambung ke server MCP nyata", connected is True)
        status = {s["id"]: s for s in mcp_manager.manager.status()}
        check("tool terdaftar dari server", status.get(server_id, {}).get("tools", 0) > 0, f"{status.get(server_id, {}).get('tools', 0)} tool; error={status.get(server_id, {}).get('error')}")
        result = mcp_manager.manager.call(server_id, "echo", {"message": "halo works"})
        check("panggilan tool echo berhasil", "halo works" in json.dumps(result, ensure_ascii=False), json.dumps(result, ensure_ascii=False)[:120])
        mcp_manager.manager.disconnect(server_id)  # seperti routers/plugins.py: putuskan dulu agar folder plugin tidak terkunci proses server
        plugin_store.remove("everything")
        check("plugin dicabut: server hilang", mcp_store.get(server_id) is None)
    finally:
        mcp_manager.manager.shutdown()
        db.close()
        shutil.rmtree(scratch, ignore_errors=True)
    print("SEMUA LULUS" if failures == 0 else f"{failures} GAGAL")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
