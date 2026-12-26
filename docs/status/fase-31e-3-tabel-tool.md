# 31e.3 🔒: satu tabel tool (T3)

Status (2026-12-26): **kode dan dokumen selesai; PR 🔒 menunggu pemilik, jangan merge tanpa persetujuan.** Cabang: `fase-31e-3-tabel-tool` (sudah berisi `origin/main` setelah #1180).

Sumber: baris 31e.3 di §6, T3 di §2.2, dan §4.5 pada `docs/design/rencana-agent-context.md`; aturan 7 di `docs/contracts/agent-context.md`. Keputusan izin tidak boleh berubah sedikit pun.

## Hasil
- Matriks keputusan direkam dari kode lama (`edc61e970`): `test_tool_permission_matrix.py` + `fixtures/tool_permission_matrix.json`, 38.688 sel, 312 konteks. Tidak pernah direkam ulang.
- Tabel `_ROWS` di `tool_registry.py`; pengarah, kartu, Plan, Auto, smart approval, persetujuan, amplop, `tools_local`, `bot_policy`, `resume_guard`, `tools_execute_code`, `bot_look_around`, dan `subagents.STATIC_TOOLS` diturunkan darinya.
- `test_tool_table.py`: pengecualian per nama daftar/fungsi dengan jumlah dan alasan satu baris.
- Aturan 7 kontrak **sebagian**: daftar bertanda `[izin]` masih di luar tabel (lihat kontrak).

## Verifikasi (env offline)
- Matriks dijalankan setelah tiap kelompok turunan: lulus.
- Kepekaan: `write_file` kolom `plan` diubah sementara, matriks gagal, dikembalikan.
- Nilai tiap daftar turunan dibanding `origin/main`: sama (hanya urutan `OUTSIDE_TOOLS` berbeda, dipakai untuk keanggotaan saja).
- Tes izin lama lulus tanpa diubah: dua kelompok, 477 tes OK dan 451 OK (2 dilewati).
- `securitymaxxing:diff`: aman di-merge dengan tindak lanjut; tidak ada pemblokir.
- Suite penuh: hanya di CI.

## Yang TIDAK dicakup matriks
- Jalur izin milik mesin CLI sendiri (`cli_engine/permissions.py`, tool bawaan CLI). Peran `cli` di matriks hanya tool Works lewat dispatcher Works.
- Tool yang ditawarkan ke subagen (`parent_ceiling`, `effective_tools`, allowlist `delegate`); `STATIC_TOOLS` hanya direkam kuncinya.
- `global_enabled_tools`, `RPC_TOOLS`, `bot_look_around.READ_TOOLS`, kartu isian `resume_guard`, daftar `side_write`.
- Blokir asal (webhook/jadwal), `UNTRUSTED_SOURCE_TOOLS`, retry.
Daftar turunan di atas hanya diperiksa lewat perbandingan nilai sekali jalan dan tes modulnya.

## Temuan (dicatat, tidak diperbaiki)
- Nama tak dikenal jatuh ke pengarah pengingat dan dijawab `Unknown tool` (ditolak). Perilaku lama dipertahankan.
- `propose_plan`, `send_to_main`, `request_secret`, `request_connection` (peran `internal`) tidak ada di `BUILTIN_TOOL_NAMES`. **Belum bisa dieksploitasi** (keparahan: informasi): nama tool buatan agen harus cocok `^[a-z0-9][a-z0-9-]{0,63}$` (tanpa garis bawah) dan nama MCP selalu `<server>__<tool>`. Perlindungan itu implisit. Usulan: tambahkan nama internal ke daftar dicadangkan, atau tes bahwa semuanya gagal di `NAME_RE` dan tidak memuat `__`.
- `generate_image` ada di daftar blokir Plan tetapi tidak dideklarasikan di mana pun. Barisnya dipertahankan.
- Pindai tidak mendeteksi pemeriksaan satu nama atau rantai `name == "a" or name == "b"`.
