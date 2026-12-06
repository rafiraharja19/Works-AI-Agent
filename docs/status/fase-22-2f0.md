# 22.2-f0 Mockup unduh model lokal
- Status: selesai (sebelumnya: mockup DISETUJUI pemilik 2026-11-24 (PR 748); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-24 (Works Planner)
- Branch / worktree: fase-22-2-f0-mockup-unduh di D:\Works-AI-Agent\fase-22-2-f0-mockup-unduh
- Langkah terakhir selesai: kartu "Get Ollama models", ConfirmDialog unduh, keadaan katalog, langkah 3 sheet Ollama, menu LM Studio, dan grup Cloud ditambahkan ke `docs/design/mockup-fase-22.html` (Settings › Models & keys, tata letak 22.2-r)
- Langkah berikutnya: pemilik memilih mockup; sesudah itu 22.2-f (backend, setelah 22.2-b2) lalu 22.2-g (UI)
- Menunggu: 22.2-b2 merge sebelum 22.2-f dimulai
- Rencana disetujui: docs/design/rencana-fase-22.md (baris 22.2-f0, KL-2 s.d. KL-5)

## Pilihan visual pemilik (2026-11-24)
| Pertanyaan | Pilihan |
|---|---|
| Penempatan katalog di pane | Kartu sendiri "Get Ollama models" di bawah kartu Models, hanya bila provider Ollama ada. Baris Ollama tetap Edit + ⋯; ⋯ berisi "Get models" yang menggulir ke kartu itu |
| Pengelompokan | Per kegunaan: Coding, General, Small & fast, Vision, Embeddings, lalu Cloud |
| Ringkasan di baris | Parameter · ukuran unduhan · perkiraan RAM · kapabilitas (Tools, Vision, Thinking); sisanya di panel terbuka |
| Bentuk progres | Bar di baris model: persen, "x of y GB", kecepatan, sisa waktu, Cancel menggantikan Download; kepala kartu "1 downloading" |
| Konfirmasi | `ConfirmDialog`: ukuran unduhan, ruang tersisa sebelum dan sesudah, fokus bawaan Cancel |
| Ruang disk kurang | Keduanya: lencana di baris sejak awal, dan callout di dialog dengan tombol Download mati |
| Cakupan | Semua isi 22.2-f0 (lima keadaan + langkah 3 sheet, LM Studio, Cloud, Ollama mati) |
| Selesai | Langsung terdaftar: baris katalog berlencana "Installed", model muncul di grup Ollama kartu Models, belum dipakai peran |
| Langkah 3 sheet Ollama | Dua bagian: "On this computer" (kotak centang) dan "Get more" (accordion katalog yang sama) |
| LM Studio (KL-4) | Menu ⋯ baris LM Studio: Open LM Studio, Refresh models, Delete…; di sheet langkah 3 tombol biasa di bawah daftar |
| Cloud (KL-5) | Grup terakhir "Cloud", lencana Cloud, tanpa Download (tombol "Add"); callout satu kalimat + "Sign in to Ollama" bila belum masuk |
| Ollama mati | Callout kuning di puncak kartu dengan Start Ollama (22.2-b2); katalog tetap terlihat, Download mati |

## Catatan
- Hanya dokumen: `mockup-fase-22.html` dan berkas ini. Tanpa kode.
- Angka spesifikasi di mockup adalah contoh. Nilai sebenarnya diverifikasi dari halaman model ollama.com pada hari 22.2-f dimulai (tabel sumber di PR 22.2-f).
- Pratinjau lewat URL: `mockup-fase-22.html#seg=pm&dl=idle|confirm|disk|downloading|failed|done|off&w=720&theme=dark`, `#sheet=ollama`, `#lms=1`, `#signin=0`.
