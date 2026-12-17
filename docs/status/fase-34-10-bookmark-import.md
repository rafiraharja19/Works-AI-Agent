# Fase 34.10 🔒 — Impor bookmark dari berkas HTML (V-9..V-11) — status

Branch: `fase-34-10-bookmark-import` (base `main` @ `87344ea1`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan pemilik (jangan merge).**
Di luar cakupan: U-1..U-6 (membaca profil browser, riwayat, cookie, kata sandi).

## A. Yang dibangun

- **Parser di main process** (`apps/desktop/src/bookmark-import.mjs`): pemindai tag Netscape (DL/H3/A) berbasis regex, tanpa DOM dan tanpa eksekusi. Format ekspor Chrome, Edge, dan Firefox. Hanya `http(s)` (kredensial di URL dibuang, maks 2048 karakter); judul dibersihkan dari tag, entitas didekode, karakter kontrol dibuang, dipotong 200 karakter; folder tetap, kedalaman maks 12.
- **Batas (O-2):** berkas > 5 MiB ditolak sebelum dibaca penuh (stat + baca terbatas maxBytes+1); pemindaian berhenti di 5.000 tag `<A>`.
- **Dialog berkas OS** dibuka di main process. Renderer tidak pernah memberi path. Override uji `WORKS_TEST_OPEN_DIALOG` hanya berlaku saat tidak dikemas.
- **Alur:** `bookmarks:pick` → pratinjau (nama folder + jumlah, tanpa URL) → pilihan per folder → `bookmarks:commit` (token sekali pakai) atau `bookmarks:cancel`. Hasil parse hanya di memori sampai commit, jadi batal tidak meninggalkan data. Impor baru menggantikan set sebelumnya.
- **Penyimpanan:** berkas milik main process `userData/browser/bookmarks.json` (JSON atomik tmp+rename, mode 0600), pola `browser-history.mjs`. Bukan `works.db`, tidak dikirim ke agen, model, atau log.
- **Audit:** `POST /api/audit/bookmark-import` (`extra="forbid"`) menulis `audit_log` berisi aksi dan hitungan saja, tanpa URL atau judul.
- **UI:** `bookmarks-section.tsx` di halaman tab baru: tombol "Import browser data", kartu pratinjau, ringkasan "Imported N, skipped M", daftar bookmark per folder, "Delete imported data". Semua judul dirender sebagai teks.
- **IPC** (`bookmarks:pick|commit|cancel|list|remove`) disinkronkan di `main.mjs`, `preload.cjs`, `api.ts`, `units.test.mjs`; semua lewat `assertTrusted`.

## B. Tabel ancaman

| Ancaman | Mitigasi | Bukti uji |
|---|---|---|
| Berkas raksasa (DoS memori) | stat + baca terbatas 5 MiB, tolak sebelum parse | `bookmark-import.test.mjs` (>5 MB ditolak) |
| Jutaan entri | berhenti di 5.000 tag `<A>` | uji truncated 5.000 |
| `javascript:`, `data:`, `file:` | hanya `http(s)`, sisanya dihitung "skipped" | uji `bookmarkUrl`, Electron "toko tanpa javascript:" |
| HTML/skrip di judul | tag dibuang, render React sebagai teks | uji judul berbahaya, Vitest, Electron (`__pwned` tak terset) |
| Folder bersarang sangat dalam | kedalaman dibatasi 12 | uji nested |
| Renderer memberi path bebas | dialog OS hanya di main; IPC tanpa argumen path | uji alur |
| IPC dari frame tak tepercaya | `assertTrusted` di kelima handler | uji "ditolak dari pengirim tak tepercaya" |
| Data parsial saat batal / gagal tulis | hasil parse di memori sampai commit; tulis atomik | uji batal, uji galat tulis |
| Kebocoran URL ke agen/log/audit | toko berkas lokal; audit hanya hitungan | uji audit hanya hitungan; `test_bookmark_import_audit.py` |
| Berkas toko rusak | sanitasi saat load | uji berkas korup |

## C. Uji

- Desktop `node --test`: `bookmark-import.test.mjs` 15 lulus, `units.test.mjs` 88 lulus.
- Backend: `test_bookmark_import_audit.py` (3), `test_route_inventory.py` (hash kontrak diperbarui), docs sync.
- UI: `tsc --noEmit` bersih, eslint bersih, Vitest `components/browser` 9 berkas / 47 lulus (termasuk `bookmarks-section.test.tsx`).
- Electron `apps/desktop/test/fase-34-10-bookmark-import-interaksi.mjs`: 39/39 lulus, terang + gelap, 1280x800, 720x800, 720x600 tanpa scroll horizontal. Screenshot: `docs/design/screenshots/fase-34-10-bookmark-import/` (`preview-*`, `result-*`, `persisted-*`; `mockup-*` acuan).

## D. Belum diverifikasi / keputusan sendiri

- **Mockup disetujui pemilik** (state T13 `bmpreview`/`bmresult` di `docs/design/mockup-fase-25c.html`) beserta tiga asumsi: tombol impor hanya di halaman tab baru (menu ⋯ tetap, Import cookies nonaktif), klik bookmark membuka di tab itu, hapus data impor tanpa dialog konfirmasi tambahan. Screenshot hasil implementasi masih menunggu persetujuan pemilik sebelum merge.
- Tombol impor hanya di halaman tab baru; item menu ⋯ "Import browser data…" tetap "soon". Tanpa dialog konfirmasi tambahan untuk "Delete imported data".
- **Celah:** "Clear browsing data" (34.7) belum ikut menghapus bookmark (ADR §0 meminta semuanya terhapus). Dicatat sebagai tindak lanjut; saat ini hapus lewat "Delete imported data".
- Judul berbahaya di Electron: berkas uji menyuntikkan judul berbahaya, tetapi pratinjau Electron tidak menampilkannya terpisah; cakupan utama ada di uji unit dan Vitest.
- Belum dicek: CI `ci-ok`, tinjauan keamanan pemilik.
