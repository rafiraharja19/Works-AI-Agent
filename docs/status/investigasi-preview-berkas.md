# Investigasi bug modal pratinjau berkas (blinking & PDF tampil sebagai Diff)

- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 21:57 WIB (worker Antigravity `orca_session_id:40a87e43`, Gemini 4 Neon High — Works Debugger)
- Branch / worktree: `fix-preview-berkas-investigasi` di `D:\Works-AI-Agent\fix-preview-berkas-investigasi`
- Langkah terakhir selesai: investigasi kode menyeluruh (`graphify`, `rg`, baca kode UI + backend) dan reproduksi terfokus untuk kedua gejala (Python + ReportLab 5.0.1 & Vitest jsdom) selesai; laporan temuan dan usulan perbaikan ditulis
- Langkah berikutnya: tinjau temuan dan putuskan 2 opsi desain (§6), lalu pecah dan kerjakan irisan perbaikan pada cabang terpisah
- Menunggu: keputusan pemilik (opsi pratinjau checkpoint biner tanpa `FileArtifact` & bentuk tampilan diff checkpoint)
- Rencana disetujui: belum (tahap investigasi saja)
- Bahan: laporan pemilik 2026-11-27 (`Kalkulator_Advance_Python.pdf` buatan `run_shell` + ReportLab pada modal 25c.4 / rail 25c.5 / kartu berkas 25c.7)

## 1. Ringkasan eksekutif

Kedua gejala yang dilaporkan saling berkaitan erat dan telah direproduksi secara deterministik:

1. **Gejala 2 (PDF tampil sebagai blok `Diff` berisi byte `%PDF-...` hijau + toolbar `Download`/`Copy`/`Request revision`):**
   Terjadi karena **dua cacat berantai**:
   - **(2A — Gagal mendeteksi biner pada endpoint diff checkpoint):** `rollback.diff_for()` (`services/agent/rollback.py:118-130`) hanya memeriksa keberadaan byte NUL (`b"\x00"`) di 8.192 byte pertama. PDF buatan ReportLab (header ASCII + stream zlib FlateDecode pendek) sering **tidak mengandung `0x00` sama sekali**, sehingga `diff_for()` menandainya `binary: False`, mendekode paksa byte PDF dengan `utf-8` (`errors="replace"`), dan menghasilkan unified diff `--- a/kalkulator_advance_python.pdf`, `+++ b/kalkulator_advance_python.pdf`, `@@ -1,N +0,0 @@`, `-%PDF-...`. UI (`apps/ui/src/lib/checkpoint-preview.ts:38-49, 122-138`) membalik `-` menjadi `+` (baris hijau) sambil membiarkan header `@@ -1,N +0,0 @@` utuh, lalu membungkusnya ke `artifact: { type: "document" }` yang merender `ChatArtifactDocument` (toolbar `Download` / `Copy` / `Request revision` + path dalam backtick + blok `Diff`).
   - **(2B — Jatuh ke jalur fallback diff karena tidak ada `FileArtifact` yang cocok atau ketiadaan jalur baca berkas checkpoint):** `openCheckpointInPreview()` (`apps/ui/src/lib/checkpoint-preview.ts:88-102`) hanya membuka `FilePreviewModal` bila `findMatchingFileArtifact(entries, file.path)` menemukan artifact `type="file"` di pesan chat. Bila `match === null`, ia langsung jatuh ke `checkpointsApi.diff(file.id)` tanpa melihat jenis berkas (`previewKind`) dan tanpa endpoint pratinjau isi berkas checkpoint. Di backend sendiri ada beberapa celah nyata yang membuat baris `checkpoints` (`existed=0`) tercatat tetapi `FileArtifact` hilang atau tidak dipancarkan (multi-pause `resumable_state`, `quality_gate` repair pass, overwrite pada `run_shell` kedua / `exit_code != 0`, dan `scan_new_files` pada `execute_code`/`run_skill_script`).

