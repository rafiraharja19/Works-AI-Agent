"""Uji live 15.7 (browser asli dan brankas): Edge sungguhan + server MCP Playwright sungguhan + halaman login lokal. Tanpa LLM dan tanpa rahasia pengguna.

Berjalan di dalam proses ini dengan folder data sementara dan backend kunci memori (Credential Manager asli tidak disentuh)."""
import json
import os
import re
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(tempfile.mkdtemp(prefix="live-browser-vault-"))
os.environ["WORKS_DATA_DIR"] = str(ROOT / "data")
os.environ["WORKS_SKILLS_DIR"] = str(ROOT / "skills")
os.environ["WORKS_BROWSER_PORT"] = "9411"
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.chdir(str(Path(__file__).resolve().parents[2]))

import browser_control as bc  # noqa: E402
import mcp_manager  # noqa: E402
import plugin_store as ps  # noqa: E402
import secret_store  # noqa: E402
import tools_local  # noqa: E402
import tools_vault  # noqa: E402
import vault  # noqa: E402
from store import db  # noqa: E402

PASSWORD = "Rahasia-Uji-Live-157!"
PORT = 8157
results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" :: {detail}" if detail and not ok else ""), flush=True)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D401
        return

    def _send(self, body: str, code: int = 200):
        data = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        if self.path.startswith("/login"):
            self._send(f'<html><title>Login</title><body><h1>Sign in</h1><form method="post" action="/login"><label>User <input id="u" name="u" value="alice"></label><label>Password <input id="pw" name="pw" type="password"></label><button type="submit">Masuk</button></form><a href="http://localhost:{PORT}/other">Ke situs lain</a></body></html>')
        elif self.path.startswith("/other"):
            self._send("<html><title>Other</title><body><h1>HALAMAN LAIN RAHASIA</h1></body></html>")
        else:
            self._send(f'<html><title>Home</title><body><h1>Beranda lokal</h1><a href="/login">Login</a> <a href="http://localhost:{PORT}/other">Situs lain</a></body></html>')

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode()
        ok = f"pw={PASSWORD}".replace("!", "%21") in body or f"pw={PASSWORD}" in body
        self._send("<html><title>Dashboard</title><body><h1>WELCOME alice</h1></body></html>" if ok else "<html><title>Gagal</title><body><h1>PASSWORD SALAH</h1></body></html>")


def serve():
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()


threading.Thread(target=serve, daemon=True).start()

db.reset(str(ROOT / "works.db"))
secret_store.set_backend(secret_store.MemoryBackend())
BASE = f"http://127.0.0.1:{PORT}"
manager = mcp_manager.manager


def snapshot_text() -> str:
    return str(manager.call(bc.SERVER_ID, "browser_snapshot", {}).get("content", ""))


