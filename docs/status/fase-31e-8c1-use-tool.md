# 31e.8c1: `use_tool`, menjalankan tool yang tidak tampil

**Keadaan (2026-12-30): kode, tes, dan dokumen selesai; PR ke `main`. Bertanda 🔒: jangan merge tanpa persetujuan pemilik.**

Cabang `fase-31e-8c-use-tool`. Dispatch `task_1ba18707c7ca`. Sumber: `docs/design/rencana-agent-context.md` §4.5, §4.6, §5 butir 1, 2, 4.

## Selesai

- `use_tool(name, arguments)` hanya pada profil `lean` (`agent_context/lookup.py`): tool yang ditawarkan giliran itu, plus tool MCP di balik
  pintu malas (disaring Plan dan Bot).
- Nama diurai di loop model sebelum telemetri, event, kartu, hook, izin, dan audit. Riwayat panggilan model tetap `use_tool`, dan part hasilnya
  juga `use_tool`, karena provider memasangkan hasil dengan panggilan lewat nama.
- Tak dikenal, terlarang, bersarang, dan server mati dijawab sama. Skema hanya dikirim untuk tool yang boleh dipakai.
- `use_tool`, `dispatch_action`, dan `ask_user_question` tidak bisa dijalankan lewat `use_tool`.
- Daftar tool yang dikirim tidak dikurangi (itu 31e.8c2). `classic` tidak berubah.
- Matriks izin direkam ulang: 0 sel berubah atau hilang; hanya bertambah baris `use_tool`.

## Tinjauan keamanan (`securitymaxxing:diff` terhadap `origin/main`)

Putusan: **aman di-merge dengan tindak lanjut**. Diperiksa: penjaga memakai nama dalam, penolakan lama untuk tool yang tidak dideklarasikan,
filter Plan dan Bot untuk MCP, subagen, mesin CLI, Retry, pemangkasan hasil, dan penanda sumber luar. Tidak ada rute, dependensi, atau rahasia baru.

Diperbaiki: **Low**, skema MCP berbentuk aneh (`required: true`, `properties` bukan objek) menjatuhkan giliran di `lookup.matches` (CWE-248).
Ada tes yang gagal dulu.

Tidak memblokir:

1. `dispatch_with_hooks` mengurai `use_tool` tanpa memeriksa `use_tool` memang ditawarkan. Tidak terjangkau sekarang (loop menolak panggilan yang
   tidak dideklarasikan; mesin CLI dan subagen menolak namanya), dan semua penjaga tetap jalan pada tool aslinya.
2. Sudah ada sebelumnya: lanjutan setelah kartu menamai part hasil dengan `approval["tool"]`, juga bila model memanggil `dispatch_action` atau
   kartunya `tool_gate`/`outside_access`. Pemasangan lewat nama bisa meleset. Tidak diubah (`classic`).
   Diperbaiki di 31e.16a (`docs/status/fase-31e-16a-daftar-izin.md`).
3. Catatan pemakaian token (`provider_router`, `tools_asked`) menyimpan `use_tool`, bukan nama dalam. Ini ukuran pemakaian, bukan audit.
4. Panggilan `use_tool` yang ditolak tidak diaudit, sama seperti panggilan langsung yang tidak dideklarasikan.

## Batas yang diketahui

- Argumen hanya diperiksa tipe dan kunci wajib (tanpa enum, anyOf, atau batas angka); penangan tool tetap memeriksa nilainya.
- Subagen dan mesin CLI (Works MCP) tidak mendapat `use_tool`.

## Verifikasi lokal

- `test_agent_context_use_tool`: 13 tes OK; sesudah perbaikan, `ResolveTests` dan `LoopTests` bersama find, hygiene, docs sync, import cycles: 45 OK.
- Lewat `run_offline_tests.py -k`: approval_policy 26, approval_rule_card 15, resume_guard 52, smart_approval 20, tool_hooks 40,
  agent_context_features 14, tool_inventory 7, gemini_recovery 22, steer 11, tool_retry 15, render_tool_offer 6, prompt_ 98,
  resume_parity 8, cli_engine 33: semua tanpa gagal.
- `test_tool_permission_matrix`: OK.
- **Gagal:** `test_gemini_client` tidak bisa diimpor (`No module named 'google.genai.errors'`). Baris impor di `providers/gemini.py` dan stub di tes
  sama dengan `main`; hasil CI yang menentukan.
- Suite penuh: diserahkan ke CI.
- CI pertama (`db65d7d36`) gagal di `test_tool_table`: daftar pengecualian `use_tool` ditulis di `lookup.py`. Sekarang tanda `not_via_use_tool`
  di tabel tool; tes itu bersama `ResolveTests`, `LoopTests`, inventory, hygiene, docs sync: 43 OK.