2. **Gejala 1 (Isi kartu pratinjau berkedip dan menyegarkan diri sendiri berulang):**
   Terjadi akibat **kombinasi dua penyebab di UI**:
   - **(1A — Unmount/remount `<CodeBlock>` pada setiap render `ChatArtifactDocument`):** `ChatArtifactDocument` (`apps/ui/src/components/chat-artifact-document.tsx:138-164`) meneruskan `remarkPlugins={[remarkGfm, remarkMath]}` (array baru tiap render) dan `components={{ h1(...), code(...), pre(...) }}` (objek dan fungsi komponen baru tiap render) ke `<ReactMarkdown>`. Setiap re-render membuat React melihat tipe komponen `code` & `pre` berubah, sehingga seluruh `<CodeBlock>` dan `<CodeView>` di-**unmount dan di-remount** (state tema `useCodeTheme`, highlight Shiki async, `ResizeObserver` overflow, dan posisi gulir semuanya ter-reset). Komponen Markdown lain di repo (`chat-markdown.tsx:267,333-451` dan `explain-rich-text.tsx:41`) sudah men-memo `components` dan memakai konstanta modul untuk `remarkPlugins`; hanya `ChatArtifactDocument` yang belum.
   - **(1B — Polling 4 detik memicu 2× `setState` tanpa syarat di `chat-store`):** `BotPage` (`apps/ui/src/routes/chat.tsx:322`) mengaktifkan `startConversationStatusSync()` (`apps/ui/src/lib/chat-store.ts:836-870`) dengan `STATUS_POLL_MS = 4000`. Setiap 4 detik, `refreshConversationList()` (`apps/ui/src/lib/chat-store.ts:735-769`) memanggil `setState` **dua kali** (baris 747 untuk `conversations`, baris 761 untuk `activeConversation`) **tanpa membandingkan apakah data berubah**. Karena `BotPage` (`apps/ui/src/routes/chat.tsx:130, 161`) berlangganan penuh ke `useChatStore()`, setiap 4 detik `BotPage` → `ChatFilePreviewPanel` → `ArtifactPreviewModal` → `ChatArtifactDocument` re-render dua kali berturut-turut, memicu siklus unmount→polos→highlight Shiki→remount berulang di mata pengguna.

---

## 2. Akar masalah terperinci (berkas:baris)

### Gejala 1 — Isi kartu pratinjau berkedip & menyegarkan diri sendiri

| Lapisan | Lokasi (`berkas:baris`) | Mekanisme |
|---|---|---|
| Remount komponen (penyebab langsung kedipan) | `apps/ui/src/components/chat-artifact-document.tsx:138-164` | `<ReactMarkdown>` menerima `remarkPlugins={[remarkGfm, remarkMath]}` dan `components={{ h1(...), code(...), pre(...) }}` inline. Setiap re-render menghasilkan identitas fungsi baru untuk `pre` dan `code`, sehingga React menghancurkan (`unmount`) `<CodeBlock>`/`<CodeView>` lama dan membuat instans baru (`remount`). |
| Reset tema & highlight async saat remount | `apps/ui/src/lib/use-code-theme.ts:41-49`, `apps/ui/src/components/code-view.tsx:118-135`, `apps/ui/src/components/chat-code-block.tsx:680-689` | Instans baru `<CodeView>` mulai dengan `theme = null` (latar/warna fallback `--code-bg`) dan `highlighted = null` (teks polos) sebelum `loadCodeTheme()` dan `highlightCode()` (Shiki async) selesai, serta `inlineOverflow` reset dari `false` → `true`. Siklus ini menghasilkan kedipan warna, latar, dan gulir. |
| Pemicu re-render berkala (tiap 4 detik, 2×/siklus) | `apps/ui/src/lib/chat-store.ts:747-761`, `apps/ui/src/lib/chat-store.ts:836-870`, `apps/ui/src/routes/chat.tsx:130, 161, 322, 979-986` | `startConversationStatusSync()` memanggil `refreshConversationList()` tiap `STATUS_POLL_MS = 4000`. `refreshConversationList()` selalu membuat objek `state` baru via `setState` di baris 747 dan 761 walau `conversations` dan `activeConversation` identik. `BotPage` berlangganan seluruh `useChatStore()`, sehingga me-re-render `ChatFilePreviewPanel` (dengan prop inline `onSend={(text) => void send(text)}`) dan `ChatArtifactDocument` 2× tiap 4 detik saat idle (dan lebih cepat lagi saat streaming aktif). |

