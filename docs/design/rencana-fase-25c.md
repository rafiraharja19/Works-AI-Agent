# Rencana Fase 25c: perbaikan UI dari uji pemilik 1.12.0 (rilis 1.12.1)

Disetujui pemilik 2026-11-27. Sumber utama tetap [rencana-fase-25-34.md](rencana-fase-25-34.md) bagian "Fase 25c"; berkas ini salinan saat disetujui.

Permintaan pemilik 2026-11-27 setelah menguji 1.12.0: 16 masukan (no. 1–11, 13–17; no. 12 tidak ada), 17 foto. Foto N = urutan lampiran: no.1→foto1, 2→2, 3→3, 4→4, 5→5, 6→6, 7→7, 8→8, 9→9+10, 10→11, 11→12, 14→13, 15→14, 16→15, 17→16+17. Mockup acuan: [mockup-fase-25c.html](mockup-fase-25c.html) tab T1–T14, semua disetujui pemilik 2026-11-27 (catatan per tab di [../status/fase-25c-perbaikan-ui.md](../status/fase-25c-perbaikan-ui.md)).

Ke mana tiap masukan pergi: no. 1, 2, 3, 4, 6, 8, 9, 11, 13, 14, 16, 17 → Fase 25c di bawah; no. 7 dan 10 → 25b.0 (bingkai kartu); no. 5 dan 15 → Fase 34 (dulu Fase 28; 34.4–34.11). Fase 25c dikerjakan sebelum 25b; 25b bergeser ke rilis 1.12.2.

Keputusan pemilik (2026-11-27):

| Kode | Keputusan |
|---|---|
| KC-1 | No. 13 = cincin fokus biru (`:focus-visible { outline: 2px solid var(--accent) }`, `styles.css:883`; contoh kolom Search di Settings). Dihapus di semua elemen **tanpa penanda pengganti** (T7 pilihan B). Pemilik memilih ini setelah diberi tahu bahwa pengguna papan ketik tidak lagi melihat elemen yang sedang fokus (WCAG 2.4.7); catatan ini masuk `works-design.md` Lampiran A §11 sebagai penyimpangan yang disengaja |
| KC-2 | No. 5 Run = terminal nyata di dalam kartu code block (xterm.js + node-pty), lewat kartu izin seperti `run_shell` |
| KC-3 | No. 15 (menu + side chat: terminal PowerShell/CMD/Git Bash/WSL dan tab web Chromium) = irisan tambahan Fase 34 (dulu Fase 28); tiap pilihan menu punya logo di kiri (revisi T12) |
| KC-4 | Sisanya = Fase 25c baru, sebelum 25b; no. 7 dan 10 dilebur ke 25b.0 |
| KC-5 | Semua accordion di Settings mulai terlipat, termasuk Subagents > New profile > Tools; hanya pencarian yang membuka grup yang cocok |

Hasil audit (penyebab di kode, `apps/ui/src/…` kecuali disebut):

| No. | Penyebab | Lokasi |
|---|---|---|
| 1 | Grup pertama dibuka paksa (`index === 0`, `name === firstGroup`, `i === 0`); Models juga membuka semua grup bila daftar ≤ `GROUP_LIMIT`; `tool-list` juga membuka grup yang semua tool-nya nonaktif | `settings/providers-section.tsx:588`, `settings/local-model-catalog.tsx:429-437`, `ui/tool-list.tsx:55` (dipakai `settings/subagents-section.tsx` dan `knowledge/tools-card.tsx`) |
| 2 | Modal `max-h-[90vh]` di tengah → tepi atas 5vh < 48 px tombol jendela; X bawaan Radix `opacity-70 text-muted-foreground`, 40 px di header 36 px | `chat-code-block.tsx:1184,502`, `ui/dialog.tsx:47,53`; token `--window-controls-h` `styles.css:1038`, pola `routes/settings.tsx:193` |
| 3 | Panel geser kanan warisan TaskuBuddy (`sheetOpen`, `ChatArtifactPanel`, "This visual can't be shown.") | `routes/chat.tsx:412-450,647,1001,1042-1072`, `chat-artifact-panel.tsx`, `lib/chat-segments.ts:200`; modal tengah yang dipakai ulang `chat-file-preview-panel.tsx:301`, jenis di `lib/file-preview.ts`, office `chat-office-preview.tsx` |
| 4 | Semua kartu rail `border-hairline` = 0,5 px; alfa `--border` rendah (tasku-light 0,12) | `inspector/session-rail.tsx:140`, `styles.css:891,205,268,331` |
| 6 | "Created by AI" hanya dari artefak pesan; berkas dari `write_file`/`run_shell` masuk `checkpoints` (`existed=0`) | `inspector/files-card.tsx:167`, `routes/chat.tsx:398`; sumber `checkpointsApi.list` (`chat-file-changes.tsx:87`) |
| 8 | Pesan bot yang masih streaming tampil di Files ("Processing"); proses latar `run_shell` hidup di `process_manager`, tidak lewat `/api/background` → kartu Background tasks tersembunyi | `inspector/files-card.tsx:168-170,211-229`, `inspector/background-tasks-card.tsx:27-51`, `services/agent/tools_local.py:1466`, `routers/activity.py:27` |
| 9 | Chip hanya dari `write_file` (`_file_artifact`, gagal diam-diam); `run_shell` tidak pernah memancarkan `__artifact__` | `services/agent/tools_local.py:1057-1072,1433`, `chat-artifact-block.tsx:187` |
| 11 | Switch Enabled di baris terakhir; teks "up to 7" salah (pool 50) | `settings/providers-section.tsx:108,123` |
| 13 | Cincin `:focus-visible` global + `ring-*` aksen di komponen | `styles.css:883`, `ui/select.tsx`, `ui/checkbox.tsx`, `subagent-icon-picker.tsx` dkk. |
| 14 | `TooltipContent` tanpa `side` → default atas, menabrak title bar | `icon-button.tsx:66`, `ui/tooltip.tsx:17`, `chat-side-chat.tsx:86-106` |
| 16 | Pola gemini hanya `AIza` + 35 karakter di dua sisi; kunci `AQ.` ditolak | `settings/key-import-dialog.tsx:15`, `services/agent/provider_admin.py:148`; `AQ.` sudah dikenal di `secret_patterns.py:22` |
| 17 | Kartu Changes hanya hitungan + "View changes" → dialog | `chat-file-changes.tsx:143-174` |

