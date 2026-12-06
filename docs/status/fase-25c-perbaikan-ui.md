# Status: fase-25c-perbaikan-ui
- Status: selesai (ditutup batch hygiene 2026-12-06)

## Posisi (2026-11-27)
- Tahap A selesai: mockup `docs/design/mockup-fase-25c.html` T1 sampai T14 disetujui pemilik (item Orca 22).
- Tahap B selesai di cabang ini: Fase 25c ditulis di `docs/design/rencana-fase-25-34.md` (salinan `docs/design/rencana-fase-25c.md`), 25b.0 ditambah no. 7 dan 10 (25b bergeser ke rilis 1.12.2), Fase 28 ditambah 28.5 sampai 28.8 (audit jadi 28.9), `docs/PLAN.md` baris 25c, 25b, 28 diperbarui.
- Berikutnya: PR dokumen menunggu merge pemilik; setelah merge, 25c.1 ∥ 25c.3 ∥ 25c.7 bisa dipra-siapkan.

## Persetujuan tab
| Tab | Status | Catatan |
|---|---|---|
| T1 | disetujui 2026-11-27 | |
| T2 | disetujui 2026-11-27 | |
| T3 | disetujui 2026-11-27 | |
| T4 | disetujui 2026-11-27 | |
| T5 | disetujui 2026-11-27 | |
| T6 | disetujui 2026-11-27 | |
| T7 | disetujui 2026-11-27 | Pilihan B: tanpa penanda fokus sama sekali (pemilik memilih setelah diberi tahu risiko WCAG 2.4.7) |
| T8 | disetujui 2026-11-27 | |
| T9 | disetujui 2026-11-27 | |
| T10 | disetujui 2026-11-27 | |
| T11 | disetujui 2026-11-27 | |
| T12 | disetujui 2026-11-27 setelah revisi 1 | Logo di kiri tiap pilihan menu + |
| T13 | disetujui 2026-11-27 | |
| T14 | disetujui 2026-11-27 | |

## Draf rencana yang disetujui (2026-11-27)

### Fase 25c "Perbaikan UI dari uji pemilik" + tambahan Fase 28 + 25b.0

## Context
Pemilik menguji Works 1.12.0 (Fase 25 selesai, rilis v1.12.0, PR 751–769) dan memberi 16 masukan (no. 1–11, 13–17; no. 12 tidak ada), 17 foto. Foto N = urutan lampiran: no.1→foto1, 2→2, 3→3, 4→4, 5→5, 6→6, 7→7, 8→8, 9→9+10, 10→11, 11→12, 14→13, 15→14, 16→15, 17→16+17. Diminta: audit berkas, buat mockup keputusan UI yang dicek satu per satu, lalu masukkan ke plan utama.

Keputusan pemilik 2026-11-27 (AskUserQuestion):
- KC-1 No. 13 = cincin fokus biru (`:focus-visible { outline: 2px solid var(--accent) }`, `styles.css:883`), contoh kolom Search settings. Hapus di semua elemen.
- KC-2 No. 5 Run = terminal nyata di dalam kartu (xterm.js + node-pty), lewat kartu izin.
- KC-3 No. 15 (+ side chat: terminal PowerShell/CMD/Git Bash/WSL + tab web Chromium) = irisan tambahan Fase 28.
- KC-5 (revisi 2026-11-27) Semua accordion di Settings mulai terlipat, termasuk Subagents > New profile > Tools; T1 mockup mencakup semuanya.
- KC-4 Sisanya = Fase 25c baru, dikerjakan sebelum 25b. No. 7 dan 10 dilebur ke 25b.0 (bingkai kartu).

Catatan aksesibilitas (KC-1): menghapus semua penanda fokus melanggar WCAG 2.4.7 untuk pengguna keyboard. Usulan di mockup: tanpa cincin/cahaya; input fokus = warna border berubah (pola `.input-field:focus`, `styles.css:837`); tombol fokus keyboard = latar `--bg-elev-2`. Pemilik memutuskan di tab mockup.

