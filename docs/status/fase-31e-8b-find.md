# 31e.8b: `find`, satu pintu pencarian katalog

**Keadaan (2026-12-30): kode, tes, dan dokumen selesai; PR ke `main`. Jangan merge tanpa persetujuan.**

Cabang `fase-31e-8b-find`. Dispatch `task_1292506ad311`. Sumber: `docs/design/rencana-agent-context.md` §4.6, §5 butir 2 dan 4.

## Selesai

- `find(query, limit)` hanya pada profil `lean`, di `agent_context/lookup.py`: tool sesuai kebutuhan, tool MCP, skill, dan panduan dari
  `registry.build`. Hasil paling banyak 10 (bawaan 8): nama, jenis, asal, satu kalimat (160 karakter).
- Disaring seperti daftar tool giliran itu (Bot, Plan, incognito, kanal). Subagen dan giliran tanpa ikatan mendapat hasil kosong.
- Entri terlarang dijawab sama persis dengan yang tidak ada. Deskripsi pihak ketiga sudah dibersihkan `registry` dan hasilnya diberi penanda.
- Baris tabel `find` sama dengan `open` (inti, terkunci untuk subagen, selalu boleh untuk Bot, boleh di Plan, tanpa kartu).
- `tool_search` dan `find_skill` tidak diubah. `classic` tidak berubah.
- `registry.build` disuntikkan `main` ke `lookup.catalog`: tanpa itu lingkaran impor tumbuh (aturan 17).
- `expand_search_tokens` pindah dari `mcp_manager` ke `lookup` (perilaku sama).
- Kata kunci `create_personal_reminder` ditambah `reminder, pengingat`.

## Ukuran (perkiraan `documents.estimate_tokens`)

Deklarasi `find` 119 token. `core/` 596 dari 600 (`find.md` 82).

## Batas yang diketahui

- Peringkat hanya kata dan padanan Indonesia-Inggris. `find_skill` punya kemiripan makna; `find` tidak, supaya jawaban untuk entri terlarang
  dan tak dikenal tetap sama. Selesaikan sebelum alias dihapus (31e.15).
- Mesin CLI (Works MCP) belum mendapat `find`.
- `use_tool` belum ada (31e.8c).

## Verifikasi lokal

- Tes baru gagal dulu, lalu lulus.
- Matriks izin direkam ulang: hanya baris `find` yang bertambah, keputusannya identik dengan `open`.
- Rekaman `lean` direkam ulang: satu baris `core/find` berubah ("Not listed? Use `find`."). Rekaman `classic` tidak diubah.
