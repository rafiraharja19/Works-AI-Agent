import sys
root = sys.argv[1]
ns = {}
exec(open(sys.argv[2], encoding="utf-8").read().split("b90 = ")[0].replace("root = sys.argv[1]", ""), ns)
doc = ns["doc"]
R = "docs/design/rencana-14b-21.md"
M = "docs/design/rencana-perbaikan-pasca-audit-14b.md"
ui = "- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).\n"
b96 = f"""Kerjakan sub-phase **9.6 Code font dan Code font size (14b.21e)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Pastikan PR 412 (9.5) sudah di main; bila belum, `git merge origin/claude/youthful-keller-fb746a` (berkas `styles.css`/`appearance-section.tsx` sama) dan catat di PR. Baca:
- `CLAUDE.md`;
- `{R}`: bagian **9.6** di §11, §3–§7, §12 keputusan pemilik 2026-11-11;
- "Aturan kerja tiap sub-phase" di `{M}`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md`;
- mockup `appearance-kode` (baris Code font, Code font size 13 px), `appearance-font-salah` (galat, fallback), dan dropdown Code font size dari 9.5a (PR 400);
- pola 9.2–9.5: `apps/desktop/test/ui-sweep-scenarios.mjs`, `docs/status/uji-14b/p9-5/`.

Jalur A berurutan; 9.7 (Shiki) menyusul.

**Uji:**
{ui}- Sapuan `code-size` sesuai rencana (blok kode lebar tidak meluap pada 16 px), terang + gelap; screenshot berdampingan dengan mockup di `docs/status/uji-14b/p9-6/`.

**Titik berhenti:** seperti di `{R}` untuk 9.6, ditambah: butuh font yang diunduh/dibundel; butuh migrasi; keputusan visual yang tidak diatur mockup; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.
"""
b105b = f"""Kerjakan sub-phase **10.5b Tutup celah deteksi unduhan dan submit browser** (keputusan pemilik 2026-11-11 atas temuan 10.5, PR 413).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Pastikan PR 413 sudah di main; bila belum, `git merge origin/claude/xenodochial-euler-6bc7f1` dan catat di PR. Baca:
- `CLAUDE.md`;
- `docs/browser-security.md` bagian "Yang tidak dilindungi" dan `services/agent/test_browser_attack.py` (PR 413);
- `risk_of` dan kartu izin 10.3 (`services/agent/browser_control.py`, `mcp_manager.py`; `graphify query "browser risk_of download submit approval"`).

**Celah yang ditutup (semua memicu kartu izin yang sudah ada, tanpa UI baru):**
1. Ekstensi berisiko tambahan: `.js .vbs .lnk .scr .hta .dll .sh .py .msix .reg` (daftar di satu konstanta).
2. Unduhan tanpa ekstensi di path: nama berkas dari query (`dl.php?f=x.exe`), path tanpa ekstensi (`/get/123`) diperlakukan sebagai unduhan tak dikenal → minta izin, trailing slash (`x.exe/`), dan percent-encoding (`x%2Eexe`) di-decode sebelum dicek. Bila nama dari `Content-Disposition` tersedia di titik deteksi, pakai juga.
3. Tombol `NumpadEnter` diperlakukan sama dengan `Enter` untuk submit.
4. Klik tombol bernama netral (Continue, Next, OK, Delete account, Transfer, Install, dan sejenisnya) **pada giliran tainted** (10.1) → minta izin. Giliran tidak tainted tetap seperti sekarang.

**Uji:**
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal, dengan angka.
- Tes serangan di `test_browser_attack.py` diperbarui: tiap celah di atas kini memicu kartu; kasus aman (berkas `.pdf`/`.png` biasa, klik di giliran tidak tainted) tetap lolos. Tes mutasi: hapus satu aturan → tes terkait gagal.
- Perbarui "Yang tidak dilindungi" di `docs/browser-security.md`; `test_docs_sync` lulus.

**Selesai bila:** tes hijau dan dokumen diperbarui.

**Titik berhenti (berhenti dan lapor ke main chat):** aturan baru memblokir alur sah yang sudah dites (mis. tugas terjadwal); butuh migrasi; butuh UI baru; lebih dari 6 berkas.
"""
items = [
 ("p9-6-code-font", "14b 9.6 Code font dan Code font size", "fase-14b-p9-6-code-font", "P9 jalur A", b96,
  "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.4 sudah merge, 9.5 (PR 412) menunggu CI. 9.6 Code font + ukuran, lalu 9.7 Shiki. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."),
 ("p10-5b-celah-deteksi", "14b 10.5b Tutup celah deteksi unduhan/submit", "fase-14b-p10-5b-celah-deteksi", "P10", b105b,
  "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P10 keamanan browser. 10.1–10.4 sudah merge; 10.5 (PR 413) mendokumentasikan dan menguji serangan, lalu menemukan celah deteksi unduhan/submit. Pemilik memutuskan: merge 413, lalu 10.5b menutup celahnya. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."),
]
for n, t, b, bt, bd, lt in items:
    open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, b, "Sonnet 5.5", "medium", bt, bd, lt))
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-11 | [p10-5-uji-serangan](p10-5-uji-serangan.md)"
i = s.index(a); j = s.index("\n", i) + 1
s = s[:j] + "".join(f"| 2026-11-11 | [{n}]({n}.md) | {t} | claude-sonnet-5-5 | medium | — | — |\n" for n, t, *_ in items) + s[j:]
assert "## Penugasan (151)" in s
s = s.replace("## Penugasan (151)", "## Penugasan (153)")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok")