**Catatan pemeriksaan jalur lain:**
- `FilePreviewModal` (`apps/ui/src/components/chat-file-preview-panel.tsx:316-383`) juga ikut re-render karena memanggil `useChatStore()` (baris 329), tetapi `useEffect` pengunduhan blob memakai deps `[attempt, file.fileId, file.storagePath, kind, loader]` yang stabil selama `file` sama, sehingga `<iframe src={blobUrl#page=...}>` PDF pada jalur `FilePreviewModal` tidak me-reload. Namun menghilangkan `setState` no-op di `refreshConversationList()` tetap penting agar seluruh pohon `BotPage` dan `FilePreviewModal` tidak re-render sia-sia tiap 4 detik.
- `ChatMarkdown` (`apps/ui/src/components/chat-markdown.tsx:267,333-451`) dan `ExplainRichText` (`apps/ui/src/components/explain-rich-text.tsx:41`) sudah stabil karena memakai konstanta modul untuk `remarkPlugins` dan `useMemo`/konstanta untuk `components`.

---

### Gejala 2 — PDF tidak divisualisasikan sebagai PDF, melainkan blok kode `Diff`

#### A. Mengapa PDF menghasilkan blok `Diff` persis seperti laporan pemilik
1. **Deteksi biner terlalu sempit (`services/agent/rollback.py:118-119`):**
   ```python
   if b"\x00" in current[:8192] or b"\x00" in restored[:8192]:
       return {"diff": None, "binary": True, "truncated": False}
   ```
   Tidak memeriksa ekstensi/MIME biner (`.pdf`, `.png`, `.docx`, `.xlsx`, `.zip`, dll.), tidak memeriksa *magic bytes* (`%PDF-`, `\x89PNG`, `PK\x03\x04`, dsb.), dan tidak memeriksa validitas UTF-8 (baris 122-123 langsung memakai `.decode("utf-8", errors="replace")` yang diam-diam menelan byte biner menjadi U+FFFD ``). PDF buatan ReportLab umumnya berawal ASCII (`%PDF-1.3` / `%PDF-1.4`) dengan stream FlateDecode kecil yang tidak memuat byte `0x00` di 8 KB pertama (bahkan di seluruh berkas).
2. **Nama berkas menjadi huruf kecil di header diff (`services/agent/rollback.py:120` → `services/agent/tools_local.py:1443-1449` → `services/agent/store/audit.py:67-69`):**
   `_display_path(Path(path))` memanggil `audit.normalize(str(path))` (`os.path.normcase(...)`), yang di Windows mengecilkan seluruh jalur menjadi `c:\users\user\downloads\kalkulator_advance_python.pdf`, lalu `os.path.relpath(...)` menghasilkan `kalkulator_advance_python.pdf` → header diff `--- a/kalkulator_advance_python.pdf` dan `+++ b/kalkulator_advance_python.pdf`.
3. **Header `@@ -1,99 +0,0 @@` dan baris tambahan hijau (`services/agent/rollback.py:109, 121-128` → `apps/ui/src/lib/checkpoint-preview.ts:38-49`):**
   Karena checkpoint berkas baru memiliki `existed = 0`, `restored = b""` (0 baris) dan `current` memiliki `N` baris (mis. 99 baris), sehingga `difflib.unified_diff` menghasilkan `@@ -1,99 +0,0 @@` dengan seluruh baris diawali `-`. Di UI, `invertRestoreDiff()` mengubah prefix `-` menjadi `+` (baris hijau `+%PDF-1.4 ...`), tetapi membiarkan header `@@ -1,99 +0,0 @@` tidak dibalik.
