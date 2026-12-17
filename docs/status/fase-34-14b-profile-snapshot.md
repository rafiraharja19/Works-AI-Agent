# Fase 34.14b 🔒 — Pemindai profil browser + snapshot (U-1) — status

Branch: `fase-34-14b-profile-snapshot` (base `main` @ `0d8638d9`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan (jangan merge).** Tanpa UI. Parser kategori (34.14c/d/e) tidak termasuk.

## A. Yang dibangun

- `apps/desktop/src/browser-import/profiles.mjs`: `detectProfiles` (Chrome/Edge `Local State`, Firefox `profiles.ini`), `publicProfiles` (tanpa path), id profil buram. Hanya `lstat`, isi DB tidak dibaca.
- `apps/desktop/src/browser-import/snapshot.mjs`: `createProfileSnapshot({dataDir, confirmOs, audit})` → `sweep()`, `list()`, `withSnapshot(profileId, category, fn)`. Urutan: deteksi segar → konfirmasi OS → salin → `fn({dir, files})` → hapus di `finally`.
- `apps/desktop/src/browser-import/os-confirm.mjs`: `UserConsentVerifier` (WinRT) via Windows PowerShell; pesan lewat variabel lingkungan.
- `main.mjs`: instans main-only `profileSnapshot` + `sweep()` saat start. Tidak ada IPC/preload/UI.
- Backend: `POST /api/audit/browser-import` (whitelist: action, browser, category, files 0–8), route inventory + hash kontrak + `api-endpoints.md`.
- Dokumen: `security-model.md` §11, `PLAN.md`, `rencana-fase-25-34.md`.

## B. Tabel ancaman

| Ancaman | Kontrol | Bukti |
|---|---|---|
| Baca profil tanpa persetujuan pengguna | `confirmOs()` sebelum berkas sumber dibuka; selain `verified` = galat, folder salinan tidak dibuat | tes "tanpa konfirmasi = tanpa baca" (denied/unavailable) |
| Windows Hello tidak ada/tidak disiapkan | Gagal tertutup (`os-unavailable`), tanpa fallback | tes; mesin pengembang ini melaporkan `unavailable` |
| Profil akun lain / jalur di luar folder pengguna | `LOCALAPPDATA`/`APPDATA` dan jalur absolut `profiles.ini` wajib di dalam realpath folder pengguna | tes deteksi |
| Symlink/junction keluar folder | `realpath` harus di dalam akar; berkas sumber bukan symlink; jalur dicek ulang setelah konfirmasi | tes junction (akar, profil) dan symlink berkas |
| Nama profil berisi `..` atau path | Hanya `Default`/`Profile N` | tes |
| Sumber rusak/terkunci | Hanya dibuka `r`; tidak ditulis/dihapus; kunci = `locked`, proses browser tidak disentuh | tes hash sumber sebelum/sesudah; tes statis; `classifyCopyError` |
| Berkas raksasa | Batas per berkas (JSON 5 MB, SQLite 128 MB, cookie 32 MB), juga saat streaming | tes `too-large` |
| Salinan tertinggal | Hapus di `finally` (juga saat galat), `sweep()` saat start | tes galat `fn`, galat salin, sweep |
| Kebocoran lewat audit/log | Audit hanya {action, browser, category, files}; galat generik | tes audit tanpa path/nama/isi |
| Dua prompt/snapshot sekaligus | Satu snapshot aktif (`busy`) | kode saja, belum ada tes khusus |
| Renderer meminta path | Tidak ada IPC; `publicProfiles` tanpa path | tes bentuk publik |

## C. Uji

- Desktop `node --test` (seluruh suite `npm test -w @works/desktop`): 284 lulus, `browser-import.test.mjs` 18 lulus.
- Backend: `test_browser_import_audit.py`, `test_route_inventory.py`, `test_docs_sync.py` lulus; hasil `run_offline_tests.py` penuh dicatat di PR.

## D. Belum diverifikasi / keputusan sendiri

- **Konfirmasi OS tidak diuji pada dialog Windows Hello nyata** (hanya `CheckAvailabilityAsync` dijalankan; hasil `unavailable` di mesin ini). Skrip `RequestVerificationAsync` diuji lewat spawn tiruan. Fallback bila Hello tidak ada (mis. UAC/CredUI) **belum dipilih**: perlu keputusan pemilik; sementara gagal tertutup.
- Profil nyata tidak dibaca; semua tes memakai folder tiruan di `os.tmpdir()`.
- Penguncian berkas Windows nyata (browser berjalan) tidak disimulasikan; hanya pemetaan kode galat (`EBUSY`/`EPERM`/`EACCES`).
- `-journal` Chromium tidak disalin (ADR hanya `-wal`/`-shm`); History dalam mode journal yang sedang ditulis bisa tidak konsisten: pemanggil 34.14d harus menangani galat SQLite.
- Pemanggil berikutnya harus membuka salinan `mode=ro` dan tidak menyimpan path salinan.