## Hasil audit (penyebab di kode, `apps/ui/src/…` kecuali disebut)
| No. | Penyebab | Lokasi |
|---|---|---|
| 1 | Grup pertama dibuka paksa (`index === 0`, `name === firstGroup`, `i === 0`); Models juga membuka semua grup bila daftar ≤ `GROUP_LIMIT`; `tool-list` juga membuka grup yang semua tool-nya nonaktif (Subagents > New profile > Tools). KC-5: semua accordion di Settings mulai terlipat | `settings/providers-section.tsx:588`, `settings/local-model-catalog.tsx:429-437`, `ui/tool-list.tsx:55` (dipakai `settings/subagents-section.tsx` dan `knowledge/tools-card.tsx`) |
| 2 | Modal `max-h-[90vh]` di tengah → tepi atas 5vh < 48 px tombol jendela; X bawaan Radix `opacity-70 text-muted-foreground`, 40 px di header 36 px | `chat-code-block.tsx:1184,502`, `ui/dialog.tsx:47,53`; token `--window-controls-h` `styles.css:1038`, pola `routes/settings.tsx:193` |
| 3 | Panel geser kanan warisan TaskuBuddy (`sheetOpen`, `ChatArtifactPanel`, "This visual can't be shown.") | `routes/chat.tsx:412-450,647,1001,1042-1072`, `chat-artifact-panel.tsx`, `lib/chat-segments.ts:200`; modal tengah yang bisa dipakai ulang `chat-file-preview-panel.tsx:301`, jenis di `lib/file-preview.ts`, office `chat-office-preview.tsx` |
| 4 | Semua kartu rail `border-hairline` = 0.5 px; alfa `--border` rendah (tasku-light 0.12) | `inspector/session-rail.tsx:140`, `styles.css:891,205,268,331` |
| 5 | Run = Pyodide di iframe, input di depan, 30 s, tanpa berkas; Works belum punya terminal tertanam | `code-run-panel.tsx`, `lib/python-runner.ts`; satu-satunya terminal: `desktop/src/path-ipc.mjs:86` (PowerShell eksternal) |
| 6 | "Created by AI" hanya dari artefak pesan; berkas dari write_file/run_shell masuk `checkpoints` (`existed=0`) | `inspector/files-card.tsx:167`, `routes/chat.tsx:398`; sumber: `checkpointsApi.list` (`chat-file-changes.tsx:87`) |
| 8 | Pesan bot yang masih streaming tampil di Files ("Processing"); proses latar `run_shell` hidup di `process_manager`, tidak lewat `/api/background` → kartu tersembunyi | `inspector/files-card.tsx:168-170,211-229`, `inspector/background-tasks-card.tsx:27-51`, `services/agent/tools_local.py:1466`, `routers/activity.py:27` |
| 9 | Chip hanya dari `write_file` (`_file_artifact`, gagal diam-diam); `run_shell` tidak pernah memancarkan `__artifact__` | `services/agent/tools_local.py:1057-1072,1433`, `chat-artifact-block.tsx:187` |
| 11 | Switch Enabled baris terakhir; teks "up to 7" sudah salah (pool 50) | `settings/providers-section.tsx:108,123` |
| 14 | `TooltipContent` tanpa `side` → default atas, menabrak title bar | `icon-button.tsx:66`, `ui/tooltip.tsx:17`, `chat-side-chat.tsx:86-106` |
| 15 | + hanya membuat tab side chat; tidak ada node-pty/xterm/WebContentsView | `chat-side-chat.tsx:92`, `routes/chat.tsx:1018`; pola jendela `desktop/src/side-chat-window.mjs` |
| 16 | Pola gemini hanya `AIza` + 35 karakter, di dua sisi; kunci `AQ.` ditolak | `settings/key-import-dialog.tsx:15`, `services/agent/provider_admin.py:148`; `AQ.` sudah dikenal di `secret_patterns.py:22` |
| 17 | Kartu Changes hanya hitungan + "View changes" → dialog | `chat-file-changes.tsx:143-174` |
| 7 | Kartu pertanyaan/izin `bg-background` (= warna halaman) | `question-card/question-card.tsx:348,372`, `chat-file-result.tsx:37`, `activity/approval-row.tsx`; token `--card` (`works-design.md:30`) |
| 10 | Bingkai `ChatBlock` dan teks kartu memakai skala tetap; grafik/diagram `text-[..px]` | `chat-block.tsx:73-92`, `chat-artifact-chart.tsx` dkk.; setelan di `lib/appearance.ts:15` + `public/theme-init.js` + `styles.css` |

