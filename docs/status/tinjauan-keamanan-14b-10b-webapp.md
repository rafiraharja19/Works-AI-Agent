# Tinjauan keamanan iframe WebAppFrame (14b.10b-4)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Tanggal: 2026-11-03. Lingkup: `apps/ui/src/components/chat-artifact-webapp.tsx` (varian inline dan panel), CSP `apps/desktop/src/csp.mjs`. Isi artifact web-app adalah HTML dari model (semi-tepercaya, bisa terkena prompt injection).

## Kesimpulan
Tidak ada temuan yang membuka akses ke aplikasi, token sesi, atau backend dari isi iframe. Ada **satu temuan fungsional (N14b-2)** yang butuh keputusan pemilik sebelum widget web-app bisa berjalan di Electron. Perubahan 14b.10b-4 tidak menambah permukaan serangan baru.

## Yang diperiksa
| Hal | Hasil | Bukti |
|---|---|---|
| Atribut sandbox | Aman. `sandbox="allow-scripts"` saja, tanpa `allow-same-origin`, `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals` | kode inline dan panel; diuji di Electron: origin opak |
| Referrer | Aman. `referrerPolicy="no-referrer"` | kode |
| Pesan masuk | Aman. `event.source` harus persis `contentWindow` iframe ini (bukan `event.origin`, karena origin opak). Tinggi dibatasi `INLINE_MIN_HEIGHT..INLINE_MAX_HEIGHT` dan `Number.isFinite` | `handleMessage` |
| Saran pesan | Aman. Iframe hanya bisa **menyarankan draf**, tidak mengirim. Butuh klik tepercaya (`event.isTrusted`) pada tombol Allow, per artifact dan per percakapan (`claimArtifactPrompt`) | kode, tes yang ada |
| Pesan keluar (tema) | Aman. `postMessage(..., "*")` wajib karena origin iframe opak; isinya hanya CSS tema | `pushTheme` |
| Teks baru di 10b-4 | Aman. `source.name` dirender sebagai teks React (tanpa HTML); Retry hanya memasang ulang iframe (key); Open in panel memanggil `onOpenPanel` milik kita | kode + tes `chat-artifact-webapp-frame.test.tsx` |
| Batas waktu muat | Tidak menambah risiko; timer dibersihkan saat unmount atau setelah load | kode |
| Navigasi dan jaringan dari iframe | Dibatasi CSP yang diwarisi dokumen induk (`form-action 'none'`, `img-src 'self' data: blob:`, `default-src 'none'`) dan sandbox tanpa navigasi atas | uji Electron di bawah |

## Uji empiris di Electron (app://works, CSP produksi)
Iframe `srcdoc` dengan skrip inline dibuat lewat CDP:
- Dengan `sandbox="allow-scripts"`: **tidak ada pesan balik** (skrip inline tidak berjalan).
- Tanpa sandbox: konsol mencatat `Executing inline script violates ... script-src 'self' 'wasm-unsafe-eval'`.
Artinya `srcdoc` mewarisi CSP dokumen induk, dan CSP itu sengaja tanpa `unsafe-inline` (diuji `units.test.mjs` dan `e2e.mjs`).

## N14b-2 (butuh keputusan pemilik): widget web-app tidak menjalankan skrip di Electron
- **Dampak:** fail-closed. Skrip inline dari model (termasuk skrip jembatan tinggi/tema/saran pesan) diblokir, sehingga widget interaktif tampil statis dan tinggi inline tetap `INLINE_MIN_HEIGHT`. Dari sisi keamanan ini aman; dari sisi fitur, widget web-app tidak interaktif di aplikasi terpasang. Tidak diperiksa apakah ini juga terjadi di build produksi sebelum 14b (kode CSP tidak berubah sejak 8f).
- **Jangan** diperbaiki dengan menambah `unsafe-inline` ke CSP aplikasi: itu melemahkan seluruh UI.
- **Opsi aman (sesuai pola `python-frame.html`, `sandboxFrame`):** layani iframe dari dokumen terpisah `app://works/webapp-frame.html` dengan CSP sendiri (`script-src 'unsafe-inline'`, `connect-src 'none'`, `img-src data: blob:`, `frame-ancestors 'self'`), isi HTML dikirim lewat `postMessage` dan ditulis ke dokumen, tanpa `allow-same-origin`. Perlu tes e2e dan tinjauan keamanan ulang karena menyentuh `csp.mjs` dan protokol `app://`.
- **Tindak lanjut:** sub-fase tersendiri setelah keputusan pemilik; tidak dikerjakan di PR 10b.

## Tidak dicakup
Konten iframe yang berjalan di UI remote (browser) belum diuji; CSP di sana ditentukan server FastAPI.