4. **Dibungkus sebagai `ChatArtifactDocument` (`apps/ui/src/lib/checkpoint-preview.ts:122-138` → `apps/ui/src/components/chat-artifact-document.tsx:95-165`):**
   `openCheckpointInPreview()` membangun konten markdown:
   ````markdown
   `C:\Users\user\Downloads\Kalkulator_Advance_Python.pdf`

   ```diff
   ...
   ```
   ````
   lalu memanggil `openFilePreview({ kind: "artifact", artifact: { type: "document", title: name, content: body } })`. Modal merender `ArtifactPreviewModal` → `ChatArtifactDocument`, yang memasang toolbar **Download / Copy / Request revision** di atas, path dalam backtick, dan blok kode **Diff**.
5. **Efek samping di kartu Changes rail (`apps/ui/src/components/chat-file-changes.tsx:158-166`):**
   Karena `GET /api/checkpoints/{id}/diff` mengembalikan `binary: false` dengan `diff` berisi 99 baris, `countDiffLines()` juga menghitung dan menampilkan `+99` palsu pada baris PDF di kartu `Changes` rail.

#### B. Mengapa `openCheckpointInPreview` jatuh ke jalur fallback diff (`match === null`)
Di `apps/ui/src/lib/checkpoint-preview.ts:88-102`, klik berkas pada kartu `Files` ("Created by AI", `apps/ui/src/components/inspector/files-card.tsx:261`) atau kartu `Changes` (`apps/ui/src/components/chat-file-changes.tsx:231`) memanggil `openCheckpointInPreview(file, { entries })`. Fungsi ini hanya membuka `FilePreviewModal` bila `findMatchingFileArtifact(entries, file.path)` menemukan `artifact.type === "file"` di `messages[].artifacts`.

Sementara jalur `run_shell` normal pada satu kali jalan bersih memang menghasilkan `FileArtifact` (terverifikasi), ada **lima jalur nyata di backend** di mana baris `checkpoints` (`existed=0`) tercatat untuk berkas baru, tetapi `FileArtifact` tidak tersedia di `artifactEntries`:

1. **Multi-pause dalam satu giliran (`services/agent/chat_pipeline/stream_response.py:632-692`, `services/agent/chat_pipeline/resume_response.py:275-315`):**
   Bila `run_shell` (atau `write_file`) membuat berkas → mencatat checkpoint `existed=0` dan memancarkan `("__artifact__", FileArtifact)`, lalu sebelum giliran berakhir model memanggil tool lain yang menjeda (`__paused__`, mis. persetujuan kedua atau `ask_user_question`), `resumable_state` hanya menyimpan `partial_text` dan `tool_activity` — **tidak menyimpan artifact yang sudah dipancarkan sebelum jeda**. Saat resume terakhir menyimpan pesan, `FileArtifact` hilang dari `messages.artifacts`, sedangkan baris `checkpoints` tetap ada.
2. **Repair pass pada quality gate (`services/agent/quality_gate.py:1140-1192, 1267-1268`):**
   `gated_agentic_stream` mengumpulkan `("__artifact__", ...)` per pass di `artifact_sets`, tetapi di baris 1267 hanya memancarkan `artifact_sets[-1]`. Bila pass pertama menjalankan `run_shell` (menghasilkan `FileArtifact`) lalu `repair` pass berjalan (merevisi teks tanpa memanggil `run_shell` lagi), `artifact_sets[-1]` kosong (`[]`) sehingga seluruh `FileArtifact` pass pertama terbuang.
3. **`run_shell` gagal parsial (`exit_code != 0`) lalu ditimpa pada run berikutnya (`services/agent/tools_local.py:1038, 1537, 1548`):**
   `record_new_files()` berjalan sebelum pengecekan `result.ok`, sehingga berkas yang sempat tertulis sebelum proses gagal tetap masuk `checkpoints` (`existed=0`) tanpa `_shell_artifacts`. Ketika `run_shell` berikutnya dijalankan ulang dan menimpa berkas yang sama, berkas sudah ada di `before` (`p not in before` bernilai `False`), sehingga `created` kosong dan tidak ada `FileArtifact` baru. (Kondisi serupa terjadi pada berkas lama yang dibuat sebelum Fase 25c.7.)
