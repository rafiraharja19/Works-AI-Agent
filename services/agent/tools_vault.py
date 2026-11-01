"""Tool brankas untuk browser (15.7-b): ``vault_list`` dan ``vault_fill``.

* Model hanya melihat NAMA dan domain entri. Nilai tidak pernah masuk prompt, hasil tool, log, atau audit: ``vault_fill`` meminta Works mengisi satu kolom lewat
  server MCP browser, dan hasil panggilan itu dibuang (hanya ``{ok}`` yang kembali).
* ``vault_fill`` SELALU lewat kartu persetujuan (bukan aturan allow, bukan izin sesi). Saat disetujui, alamat halaman yang terbuka dibaca ulang dari browser dan harus
  berada di domain yang terikat pada entri; selain itu tidak ada yang diisi.
* Hanya ditawarkan bila browser Works menyala dan brankas berisi entri; tidak untuk subagent dan tidak di incognito.
"""

from __future__ import annotations

from typing import Any

import browser_control
import run_context
import vault
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_values

ALLOWED_FILL_ARGS = frozenset({"name", "element", "target"})
MAX_FIELD_CHARS = 300

VAULT_LIST = FunctionDeclaration(
    name="vault_list",
    description="Daftar entri brankas (nama dan situs yang terikat). Nilainya TIDAK PERNAH terlihat. Pakai nama entri untuk vault_fill.",
    parameters={"type": "OBJECT", "properties": {}},
)
VAULT_FILL = FunctionDeclaration(
    name="vault_fill",
    description=(
        "Isi SATU kolom di halaman browser yang sedang terbuka dengan nilai dari brankas, tanpa pernah menampilkan nilainya. name = nama entri; "
        "element = deskripsi kolom (mis. 'Password'); target = rujukan kolom dari snapshot browser. Hanya jalan bila halaman yang terbuka ada di situs yang terikat pada "
        "entri, dan SELALU butuh persetujuan pengguna lewat kartu. Jangan membaca atau menebak nilainya; setelah mengisi, lanjutkan dengan tool browser (mis. klik Masuk)."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "name": {"type": "STRING", "description": "Nama entri brankas."},
            "element": {"type": "STRING", "description": "Deskripsi kolom yang dibaca manusia."},
            "target": {"type": "STRING", "description": "Rujukan kolom dari snapshot browser."},
        },
        "required": ["name", "element", "target"],
    },
)
VAULT_TOOL = Tool(function_declarations=[VAULT_LIST, VAULT_FILL])
VAULT_TOOL_NAMES = {"vault_list", "vault_fill"}


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def available() -> bool:
    """Browser Works menyala dan ada entri; tidak pernah melempar."""
    try:
        return browser_control.get_settings()["enabled"] and bool(vault.entries())
    except Exception:  # noqa: BLE001
        return False


def dispatch_vault_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    args = args if isinstance(args, dict) else {}
    if run_context.current().subagent:
        return _error("not_available", "Subagents cannot use the vault."), None
    if not browser_control.get_settings()["enabled"]:
        return _error("browser_disabled", "The Works browser is turned off. The owner can turn it on in Settings > Browser & vault."), None
    if name == "vault_list":
        return {"entries": [{"name": entry["name"], "domain": entry["domain"]} for entry in vault.entries()]}, None
    if name != "vault_fill":
        return _error("unknown_tool", f"Unknown tool: {name}"), None
    unknown = set(args) - ALLOWED_FILL_ARGS
    if unknown:
        return _error("invalid_arguments", "Unknown arguments."), None
    entry_name, element, target = args.get("name"), args.get("element"), args.get("target")
    if not all(isinstance(item, str) and item.strip() for item in (entry_name, element, target)) or any(len(str(item)) > MAX_FIELD_CHARS for item in (element, target)):
        return _error("invalid_arguments", "vault_fill needs name, element, and target (short texts)."), None
    try:
        entry = vault.public(str(entry_name))
    except vault.VaultError as exc:
        return _error(exc.code, str(exc)), None
    import tools_local

    request = {"name": entry["name"], "element": str(element).strip(), "target": str(target).strip()}
    preview = f"Vault entry: {entry['name']} (only for {entry['domain']})\nField: {request['element']}\nThe value is never shown to the assistant or written to logs."
    return tools_local.request_approval("vault_fill", request, f"Fill {request['element']!r} with vault entry {entry['name']!r}", preview), None


def _open_page_url() -> str:
    """Alamat halaman yang terbuka SEKARANG (dibaca ulang dari browser, bukan dari ingatan)."""
    from mcp_manager import manager

    listing = manager.call(browser_control.SERVER_ID, "browser_tabs", {"action": "list"})
    if "error" in listing:
        raise vault.VaultError("browser_unavailable", "The browser is not connected.")
    url = browser_control.parse_current_tab_url(listing) or browser_control.page_url_in(listing)
    if not url:
        raise vault.VaultError("page_unknown", "Could not tell which page is open. Open the sign-in page first.")
    return url


def apply(args: dict[str, Any]) -> dict[str, Any]:
    """Isi kolom setelah kartu disetujui. Tidak pernah melempar dan tidak pernah mengembalikan nilai."""
    import tools_local
    from mcp_manager import manager

    name, element, target = str(args.get("name") or ""), str(args.get("element") or ""), str(args.get("target") or "")
    value = ""
    try:
        if not browser_control.get_settings()["enabled"]:
            raise vault.VaultError("browser_disabled", "The Works browser is turned off.")
        url = _open_page_url()
        value = vault.resolve_for(name, url)
        if browser_control.host_of(_open_page_url()) != browser_control.host_of(url):  # halaman berpindah sesudah rahasia dipilih (21.7-4b, B-F13)
            raise vault.VaultError("page_changed", "The page changed while the sign-in was being prepared. Nothing was filled.")
        result = manager.call(browser_control.SERVER_ID, "browser_type", {"element": element, "target": target, "text": value, "submit": False})
        if "error" in result or result.get("is_error"):
            message = redact_values(str(result.get("message") or result.get("content") or "The field could not be filled.")[:200], [value])
            tools_local.audit_event("vault_fill", "failed", f"{name} -> {browser_control.host_of(url)}")
            return _error("fill_failed", message)
        tools_local.audit_event("vault_fill", "executed", f"{name} -> {browser_control.host_of(url)}")  # nama dan situs saja
        return {"ok": True, "filled": name, "site": browser_control.host_of(url)}
    except vault.VaultError as exc:
        tools_local.audit_event("vault_fill", "blocked", f"{name}: {exc.code}")
        return _error(exc.code, str(exc))
    finally:
        value = ""  # noqa: F841 - jangan menahan nilai lebih lama dari yang perlu