try:
    staged = ps.install("folder", str(Path(__file__).resolve().parents[4] / "plugins" / "playwright"))
    ps.approve("playwright")
    check("plugin Playwright terpasang", mcp_manager.manager is not None and ps.get("playwright") is not None)

    # --- mati bawaan --------------------------------------------------------------------------------------------
    result, _ = (mcp_manager.dispatch_mcp_tool_call("x", {}), None)
    decision = bc.plan("browser_navigate", {"url": BASE})
    check("browser mati bawaan menolak tool", decision.kind == "deny" and decision.code == "browser_disabled")

    # --- nyalakan --------------------------------------------------------------------------------------------------
    bc.update_settings(enabled=True, sites=["127.0.0.1"])
    started = bc.start()
    ready = started and bc.wait_ready(25)
    check("Edge terpisah berjalan dengan port CDP lokal", ready, f"start={started}")
    if not ready:
        raise SystemExit(1)
    connected = manager.connect(bc.SERVER_ID)
    check("server MCP Playwright tersambung lewat CDP", connected)
    tools = {c["tool"] for c in [manager.classify(n) for n in manager.tool_names()] if c}
    check("tool browser tersedia", "browser_navigate" in tools and "browser_type" in tools, str(sorted(tools))[:200])
    name_of = {manager.classify(n)["tool"]: n for n in manager.tool_names() if manager.classify(n)}

    def dispatch(tool: str, args: dict):
        return mcp_manager.dispatch_mcp_tool_call(name_of[tool], args)[0]

    # --- izin per situs ------------------------------------------------------------------------------------------
    home = dispatch("browser_navigate", {"url": BASE + "/"})
    text = json.dumps(home, ensure_ascii=False)
    check("situs yang diizinkan terbuka tanpa kartu", "__approval__" not in home and bc.current_url() == BASE + "/", text[:300])
    other = dispatch("browser_navigate", {"url": f"http://localhost:{PORT}/other"})
    check("situs lain meminta kartu dan belum dibuka", "__approval__" in other and "localhost" in other["__approval__"]["summary"])
    check("halaman masih di situs yang diizinkan", bc.host_of(bc.current_url() or "") == "127.0.0.1", str(bc.current_url()))
    for tool, args in (("browser_evaluate", {"function": "() => 1"}), ("browser_run_code_unsafe", {"code": "async (page) => 1"})):
        r = dispatch(tool, args)
        check(f"{tool} selalu meminta kartu", "__approval__" in r, str(r)[:200])
    scheme = dispatch("browser_navigate", {"url": "file:///C:/Windows/win.ini"})
    check("file: ditolak", scheme.get("error") == "bad_url", str(scheme)[:200])

    # --- tautan keluar dari situs yang diizinkan ------------------------------------------------------------
    dispatch("browser_navigate", {"url": BASE + "/login"})
    snap = snapshot_text()
    link_ref = re.search(r'link "Ke situs lain"[^\n]*?\[ref=([a-z0-9]+)\]', snap)
    check("tautan ke situs lain ada di snapshot", link_ref is not None, snap[:300])
    if link_ref:
        clicked = dispatch("browser_click", {"element": "Ke situs lain", "target": link_ref.group(1)})
        check("klik ke situs terlarang: hasil diganti dan isi tidak bocor", clicked.get("error") == "site_not_allowed" and "RAHASIA" not in json.dumps(clicked), json.dumps(clicked)[:300])
        check("browser kembali ke halaman kosong", bc.current_url() == bc.BLANK, str(bc.current_url()))

    # --- brankas -------------------------------------------------------------------------------------------------
    vault.put("lokal", "127.0.0.1", PASSWORD)
    vault.put("lain", "localhost", PASSWORD)
    dispatch("browser_navigate", {"url": BASE + "/login"})
    snap = snapshot_text()
    pw_ref = re.search(r'textbox "Password"[^\n]*?\[ref=([a-z0-9]+)\]', snap)
    check("kolom password ada di snapshot", pw_ref is not None, snap[:400])
    check("nilai brankas tidak ada di snapshot", PASSWORD not in snap)
    if pw_ref:
        card, _ = tools_vault.dispatch_vault_tool_call("vault_fill", {"name": "lokal", "element": "Password", "target": pw_ref.group(1)})
        check("vault_fill meminta kartu tanpa nilai", "__approval__" in card and PASSWORD not in json.dumps(card, default=str))
        wrong = tools_vault.apply({"name": "lain", "element": "Password", "target": pw_ref.group(1)})
        check("entri domain lain ditolak (domain_mismatch)", wrong.get("error") == "domain_mismatch" and PASSWORD not in json.dumps(wrong), json.dumps(wrong)[:200])
        typed_before = manager.call(bc.SERVER_ID, "browser_evaluate", {"function": "() => document.querySelector('#pw').value"})
        check("kolom masih kosong setelah penolakan", PASSWORD not in json.dumps(typed_before))
        filled = tools_vault.apply({"name": "lokal", "element": "Password", "target": pw_ref.group(1)})
        check("vault_fill berhasil tanpa nilai di hasil", filled.get("ok") is True and PASSWORD not in json.dumps(filled), json.dumps(filled)[:200])
        value_in_page = manager.call(bc.SERVER_ID, "browser_evaluate", {"function": "() => document.querySelector('#pw').value"})
        raw = json.dumps(value_in_page, ensure_ascii=False)
        check("Works benar-benar mengisi kolom (evaluate melihat nilai, tersamar [REDACTED] sebelum ke model)", "[REDACTED]" in raw and PASSWORD not in raw, raw[:200])
        snap_after = dispatch("browser_snapshot", {})
        check("snapshot setelah mengisi tidak membocorkan nilai", PASSWORD not in json.dumps(snap_after, ensure_ascii=False))
        submit_ref = re.search(r'button "Masuk"[^\n]*?\[ref=([a-z0-9]+)\]', snapshot_text())
        if submit_ref:
            dispatch("browser_click", {"element": "Masuk", "target": submit_ref.group(1)})
            time.sleep(1.5)
            final = snapshot_text()
            check("halaman menerima password yang benar (WELCOME)", "WELCOME alice" in final or "Dashboard" in final, final[:500])
    audit_dump = json.dumps(db.rows("SELECT * FROM audit_log"), default=str, ensure_ascii=False)
    check("nilai tidak ada di audit", PASSWORD not in audit_dump)
    check("audit mencatat vault_fill tanpa nilai", "vault_fill" in audit_dump)

    # --- matikan -------------------------------------------------------------------------------------------------
    bc.update_settings(enabled=False)
    bc.stop()
    manager.disconnect(bc.SERVER_ID)
    check("browser berhenti", not bc.running())
    after_off = bc.plan("browser_navigate", {"url": BASE})
    check("setelah dimatikan tool ditolak lagi", after_off.kind == "deny")
finally:
    try:
        bc.stop()
        manager.shutdown()
    except Exception as exc:  # noqa: BLE001
        print("pembersihan:", type(exc).__name__)

failed = [r for r in results if not r[1]]
print(f"\nRINGKASAN: {len(results) - len(failed)}/{len(results)} lulus", flush=True)
sys.exit(1 if failed else 0)