4. **`execute_code` dan `run_skill_script` (`services/agent/tools_local.py:880, 1297-1308`, `services/agent/tools_skills.py:225`):**
   `scan_new_files()` memanggil `record_new_files(tool, cwd, before)` tanpa mengisi `created` dan tanpa memanggil `_shell_artifacts` — berkas masuk `checkpoints` (`existed=0`) dan tampil di rail, tetapi tidak pernah punya `FileArtifact`.
5. **Ketiadaan jalur baca konten checkpoint untuk pratinjau (`services/agent/routers/checkpoints.py`, `apps/ui/src/lib/checkpoint-preview.ts:92-138`):**
   Checkpoint hanya menyediakan `GET /api/checkpoints/{id}/diff`, tidak ada `GET /api/checkpoints/{id}/content`, dan `openCheckpointInPreview()` tidak memeriksa `previewKind(name)` sebelum memanggil `checkpointsApi.diff()`. Sehingga **semua** skenario tanpa `FileArtifact` (termasuk berkas hasil `run_shell` yang dibatasi oleh batas 10 MB / 5 kartu / `secrets` yang disengaja, maupun percakapan sebelum 25c.7) otomatis jatuh ke jalur diff dokumen.

---

## 3. Bukti reproduksi terfokus (tanpa mengubah kode produksi)

Seluruh reproduksi dijalankan di worktree ini menggunakan data terisolasi (`:memory:` + `tempfile.TemporaryDirectory()`, `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`; tidak ada berkas produksi atau `%APPDATA%\Works\works.db` yang disentuh).

### 3.1 Reproduksi Gejala 2A — PDF ReportLab nyata lolos cek biner `rollback.diff_for`
Menjalankan Python `.venv` (`reportlab 5.0.1`) untuk membuat `Downloads/Kalkulator_Advance_Python.pdf` nyata, mencatatnya via `checkpoints.record_created`, lalu memanggil `rollback.diff_for(cp_id)`:
```text
size: 1737 nul_in_8192: False nul_in_all: False
binary: False truncated: False reason: None
total_diff_lines: 77
LINE: '--- a/kalkulator_advance_python.pdf'
LINE: '+++ b/kalkulator_advance_python.pdf'
LINE: '@@ -1,74 +0,0 @@'
LINE: '-%PDF-1.3'
LINE: '-% ReportLab Generated PDF document (opensource)'
LINE: '-1 0 obj'
LINE: '-<<'
LINE: '-/F1 2 0 R /F2 3 0 R'
```
Hasil cocok persis dengan gejala di laporan pemilik: `binary: False`, header huruf kecil `--- a/kalkulator_advance_python.pdf`, hunk `@@ -1,N +0,0 @@`, dan byte `%PDF-...` mentah.

### 3.2 Reproduksi Gejala 2B — Jalur hilangnya `FileArtifact` di backend
1. **`_do_shell` + ReportLab (overwrite):**
   - Run 1 (berkas baru): `normal_run_shell_has_artifact: True` (`storage_path: ai-generated/c1/<uuid>.pdf`).
   - Run 2 (menimpa `Kalkulator_Advance_Python.pdf` yang sudah ada): `overwrite_run_shell_has_artifact: False`.
2. **`quality_gate.gated_agentic_stream` dengan repair pass:**
   - Pass 1 memancarkan `("__artifact__", {"type": "file", "name": "Kalkulator_Advance_Python.pdf"})`, lalu gagal cek keras dan masuk pass `repair`.
   - Hasil akhir: `quality_gate_repair_artifacts: []` (artifact berkas dari pass 1 terbuang).

