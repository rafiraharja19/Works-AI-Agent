# Perbaikan CI UI: kerapuhan waktu `activity-interaksi.mjs`

- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-28 07:22 WIB (worker Antigravity `orca_session_id:095d795c`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fix-ci-activity-interaksi` di `D:\Works-AI-Agent\fix-ci-activity-interaksi`
- Langkah terakhir selesai: investigasi akar masalah + perbandingan pra/pasca PR #793 + penguatan `apps/desktop/test/activity-interaksi.mjs` + verifikasi lokal penuh (typecheck, lint, Vitest 234/234, desktop unit 89/89, 5/5 `activity-interaksi` pasca-fix, dan `chat-16-lanjut-interaksi`)
- Langkah berikutnya: commit, push cabang `fix-ci-activity-interaksi`, buka PR, pantau CI (`ci-ok`) sampai hijau, lalu kirim `worker_done`
- Menunggu: CI PR (`ci-ok`)
- Rujukan: CI run #1479 di `main` (run id `46084549373`, job `ui-desktop` id `140791012416`, sha `d040161f33d40ad7fb379d4fd67425e014244dfb`, merge PR #793 `fase-25d-1-dropdown`)

## Akar masalah
**Bukan regresi dari PR #793 (`fase-25d-1-dropdown`)**, melainkan **kerapuhan waktu (*timing flake*) pada skrip uji `apps/desktop/test/activity-interaksi.mjs`** (pola identik dengan perbaikan `chat-16-lanjut-interaksi.mjs` di PR #790 / [fix-ci-chat16.md](fix-ci-chat16.md)) saat dijalankan di runner CI `main` yang terbeban bersama dua shard backend paralel.

### Bukti
1. **Audit diff PR #793 (`d040161f`)**: hanya menambah token CSS (`--pop`, `--pop-hl`, `--radius-item`, `--text-micro`) dan menyelaraskan primitive `DropdownMenu`/`Select` beserta pemanggil menu dropdown. Tidak menyentuh `chat-composer.tsx`, `composer-editor.tsx`, `chat-store.ts`, `initChat()`, `startNewConversation()`, maupun `sendChatMessage()`.
2. **Audit log CI #1479 (job `140791012416`)**:
   - Pesan `Route error TypeError: bridge.getSettings is not a function` dan `[chat] failed to load the last conversation ApiError: Not found.` berasal dari **Vitest** (`23:52:22Z–23:53:27Z`, mock bridge parsial & tes 404), bukan dari `activity-interaksi` (yang mulai `23:53:51Z`).
   - Pada `activity-interaksi`: `23:54:04.413Z == tema dark ==` → `23:55:12.316Z GAGAL skrip berjalan tanpa galat — Error: stream tiruan tidak terpasang (window.__push tidak ada) untuk frame status; answered=undefined` (baris 160, dipanggil dari `suite` baris 235).
   - Selang waktu **67,9 detik** = reload + `sleep(800)` + `newChat()` (~3–7 dtk) + 5×4 dtk loop `Enter` di `sendMessage()` (20 dtk) + `waitFor(window.__push)` 20 dtk di `sendMessage()` + `waitFor(window.__push)` 20 dtk di `push()`. Kelima percobaan `Enter` meninggalkan `window.__sent.length === 0`.
3. **Empat celah waktu di `apps/desktop/test/activity-interaksi.mjs`**:
   - **Balapan `sleep(800)` + `newChat()` melawan `initChat()` (diulang 8× per tema = 16× per run)**: setelah `Page.reload` pada `#/chat`, `[data-composer-input]` sudah ada sebelum `initChat()` selesai memuat percakapan seed dari backend (`[data-chat-column] [id^=msg-]` + `[data-question-card]`). Di runner terbeban, `sleep(800)` + `sleep(700)` dapat selesai sebelum `initChat()` merender pesan seed, sehingga `!document.querySelector("[data-chat-column] [id^=msg-]")` bernilai `true` secara prematur. Saat `initChat()` selesai belakangan, percakapan seed dengan `[data-question-card]` menimpa sesi baru dan memblokir `Enter`.
   - **`click()` tanpa cek dimensi non-nol dan `Emulation.setFocusEmulationEnabled` tidak diaktifkan ulang pasca-reload**.
   - **`sendMessage()` tidak memverifikasi fokus/isi editor dan tidak mengetik ulang**: `Input.insertText` hanya dipanggil sekali sebelum loop 5× `Enter`. Bila fokus hilang pasca-reload atau `[data-question-card]` muncul, 5× `Enter` menekan editor kosong/terkunci tanpa pernah memulihkan keadaan atau melaporkan diagnostik.
   - **`installActivityStream()` / `installApprovalStream()` tidak mereset `window.__push = null` / `window.__close = null`**.
4. **Perbandingan lokal sebelum perbaikan**:
   - `main` pasca-#793 (`d040161f`): **5/5 lulus** (100/100 tiap run: 3 normal 98,1–103,1 dtk + 2 dengan beban 3× Python CPU-bound 99,8–99,9 dtk).
   - Commit tepat sebelum #793 (`9ff0a5ca`, worktree sementara terpisah): **2/2 lulus** (100/100 tiap run: 100,3 dtk & 100,8 dtk).
5. **Audit skrip `*-interaksi.mjs` lain yang memakai `window.__push` / `window.__ctl`**:
   - Dari 9 skrip yang memakai `__push`/`__ctl`, hanya 2 yang dijalankan di CI (`scripts/test-all.mjs`): `activity-interaksi.mjs` (diperbaiki di cabang ini) dan `chat-16-lanjut-interaksi.mjs` (sudah diperbaiki di #790).
   - Tujuh skrip manual/arsip lain (`explain-latar-interaksi.mjs`, `l3-4-tool-activity-interaksi.mjs`, `l5-3-baris-delegasi-interaksi.mjs`, `p11-2x-buram-kode-interaksi.mjs`, `p2-5-scroll-sidebar-interaksi.mjs`, `p6-6-subagen-interaksi.mjs`, `p7-10-sitasi-interaksi.mjs`) masih memakai jeda tetap `sleep(700..1500)` pasca-reload; sengaja tidak diubah karena tidak berjalan di CI dan bukan sumber kegagalan (menjaga perubahan minimal).

## Perbaikan
Hanya mengubah `apps/desktop/test/activity-interaksi.mjs` (tanpa mengubah kode aplikasi, tanpa mengubah workflow CI, tanpa menaikkan timeout secara buta):
1. `click(selectorExpr)`: menolak elemen dengan `width <= 0 || height <= 0`.
2. `installActivityStream()` & `installApprovalStream()`: reset `window.__push = null` dan `window.__close = null` saat pemasangan.
3. `resetToNewChat()` (menggantikan 8 blok duplikat di `suite()`): aktifkan ulang `Emulation.setFocusEmulationEnabled`, tunggu `document.readyState === "complete"` dan `[data-composer-input]` berdimensi non-nol, lalu tunggu kondisi nyata `initChat()` memuat pesan seed (`[data-chat-column] [id^=msg-]`) menggantikan jeda tetap `sleep(800)`, baru panggil `newChat()`.
4. `newChat()`: hingga 5 percobaan bergantian `Ctrl+N` dan klik tombol `New chat` di `nav[aria-label="Main"]`, menunggu kondisi nyata (`![data-chat-column] [id^=msg-] && ![data-question-card] && [data-composer-input]`) menggantikan `sleep(700)`.
5. `fillComposer(text)` + `sendMessage()`: pastikan `[data-question-card]` tidak terbuka, fokuskan `[data-composer-input]` hingga `document.activeElement` cocok, pastikan teks benar-benar terisi sebelum `Enter` (ketik ulang hanya saat `window.__sent.length === 0` dan teks belum ada), serta lempar galat berdiagnostik (`sent`, `hasPush`, `text`, `question`, `msgs`, `active`, `hash`) bila gagal membuka stream.

## Verifikasi lokal
- `npm run typecheck -w @works/ui`: **0 galat**.
- `npm run lint -w @works/ui`: **0 galat**.
- Vitest penuh (`npm run test -w @works/ui -- --maxWorkers=2`): **234/234 berkas, 1915/1915 tes lulus**.
- `npm test -w @works/desktop`: **89/89 lulus**.
- `apps/desktop/test/activity-interaksi.mjs`:
  - Sebelum perbaikan (`main` `d040161f`): **5/5 lulus** (100/100, 98,1–103,1 dtk); pra-#793 (`9ff0a5ca`): **2/2 lulus** (100/100, 100,3–100,8 dtk).
  - Sesudah perbaikan: **5/5 lulus** (100/100 tiap run: 3 normal 93,8–95,6 dtk + 2 beban 3× Python CPU-bound 80,0–95,8 dtk).
- `apps/desktop/test/chat-16-lanjut-interaksi.mjs`: **lulus** (exit 0, 66,9 dtk).
