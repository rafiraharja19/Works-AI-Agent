import sys
root = sys.argv[1]
ns = {}
exec(open(sys.argv[2], encoding="utf-8").read().split("b90 = ")[0].replace("root = sys.argv[1]", ""), ns)
doc = ns["doc"]
R = "docs/design/rencana-14b-21.md"
M = "docs/design/rencana-perbaikan-pasca-audit-14b.md"
ui = "- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).\n"
wait = """**PENTING, sesi ini dimulai lebih awal dan MENUNGGU.** Jangan mengubah apa pun sampai main chat mengirim pesan berisi kata **"MULAI <id>"**. Saat pesan itu datang: `git fetch origin`, lalu reset branch ke `origin/main` (pendahulu sudah merge saat itu), baru kerjakan. Pesan "MULAI" bisa membawa keputusan pemilik tambahan; ikuti.

"""
common = f"""Baca:
- `CLAUDE.md`;
- `{R}`: bagian sub-phase ini di §11, §3–§7, §12 (keputusan pemilik), dan catatan main chat di berkas brief ini;
- "Aturan kerja tiap sub-phase" di `{M}`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md` (mockup menang);
- komponen 9.7–9.9: `apps/ui/src/components/code-view.tsx`, `lib/code-highlight.ts`, `lib/code-themes.ts`, `lib/use-code-theme.ts`.

Aturan umum P9: batas chunk awal Shiki ≤ 70 KB gzip (tes ukuran 9.7 harus tetap hijau); sorotan baris = varian A (PR 422); blok kode ikut tema kode; screenshot berdampingan dengan mockup (1280/1712, terang + gelap) wajib sebelum merge untuk perubahan visual, disimpan di `docs/status/uji-14b/<id>/`; uji Electron dengan `WORKS_DATA_DIR` sementara.

"""
stop = "**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup; butuh dependensi baru; butuh migrasi; lebih dari 10 berkas di luar tes (minta main chat memecah).\n"
items = {
"p9-9b-pratinjau": ("14b 9.9b Permukaan kode: pratinjau, output, artifact", "9.9b", f"""Kerjakan sub-phase **9.9b Permukaan kode bagian 2: pratinjau, output, artifact, skill, katalog, log (14b.21f-3)**.

{wait}{common}**Berkas:** `chat-file-preview-panel.tsx`, `code-run-panel.tsx`, `chat-artifact-diagram.tsx`, `chat-artifact-carousel.tsx`, `knowledge/skills-tab.tsx`, `catalog-tab.tsx`, `tasks/log-tabs.tsx`, ditambah tesnya.

**Logika:** semua blok kode di permukaan ini memakai `CodeView` (tema aktif, `showLineNumbers`, `--code-font-size`, bahasa). Diff memakai varian diff `CodeView` dari 9.9a. Perilaku permukaan tidak berubah. Prism belum dihapus (9.9c).

**Uji:**
{ui}- vitest per permukaan (tema aktif, gutter, bahasa); sapuan `code-surfaces` dengan seed, terang + gelap; screenshot di `docs/status/uji-14b/p9-9b/`.

{stop}"""),
"p9-9c-lint-prism": ("14b 9.9c Kode sebaris, lint pre, hapus Prism", "9.9c", f"""Kerjakan sub-phase **9.9c Tingkat 2 dan lint (14b.21f-3 bagian 3), lalu hapus Prism**.

{wait}{common}**Berkas:** `chat-markdown.tsx` (kode sebaris), sisa `chat-code-block.tsx`, `settings/*` (label monospace), `math-code.tsx`, `explain-rich-text.tsx`, `eslint.config.js`, `raw-pre.test.tsx` (baru), `components/prism-light.ts` dan dependensi Prism (`react-syntax-highlighter`) bila tidak lagi dipakai.

**Logika:**
- Lint melarang `<pre>` di luar `CodeView`; pengecualian terdaftar untuk teks non-kode.
- Setelah semua permukaan memakai `CodeView`, hapus Prism (keputusan pemilik: Prism dihapus setelah 9.9). Cari sisa pemakaian Prism di `apps/ui/src` dan hapus; catat ukuran bundel sebelum/sesudah.

**Uji:**
{ui}- `raw-pre.test.tsx`; lint lulus; sapuan `code-surfaces` terang + gelap; build produksi sukses dan ukuran bundel dicatat.

{stop}"""),
"p9-10-pemilih-tema": ("14b 9.10 Pemilih tema kode dan pratinjau", "9.10", f"""Kerjakan sub-phase **9.10 Pemilih tema kode dan pratinjau (14b.21f-4)**.

{wait}{common}**Berkas:** `components/settings/code-theme-picker.tsx` (baru), `public/licenses/` (atribusi tema bila diwajibkan lisensinya), ditambah tes.

**Mockup:** `appearance-tema-terang` dan `appearance-tema-gelap` (pop dengan pencarian, centang, pratinjau `greet()` + diff).

**Logika:** pilih tema terang dan gelap terpisah dari 30 tema `code-themes.ts` (tanpa `pierre-*`); simpan di `lib/appearance.ts`; pratinjau memakai `CodeView`. Dependensi: `Combobox` dari 6c; verifikasi di awal sesi, berhenti bila belum ada.

**Uji:**
{ui}- vitest pemilih (cari, centang, simpan, tema tak dikenal jatuh ke bawaan); sapuan `code-themes` 3 tema × terang/gelap (yang tertunda dari 9.8); screenshot berdampingan dengan mockup di `docs/status/uji-14b/p9-10/`.

{stop}"""),
"p9-11-pane-appearance": ("14b 9.11 Pane Appearance sesuai mockup", "9.11", f"""Kerjakan sub-phase **9.11 Pane Appearance (14b.21g)**.

{wait}{common}**Berkas:** `settings/appearance-section.tsx`, `components/ui/*` (6c) seperlunya, `lib/settings-index.ts` (13f), ditambah tes.

**Mockup:** `appearance-awal`, `appearance-kode`, `appearance-tema-terang`, `appearance-tema-gelap`, `appearance-font-salah`, `appearance-penuh`, dan kartu "Line highlight" (9.8a). Lembar: `settings.md`.

**Logika:** rapikan seluruh pane agar sama dengan mockup (urutan kartu, label, deskripsi, kontrol 9.2–9.10); indeks pencarian settings memuat semua opsi baru.

**Uji:**
{ui}- `appearance-section.test.tsx` diperluas; gerbang 1.2 terang dan gelap, 1280 dan 1712, semua keadaan mockup di atas, di `docs/status/uji-14b/p9-11/`.

{stop}"""),
"p9-14-pane-notifikasi": ("14b 9.14 Pane Notifications + jam tenang", "9.14", f"""Kerjakan sub-phase **9.14 Pane Notifications (14b.21k)**.

{wait}{common}Baca juga 9.12 (PR 399, `apps/desktop/src/settings.mjs`: `NOTIFY_EVENTS`, `quietHours`, `notifyTelegram`) dan 9.13 (PR 405, IPC `desktop:notify`, `apps/ui/src/lib/desktop-notify.ts`).

**Berkas:** `settings/notifications-section.tsx` (baru), `settings/desktop-section.tsx`, `routes/settings.tsx`, `apps/desktop/src/settings.mjs` (cek jam tenang), ditambah tes.

**Mockup:** `notif-awal`, `notif-jenis`, `notif-mati`, `notif-jam-tenang`, `notif-tersimpan`, `notif-penuh`, `notif-mati-penuh`, `notif-jam-tenang-penuh`.

**Logika:**
- Daftar kategori dengan switch dan opsi umum; empat toggle job dipindah dari Settings › Desktop; deep link `?section=desktop` tetap berfungsi. Toggle menyimpan otomatis dengan toast.
- Jam tenang: selama rentang `quietHours` (zona waktu lokal), notifikasi OS tidak tampil; item tetap masuk Inbox. Cek jam saat notifikasi akan tampil (jalur `desktop:notify`). Baris From/To dan switch di pane.
- Saklar Telegram global (`notifyTelegram`) di grup Channels; mematikannya mematikan semua notifikasi Telegram; pilihan per job di Tasks tetap.

**Uji:**
{ui}- `cd apps/desktop && npm test` (units) bila `settings.mjs` disentuh.
- vitest jam tenang (dalam rentang, melewati tengah malam, di luar rentang); `notifications-section.test.tsx` (switch Telegram, jam tenang); gerbang 1.2 terang + gelap (`notif-jam-tenang`, `notif-jam-tenang-penuh`, `notif-mati`) di `docs/status/uji-14b/p9-14/`.

{stop}Tambahan titik berhenti: jam tenang butuh pemicu backend baru (mis. zona waktu tidak tersedia).
"""),
"p9-15-uji-manual": ("14b 9.15 Uji manual Electron notifikasi", "9.15", f"""Kerjakan sub-phase **9.15 Uji manual Electron (14b.21l)**. Tanpa perubahan kode; hasil berupa laporan.

{wait}{common}**Tugas:** jalankan Electron Works dari `origin/main` dengan `WORKS_DATA_DIR` sementara dan data seed. Rekam bukti (screenshot/log) untuk tiap kategori notifikasi OS: jawaban selesai saat jendela di tray, izin menunggu, job terjadwal, latar selesai; klik notifikasi membuka rute yang benar; jam tenang menahan notifikasi OS; Do-not-disturb Windows. Juga periksa Appearance akhir (tema kode, ukuran, nomor baris) di Electron terang + gelap.

**Hasil:** `docs/status/uji-14b/p9-15/laporan.md` + bukti, dalam PR dokumen. Notifikasi OS yang tampil di layar hanya bisa dinilai pemilik: tulis langkah uji untuk pemilik di laporan.

**Titik berhenti:** bug ditemukan (tulis temuan, jangan perbaiki); laporan selesai. Lapor ke main chat.
"""),
}
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-11 | [p9-9a-m-mockup-diff](p9-9a-m-mockup-diff.md)"
i = s.index(a); j = s.index("\n", i) + 1
rows = ""
for n, (t, sid, body) in items.items():
    lt = f"Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `{R}`. Pemilik meminta P9 dikerjakan end to end; main chat (Opus) memulai sesi ini lebih awal dalam keadaan menunggu, lalu membangunkannya dengan pesan \"MULAI {sid}\" setelah pendahulunya merge. Main chat memantau CI dan merge. Balas bahasa Indonesia, ringkas."
    open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, f"fase-14b-{n}", "Sonnet 5.5", "medium", "P9", body, lt))
    rows += f"| 2026-11-12 | [{n}]({n}.md) | {t} | claude-sonnet-5-5 | medium | — | — |\n"
s = s[:j] + rows + s[j:]
assert "## Penugasan (160)" in s
s = s.replace("## Penugasan (160)", f"## Penugasan ({160+len(items)})")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok", len(items))
