# Audit Fase 25c dan Persiapan Rilis 1.12.1 (25c.9)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Tanggal audit: **2026-11-27**  
Head diaudit: `cc32b63b` (`main`, setelah seluruh PR 25c.1–25c.8 di-merge; terakhir PR #780).  
Auditor: Works Auditor (baca-saja terhadap kode produksi + uji Electron nyata) + Works Ops (dokumen dan berkas versi rilis 1.12.1).

## 1. Ringkasan Eksekutif & Status Gerbang Rilis

- **Verdik audit:** **LAYAK RILIS DENGAN CATATAN** — **0 Critical**, **0 High**, **1 Medium**, **5 Low**, **4 Info**.
- **Seluruh irisan Fase 25c (25c.1–25c.8)** telah ter-merge ke `main` (PR #772, #773, #774, #776, #777, #778, #779, #780) dan memenuhi kriteria **"Selesai bila"** pada [rencana-fase-25c.md](../design/rencana-fase-25c.md).
- **Audit keamanan khusus** (25c.7 chip berkas `run_shell`, 25c.6 rute `/api/background/processes` & `.../stop`, dan 25c.1 validasi kunci Gemini `AQ.`): **SEMUA LULUS** — isolasi `conversation_id`, penegakan `realpath` di dalam `cwd`, penolakan symlink/junction/`..`, penyensoran rahasia, dan pembatasan remote terverifikasi langsung pada kode dan tes.
- **Verifikasi Electron nyata T1–T9 pada tiga tema (`light`, `dark`, `tasku-light`):** **35/35 cek lulus**, 0 galat konsol, 0 horizontal scroll pada 1280×800 dan 720×800, warna latar tiga tema terkonfirmasi berbeda (`rgb(255, 255, 255)`, `rgb(28, 28, 30)`, `rgb(243, 236, 220)`). Bukti 28 tangkapan layar + laporan JSON tersimpan di `docs/status/komparasi/bukti/fase-25c-9/`.
- **Persiapan rilis 1.12.1 (langkah 1 `docs/PLAN.md` §7.2 saja):** versi di `apps/desktop/package.json` dan `package-lock.json` dinaikkan ke `1.12.1`, catatan rilis ditulis di [docs/releases/1.12.1.md](../releases/1.12.1.md), batas kepercayaan 25c.6 & 25c.7 dicatat di [services/agent/docs/security-model.md](../../services/agent/docs/security-model.md), serta indeks `docs/PLAN.md` dan `docs/design/works-design.md` Lampiran A §11 diperbarui. **Build paket (`npm run dist`), uji paket (`test:packaged`/`test:update-feed`), unggah R2 (`publish-update.mjs`), tag `v1.12.1`, dan GitHub Release BELUM dijalankan** — dipegang koordinator dan pemilik setelah PR ini di-merge.

---

## 2. Verifikasi Irisan 25c.1–25c.8 terhadap "Selesai bila"

| Irisan | PR | Status | Verifikasi terhadap "Selesai bila" & bukti |
|---|---|---|---|
| **25c.1** Accordion terlipat, Edit provider, kunci Gemini `AQ.` (no. 1, 11, 16; T1–T3) | #774 | **Lulus** | `providers-section.tsx`, `local-model-catalog.tsx`, `tool-list.tsx`, `knowledge/tools-card.tsx`: seluruh grup di Settings (`Models`, `Get Ollama models`, `Subagents › New profile › Tools`) dan `Knowledge › Tools` mulai terlipat (`aria-expanded="false"`); pencarian membuka grup cocok; progres unduhan Ollama tampil di judul grup. `ProviderForm` memindahkan sakelar `Enabled` ke baris paling atas dan teks batas kunci tambahan menjadi `(up to 49)`. `key-import-dialog.tsx:15` dan `provider_admin.py:148` memakai pola identik `AIza[0-9A-Za-z_-]{35}\|AQ\.[A-Za-z0-9_-]{20,}` (fullmatch); `AQ.` terdeteksi `"1 key found"` dan diterima backend (`test_key_pool`: 34/34 OK). |
| **25c.2** Fokus tanpa cahaya (no. 13, KC-1; T7 pilihan B) | #776 | **Lulus** | `styles.css` memakai `:focus, :focus-visible { outline: none; }`; cincin fokus biru, `.msg-highlight` outline, `input:focus-visible + [data-checkbox-box]`, `focus:border-accent` di Search settings, inline workaround `select.tsx`, dan `ring-offset-*` di `subagent-icon-picker.tsx` dihapus. Verifikasi grep `rg "focus-visible:ring\|outline: 2px solid var\(--accent\)" apps/ui/src` = **0 hasil**. Penyimpangan WCAG 2.4.7 yang disengaja dicatat di `works-design.md` §11, §14, Lampiran A §A6, dan §A11. |
| **25c.3** Code block diperluas tidak menutup tombol jendela (no. 2; T4) | #773 | **Lulus** | `chat-code-block.tsx` memakai `DialogPortal` + `DialogOverlay` + `DialogPrimitive.Content` (tanpa mengubah `ui/dialog.tsx` global) dengan `max-h-[calc(100vh-var(--window-controls-h)-16px)]`; tombol tutup `×` menjadi `ToolbarButton` di ujung kanan toolbar (`directBtns: 0`, `sameParent: true`). Di Electron nyata (`t4-{light,dark,tasku-light}-1280.png`), `top: 56px >= 48px` dan `bottom: 792px <= 800px`. Bingkai sama diterapkan pada `chat-file-preview-panel.tsx`. |
| **25c.4** Pratinjau berkas di tengah (no. 3; T5) | #778 | **Lulus** | `apps/ui/src/components/chat-artifact-panel.tsx` telah dihapus; grep `sheetOpen\|ChatArtifactPanel\|This visual can't be shown` di `apps/ui/src` = **0 hasil di kode produksi** (hanya 3 berkas tes penjaga regresi). `lib/file-preview.ts` (`openFilePreview`) dan `chat-file-preview-panel.tsx` menyatukan pembuka untuk PDF (navigasi halaman, Download, Open), Office (Copy text, Download, Open in app), Markdown/teks (Preview/Source, Copy, Download), gambar (zoom, Copy, Download), dan artefak (dirender penuh termasuk `Approach Options`, Copy, Export) dalam modal tengah berbingkai T4 (`top: 56px`, `hasSheet: false`). |
| **25c.5** Session rail (no. 4, 6, 17; T6) | #779 | **Lulus** | `styles.css` mendefinisikan `.border-rail` (`1px solid var(--border-strong)`) yang dipakai `InspectorCard` (`session-rail.tsx`). `files-card.tsx` memuat berkas `existed=false` dari `checkpointsApi.list` per `conversation_id` ke bagian `Created by AI` dan menyegarkan otomatis setelah `pending` selesai (`filesHasCreatedByAi: true`). `chat-file-changes.tsx` (`variant="card"`) merender daftar berkas inline dengan `FileTypeIcon`, badge `New`, `+N`/`−M`, dan `Undo all`; klik berkas membuka modal tengah 25c.4 lewat `lib/checkpoint-preview.ts`. |
| **25c.6** Background tasks (no. 8; T6 keadaan latar) | #780 | **Lulus** | `files-card.tsx` bersih dari bagian `"Processing"` saat streaming (`filesHasProcessing: false`). `services/agent/routers/background.py:112-124` menambah `GET /api/background/processes` dan `POST /api/background/processes/{process_id}/stop` dengan isolasi `conversation_id` dan `kind == "shell"`. `background-tasks-card.tsx` menampilkan proses `run_shell` berjalan (`Loader2`, perintah mono, durasi `tabular-nums`, tombol `Stop`) dan menghilangkannya saat selesai. `test_background_processes_api` 3/3 OK, `test_route_inventory` 3/3 OK. |
| **25c.7 🔒** Chip berkas setelah `run_shell` (no. 9; T8) | #772 | **Lulus** | `tools_local.py` (`record_new_files`, `_file_artifact`, `_shell_artifacts`, `_do_shell`), `artifact_tools.py` (`build_tool_artifacts`), `gemini_client.py:1051-1054,1222-1230`, dan `resume_response.py:232-235` memancarkan satu event `__artifact__` per berkas baru hasil `run_shell` dan mencatat kegagalan `_file_artifact` ke log `WARNING` tanpa isi/nama berkas. Diuji end-to-end hingga render chip Electron nyata (`t8-{light,dark,tasku-light}-1280.png`: `Kalkulator_Advance_Python.pdf · PDF · 41.4 KB · Open · Preview`). `test_shell_file_artifact_25c7`: 20 tes (18 lulus, 2 skip symlink non-admin). |
| **25c.8** Tooltip side chat di bawah (no. 14; T9) | #777 | **Lulus** | `icon-button.tsx` menambah prop `tooltipSide` (bawaan tetap `top`), `ui/tooltip.tsx:17-34` menyetel `collisionPadding.top` mengikuti `--window-controls-h` (48 px), dan tombol header `chat-side-chat.tsx` serta `side-chat-layout-menu.tsx` memakai `tooltipSide="bottom"`. Di Electron nyata (`t9-{light,dark,tasku-light}-1280.png`), `data-side="bottom"`, `btnBottom: 141`, `tipTop: 143–144` (`>= 48`). |

---

## 3. Audit Keamanan Khusus Fase 25c (Verifikasi Langsung pada Kode)

### 3.1 Chip berkas `run_shell` (25c.7) — **LULUS**
- **Penolakan symlink, junction, dan `..` (realpath di dalam `cwd`):**
  - `services/agent/tools_local.py:1009-1015` (`snapshot_dir`): melewati tautan lewat `permissions_module.is_link_like(entry.path)` (`os.path.islink(path) or os.path.isjunction(path)` di `permissions.py:296-298`), menelusuri dengan `follow_symlinks=False`, kedalaman ≤ 2 (`SCAN_MAX_DEPTH = 2`), maks 500 entri (`SCAN_MAX_ENTRIES = 500`).
  - `services/agent/tools_local.py:1038` (`record_new_files`): menyaring `not permissions_module.is_protected(p) and permissions_module.stays_inside(p, cwd)` (`os.path.commonpath([os.path.realpath(path), os.path.realpath(root)]) == os.path.realpath(root)` di `permissions.py:301-307`), maks 50 (`SCAN_MAX_NEW`).
  - `services/agent/tools_local.py:1110-1115` (`_shell_artifacts`): memeriksa `resolve_path(str(path), "read")` (menegakkan `allowed_folders`, `work_folder`, `forbidden_reason`, dan `is_secret_filename`), lalu memanggil `_file_artifact(path, cwd)`.
  - `services/agent/tools_local.py:1088-1090` (`_file_artifact`): menolak `is_link_like(path)` maupun `not stays_inside(path, root)` sehingga tautan langsung, folder junction ke luar `cwd`, dan jalur `..` semuanya tertolak.
- **Daftar putih ekstensi, batas ukuran, rahasia, dan kondisi eksekusi:**
  - `tools_local.py:1068-1073,1084-1085`: hanya ekstensi pada `_SHELL_ARTIFACT_EXTENSIONS` (dokumen, data, gambar, audio, video, zip; tanpa `.exe`/`.ps1`/`.bat`/`.hta`/`.reg`/`.jar`/`.js`/`.html`/`.svg`/`.pem`/`.sqlite`/`.log`) dan nama non-sensitif (`_SENSITIVE_NAME`: `credential|secret|passw|token|private|\.env`) yang lolos; maks 5 kartu (`MAX_SHELL_ARTIFACTS = upload_limits.MAX_FILES_PER_MESSAGE`).
  - `tools_local.py:1091-1095`: satu panggilan `open(path, "rb")` dengan `handle.read(limit + 1)` menegakkan batas 10 MB (`MAX_UPLOAD_FILE_BYTES`) saat membaca.
  - `tools_local.py:1509` & `executor.py:56-57`: kartu hanya dibuat bila `created and result.ok and not env` (`exit_code == 0`, tidak timeout, dan tanpa `secrets`).
  - `tools_local.py:1089,1094,1098`: log `WARNING` hanya mencatat alasan/jenis galat (`type(exc).__name__`), tanpa nama atau isi berkas.
- **Isolasi `conversation_id` penyimpanan & penyajian:**
  - `tools_local.py:1096` memanggil `storage_utils.upload_ai_generated_file(run_context.current().conversation_id, data, extension.lower())` → menyimpan salinan pada `ai-generated/<conversation_id>/<uuid>.<ext>` (atau `incognito` bila `conversation_id is None`, `storage_utils.py:75-86`).
  - `routers/files.py:19-40`: penyajian `/api/files/{path}` memvalidasi awalan `_SERVED_ROOTS`, `blob_path(path)` (menolak traversal), serta mengirim header `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, dan `Cache-Control: private, no-store`.
- **Pencabutan kunci internal sebelum dikirim ke model:** `gemini_client.py:1051,1222` dan `resume_response.py:234` membuang `"__artifact__"` sebelum hasil tool dikembalikan ke model dan memancarkan tiap kartu valid lewat `artifact_tools.build_tool_artifacts`.
- **Bukti uji:** `test_shell_file_artifact_25c7` (20 tes: 18 lulus, 2 skip symlink non-admin; junction Windows, `..`, luar `cwd`, izin baca, ukuran besar, allowlist, nama sensitif, secrets, log privacy semuanya lulus) + `test_files_route` (2/2 OK).

### 3.2 Rute proses latar `/api/background/processes` (25c.6) — **LULUS**
- **Isolasi `conversation_id` & jenis proses:**
  - `services/agent/routers/background.py:56-63,112-115`: `GET /api/background/processes` mewajibkan query `conversation_id` (`min_length=1, max_length=100`), memanggil `process_manager.list_processes(conversation_id, scoped=True)`, lalu **menyaring eksplisit ulang** `info is None or info.kind != "shell" or info.conversation_id != conversation_id`. Penjagaan ganda ini penting karena `process_manager.visible_to` (`process_manager.py:385-387`) meloloskan `info.conversation_id is None` — penyaringan di router menutup celah tersebut sehingga proses tanpa pemilik, proses percakapan lain, dan proses `kind="agent"` tidak pernah bocor.
  - `services/agent/routers/background.py:32-36,118-124`: `POST /api/background/processes/{process_id}/stop` memakai `StopProcessBody` dengan `ConfigDict(extra="forbid")` (`conversation_id` wajib 1–100 karakter) dan menolak `404 not_found` seragam bila `info is None or info.kind != "shell" or info.conversation_id != body.conversation_id`, sehingga tidak ada akses lintas percakapan maupun kebocoran keberadaan id asing.
- **Penyensoran rahasia & pembatasan akses jarak jauh:**
  - `routers/background.py:42-53`: `_process_public` menyensor `command` lewat `redact_values(redact_secrets(str(view["command"])), info.secret_values)` dan tidak mengembalikan `cwd`, `secret_values`, maupun buffer keluaran mentah.
  - `services/agent/remote_access.py:37-59`: `/api/background/processes` dan `/api/background/processes/{id}/stop` **tidak masuk daftar putih `ALLOWED`**, sehingga ditolak `403 not_available_remotely` dari web-remote.
- **Bukti uji:** `test_background_processes_api` (3/3 OK), `test_remote_access` (29/29 OK), `test_route_inventory` (3/3 OK).

### 3.3 Validasi kunci Gemini `AQ.` (25c.1) — **LULUS**
- `services/agent/provider_admin.py:148` dan `apps/ui/src/components/settings/key-import-dialog.tsx:15` memakai pola regex linear yang persis sama (`AIza[0-9A-Za-z_-]{35}|AQ\.[A-Za-z0-9_-]{20,}`, fullmatch) tanpa backtracking berbahaya; impor tetap atomik lewat `secret_store.atomic()` tanpa membocorkan nilai kunci. **Bukti uji:** `test_key_pool` 34/34 OK.

---

## 4. Checklist `docs/design/works-design.md` §13 (Semua Berkas UI 25c)

Audit menyeluruh terhadap seluruh 23 berkas UI produksi yang diubah pada Fase 25c (`git diff 6b3ceff0..HEAD -- apps/ui/src`, mencakup `styles.css`, `routes/chat.tsx`, `routes/settings.tsx`, `chat-code-block.tsx`, `chat-file-changes.tsx`, `chat-file-preview-panel.tsx`, `chat-file-result.tsx`, `chat-office-preview.tsx`, `chat-side-chat.tsx`, `icon-button.tsx`, `side-chat-layout-menu.tsx`, `inspector/background-tasks-card.tsx`, `inspector/files-card.tsx`, `inspector/session-rail.tsx`, `knowledge/tools-card.tsx`, `settings/key-import-dialog.tsx`, `settings/local-model-catalog.tsx`, `settings/providers-section.tsx`, `settings/subagent-icon-picker.tsx`, `ui/checkbox.tsx`, `ui/select.tsx`, `ui/tool-list.tsx`, `ui/tooltip.tsx`):

| # | Pertanyaan Checklist `works-design.md` §13 | Jawab | Bukti verifikasi |
|---|---|---|---|
| 1 | Hanya satu primary di permukaan ini? | **Ya** | Tidak ada penambahan tombol primary baru di seluruh 25c; dialog Edit provider dan Import keys masing-masing punya satu primary di footer (`Save`, `Import N key`); kartu rail dan modal pratinjau memakai `secondary`/`plain`. |
| 2 | Baris ≤ 2 tombol? | **Ya** | Baris proses Background tasks (1 tombol `Stop`), baris Changes (klik baris + 1 tombol `Undo all` di footer), baris Files (klik baris + menu `⋯`). |
| 3 | Semua warna dari token §2, tidak ada hex lepas? | **Ya** | `npm run lint -w @works/ui` 0 galat; grep pola terlarang (`text-[Npx]`, `rounded-[`, `z-[`, `transition-all`, `font-bold`) di seluruh 23 berkas = 0 temuan. |
| 4 | Ukuran huruf hanya dari skala §3? | **Ya** | Seluruh perubahan memakai `text-caption`, `text-footnote`, `text-callout`, `text-body`, `text-headline`. |
| 5 | Radius dan garis dari §4? | **Ya** | Memakai `rounded-control`/`rounded-lg`/`rounded-xl`, `border-hairline`/`border-hairline-strong`, dan utilitas baru `.border-rail` (`1px solid var(--border-strong)`) khusus kartu rail sesuai T6. |
| 6 | Bayangan hanya pada benda melayang? | **Ya** | `shadow-popover` hanya pada modal (`chat-code-block.tsx`, `chat-file-preview-panel.tsx`) dan dialog; kartu datar tanpa bayangan. |
| 7 | Keadaan kosong, memuat, gagal, nonaktif ada? | **Ya** | Kartu rail kosong disembunyikan; spinner saat memuat/mengunduh/proses berjalan; toast/callout galat saat gagal; tombol submit/Stop nonaktif saat sibuk. |
| 8 | Gelap dan 720 px benar? | **Ya** | Terverifikasi di Electron nyata pada 3 tema (`light`, `dark`, `tasku-light`), 1280×800 dan 720×800 dengan `0` horizontal scroll (`hasil.json`). |
| 9 | Keyboard dan pembaca layar menjangkau semuanya? | **Ya (dengan penyimpangan visual KC-1)** | Urutan fokus, `Esc` penutup modal, `aria-expanded`, `role="dialog"`, `aria-modal`, `role="progressbar"`, dan `role="tooltip"` utuh. Cincin fokus visual dihapus tanpa penanda pengganti secara disengaja atas keputusan pemilik 2026-11-27 (WCAG 2.4.7, KC-1 / §14). |
| 10 | Teks mengikuti §10? | **Ya** | Bahasa Inggris sentence case, kata kerja pada tombol (`Stop`, `Undo all`, `Import 1 key`, `Preview`), satuan konsisten (`41.4 KB`, `29s`). Catatan minor placeholder T3: lihat `L-25c-3`. |
| 11 | Komponen bersama dipakai (bukan `<button>` mentah)? | **Ya** | Memakai `Button`, `IconButton`, `ToolbarButton`, `UnstyledButton`, `SegmentedControl`, `Badge`, `Switch`, `InspectorCard`, `FeatureBoundary`; grep `<select` mentah di 23 berkas = 0 (hanya komentar JSDoc di `ui/select.tsx:8`). |

---

## 5. Komparasi Tangkapan Layar Electron Nyata vs Mockup (T1–T9, Tiga Tema)

Seluruh tangkapan layar diambil pada build aktual `apps/ui/dist` dari `main` (`cc32b63b`) terhadap backend terisolasi (`WORKS_DATA_DIR`, `NO_PROXY=127.0.0.1,localhost`) dan disimpan di `docs/status/komparasi/bukti/fase-25c-9/` (ringkasan geometri: `hasil.json`, **35/35 cek lulus**):

| Tab Mockup | Irisan | Bukti Electron (`docs/status/komparasi/bukti/fase-25c-9/`) | Hasil perbandingan vs `docs/design/mockup-fase-25c.html` |
|---|---|---|---|
| **T1** Accordion terlipat | 25c.1 | `t1-light-1280.png`, `t1-dark-1280.png`, `t1-tasku-light-1280.png` | **Sesuai.** Grup `Google Gemini (2 models)` pada kartu `Models` mulai terlipat (`aria-expanded="false"`) di tiga tema. (Keadaan cari, Subagents Tools, dan Knowledge Tools juga terverifikasi di bukti 25c.1.) |
| **T2** Edit provider | 25c.1 | `t2-light-1280.png`, `t2-dark-1280.png`, `t2-tasku-light-1280.png` | **Sesuai.** Sakelar `Enabled` berada di baris paling atas sebelum `ID`; keterangan `Extra keys (rotation)` tertulis `(up to 49)` di ketiga tema. |
| **T3** Import keys (`AQ.`) | 25c.1 | `t3-light-1280.png`, `t3-dark-1280.png`, `t3-tasku-light-1280.png` | **Sesuai (catatan minor `L-25c-3`).** Kunci `AQ.Ab8RN6Kq3sVxH2mPz0LwYc9TfEeJu4Gi7DnB1oQx2` langsung terdeteksi `"1 key found"` dan tombol `Import 1 key` aktif di ketiga tema. |
| **T4** Code block diperluas | 25c.3 | `t4-light-1280.png`, `t4-dark-1280.png`, `t4-tasku-light-1280.png` | **Sesuai.** Modal `kalkulator.py` 60 baris berhenti pada `top: 56px` (8 px di bawah strip jendela 48 px) hingga `bottom: 792px`; tombol `×` menjadi `ToolbarButton` sejajar & sewarna di ujung kanan toolbar dengan pemisah tipis (`directBtns: 0`). |
| **T5** Pratinjau berkas tengah | 25c.4 | `t5-light-1280.png`, `t5-dark-1280.png`, `t5-tasku-light-1280.png`, `t5-artifact-light-1280.png` | **Sesuai.** Modal tengah berbingkai T4 (`top: 56px`, `bottom: 788px`), tanpa panel geser kanan (`hasSheet: false`) dan tanpa `"This visual can't be shown."`. PDF memuat `Page 1 / 2`, `−`, `+`, `Download`, `Open`, `×`; artefak `Approach Options` dirender penuh dengan `Copy` dan `Export`. |
| **T6** Session rail | 25c.5, 25c.6 | `t6-light-1280.png`, `t6-dark-1280.png`, `t6-tasku-light-1280.png` | **Sesuai (catatan `L-25c-5`, `I-25c-1`).** Semua kartu rail memiliki garis 1 px `.border-rail` tegas di ketiga tema; `Changes` inline (`2 files · +63 −1`, `README.md +3 −1`, `kalkulator.py New +60`, `Undo all`); `Background tasks` (`1 running`, spinner, `python -m http.s…`, durasi, `Stop`); `Files` (`Created by AI (2)`, `kalkulator.py`, `Approach Options`, bersih dari `"Processing"`). |
| **T7** Fokus tanpa cahaya | 25c.2 | `t7-light-1280.png`, `t7-dark-1280.png`, `t7-tasku-light-1280.png` | **Sesuai T7 pilihan B (KC-1).** Kolom `Search settings` dalam keadaan fokus (`activeElement` cocok, kursor aktif) menampilkan `outlineStyle: "none"`, `boxShadow: "none"`, dan warna border tetap di ketiga tema. |
| **T8** Chip berkas `run_shell` | 25c.7 | `t8-light-1280.png`, `t8-dark-1280.png`, `t8-tasku-light-1280.png` | **Sesuai.** Kartu berkas yang dihasilkan langsung oleh pipeline `tools_local._do_shell` nyata tampil di chat sebagai `Kalkulator_Advance_… · PDF · 41.4 KB · [Open] [Preview]` pada ketiga tema (kontras latar kartu `bg-card` direncanakan di 25b.0 / T10). |
| **T9** Tooltip side chat | 25c.8 | `t9-light-1280.png`, `t9-dark-1280.png`, `t9-tasku-light-1280.png` | **Sesuai.** Hover tombol `+` (`New side chat`) di header Side Chat memunculkan tooltip tepat di bawah tombol (`data-side="bottom"`, `btnBottom: 141`, `tipTop: 143–144`), jauh di bawah strip tombol jendela 48 px. |

---

## 6. Daftar Temuan Terbuka Berperingkat

Tidak ada temuan **Critical** maupun **High**. Seluruh temuan hanya dicatat (tidak diperbaiki di PR 25c.9).

| ID | Tingkat | Sumber / Lokasi | Deskripsi | Rute tindak lanjut |
|---|---|---|---|---|
| **M-25c-1** | **Medium** | `services/agent/chat_pipeline/resume_response.py:231-235` (PR #772 pertanyaan terbuka #4) | **Jalur resume izin kedaluwarsa belum punya unit test khusus.** `resume_response.py:232-235` memancarkan `local_artifacts` lewat `build_tool_artifacts` dan menyalin `local_result` tanpa `"__artifact__"`, tetapi belum ada tes otomatis yang mengeksekusi jalur `local_result` berisi `"__artifact__"` pada `resume_response.py`. | `Works Backend`: tambahkan 1 unit test terfokus pada jalur `local_source` di `test_shell_file_artifact_25c7.py` atau `test_resume_parity.py`. |
| **L-25c-1** | **Low** | `apps/ui/src/components/panel-resize-handle.tsx`, `apps/ui/src/hooks/use-panel-width.ts` (PR #778 Temuan lain) | **Kode mati sisa penghapusan panel geser kanan (25c.4).** Setelah `ChatArtifactPanel` dan `sheetOpen` dihapus di 25c.4, kedua berkas ini tidak lagi diimpor modul mana pun (`rg "PanelResizeHandle\|usePanelWidth" apps/ui/src` hanya mengembalikan definisinya sendiri). | `Works UI`: hapus kedua berkas mati pada irisan kebersihan terpisah. |
| **L-25c-2** | **Low** | `apps/ui/src/components/settings/diagnostics-section.tsx:167`, `chat-artifact-table.tsx`, `chat-calc.tsx`, `chat-calc-tools.tsx`, `chat-history-search-modal.tsx` (PR #776 Temuan lain) | **Sisa sorotan `ring-2` non-fokus dan `focus:border-accent` khusus (di luar lingkup 25c.2).** `diagnostics-section.tsx:167` memakai `ring-2 ring-ring` untuk sorotan kartu deep-link `?section=diagnostics&highlight=developer` (bukan fokus keyboard), sedangkan 4 input khusus masih memakai `focus:border-accent` (serupa `.input-field:focus`). | Opsional (`Works UI`): seragamkan bila pemilik ingin menghapus seluruh border fokus aksen dan `ring-2` deep-link. |
| **L-25c-3** | **Low** | `apps/ui/src/components/settings/key-import-dialog.tsx:178` | **Paritas teks minor pada dialog Import keys (T3).** Placeholder untuk provider Gemini masih tertulis `"AIza…"` tanpa menyebut `"AQ.…"`, dan teks petunjuk `"Works accepts both Gemini key forms: AIza… and AQ.…."` dari mockup T3 belum ditampilkan. Fungsi validasi dan impor `AQ.` sudah bekerja penuh. | Opsional (`Works UI`): perbarui placeholder dan satu kalimat petunjuk di `key-import-dialog.tsx`. |
| **L-25c-4** | **Low** | `services/agent/routers/background.py:118-124` | **Aksi `POST /api/background/processes/{process_id}/stop` belum menulis baris `audit_log`.** Konsisten dengan `cancel_background` (`L96-101`); pembuatan proses `run_shell` awal sudah tercatat di `audit_log` (`tools_local.py:1525`). Isolasi `conversation_id` dan `kind="shell"` lulus penuh. | Opsional (`Works Backend`): tambah `audit.record` saat pengguna menghentikan proses latar dari UI bila jejak hentian manual dibutuhkan. |
| **L-25c-5** | **Low** | `apps/ui/src/components/inspector/background-tasks-card.tsx:73` vs `mockup-fase-25c.html` T6 (`st="done"`) | **Perbedaan minor mockup T6 keadaan `done` vs "Selesai bila" 25c.6.** Mockup T6 memuat keadaan `st="done"` (`✓ pip install reportlab · exit 0`), sedangkan implementasi menyembunyikan proses selesai mengikuti kriteria "Selesai bila" rencana 25c.6 ("hilang saat selesai"). | Tidak perlu tindakan kecuali pemilik menginginkan riwayat proses selesai tetap tampil sesaat. |
| **I-25c-1** | **Info** | `apps/ui/src/styles.css` (`.border-rail`), `session-rail.tsx` (PR #779 Temuan lain) | **Pembulatan DPI 125% Windows pada border rail 1 px.** Chromium di Windows DPI 125% melaporkan `getComputedStyle(...).borderTopWidth` sebesar `0.8px` (1 device pixel = `1 / 1.25`) untuk `border: 1px solid`, meningkat dari `0.4px` sebelumnya dan tampak tegas secara visual di ketiga tema. | Informasi saja (perilaku normal Chromium sub-pixel Windows). |
| **I-25c-2** | **Info** | `services/agent/tools_local.py:1068-1116`, `docs/status/fase-25c-7.md:33-39` (PR #772 pertanyaan terbuka #1–#3) | **Konfirmasi risiko sisa dan parameter 25c.7 untuk pemilik:** (1) allowlist `_SHELL_ARTIFACT_EXTENSIONS` hanya mencakup dokumen/data/gambar/audio/video/zip (`.py`/`.html`/`.log` tidak dapat chip, tetap ada di folder kerja & Files); (2) batas 10 MB (`MAX_UPLOAD_FILE_BYTES`) & 5 kartu (`MAX_FILES_PER_MESSAGE`) memakai konstanta unggahan yang sudah ada; (3) jendela TOCTOU sempit antara cek `is_link_like`/`stays_inside` (`L1088`) dan `open(path, "rb")` (`L1091`) diterima karena Windows tanpa `O_NOFOLLOW` dan hanya melibatkan proses pengguna sendiri. | Menunggu konfirmasi pemilik bila ingin mengubah allowlist atau batas terpisah untuk artefak shell. |
| **I-25c-3** | **Info** | `docs/design/works-design.md` §11, §14, Lampiran A §A6 & §A11 (25c.2 / KC-1) | **Penyimpangan WCAG 2.4.7 yang disengaja.** Cincin fokus dihapus di semua elemen tanpa penanda pengganti atas keputusan eksplisit pemilik 2026-11-27 (T7 pilihan B). | Sudah terdokumentasi di `works-design.md`. |
| **I-25c-4** | **Info** | `services/agent/test_shell_file_artifact_25c7.py:128-148` | **2 tes symlink dilewati di Windows non-admin.** `os.symlink` membutuhkan hak administrator atau Windows Developer Mode, sehingga 2 dari 20 tes di-skip secara lokal. Penolakan tautan dan keluar-folder tetap teruji aktif lewat `test_junction_to_outside_folder_is_not_a_card`, `test_dotdot_escape_is_not_a_card`, dan `test_path_outside_cwd_passed_to_shell_artifacts_is_dropped`. | Informasi saja (junction Windows berjalan tanpa hak admin). |

---

## 7. Bukti Pemeriksaan & Pengujian pada Sesi Audit (2026-11-27)

Seluruh pengujian backend dijalankan dengan isolasi `WORKS_DATA_DIR=D:\Works-AI-Agent\fase-25c-9-audit-rilis\.tmp-works-data` dan `NO_PROXY=127.0.0.1,localhost`:

| Pemeriksaan / Suite | Hasil | Catatan |
|---|---|---|
| `run_offline_tests.py -k test_docs_sync` | **4/4 OK** | Sinkronisasi modul, rute, env, dan tautan indeks dokumen lulus |
| `run_offline_tests.py -k test_route_inventory` | **3/3 OK** | Kontrak OpenAPI termasuk `/api/background/processes*` sinkron |
| `run_offline_tests.py -k test_key_pool` | **34/34 OK** | Termasuk validasi & impor kunci Gemini `AQ.` (25c.1) |
| `run_offline_tests.py -k test_shell_file_artifact_25c7` | **20 tes (18 OK, 2 skip, 0 gagal)** | 2 skip symlink non-admin; junction, `..`, allowlist, secrets, log privacy lulus |
| `run_offline_tests.py -k test_background_processes_api` | **3/3 OK** | Isolasi `conversation_id`, `kind="shell"`, 404 lintas percakapan, redaksi rahasia |
| `run_offline_tests.py -k test_remote_access` | **29/29 OK** | `/api/background/processes*` tidak terbuka di web-remote |
| `run_offline_tests.py -k test_files_route` | **2/2 OK** | Penyajian `ai-generated/` dengan `blob_path` dan header keamanan |
| `npm run typecheck -w @works/ui` | **Lulus (0 galat)** | TypeScript bersih |
| `npm run lint -w @works/ui` | **Lulus (0 galat)** | Token & aturan lint UI bersih |
| `npm test -w @works/desktop` | **89/89 OK** | Seluruh unit test Electron/IPC/menu/tema lulus |
| `npm run build -w @works/ui` | **Lulus (5,85 s)** | Bundle aktual `apps/ui/dist` dipakai untuk verifikasi Electron |
| Verifikasi Electron nyata T1–T9 (3 tema) | **35/35 cek lulus** | 0 galat konsol, 0 horizontal scroll (1280 & 720), bukti di `docs/status/komparasi/bukti/fase-25c-9/` |
| Cek akhir baris Python (LF) pada 10 berkas 25c | **Lulus (0 CRLF)** | Seluruh berkas `.py` yang diubah di Fase 25c ber-LF |
| Grep invarian 25c.2 & 25c.4 di `apps/ui/src` | **Lulus (0 sisa kode produksi)** | 0 `focus-visible:ring`, 0 `outline: 2px solid var(--accent)`, 0 `ChatArtifactPanel`, 0 `"This visual can't be shown."` |