## Tahap A: mockup (BERHENTI untuk persetujuan per tab)
1. Worktree `D:\Works-AI-Agent\fase-25c-perbaikan-ui` dari `origin/main`, cabang `fase-25c-perbaikan-ui`.
2. `docs/design/mockup-fase-25c.html`, pola sama dengan `mockup-komponen-chat.html` (tab, chip Sekarang/Usulan, Lebar 720/1280, tema terang/gelap/tasku-light, hash `#v=`), ikut `works-design.md` §12. "Sekarang" menyalin tampilan `mockup-fase-22.html`/`mockup-14b.html`.
   | Tab | Isi | No. |
   |---|---|---|
   | T1 Accordion | Semua accordion di Settings terlipat saat dibuka: Models, Get Ollama models, Subagents > New profile > Tools. Keadaan: baru dibuka (semua terlipat), satu grup dibuka pengguna, sedang mencari (grup yang cocok terbuka), sedang mengunduh model (grup tetap terlipat, progres terlihat di judul grup) | 1 |
   | T2 Edit provider | Enabled di baris paling atas; "up to 49" | 11 |
   | T3 Import keys | kunci `AQ.…` terdeteksi: "1 key found" | 16 |
   | T4 Code block diperluas | tinggi maks berhenti di bawah strip 48 px; X jadi tombol toolbar sejajar, warna sama | 2 |
   | T5 Pratinjau berkas tengah | bingkai sama dengan T4; aksi per jenis: PDF (halaman, Download, Open), DOCX/XLSX/PPTX (Download, Open in app, Copy text), MD/teks (Copy, Download), gambar (zoom, Download), artefak (Approach Options dirender penuh) | 3 |
   | T6 Session rail | garis 1 px lebih tegas di 3 tema; Files "Created by AI" berisi berkas dari giliran; kartu Background tasks dengan proses latar; Changes inline (daftar berkas, klik = pratinjau T5) | 4, 6, 8, 17 |
   | T7 Fokus tanpa cahaya | kolom Search settings, tombol, select: sekarang vs usulan (border/latar, tanpa cincin) | 13 |
   | T8 Chip berkas | chip "Kalkulator_Advance_Python.pdf · PDF · 42 KB [Preview]" setelah run_shell | 9 |
   | T9 Tooltip side chat | keterangan di bawah tombol | 14 |
   | T10 Kartu aksi kontras | kartu pertanyaan + izin inline `bg-card` di 3 tema | 7 (25b.0) |
   | T11 Ukuran kartu | Settings > Appearance "Card size" (Small / Default / Large) + pratinjau kartu; code block ikut Code font size, bingkai ikut Card size | 10 (25b.0) |
   | T12 Side chat + | menu: New side chat, PowerShell, CMD, Git Bash, WSL, Browser tab | 15 (Fase 28) |
   | T13 Tab terminal + browser | tab terminal di side chat; tab web dengan bilah alamat | 15 (Fase 28) |
   | T14 Run = terminal | kartu izin "Run kalkulator.py with python?" → terminal di dalam kartu code block, input interaktif, Stop | 5 (Fase 28) |
3. Bagikan lewat `orca artifacts`, item baru "Perbaikan UI 25c: mockup" dengan ask per tab (≤ 5 per set). Planner tidak mengambil screenshot verifikasi. Revisi sampai disetujui; catat di `docs/status/fase-25c-perbaikan-ui.md`.

## Tahap B: setelah mockup disetujui (PR dokumen yang sama)
Edit `docs/design/rencana-fase-25-34.md` (salin juga ke `docs/design/rencana-fase-25c.md` di commit pertama), `docs/PLAN.md` (baris 25c, 25b rilis 1.12.2), status. Format irisan: Baca · Isi · Tidak termasuk · Selesai bila · Test · Sesi.