### 3.3 Reproduksi Gejala 1 & 2 di UI (Vitest jsdom)
Menjalankan 3 skenario uji sementara (langsung dihapus setelah selesai; 3/3 lulus dalam 223 ms):
1. **Gejala 1a (`ChatArtifactDocument` unmount/remount):** Merender `<ChatArtifactDocument artifact={artifact} />` lalu memicu parent `setState` dengan referensi `artifact` identik → elemen `<pre data-code-view>` sebelum re-render terputus dari DOM (`preBefore.isConnected === false`) dan diganti elemen baru (`preAfter !== preBefore`).
2. **Gejala 1b (`refreshConversationList` no-op `setState`):** Memanggil `refreshConversationList()` dua kali berturut-turut dengan data `listConversations` dan `getConversation` yang identik → subscriber `useChatStore()` tetap re-render setiap panggilan (`after2 > after1 > before`).
3. **Gejala 2 (alur penuh `openCheckpointInPreview` → `ChatFilePreviewPanel`):** Membuka checkpoint PDF `C:\Users\user\Downloads\Kalkulator_Advance_Python.pdf` dengan `entries: []` dan payload `diffData` dari `rollback.diff_for` → modal menampilkan tombol `Request revision`, teks backtick `C:\Users\user\Downloads\Kalkulator_Advance_Python.pdf`, dan `<pre data-code-view>` berisi `--- a/kalkulator_advance_python.pdf`, `@@ -1,2 +0,0 @@`, serta `+%PDF-1.3`.

---

## 4. Usulan jalur perbaikan (irisan, lapisan, perkiraan berkas, tes)

Disarankan dipecah menjadi **2–3 irisan kecil** yang independen dan mudah diuji:

### Irisan 1 — Hilangkan kedipan modal pratinjau & re-render polling sia-sia (UI)
- **Lapisan:** UI (`apps/ui/src`)
- **Perubahan:**
  1. `apps/ui/src/components/chat-artifact-document.tsx`: pindahkan `[remarkGfm, remarkMath]` ke konstanta modul (`DOCUMENT_MARKDOWN_PLUGINS`), bungkus `files` dan objek `components` (`h1`, `code`, `pre`) dalam `useMemo` (mengikuti pola `chat-markdown.tsx:267,333-451`), dan bungkus `ChatArtifactDocument` dengan `memo`.
  2. `apps/ui/src/lib/chat-store.ts`: di `refreshConversationList()` (L747 & L761), hindari memanggil `setState` bila daftar `conversations` dan `activeConversation` ekuivalen secara dangkal/field (atau gabungkan jadi satu perbandingan sebelum emit), sehingga polling 4 detik saat idle tidak me-re-render seluruh `BotPage`.
  3. (Opsional ringan) `apps/ui/src/routes/chat.tsx` & `apps/ui/src/components/chat-file-preview-panel.tsx`: stabilkan callback `onSend` atau `memo` pada `ArtifactPreviewModal`/`ChatFilePreviewPanel`.
- **Tes:**
  - Unit Vitest: re-render parent `ChatArtifactDocument` tidak memutus `<pre data-code-view>` (`preAfter === preBefore`, `isConnected === true`); `refreshConversationList()` dengan data identik tidak memicu re-render `useChatStore()`.
  - Uji Electron nyata: buka modal pratinjau dokumen/diff dan biarkan >10 detik (>2 siklus poll 4 dtk) pada 3 tema — pastikan 0 remount DOM `<pre data-code-view>` dan posisi gulir tetap utuh.

