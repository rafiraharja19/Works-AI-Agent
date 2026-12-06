# Perbaikan CI UI: kerapuhan waktu `chat-16-lanjut-interaksi.mjs`

- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 23:05 WIB (worker Antigravity `orca_session_id:4a1963e3`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fix-ci-chat16` di `D:\Works-AI-Agent\fix-ci-chat16`
- Langkah terakhir selesai: investigasi akar masalah + perbandingan pra/pasca PR #788 + penguatan `apps/desktop/test/chat-16-lanjut-interaksi.mjs` + verifikasi lokal (Vitest, typecheck, lint, desktop unit test, 5/5 `chat-16-lanjut-interaksi`, dan `fix-preview-kedip-interaksi`)
- Langkah berikutnya: commit, push cabang `fix-ci-chat16`, buka PR, pantau CI (`ci-ok`) sampai hijau, lalu kirim `worker_done`
- Menunggu: CI PR (`ci-ok`)
- Rujukan: CI run #1469 di `main` (run id `46024287924`, job `ui-desktop` id `140591682164`, sha `bb5cb927ce5a66a08fafe5c07b603eff13353965`)

## Akar masalah
**Bukan regresi dari PR #788 (`fix-preview-kedip`)**, melainkan **kerapuhan waktu (*timing flake*) pada skrip uji `apps/desktop/test/chat-16-lanjut-interaksi.mjs`** (baris 94–122) saat dijalankan pada runner CI yang terbeban (di `main`, dua shard backend berjalan paralel bersama `ui-desktop`).

### Bukti
1. **Audit diff PR #788 (`c15b7c14`)**: hanya mengubah memoize `ChatArtifactDocument`, memoize `ArtifactPreviewModal`, `handlePreviewSend` (untuk `ArtifactPreviewModal`, bukan `ChatComposer`), dan pembanding field `sameConversationRow`/`sameConversationList` di `refreshConversationList()` (`apps/ui/src/lib/chat-store.ts`). Tidak menyentuh `ChatComposer`, `sendChatMessage`, `initChat`, maupun `startNewConversation`.
2. **Analisis log CI #1469 (job `140591682164`)**:
   - `15:29:33.911Z == light · 1280 ==`
   - `15:30:24.284Z GAGAL pesan terkirim (stream terkendali terbuka)` (selang **50,37 detik** = ~5 dtk reload+`sleep(900)`+`newChat()` + 5×5 dtk retry `Enter` + 20 dtk `waitFor`)
   - `15:30:44.353Z GAGAL tidak ada galat skrip — Error: stream tiruan tidak terpasang (window.__ctl null) untuk frame todo_update`
   - Kelima percobaan `Enter` meninggalkan `window.__sent === 0`.
3. **Tiga celah waktu pada `chat-16-lanjut-interaksi.mjs` baris 94–122**:
   - **Balapan `sleep(900)` + `newChat()` melawan `initChat()`**: setelah `Page.reload` pada `#/chat`, `[data-composer-input]` langsung ada di tampilan landing sebelum `initChat()` selesai memuat percakapan seed dari backend. Di runner terbeban, `sleep(900)` + `sleep(700)` bisa selesai sebelum `[id^=msg-]` dirender atau saat `Ctrl+N` belum tereksekusi, sehingga `!document.querySelector("[data-chat-column] [id^=msg-]")` bernilai `true` secara prematur. Saat `initChat()` selesai belakangan, percakapan seed dengan `[data-question-card]` (`answerTarget`) atau `treeBusy` menimpa sesi baru dan membajak/memblokir `Enter` (tidak memanggil `POST /api/chat/stream`).
   - **`click` + `Input.insertText` tanpa verifikasi fokus/isi dan tanpa pengetikan ulang**: `click()` tidak memeriksa ukuran elemen `width > 0 && height > 0`, dan `Input.insertText("buat rencana")` tidak memverifikasi `document.activeElement` maupun isi `[data-composer-input]`. Bila `Input.insertText` hilang pasca-reload, loop 5× `Enter` menekan `Enter` pada editor kosong tanpa pernah mengisi ulang teks.
   - **Kurang diagnostik**: saat `pesan terkirim` gagal, skrip tidak mencetak status `window.__sent`, `window.__ctl`, isi editor, `[data-question-card]`, dan `activeElement`.
4. **Reproduksi lokal sebelum perbaikan**:
   - `main` pasca-#788 (`3a597688`): **5/5 lulus** tanpa beban (~67,5 dtk/run) + **3/3 lulus** dengan 3 proses Python CPU-bound paralel (~67,5 dtk/run) — total **8/8 lulus**.
   - Commit tepat sebelum #788 (`215d27c2`): **2/2 lulus** (~67,8 dtk/run).

## Perbaikan
Hanya menyentuh `apps/desktop/test/chat-16-lanjut-interaksi.mjs` (tanpa mengubah kode aplikasi, tanpa menaikkan timeout secara buta):
1. `click(selectorExpr)`: menolak elemen dengan `width <= 0 || height <= 0`.
2. `suite(theme)`: aktifkan ulang `Emulation.setFocusEmulationEnabled`, tunggu `[data-composer-input]` memiliki ukuran non-nol, lalu tunggu kondisi nyata `initChat()` memuat pesan seed (`[data-chat-column] [id^=msg-]`) menggantikan jeda tetap `sleep(900)`.
3. `newChat()`: tunggu kondisi nyata (`![data-chat-column] [id^=msg-] && ![data-question-card] && [data-composer-input]`) menggantikan `sleep(700)`, dengan fallback klik tombol `New chat` di `nav[aria-label="Main"]` bila `Ctrl+N` belum membersihkan percakapan.
4. `fillComposer(text)` + loop kirim: pastikan `[data-question-card]` tidak terbuka, fokuskan `[data-composer-input]` hingga `document.activeElement` cocok, pastikan teks `"buat rencana"` benar-benar terisi di editor sebelum `Enter` (ketik ulang hanya saat `window.__sent === 0` dan teks belum ada), serta tambahkan detail diagnostik bila `pesan terkirim` gagal.

## Verifikasi lokal
- `npm run typecheck -w @works/ui`: 0 galat.
- `npm run lint -w @works/ui`: 0 galat.
- Vitest terfokus (`chat-artifact-document.test.tsx`, `chat-store-list.test.ts`): lulus penuh.
- Vitest penuh (`npm run test -w @works/ui -- --maxWorkers=2`): **232/232 berkas, 1901/1901 tes lulus**.
- `npm test -w @works/desktop`: 89/89 lulus.
- `apps/desktop/test/chat-16-lanjut-interaksi.mjs` pasca-perbaikan: **5/5 lulus** (3 normal + 2 dengan 3 proses Python CPU-bound paralel, ~65,3–65,7 dtk/run, 20/20 OK tiap run).
- `apps/desktop/test/fix-preview-kedip-interaksi.mjs`: lulus penuh (3 tema `light`/`dark`/`tasku-light`, 0 remount, 0 console/page error).
