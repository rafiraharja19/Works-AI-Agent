# 31e.13 🔒: `tools_local.py` dipecah (T4)

Status (2026-12-26): **kode dan dokumen selesai; tinjauan keamanan selesai; PR 🔒 menunggu pemilik, jangan merge tanpa persetujuan.** Cabang: `fase-31e-13-tools-local`.

Sumber: baris 31e.13 di §6, T4 di §2.2, dan §5 butir 5 pada `docs/design/rencana-agent-context.md`. Perilaku dan izin tidak boleh berubah.

## Hasil
- Empat modul: `tools_files.py`, `tools_shell.py`, `tools_cards.py`, `tools_secret_files.py`. `tools_local.py` tetap pintu lama (2169 baris menjadi 965) dan mengimpor ulang setiap nama yang dipindah.
- Pecahan tidak mengimpor apa pun dari lingkaran impor. `tools_local` mengisi `core` di tiap pecahan dengan dirinya; setiap nama bersama dibaca `core.X` saat dipanggil, jadi `mock.patch("tools_local.X")` tetap berpengaruh dan keadaan (`_secret_once`, `_card_required`, `_tts_calls`) hanya satu salinan. Catatan lingkaran impor tidak berubah.
- Jalur terlindung: keempat berkas masuk `permissions.PROTECTED_RELATIVE`. Tanpa ini kode keamanan yang dipindah bisa ditulis agen.
- Nama internal (`propose_plan`, `send_to_main`, `request_secret`, `request_connection`): dicadangkan lewat `tool_registry.INTERNAL_RESERVED` di `supervisor/pipeline.taken_names`. Tidak masuk `all_names()` karena itu mengubah matriks izin.
- Tes pengunci: `test_tools_local_split.py` (gagal dulu sebelum perbaikan).

## Fungsi yang isinya berubah
Semua fungsi yang dipindah hanya mendapat awalan `core.` pada nama milik `tools_local`; tidak ada perubahan lain (dibuktikan dengan membandingkan AST terhadap `origin/main` setelah awalan dibuang). Di `tools_local.py` tidak ada isi fungsi yang berubah.

## Yang sengaja tetap di `tools_local.py`
- `secret_targets`, `_secret_refusal`, `_execute_approved`: kunci pengecualian di `test_tool_table` terikat pada nama berkas; tes tidak boleh diubah. Karena itu pengecualian `secret_targets` (aturan 7) juga belum diselesaikan lewat tabel tool.
- Fungsi dengan impor malas ke dalam lingkaran (`gate_request`, `run_approval`, `_run_gated`, penjaga side chat, `_prepare_shell`, `tainted_code_refusal`, `_text_to_speech`, `_view_image`, `_do_mcp`, `_too_many_outside`): memindahkannya menambah modul ke lingkaran.
- Deklarasi tool, dispatcher, dan audit.

## Verifikasi (env offline)
- Dibanding `origin/main`, 17 skenario (tulis, edit, luar folder, berkas rahasia, shell, shell ditolak, pindah, side chat folder sibuk, Full access): respons, isi kartu, baris audit, dan berkas hasil sama; tidak ada nama lama yang hilang.
- 74 modul tes yang menyentuh `tools_local` plus gerbang (matriks, tabel tool, lingkaran impor, inventaris, docs sync, hygiene): 1479 tes, semuanya lulus (7 dilewati), tanpa koneksi keluar. Tes lama tidak diubah; matriks tidak direkam ulang.
- Suite penuh: hanya di CI.

## Tinjauan keamanan (sesi 2, `securitymaxxing:diff` terhadap `origin/main`)
Vonis: aman digabung dengan tindak lanjut; tidak ada temuan pemblokir.
- AST per definisi: 164 di `origin/main`, 108 identik, 56 beda hanya awalan `core.`, 0 beda lain, 0 hilang, 0 ganda. Urutan pemeriksaan di dalam fungsi tidak berubah; `_secret_once`, `_card_required`, `_tts_calls` hanya satu salinan.
- Tidak ada nama `tools_local` yang hilang; pecahan hanya mengimpor stdlib dan `tool_registry`; tidak ada nilai bawaan atau dekorator yang membaca `core` saat definisi.
- Diperbaiki: tes penjaga memaafkan `from x import y` apa pun, bukan hanya stdlib (tes gagal dulu).
- Belum diperbaiki (sudah ada sebelum cabang ini, tindak lanjut): `permissions.is_protected` tidak melindungi direktori paket bernama sama, mis. `permissions/__init__.py` atau `tools_cards/__init__.py`; paket menang atas modul saat impor. Butuh izin tulis atas folder kode aplikasi.
- Gerbang lokal (env offline): 216 tes, lulus, 2 dilewati.

## Catatan untuk irisan berikut
- Fungsi baru di pecahan harus membaca nama `tools_local` lewat `core.`; `test_tools_local_split` menjaganya.
- Pecahan hanya bisa dipakai setelah `tools_local` diimpor; impor lewat `tools_local`.