### Irisan 2 — Perbaiki deteksi biner diff checkpoint & cegah hilangnya `FileArtifact` (Backend)
- **Lapisan:** Backend (`services/agent`)
- **Perubahan:**
  1. `services/agent/rollback.py` (`diff_for`): perkuat deteksi biner selain `b"\x00" in buf[:8192]`:
     - Cek ekstensi biner dikenal (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.ico`, `.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`, `.zip`, `.gz`, `.tar`, `.7z`, `.rar`, `.mp3`, `.wav`, `.m4a`, `.ogg`, `.mp4`, `.webm`, `.mov`, `.exe`, `.dll`, `.pyd`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.sqlite`, `.db`) dan *magic bytes* umum (`%PDF-`, `\x89PNG\r\n\x1a\n`, `\xff\xd8\xff`, `PK\x03\x04`, `GIF87a`/`GIF89a`, `RIFF`, `\x1f\x8b`, `SQLite format 3\x00`).
     - Cek validitas UTF-8 ketat pada sampel awal (mis. 8.192 byte pertama, dengan potongan aman di batas multibyte) atau rasio karakter kontrol non-whitespace, sehingga berkas biner tanpa NUL tidak pernah didekode paksa dengan `errors="replace"`.
     - (Opsional kosmetik) pertahankan ejaan asli nama berkas pada header `fromfile`/`tofile` di `_display_path` atau `diff_for` agar tidak tercetak huruf kecil semua di Windows.
  2. `services/agent/quality_gate.py`: pada `gated_agentic_stream`, pertahankan artifact hasil efek samping tool (`type in ("file", "audio", "image")` atau pisahkan artifact tool dari artifact render teks) lintas pass `repair` agar tidak terbuang saat `repair` berjalan.
  3. `services/agent/chat_pipeline/stream_response.py` & `services/agent/chat_pipeline/resume_response.py`: simpan artifact yang sudah terakumulasi sebelum `__paused__` di `resumable_state` (mis. `earlier_artifacts`) dan gabungkan kembali pada `finalize` agar `FileArtifact` dari `run_shell`/`write_file` sebelum jeda kedua tidak hilang.
  4. (Opsional sesuai keputusan pemilik) tambah `GET /api/checkpoints/{checkpoint_id}/content` di `services/agent/routers/checkpoints.py` + `services/agent/rollback.py` dengan seluruh penjagaan keamanan 25c.7 (`_resolve`, anti symlink/junction, verifikasi `fstat`/`samestat`, batas ukuran `MAX_UPLOAD_FILE_BYTES`, header `nosniff` + `CSP: sandbox` + `no-store`) agar berkas biner di checkpoint tetap dapat dipratinjau di `FilePreviewModal` walau tidak punya salinan `ai-generated/`.
- **Tes:**
  - `services/agent/test_rollback.py`: tes PDF buatan ReportLab (tanpa `\x00`) mengembalikan `{"diff": None, "binary": True, "truncated": False}`; tes berkas teks UTF-8 (termasuk emoji/non-ASCII) tetap menghasilkan diff normal.
  - `services/agent/test_quality_gate.py` & `test_resume_parity.py`: tes `FileArtifact` bertahan setelah repair pass dan setelah multi-pause `__paused__`.
  - Jika `GET /api/checkpoints/{id}/content` ditambahkan: tes izin, TOCTOU/symlink/junction, batas 10 MB, dan header keamanan.

### Irisan 3 — Perbaiki jalur pratinjau berkas checkpoint di UI (`checkpoint-preview.ts`)
- **Lapisan:** UI (`apps/ui/src`)
- **Perubahan:**
  1. `apps/ui/src/lib/checkpoint-preview.ts` (dan `apps/ui/src/components/chat-file-preview-panel.tsx` jika memakai endpoint konten checkpoint):
     - Bila `match === null` dan berkas berjenis pratinjau visual (`pdf`, `image`, `docx`, `xlsx`, `csv`, `pptx`, `audio`, `video`): arahkan ke `FilePreviewModal` memakai `GET /api/checkpoints/{id}/content` (Opsi A1) **atau** tampilkan kartu fallback berkas biner tanpa memanggil diff / tanpa tombol `Request revision` (Opsi A2).
     - Untuk diff berkas teks yang memang perlu diff: perbaiki header hunk pada `invertRestoreDiff()` (`@@ -old +new @@` dibalik selaras dengan tanda baris) dan, bila disetujui pemilik (§6 Keputusan B), tampilkan lewat komponen diff/modal khusus tanpa toolbar `Download (Markdown/PDF/Word)` dan `Request revision` milik `ChatArtifactDocument`.
- **Tes:**
  - Unit Vitest baru `apps/ui/src/lib/checkpoint-preview.test.ts`: verifikasi klik PDF di `FilesCard`/`Changes` saat `match !== null` maupun `match === null`, serta `invertRestoreDiff` pada hunk header.
  - Uji Electron nyata (light, dark, tasku-light; 1280×800 & 720×800): klik berkas PDF hasil `run_shell` dari chat chip dan dari rail `Files`/`Changes` → tampil `<iframe>` PDF + kontrol `Page N / M`, `Download`, `Open`, tanpa `Diff`, tanpa `Request revision`, dan tanpa kedipan selama >10 detik.

