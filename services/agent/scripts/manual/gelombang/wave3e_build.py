"""Gelombang 3e: server MCP Excel (haris-musa/excel-mcp-server 2.1.1, MIT) tanpa Microsoft Excel (berbasis openpyxl).

Dipin ke 2.1.1 (rilis 2026-10-16, satu-satunya versi 2.x yang sudah berumur >= 14 hari; proyek bergerak cepat: 2.2.3 baru terbit 2026-10-29).
Tanpa `read_tools`: SEMUA tool, termasuk baca, selalu meminta kartu, karena tanpa folder yang dibatasi server bisa membuka berkas .xlsx di jalur absolut mana pun
(melewati folder izin Works). Pemilik membatasi folder lewat env `EXCEL_FILES_PATH` (pisah dengan `;` di Windows) di pengaturan server, dan boleh menandai server
sebagai baca-saja sendiri setelah itu. `list_workbooks`, `export_workbook` (berkas utuh base64), dan `read_vba` (kode makro sebagai data) sengaja tidak dianggap aman.
Hash definisi MCP dihitung `curated_catalog.manifest_hash`.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
import curated_catalog  # noqa: E402

OUT = Path(r"D:\tmp-build\w3\out3e")
OUT.mkdir(parents=True, exist_ok=True)
item = {
    "id": "excel-files", "kind": "mcp", "repo": "https://github.com/haris-musa/excel-mcp-server", "path": "", "commit_sha": "6c0af969617ac44041a51124cd5a2f57f8b8fc82",
    "license": "MIT", "tier": 2, "windows": "needs_bins", "transport": "stdio", "command": "uvx", "args": ["excel-mcp-server==2.1.1", "stdio"],
    "requires": {"bins": ["uvx"], "env": ["EXCEL_FILES_PATH"], "os": []},
    "install_hints": {"uvx": "winget install astral-sh.uv", "EXCEL_FILES_PATH": "Folders the server may open, separated by ';' (set it for this server in Settings > Access before first use)"},
    "api_hosts": [], "suggested_profiles": [],
    "summary": "Create and edit .xlsx workbooks without Microsoft Excel: ranges, formulas, formatting, charts, PivotTables. Every call asks for approval; set EXCEL_FILES_PATH so it can only open your chosen folders.",
}
item["tree_hash"] = curated_catalog.manifest_hash(item)
curated_catalog.validate_entry(item)
json.dump({"version": 1, "items": [item]}, open(OUT / "wave3e-excel-mcp.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("ditulis", item["id"], item["tree_hash"][:12], "->", OUT)
