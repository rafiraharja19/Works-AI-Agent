# Rencana 7.9b: Explain dari seleksi + Explain again

Disetujui pemilik 2026-11-12. Turunan dari [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md) §7.9 dan keputusan G5-12 di [rencana-gelombang-5-pasca-audit.md](rencana-gelombang-5-pasca-audit.md). 7.9a (penanda, popover, toolbar seleksi dengan Copy, Delete note) sudah di main (PR 394).

## Keadaan awal
- Catatan Explain dibuat otomatis oleh `services/agent/explain_notes.py` (pass kedua setelah jawaban; model `gemini-3.5-flash-lite`; maks 6 catatan; kill switch `AI_EXPLAIN_NOTES`).
- Disimpan sebagai array JSON di `message_explain_notes.notes` (CHECK `length(notes) <= 65536`).
- Endpoint yang ada: `GET /api/messages/explain-notes?ids=`, `DELETE /api/messages/{message_id}/explain-notes/{note_id}`.
- UI: `chat-explain-markers.tsx` (penanda dotted, popover `.pop`, toolbar seleksi `.tb` dengan Copy).

## Keputusan pemilik (2026-11-12)
| # | Topik | Keputusan |
|---|---|---|
| E1 | Model untuk Explain dari seleksi dan Explain again | Model aktif percakapan (ikut anggaran dan pencatatan biaya yang ada) |
| E2 | Explain again | Simpan versi lama; popover punya navigasi versi. Mockup dulu |
| E3 | Batas | Total 20 catatan per jawaban (otomatis tetap maks 6); maks 5 versi per catatan, versi ke-6 menggeser yang tertua |
| E4 | Batas kolom | Migrasi baru menaikkan CHECK `message_explain_notes.notes` dari 64 KB ke 256 KB |
| E5 | Remote access | Endpoint baru diizinkan di Remote |

## Sub-phase (berurutan kecuali disebut)
### 7.9b-m Mockup popover versi (dokumen saja) — Sonnet medium
- Tambah keadaan di seksi `explain` `docs/design/mockup-14b.html`: tombol "Explain" di toolbar seleksi `.tb` (di samping Copy); popover memuat (keadaan memuat); popover dengan navigasi versi ("‹ 2 of 3 ›", 12px secondary) di baris meta; aksi "Explain again" / "Delete note"; keadaan galat (pesan satu baris + Retry); keadaan batas penuh (Explain nonaktif dengan alasan).
- Render terang + gelap; jalankan ulang `scripts/mockup-spec.mjs`.
- **Titik berhenti:** pemilik menyetujui screenshot.

### 7.9b-1 Backend (paralel dengan 7.9b-m) — Sonnet medium
- Migrasi baru: CHECK kolom `notes` menjadi `<= 262144` (SQLite: rebuild tabel dengan pola migrasi yang ada); tes migrasi naik dari skema terakhir.
- Bentuk catatan: tambah `versions` (array `{title, body, kind, created_at}`, maks 5, tertua digeser) dan `current` (indeks); catatan lama tanpa `versions` dibaca sebagai satu versi (kompatibel mundur). `origin`: `auto` | `selection`.
- `POST /api/messages/{message_id}/explain-notes` body `{quote}`: buat catatan dari teks seleksi (quote harus ada di isi pesan; panjang dibatasi) memakai model aktif percakapan; tolak bila total 20; kembalikan catatan.
- `POST /api/messages/{message_id}/explain-notes/{note_id}/again`: buat versi baru dengan model aktif percakapan; kembalikan catatan.
- Penjelasan memakai prompt dari `explain_notes.py` (satu catatan, jenis sesuai isi), validasi keluaran yang sama, timeout; galat model = 502/504 terstruktur, tanpa mengubah catatan.
- Tidak tersedia untuk incognito dan side chat (sama dengan catatan otomatis). Diizinkan di Remote (perbarui `remote_access.py` dan tesnya).
- Biaya dicatat seperti panggilan model lain (anggaran berlaku).
- Uji: `run_offline_tests.py` 0 gagal; tes endpoint (buat, again, batas 20, geser versi ke-6, quote tidak ada, incognito ditolak, Remote diizinkan, catatan lama terbaca).

### 7.9b-2 UI (setelah 7.9b-m disetujui dan 7.9b-1 merge) — Sonnet medium
- Tombol "Explain" di toolbar seleksi memanggil endpoint buat; penanda baru muncul pada teks terpilih; popover terbuka dengan keadaan memuat lalu hasil.
- Popover: "Explain again" menambah versi; navigasi versi; Delete note tetap.
- Keadaan galat dan batas penuh sesuai mockup 7.9b-m.
- Uji: vitest; Electron 1280/1488/1712 terang + gelap (1488–1712 tanpa crash #185); gerbang 1.2 berdampingan mockup.

## Setelah 7.9b
10.8 Katalog bertanda (PR 127): perbarui ke main, uji ulang, berhenti di kunci publik pemilik.
