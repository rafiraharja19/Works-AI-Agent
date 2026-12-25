# 36.10b: Stop dan "Not in use" (backend dan desktop, tanpa UI)

**Status: BELUM SELESAI. Dihentikan di batas 2 kali compact; menunggu main chat memecah sisa pekerjaan.** Belum ada PR.

Acuan: `docs/design/rencana-resource-manager.md` RM-3, RM-4, RM-8, §5, §6, §7 baris 36.10b, §8.3. PR 🔒: menunggu persetujuan pemilik, jangan merge sendiri.

## Sudah jadi (backend)

- `services/agent/resource_usage.py`: `Root.busy`, flag baris `stoppable`/`confirm`/`unused`, `current()` untuk pembacaan baru, PID <= 0 dibuang.
- `services/agent/resource_stop.py` (baru): cari ulang baris lewat id buram, periksa waktu mulai tepat sebelum berhenti, jalur Stop per jenis, audit `resource_stop` tanpa nama/perintah, `stop_unused`.
- `services/agent/routers/resources.py`: `POST /api/resources/stop` `{id, confirm}` dan `POST /api/resources/stop-unused` `{confirm}`. Keduanya tidak ada di `remote_access.ALLOWED` dan bukan tool agen.
- `services/agent/browser_control.py`: `stop()` mematikan pohon proses (`executor._kill_tree`); `test_browser_control.py` menirunya untuk PID tiruan.
- `services/agent/test_resources.py`: `StopTests` dan `RealStopTests` (hanya proses buatan tes).

## Verifikasi (2026-12-25)

| Tes | Hasil |
|---|---|
| `test_resources` | 34/34 OK |
| `test_browser_control` | 39/39 OK |
| `test_repo_hygiene` | 10/10 OK |
| `test_docs_sync` | **GAGAL 2 dari 4**: `resource_stop.py` belum di code-map, dua route belum di api-endpoints |
| `test_route_inventory` | **GAGAL 2 dari 3**: dua route dan SHA kontrak belum dicatat |
| Suite penuh backend, tes desktop, Electron | belum dijalankan |

## Sisa

1. **Dokumen dan inventaris:** `services/agent/docs/code-map.md`, `api-endpoints.md`, `error-handling.md` (kode `resource_not_found` 404, `resource_not_stoppable` 403, `confirmation_required` 409, `desktop_unavailable` 503, `process_list_unavailable` 503), `test_route_inventory.py` (dua route + `EXPECTED_CONTRACT_SHA256`), `docs/security-model.md` (belum dibaca), `docs/status/resource-manager.md`.
2. **Desktop (tes dulu, `apps/desktop/test/`)**. Tanpa ini Stop tab dan terminal selalu menjawab 503 `desktop_unavailable` (RPC `process.stop` belum ada) dan keduanya tidak pernah ditandai sibuk.
   - `terminal-pty.mjs`: `stopById(id)` (bukan IPC): `destroy`, kirim `terminal:exit` ke pemilik, `true`; `false` bila tidak ada. `sessionList()` menambah `busy: Boolean(agent || launch)`.
   - `browser-tab.mjs`: `processList` menambah `busy` (tab agen, sedang memuat, atau bersuara) dan membuang PID <= 0 (perbarui fixture di `browser-tab.test.mjs` sekitar baris 851). `stopProcess(id)` memakai `webContents.forcefullyCrashRenderer()`: UI "This page stopped working. Reload to try again." sudah ada. Tab yang berbagi renderer ikut mati. Belum diuji di Electron nyata.
   - `browser-tab-agent.mjs`: dependensi `stopProcess`, metode `"process.stop": ({kind, id}) => ({ stopped })`, `kind` hanya `tab`/`terminal`.
   - `main.mjs` (sekitar baris 449): teruskan `busy` terminal dan `stopProcess`.
3. Gerbang lokal, PR ke `main`, kawal `ci-ok` pada SHA terakhir.

## Catatan untuk penerus dan 36.10c

- "Not in use" hanya proses latar dan sesi chat yang chat-nya sudah dihapus. Terminal tidak pernah ditandai: proses utama tidak bisa membedakan PTY yatim dari PTY "Run code" yang hidup (§8.3).
- Terminal yang sibuk dengan perintah bawaan shell (tanpa proses anak) terbaca menganggur (`shortcut:` di `resource_usage.py`).
- Mockup tidak punya tombol Stop di baris tab browser milik pengguna, sedangkan tugas menyebut tab boleh dihentikan. Backend mendukungnya; 36.10c perlu keputusan tampilan.
