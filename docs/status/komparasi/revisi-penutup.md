# Revisi audit 14b: sapuan penutup (2026-11-05)

Cabang `fase-14b-revisi-penutup`, dari `origin/main` 37b292d (merge PR 264, R6). Hanya uji dan dokumen; kode aplikasi tidak diubah. Lingkungan: Electron nyata, `WORKS_DATA_DIR` sementara, port acak, emulasi fokus (sudah ada di harness sejak R11). Log mentah: `bukti/revisi-penutup/`.

## Hasil sapuan Electron di main (37b292d)
| Skenario | Hasil | Catatan |
|---|---|---|
| `test:activity-interaksi` | 82/82 lulus | terang + gelap |
| `test:composer-interaksi` | 52/52 lulus | |
| `chat-16-lanjut-interaksi` | 20/20 lulus | dijalankan lewat `node test/…` (tidak ada skrip npm) |
| `test:explain-latar-interaksi` | 19/19 lulus | |
| `ui-sweep --scope dock,dock-question` | 0 kegagalan baru | percobaan pertama kena timeout CDP saat 5 proses jalan paralel; diulang sendirian: lulus |
| `test:side-chat-interaksi` | **GAGAL 17/19**, berhenti di tema gelap | diperbaiki di PR 266 (balapan pemulihan tab di `lib/side-chat/store.ts`; lihat `fix-r8-side-chat.md`) |

## Regresi gabungan: `side-chat-interaksi`
Langkah gagal (dua kali berurutan di main, dengan dan tanpa beban paralel): setelah Ctrl+W dan Undo (3 tab), `Page.reload`, buka panel dengan Ctrl+;, hitung tab → "muat ulang memulihkan tab dari server" mendapat `tab=1` (beban paralel) dan `tab=0` (sendirian), diharapkan ≥ 3. Langkah berikutnya melempar `Cannot read properties of null (reading 'innerText')` dan skrip berhenti, sehingga tema terang tidak jalan. Log: `side-chat-main-37b292d.log`, `side-chat-main-beban-paralel.log`.

Penyempitan (bisect dua titik, build UI ulang tiap titik, harness sama):
| Commit | Hasil |
|---|---|
| b6724a8 (merge PR 261, R5; sebelum R8) | **100/100 lulus**, termasuk "Send to main chat" di gelap dan terang |
| d7e03bd (merge PR 263, R8) | 48/51: gagal "Send to main chat mengisi composer utama tanpa mengirim" (gelap, `""`), dan "muat ulang memulihkan tab" (terang, `tab=1`) |
| 37b292d (main, setelah R6) | 17/19: gagal di "muat ulang memulihkan tab" (gelap, `tab=0`) |

Satu-satunya perubahan kode aplikasi antara b6724a8 dan d7e03bd selain tes backend (PR 262) adalah R8 (`a0da1b9`: toolbar chat, Session Rail, Side chat, menu ⋯, FeatureBoundary rail). Jadi regresi gabungan berasal dari R8, bukan dari R6. Dugaan (belum diverifikasi): setelah muat ulang panel side chat sudah dipulihkan terbuka sehingga Ctrl+; menutupnya, atau tombol Side chat di toolbar baru mengubah keadaan toggle; sedangkan "Send to main chat" gagal karena daftar `[data-side-chat] button` tidak berisi tombol kirim pada mode float. Kegagalan "Send to main chat" yang dicatat di `R11.md` sebagai "lama" ternyata lulus di b6724a8, jadi tidak lagi bisa disebut lama: ia muncul bersama R8. Diperbaiki di PR 266 (balapan pemulihan tab di `lib/side-chat/store.ts`; lihat `fix-r8-side-chat.md`).

## Tes
- `apps/ui`: `npm run typecheck` lulus; `npm run lint` 0 galat (19 peringatan); `npm test` 147 berkas, 980 tes. Dua kali dijalankan penuh, tiap kali 1-3 tes gagal dengan "Unable to find…" (render lambat): `tabs-toolbar`, `approvals-section`, `usage-section` pada putaran pertama (bersama Electron + backend), `subagents-section` pada putaran kedua. Semua lulus saat berkas itu dijalankan sendirian (12/12 dan 16/16). Disimpulkan flaky karena beban, bukan regresi; belum dicatat sebagai gerbang CI.
- Backend (`run_offline_tests.py`, `WORKS_DATA_DIR` sementara): 4805 tes, 0 gagal, 0 error, 8 dilewati; koneksi non-loopback diblokir: 0.

## Belum teruji / catatan
- Tangkapan layar tidak diambil: kegagalan bersifat angka (hitung tab, isi composer) dan log harness memuatnya.
- Sapuan tidak diulang pada lebar 1600 atau fullscreen.