---

## 5. Risiko & hal yang perlu diperhatikan

1. **Keamanan bila menambah `GET /api/checkpoints/{id}/content`:** endpoint ini membaca berkas langsung dari disk (bukan salinan terisolasi `ai-generated/`). Wajib memakai pengecekan izin `_resolve(row["path"])`, daftar ekstensi/MIME aman atau `Content-Security-Policy: sandbox` + `X-Content-Type-Options: nosniff` (sama seperti `routers/files.py:39`), penolakan symlink/junction & verifikasi pasca-`open` (pola `fix-25c-7-hardening`), dan batas 10 MB. Jangan mengubah `_SHELL_ARTIFACT_EXTENSIONS` maupun batas 10 MB / 5 kartu.
2. **Deteksi UTF-8 pada berkas teks non-ASCII / Windows-1252:** jika deteksi biner di `rollback.diff_for` memakai cek UTF-8 ketat, berkas teks berbahasa Indonesia/emoji yang valid UTF-8 tetap aman, tetapi berkas teks lama berenkode Latin-1/Windows-1252 bisa ikut dianggap biner. Periksa bahwa sampel 8 KB tidak memotong di tengah urutan multibyte UTF-8 (strip 1–3 byte continuation akhir sebelum `.decode("utf-8")`) agar tidak terjadi *false positive* pada berkas UTF-8 panjang.
3. **Pengujian `chat-store.ts`:** mengubah `refreshConversationList()` agar melewati `setState` saat data identik bisa memengaruhi tes yang mengandalkan `conversationsLoaded: true` saat awal — pastikan `setState` tetap dijalankan bila `!state.conversationsLoaded` atau ada perubahan field mana pun (`id`, `title`, `updated_at`, `ai_status`, `unread`, `pinned`, `archived`, `active_leaf_id`).
4. **Halaman `ChatArtifactDocument` yang memakai `CodeBlock` di luar modal:** perbaikan `useMemo` di `ChatArtifactDocument` otomatis juga menghilangkan kedipan pada artifact `document` inline di kolom chat saat percakapan di-poll setiap 4 detik.

---

## 6. Keputusan desain yang memerlukan persetujuan pemilik

1. **Keputusan A — Pratinjau berkas biner (PDF/gambar/Office) di rail `Files`/`Changes` ketika salinan `ai-generated/` tidak ada (`match === null`):**
   - **Opsi A1 (Rekomendasi):** Tambah endpoint baca-saja terproteksi `GET /api/checkpoints/{id}/content` agar klik PDF/gambar/Office di rail tetap menampilkan pratinjau visual penuh (`FilePreviewModal` dengan penampil PDF `<iframe>`, `Page`, `Download`, `Open`) bahkan untuk riwayat lama, hasil overwrite `run_shell`, atau hasil `execute_code`.
   - **Opsi A2 (Minimal):** Tidak menambah endpoint baru; cukup perbaiki hilangnya `FileArtifact` di backend + perbaiki deteksi biner `diff_for`, dan untuk checkpoint biner tanpa `FileArtifact` tampilkan layar informasi berkas biner dengan tombol `Open` (aplikasi OS) tanpa memanggil diff.
2. **Keputusan B — Tampilan diff berkas teks dari rail `Changes`/`Files`:**
   - **Opsi B1 (Rekomendasi):** Tampilkan diff checkpoint dengan modal/view diff khusus (menggunakan `ChatDiffView` + aksi `Copy`/`Open` yang relevan), tanpa toolbar dokumen AI (`Download Markdown/PDF/Word` & `Request revision`) yang tidak relevan untuk diff berkas.
   - **Opsi B2:** Pertahankan `ChatArtifactDocument` (hanya memperbaiki bug remount dan header `invertRestoreDiff`).