### Fase 25c → rilis 1.12.1 (25b bergeser ke 1.12.2)
| Irisan | Isi | Berkas utama |
|---|---|---|
| 25c.1 | No. 1 / KC-5 (semua accordion Settings mulai terlipat: hapus `index === 0`, `GROUP_LIMIT`, `name === firstGroup`, `i === 0`, dan buka-otomatis grup nonaktif; hanya pencarian yang membuka grup cocok; sapu sisa accordion di `components/settings/` dengan grep `useState(true)`/`defaultOpen`; `tool-list` dipakai juga di Knowledge, ikut terlipat), 11 (Enabled di atas, teks 49), 16 (pola gemini `AIza…` atau `AQ.[A-Za-z0-9_-]{20,}` di dua sisi + docs + test) | `providers-section.tsx`, `local-model-catalog.tsx`, `tool-list.tsx`, `key-import-dialog.tsx`, `provider_admin.py`, `docs/providers.md` |
| 25c.2 | No. 13: hapus cincin `:focus-visible`, `ring-*` aksen; ganti penanda sesuai T7 | `styles.css`, `ui/select.tsx`, `ui/checkbox.tsx`, `subagent-icon-picker.tsx` dkk. |
| 25c.3 | No. 2: modal code block `max-h` di bawah `--window-controls-h`; X sebagai `ToolbarButton` di toolbar (tanpa mengubah `ui/dialog.tsx` global); perbaikan sama di pratinjau diperluas | `chat-code-block.tsx`, `chat-file-preview-panel.tsx` |
| 25c.4 | No. 3: buang panel geser kanan + `ChatArtifactPanel`; semua pembuka (rail Files, artefak non-inline, kartu) → modal tengah T5 dengan aksi per jenis | `routes/chat.tsx`, `chat-file-preview-panel.tsx`, `lib/file-preview.ts`, hapus `chat-artifact-panel.tsx` |
| 25c.5 | No. 4, 6, 17: border rail 1 px/token; "Created by AI" dari `checkpointsApi.list` (`existed=false`); Changes inline, klik → modal 25c.4 | `session-rail.tsx`, `files-card.tsx`, `chat-file-changes.tsx`, `styles.css` (token border) |
| 25c.6 | No. 8: keluarkan pesan streaming dari Files; Background tasks menampilkan proses `process_manager` per `conversation_id` | `files-card.tsx`, `background-tasks-card.tsx`, `routers/activity.py` atau `/api/background` |
| 25c.7 🔒 | No. 9: `run_shell` memancarkan chip untuk berkas baru (`record_new_files`), kegagalan `_file_artifact` dicatat; cek loop tool provider lain | `tools_local.py`, `gemini_client.py`, `providers/openai_compat.py` |
| 25c.8 | No. 14: `IconButton` prop `tooltipSide`, header side chat `side="bottom"`, `collisionPadding` atas = strip jendela | `icon-button.tsx`, `ui/tooltip.tsx`, `chat-side-chat.tsx` |
| 25c.9 | Audit fase + rilis 1.12.1 | dokumen |
Gelombang: 25c.1 ∥ 25c.3 ∥ 25c.7 → 25c.2 (styles.css) ∥ 25c.8 → 25c.4 (setelah 25c.3) → 25c.5 (setelah 25c.4, styles.css setelah 25c.2) ∥ — → 25c.6 (setelah 25c.5, files-card sama) → 25c.9. Maks 3 serentak.

### Tambahan 25b.0 (bingkai kartu)
No. 7: kartu pertanyaan/izin/chip berkas `bg-card` (T10). No. 10: setelan Appearance `cardSize` (`data-card-size`, `APPEARANCE_FIELDS` + `theme-init.js` + `styles.css` + baris di `appearance-section.tsx`), bingkai `ChatBlock` dan skala teks kartu memakai variabel; grafik/diagram `text-[..px]` diganti token (T11).

### Tambahan Fase 28 (side chat) → nomor audit jadi 28.9
| Irisan | Isi |
|---|---|
| 28.0 ⏸ (diperluas) | ADR terminal tertanam (node-pty + `@xterm/xterm`, shell PowerShell/CMD/Git Bash/WSL bila terpasang, cwd, env tanpa kunci Works, batas proses) + tab browser `WebContentsView`; mockup T12–T14 sudah disetujui |
| 28.5 🔒 | Mesin terminal desktop: node-pty di main, IPC buka/tulis/ubah ukuran/tutup, dibersihkan saat tab/jendela tutup |
| 28.6 | + side chat: menu T12, tab terminal xterm |
| 28.7 🔒 | Tab browser Chromium di side chat (`WebContentsView`, bilah alamat, terpisah dari sesi Works) |
| 28.8 🔒 | Run code block = terminal di kartu (KC-2): kode ditulis ke berkas sementara, interpreter per bahasa, kartu izin seperti `run_shell`; Pyodide dibuang bila ADR setuju |
| 28.9 | Audit + rilis 1.13.1 (dulu 28.5) |

## Verifikasi
- Mockup: pemilik menyetujui tiap tab T1–T14 (item Orca); status dicatat.
- Dokumen: setiap no. 1–17 (kecuali 12) muncul tepat sekali di irisan 25c/25b.0/28 (grep nomor di bagian "Asal").
- Tidak ada dua irisan paralel di 25c yang menyentuh berkas sama (cek kolom Berkas).
- `test_docs_sync` dijalankan CI di PR dokumen (Planner tidak menjalankan test).
- PR dokumen dibuka setelah persetujuan; BERHENTI menunggu merge.
