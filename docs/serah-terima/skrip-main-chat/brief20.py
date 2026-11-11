import sys
root = sys.argv[1]
ns = {}
exec(open(sys.argv[2], encoding="utf-8").read().split("b90 = ")[0].replace("root = sys.argv[1]", ""), ns)
doc = ns["doc"]
R = "docs/design/rencana-14b-21.md"
M = "docs/design/rencana-perbaikan-pasca-audit-14b.md"
ui = "- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).\n"
b = rf"""Kerjakan sub-phase **9.8 `CodeView` dan Show line numbers (14b.21f-2)**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (sudah memuat 9.6 PR 414 dan 9.7 PR 417). Baca:
- `CLAUDE.md`;
- `{R}`: bagian **9.8** di §11, §3–§7, dan §12 (keputusan pemilik 2026-11-11, termasuk no. 3 batas Shiki);
- "Aturan kerja tiap sub-phase" di `{M}`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md`;
- mockup `appearance-kode` (baris "Show line numbers", bawaan menyala) di `docs/design/mockup-14b.html`;
- kode 9.7: `apps/ui/src/lib/code-highlight.ts`, `lib/code-themes.ts`, `lib/code-color.ts` (mesin Shiki engine JS, pemuatan malas);
- `apps/ui/src/components/chat/chat-code-block.tsx`, `lib/appearance.ts`, pola sapuan `apps/desktop/test/ui-sweep-scenarios.mjs`.

**Berkas:** `components/code-view.tsx` (baru), `chat-code-block.tsx`, `lib/appearance.ts`, ditambah tesnya.

**Logika:**
- `CodeView` dengan props `code`, `language`, `lineNumbers`, `highlightLines`, `diff`, `wrap`, `maxHeight`, `firstLine`, `focusLine`, `variant`.
- Penyorotan memakai `code-highlight.ts` (9.7). Selama grammar/tema dimuat malas, tampilkan teks polos dengan ukuran yang sama (tanpa lompatan tata letak). Bahasa tanpa grammar (`abnf`, `dot`, `ebnf`, `plantuml`) ditampilkan polos.
- Kunci `showLineNumbers` di `lib/appearance.ts`, bawaan menyala, beserta baris "Show line numbers" di pane Appearance sesuai mockup.
- `CodeBlock` di chat memakai `CodeView` dan mempertahankan toggle nomor baris per blok.
- Prism JANGAN dihapus (dihapus setelah 9.9). Permukaan lain (kartu izin, diff, pratinjau, dan seterusnya) tidak diubah; itu bagian 9.9a–9.9c.
- Batas chunk awal Shiki ≤ 70 KB gzip tetap berlaku. Tes ukuran 9.7 harus tetap hijau.

**Uji:**
{ui}- vitest `CodeView`: gutter dan `firstLine`, rentang `highlightLines`, `focusLine` menggulir ke baris, `wrap`, `maxHeight`, tema tak dikenal jatuh ke bawaan, bahasa tanpa grammar tampil polos.
- Sapuan `code-themes` (3 tema × terang/gelap) di Electron dengan `WORKS_DATA_DIR` sementara.
- Screenshot berdampingan dengan mockup `appearance-kode` (1280 dan 1712, terang + gelap) di `docs/status/uji-14b/p9-8/`.

**Selesai bila:** semua uji hijau, screenshot gerbang tersimpan, dan beda tersisa dicatat di PR.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup (mis. warna sorotan baris atau gaya gutter yang tidak digambar); chunk awal melewati 70 KB; butuh dependensi baru; lebih dari 8 berkas di luar tes.
"""
n, t = "p9-8-code-view", "14b 9.8 CodeView dan Show line numbers"
open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, "fase-14b-p9-8-code-view", "Sonnet 5.5", "medium", "P9 jalur A", b,
 "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. 9.1–9.7 sudah merge; 9.7 (PR 417) menambah mesin Shiki (engine JS, 30 tema, pemuatan malas, batas chunk awal 70 KB). 9.8 membuat komponen bersama `CodeView` dan memakainya di blok kode chat. Permukaan lain menyusul di 9.9. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."))
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-11 | [p3-6b-penjaga-branch](p3-6b-penjaga-branch.md)"
i = s.index(a); j = s.index("\n", i) + 1
s = s[:j] + f"| 2026-11-11 | [{n}]({n}.md) | {t} | claude-sonnet-5-5 | medium | — | — |\n" + s[j:]
assert "## Penugasan (156)" in s
s = s.replace("## Penugasan (156)", "## Penugasan (157)")
for name, pr in (("p9-7-ukur-shiki", 417), ("p10-7-tes-20-3", 418), ("p3-6b-penjaga-branch", 419)):
    k = s.index(f"[{name}]({name}.md)"); e = s.index("\n", k)
    line = s[s.rindex("\n", 0, k) + 1:e]
    s = s.replace(line, line.rsplit("| — | — |", 1)[0] + f"| [#{pr}](https://github.com/rafiraharja19/Works-AI-Agent/pull/{pr}) | MERGED |")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok")
