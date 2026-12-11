# 25.9 UI daftar kunci dan impor (UI, asal D1)
- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai; siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 (worker Antigravity, Gemini 4 Neon Medium)
- Branch / worktree: fase-25-9-ui-daftar-kunci di D:\Works-AI-Agent\fase-25-9-ui-daftar-kunci
- Langkah terakhir selesai: implementasi daftar kunci pool per provider di `keys-section.tsx` (status Ready / Ready · in use / Cooling down · Ns / Disabled dengan titik status, hint `…abcd`, jumlah panggilan & token ringkas, 8 baris lalu `Show all N keys`, callout saat semua kunci kena batas, `Import keys` & `Reset cooldowns`, menu `⋯` berisi `Remove…` dengan `ConfirmDialog`, hitung mundur 1 detik tanpa `aria-live`), sheet `Import keys` di `key-import-dialog.tsx` (pratinjau langsung sesuai pola 25.6, batas 50, pembersihan state segera saat selesai/tutup, penanganan galat `409 key_limit` / `413` tanpa membocorkan nilai kunci), pembaruan `settings-api.ts`, `describe-error.ts`, dan `works-design.md` Lampiran A §11, Vitest (`keys-section.test.tsx`, `primary-buttons.test.ts`, `design-tokens.test.ts`, seluruh folder `settings`, `describe-error.test.ts`, `settings-api.test.ts`), `test_docs_sync` (4/4), serta uji interaksi Electron nyata (`25-9-keys-pool-interaksi.mjs`: 22/22 lulus, terang & gelap, 720/1280/1920, bukti di `docs/status/komparasi/bukti/fase-25-9/`).
- Langkah berikutnya: merge `origin/main` bila ada pembaruan, commit (`RAFI RAHARJA`), cek `gh run list --status in_progress`, push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge).
- Menunggu: CI PR (`ci-ok`) setelah push
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` §2 (D1/KB-1), §3, §4, §5 baris 25.9; `docs/design/mockup-fase-25-34.html` tab D1

## Pertanyaan terbuka / Temuan lain
- **Disable satu kunci:** rencana 25.9 dan mockup tab D1 menyebut menu `⋯` per kunci berisi `Disable` dan `Remove…`, namun kontrak backend 25.6 tidak menyediakan endpoint untuk menonaktifkan satu kunci (hanya `POST /api/providers/{id}/keys/reset` untuk mengaktifkan ulang semua kunci provider). Atas arahan koordinator (2026-11-26), irisan 25.9 tetap murni UI tanpa mengubah `services/agent/`: menu `⋯` per kunci menampilkan `Remove…` (`ConfirmDialog`), sedangkan `Reset cooldowns` dan `Re-enable keys` memakai `POST /keys/reset`. Aksi `Disable` per kunci dicatat sebagai kandidat irisan backend kecil terpisah menunggu keputusan pemilik.
- **Pola `Extra keys (rotation)` di `providers-section.tsx`:** teks deskripsi lama di `ProviderForm` masih menulis `(up to 7)` sementara backend 25.6 menaikkan batas ke 49 kunci tambahan (total 50). Tidak diubah di 25.9 agar tidak menyentuh `providers-section.tsx` di luar lingkup.

## Ringkasan uji lokal
- `npm run typecheck -w @works/ui`: lulus (0 galat).
- `npm run lint -w @works/ui`: lulus (0 galat).
- Vitest `src/components/settings/` (`--maxWorkers=2`): seluruh berkas lulus termasuk `keys-section.test.tsx` (15/15), `primary-buttons.test.ts` (24/24), `models-keys-pane.test.tsx` (16/16), `providers-keys.test.tsx` (11/11).
- Vitest `src/design-tokens.test.ts`: 119/119 lulus.
- Vitest `src/lib/describe-error.test.ts` + `src/lib/settings-api.test.ts`: 8/8 lulus.
- `test_docs_sync.py` (terisolasi `WORKS_DATA_DIR`): 4/4 lulus.
- Uji interaksi Electron nyata (`apps/desktop/test/25-9-keys-pool-interaksi.mjs`): 22/22 pemeriksaan lulus (terang & gelap, 720/1280/1920, 0 horizontal scroll, 0 galat konsol, 0 kebocoran nilai kunci, impor 10 kunci palsu sampai daftar terbarui tanpa terminal, paginasi 8 baris + `Show all`, batas > 50 ditolak, hapus kunci via `ConfirmDialog`). Bukti di `docs/status/komparasi/bukti/fase-25-9/`.
