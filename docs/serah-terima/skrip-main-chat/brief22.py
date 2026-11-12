import sys
root = sys.argv[1]
ns = {}
exec(open(sys.argv[2], encoding="utf-8").read().split("b90 = ")[0].replace("root = sys.argv[1]", ""), ns)
doc = ns["doc"]
R = "docs/design/rencana-14b-21.md"
M = "docs/design/rencana-perbaikan-pasca-audit-14b.md"
ui = "- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).\n"
b = rf"""Kerjakan sub-phase **9.9a Permukaan kode chat: kartu izin dan diff (14b.21f-3 bagian 1)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (sudah memuat 9.7 PR 417, 9.8 PR 421, mockup 9.8a PR 422). Baca:
- `CLAUDE.md`;
- `{R}`: bagian **9.9a** di §11, §3–§7, dan §12;
- "Aturan kerja tiap sub-phase" di `{M}`;
- `docs/design/apple-design.md`, `docs/design/mockup-14b-spec/settings.md` dan `kartu-inline.md`;
- mockup `appearance-kode`, keadaan tema terang/gelap, "Line highlight" (9.8a, varian A disetujui), dan kartu izin berdiff (seksi `kartu-inline`);
- `apps/ui/src/components/code-view.tsx` dan `lib/use-code-theme.ts` (9.8);
- `apps/ui/src/components/question-card/` (`approval-blocks.tsx`, `DetailBlock`) dan `apps/ui/src/components/chat-diff-view.tsx`.

**Berkas:** `question-card/approval-blocks.tsx` (atau tempat `DetailBlock` berada), `chat-diff-view.tsx`, ditambah tesnya dan skenario sapuan.

**Logika:**
- Blok kode dan diff di kartu izin (`DetailBlock`) memakai `CodeView`: tema kode aktif, nomor baris mengikuti `showLineNumbers`, `diff` untuk perubahan berkas, ukuran dari `--code-font-size`.
- `chat-diff-view.tsx` memakai `CodeView` dengan `diff`. Warna tambah/hapus diambil dari tema kode atau token yang sudah ada; jangan membuat warna baru di luar mockup.
- Perilaku kartu (tombol, keadaan Answered/Expired, ringkas/luas) tidak berubah.
- Prism JANGAN dihapus (dihapus setelah 9.9c). Permukaan 9.9b/9.9c tidak disentuh.
- Batas chunk awal Shiki ≤ 70 KB gzip; tes ukuran 9.7 harus tetap hijau.

**Uji:**
{ui}- vitest per permukaan: kartu izin berkode (tema aktif, gutter, bahasa), diff (baris tambah/hapus, nomor baris).
- Sapuan `code-surfaces` di Electron dengan `WORKS_DATA_DIR` sementara: kartu izin berkode dan diff, terang + gelap (pemilih tema baru ada di 9.10, jadi cukup Claude Light/Dark; catat di PR).
- Screenshot berdampingan dengan mockup kartu izin berdiff, 1280 dan 1712, terang + gelap, di `docs/status/uji-14b/p9-9a/` (wajib sebelum merge).

**Selesai bila:** semua uji hijau, screenshot gerbang tersimpan, beda tersisa dicatat.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup (mis. warna diff baru, gaya gutter di kartu); perilaku kartu ikut berubah; lebih dari 8 berkas di luar tes.
"""
n, t = "p9-9a-permukaan-chat", "14b 9.9a Permukaan kode chat (kartu izin, diff)"
open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, "fase-14b-p9-9a-permukaan-chat", "Sonnet 5.5", "medium", "P9 jalur A", b,
 "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance. 9.7 (Shiki, 30 tema) dan 9.8 (`CodeView`, Show line numbers, sorotan baris varian A) sudah merge. 9.9a memasang `CodeView` di kartu izin berdiff dan diff chat; 9.9b/9.9c menyusul untuk permukaan lain, lalu Prism dihapus. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."))
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-11 | [p9-8a-mockup-sorotan](p9-8a-mockup-sorotan.md)"
i = s.index(a); j = s.index("\n", i) + 1
s = s[:j] + f"| 2026-11-11 | [{n}]({n}.md) | {t} | claude-sonnet-5-5 | medium | — | — |\n" + s[j:]
assert "## Penugasan (158)" in s
s = s.replace("## Penugasan (158)", "## Penugasan (159)")
for name, pr in (("p9-8-code-view", 421), ("p9-8a-mockup-sorotan", 422)):
    k = s.index(f"[{name}]({name}.md)"); e = s.index("\n", k)
    line = s[s.rindex("\n", 0, k) + 1:e]
    s = s.replace(line, line.rsplit("| — | — |", 1)[0] + f"| [#{pr}](https://github.com/rafiraharja19/Works-AI-Agent/pull/{pr}) | MERGED |")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok")