Aturan semua irisan 25c: paritas dengan tab mockup yang disebut (terang, gelap, tasku-light; lebar 720 dan 1280); hanya token `styles.css` dan komponen bersama; teks UI tidak berubah kecuali disebut; tes yang ada disesuaikan bila memeriksa kelas atau struktur, bukan dihapus.

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 25c.1 | **Accordion terlipat, Edit provider, kunci Gemini (no. 1, 11, 16).** Tab T1, T2, T3. No. 1 / KC-5: hapus `index === 0`, buka-semua bila ≤ `GROUP_LIMIT`, `name === firstGroup`, `i === 0`, dan buka-otomatis grup nonaktif; semua grup mulai terlipat, pencarian membuka grup yang cocok, grup yang sedang mengunduh tetap terlipat dengan progres di judul grup; sapu sisa accordion di `components/settings/` (grep `useState(true)`, `defaultOpen`); `tool-list` di Knowledge ikut terlipat. No. 11: switch Enabled pindah ke baris paling atas dialog Edit provider, teks "up to 49". No. 16: pola gemini = `AIza[0-9A-Za-z_-]{35}` **atau** `AQ\.[A-Za-z0-9_-]{20,}` di UI dan backend (fullmatch), `docs/providers.md` disesuaikan | `settings/providers-section.tsx`, `settings/local-model-catalog.tsx`, `ui/tool-list.tsx`, `settings/key-import-dialog.tsx`, `services/agent/provider_admin.py`, `docs/providers.md` | Membuka Settings tidak membuka grup apa pun; kunci `AQ.` terdeteksi "1 key found" dan diterima backend | Vitest tiga komponen accordion (terlipat, cari, unduh) dan `key-import-dialog`; test `provider_admin` (AIza, AQ., ditolak) | S-m |
| 25c.2 | **Fokus tanpa cahaya (no. 13).** Tab T7 pilihan B. Hapus cincin `:focus-visible` global dan `ring-*`/`outline` aksen di komponen; tidak ada penanda pengganti (KC-1). Catat penyimpangan WCAG 2.4.7 di `works-design.md` Lampiran A §11 dan §14 | `styles.css`, `ui/select.tsx`, `ui/checkbox.tsx`, `subagent-icon-picker.tsx` dan komponen lain hasil grep `focus-visible:ring`, `docs/design/works-design.md` | Grep `focus-visible:ring\|outline: 2px solid var(--accent)` di `apps/ui/src` = 0 | Vitest yang memeriksa kelas fokus disesuaikan | H-m |
| 25c.3 | **Code block diperluas (no. 2).** Tab T4. Modal `max-h` = `calc(100vh - var(--window-controls-h) - 16px)` dan tepi atas di bawah strip jendela; X jadi `ToolbarButton` di toolbar, sejajar dan sewarna dengan aksi lain (tanpa mengubah `ui/dialog.tsx` global); perbaikan sama di pratinjau berkas diperluas | `chat-code-block.tsx`, `chat-file-preview-panel.tsx` | Kode panjang tidak menutup tombol jendela di 720 dan 1280 | Vitest `chat-code-block` (tombol tutup di toolbar) | H-m |
| 25c.4 | **Pratinjau berkas di tengah (no. 3).** Tab T5. Buang panel geser kanan (`sheetOpen`, `ChatArtifactPanel`, teks "This visual can't be shown."); semua pembuka (rail Files, artefak non-inline, kartu berkas) membuka modal tengah dengan bingkai T4 dan aksi per jenis: PDF (halaman, Download, Open), DOCX/XLSX/PPTX (Download, Open in app, Copy text), MD/teks (Copy, Download), gambar (zoom, Download), artefak (dirender penuh) | `routes/chat.tsx`, `chat-file-preview-panel.tsx`, `lib/file-preview.ts`, `lib/chat-segments.ts`, hapus `chat-artifact-panel.tsx` | Tidak ada lagi panel kanan; tiap jenis berkas di T5 terbuka di modal dengan aksinya | Vitest `chat-file-preview-panel` per jenis; test `chat-segments` | S-m |
| 25c.5 | **Session rail (no. 4, 6, 17).** Tab T6. Border kartu rail 1 px `--border-strong` di tiga tema; "Created by AI" dari `checkpointsApi.list` (`existed=false`) per percakapan dan diperbarui tiap giliran selesai; Changes inline di kartu rail (daftar berkas +/−), klik berkas = modal 25c.4 | `inspector/session-rail.tsx`, `inspector/files-card.tsx`, `chat-file-changes.tsx`, `styles.css` (token border rail) | Berkas buatan model muncul di Created by AI tanpa muat ulang; Changes tidak lagi membuka halaman baru | Vitest `files-card`, `chat-file-changes` | S-m |
| 25c.6 | **Background tasks (no. 8).** Tab T6 keadaan latar. Pesan yang masih streaming tidak lagi tampil di Files; kartu Background tasks menampilkan proses `process_manager` per `conversation_id` (perintah, waktu jalan, Stop) | `inspector/files-card.tsx`, `inspector/background-tasks-card.tsx`, `services/agent/routers/activity.py` atau rute `/api/background` (dipastikan audit mini) | `run_shell` latar tampil di Background tasks dan hilang saat selesai; Files bersih dari "Processing" | Vitest dua kartu; test rute proses per percakapan | S-m |
| 25c.7 🔒 | **Chip berkas setelah `run_shell` (no. 9).** Tab T8. `run_shell` memancarkan `__artifact__` untuk berkas baru di folder kerja (dari `record_new_files`); kegagalan `_file_artifact` dicatat di log, tidak diam-diam; loop tool provider lain dicek | `services/agent/tools_local.py`, `services/agent/gemini_client.py`, `services/agent/providers/openai_compat.py` | Skrip yang membuat PDF memunculkan chip "nama · PDF · ukuran [Preview]" | Test `run_shell` membuat berkas → artefak; test galat `_file_artifact` tercatat | S-m |
| 25c.8 | **Tooltip side chat di bawah (no. 14).** Tab T9. `IconButton` prop `tooltipSide`; header side chat `side="bottom"`; `collisionPadding` atas = strip jendela | `icon-button.tsx`, `ui/tooltip.tsx`, `chat-side-chat.tsx` | Tooltip header side chat tidak tertutup tombol jendela | Vitest `icon-button` (side diteruskan) | H-m |
| 25c.9 | **Audit fase + rilis 1.12.1.** Checklist works-design §13 untuk semua berkas 25c; tangkapan layar tiga tema tiap tab T1–T9 dibanding Electron nyata (oleh worker/Works Auditor) | dokumen | Rilis 1.12.1 terbit | — | S-m |

Titik berhenti: tidak ada titik desain baru (mockup disetujui 2026-11-27); tinjauan keamanan pemilik sebelum merge 25c.7; izin merge tiap PR.

## Tambahan di fase lain

- **25b.0** (rilis 1.12.2): no. 7 (T10) kartu aksi `bg-card`; no. 10 (T11) setelan Appearance Card size. Lihat [rencana-fase-25-34.md](rencana-fase-25-34.md) baris 25b.0.
- **Fase 33–34** (dulu Fase 28, rilis 1.13.1): 33.0 diperluas (ADR terminal tertanam + tab browser), 34.4 🔒 mesin terminal desktop, 34.5 menu + dan tab terminal (logo di kiri tiap pilihan), 34.6 🔒 tab browser Chromium, 34.7 halaman tab baru dan alat halaman, 34.9 🔒 Grab page element dan Draw on screenshot (keduanya ditambah 2026-11-27 setelah T13 diperluas), 34.11 🔒 Run code block = terminal di kartu, 34.15 audit (dulu 34.4).

## Gelombang

25c.1 ∥ 25c.3 ∥ 25c.7 🔒 → 25c.2 ∥ 25c.8 → 25c.4 → 25c.5 → 25c.6 → 25c.9. Maksimal 3 serentak.
