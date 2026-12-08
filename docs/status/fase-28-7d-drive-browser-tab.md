# Status: Picker Google Drive di tab browser Works (`fase-28-7d-drive-browser-tab`)

> **Renumber 2026-12-08:** Fase 28 lama menjadi Fase 33–34; irisan 28.7d sekarang **34.12** (nomor di bawah sudah diganti; sebutan "Fase 28" di bawah = Fase 34). Lihat [rencana-fase-27-36.md](../design/rencana-fase-27-36.md).

- Status: **disetujui pemilik 2026-12-01** (item Orca 52: spike dulu, buka PR). Ditulis ke `docs/design/rencana-fase-25-34.md` Fase 28, `docs/PLAN.md` baris 28, dan `docs/ARCHITECTURE.md` §10.
- Dibuat: 2026-12-01 (Works Planner).
- Permintaan pemilik (2026-12-01): halaman Google Drive Picker sekarang terbuka di browser sistem (ADR §10 D-1 b1). Pemilik ingin halaman itu terbuka di browser Chromium di dalam Works, dan rencananya dimasukkan ke salah satu sub-fase implementasi Chromium.
- Rujukan: `docs/ARCHITECTURE.md` §10 (10.3 rekomendasi b1, revisi D-1), `docs/status/fix-picker-drive-modal.md`, `docs/design/rencana-fase-25d.md` (25d.4, 25d.5, 25d.5b), `docs/design/rencana-fase-25-34.md` Fase 28 (34.6, 34.7, 34.9).

## Hambatan yang sudah terbukti
Tab browser Chromium Works (34.6) adalah `WebContentsView` Electron, jenis browser tertanam yang sama dengan modal 25d.5b yang sudah dihapus. Audit `fix-picker-drive-modal` (2026-12-01, Electron 44.9.2, UA asli) membuktikan:
1. Iframe `docs.google.com/picker` meminta cookie sesi Google aktif. `oauth_token` saja tidak cukup.
2. Login `accounts.google.com` di Electron diturunkan ke `flowName=WebLiteSignIn` lalu CAPTCHA (kebijakan Google untuk browser tertanam, RFC 8252).
3. `accounts.google.com` mengirim `X-Frame-Options: DENY`, jadi login tidak bisa di dalam iframe.

Akibatnya, memindahkan Picker ke tab browser Works hanya berhasil bila pengguna bisa masuk Google sekali di partisi tab browser itu. Belum ada bukti hal ini mungkin. Karena itu irisan dimulai dengan spike yang berhenti untuk keputusan pemilik.

Yang tidak dipakai: pemalsuan User-Agent (melanggar kebijakan Google dan rapuh) dan impor cookie dari Edge atau Chrome (cookie dienkripsi per aplikasi dan sesi Google terikat perangkat; audit menyimpulkan cookie Edge tidak bisa dibagikan secara sah ke Electron).

## Draf irisan (usulan masuk Fase 28, sesudah 34.6)

| Irisan | Isi | Berkas utama | Selesai bila | Uji | Ukuran |
|---|---|---|---|---|---|
| 34.12 ⏸🔒 *(baru, 2026-12-01)* | **Picker Google Drive di tab browser Works.** Langkah 1, spike BERHENTI: di partisi tab browser 34.6 (persisten, UA asli Electron, tanpa pemalsuan), masuk ke `accounts.google.com` lalu buka halaman Picker loopback `http://127.0.0.1:<port>/picker?n=<nonce>`. Catat apakah login lolos (bukan `WebLiteSignIn` atau CAPTCHA buntu), apakah sesi bertahan setelah Works ditutup, dan apakah iframe `docs.google.com/picker` menampilkan berkas. Pemilik memilih lanjut atau tetap b1. Langkah 2 bila lanjut: `setWindowOpenHandler` mengarahkan URL Picker loopback (`isDrivePickerUrl`) ke tab browser baru di side chat, bukan `shell.openExternal`; tab tertutup sendiri setelah `POST /result`; toast menjadi "Choose in the Works browser tab"; bila tab browser tidak tersedia atau partisi belum masuk Google, tampil pilihan "Sign in to Google here" dan "Open in default browser" (jalur b1 tetap ada). Bila spike gagal: tetap b1 dan catat hasilnya di ADR §10. Token tetap tidak pernah ke renderer Works; partisi browser tanpa preload dan IPC Works; tanpa pemalsuan UA dan tanpa impor cookie | `apps/desktop/src/main.mjs`, `apps/desktop/src/drive-picker.mjs` (`shouldOpenExternally`), `apps/desktop/src/browser-tab.mjs`, `apps/ui/src/lib/files/google/picker.ts` (toast), `services/agent/drive_picker.py` (teks halaman), `docs/ARCHITECTURE.md` §10 (revisi D-1), `docs/security-model.md` (sesi Google di partisi browser Works) | Attach › Google Drive dan Change destination folder membuka Picker di tab browser Works; berkas terpilih sampai di composer; tab tertutup sendiri; tanpa sesi Google tampil fallback dengan pesan jelas | Test unit perute URL Picker (tab Works vs browser sistem) dan IPC buka/tutup tab; uji Electron oleh worker dengan akun Google pemilik; audit `securitymaxxing:diff` | S-h |

Gelombang Fase 28: `34.6 → 34.7 → 34.9 → 34.12 ⏸`. 34.12 menyentuh `browser-tab.mjs` seperti 34.7 dan 34.9, jadi tidak berjalan serentak dengan keduanya. Masuk ke daftar tinjauan keamanan dan uji live (34.15).

## Keputusan pemilik (2026-12-01)
1. 34.12 dengan spike BERHENTI dulu (bukan b3, bukan tetap browser sistem tanpa percobaan).
2. Tulis ke rencana dan PLAN, buka PR dokumen.
