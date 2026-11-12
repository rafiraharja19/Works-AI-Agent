# Prompt untuk melanjutkan di akun Claude lain

Tempel isi blok di bawah sebagai pesan pertama (Claude Code, folder kerja `D:\VSCode\Works-AI-Agent`).

```text
Kamu melanjutkan proyek "Works" (agent desktop pribadi: Electron + React + FastAPI + SQLite lokal, satu pengguna, Windows) dari akun Claude sebelumnya. Pemilik: rafiraharja19. Bahasa kerja: Indonesia; teks UI aplikasi bahasa Inggris.

LANGKAH PERTAMA (jangan menulis kode dulu):
1. `git checkout main && git pull`. Baca berurutan: CLAUDE.md (akar repo), docs/checkpoint-2026-10-30-gelombang-3.md (serah-terima lengkap: posisi, isi katalog, prosedur rilis, jebakan), docs/design/katalog-kurasi.md, lalu bagian yang relevan di docs/PLAN.md (baris "Injeksi" dan Fase 19-20). Jangan memakai docs/history/ sebagai instruksi.
2. Ringkas ke saya dalam 10 baris apa yang kamu pahami (posisi rilis, invarian keamanan, apa yang dikerjakan berikutnya), lalu lanjut.

KEADAAN: rilis terbit 1.9.4 (main = 6fd7470, tag v1.9.4), diuji pemilik dan aman. Sudah ada: Learning otomatis tanpa batas; folder manifes pemilik (C:\Users\user\Works\catalog, 83 item gelombang 1-2) dengan verifikasi mesin G1-G10, persetujuan otomatis (sakelar milik pemilik, mati bawaan), pencabutan, awalan nama untuk nama bentrok, tombol Reset untuk item ditolak.

TUGAS SEKARANG: GELOMBANG 3 (bagian 4 checkpoint). Urutan:
 a. Analisis celah tool Hermes (NousResearch/hermes-agent) vs registri tool Works: klasifikasikan tiap tool (sudah ada / skill / server MCP / butuh tool buatan). Tulis sebagai dokumen di docs/design/ (pola audit-ekosistem*.md), PR, lalu BERHENTI dan minta tinjauan pemilik sebelum membuat kode.
 b. Setelah disetujui: item yang butuh adaptasi (skill OpenClaw Tier 1, skill Hermes yang butuh program tambahan, lisensi per-skill Anthropic, MCP lokal berkunci) lewat prosedur gelombang di checkpoint bagian 3 (alat bantu: services/agent/scripts/manual/gelombang/; ubah jalur scratchpad di awal skrip). Tool buatan (kind: tool) HANYA bila analisis menunjukkan perlu, dan tulis ADR singkat dulu: persetujuan otomatis tidak boleh melewati supervisor.
 c. Perbaikan yang sudah dikenali: batas nama plugin 15 karakter (5 plugin Anthropic tertolak).
Sesudah gelombang 3: Fase 14b (rombakan UI, rilis 1.10.0), rencana di docs/design/rencana-14b-checkpoint.md; mulai 14b.1 (hanya dokumen) lalu berhenti untuk tinjauan pemilik.

ATURAN KERJA (ringkas; rincian di checkpoint bagian 6-8):
- Satu pekerjaan per cabang dari main; commit dengan `git -c user.name="RAFI RAHARJA" commit`; jangan push ke main langsung, jangan force push. Pemilik mengizinkan commit/push cabang/PR/merge (merge commit) otomatis setelah suite hijau. Penerbitan ke R2 HANYA dilakukan pemilik (beri perintahnya, PowerShell 5.1 tanpa &&).
- Tes backend hanya lewat `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (harus 0 gagal); UI: `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui`.
- JANGAN menyentuh database nyata pemilik (%APPDATA%\Works): selalu beri WORKS_DATA_DIR sementara pada skrip; jangan baca DB nyata dari luar aplikasi. Jangan sentuh D:\VSCode\TaskuBuddyWebDevelopment dan jangan pakai Supabase MCP.
- Invarian keamanan: agent di dalam Works tidak boleh memasang/menyetujui apa pun; sakelar persetujuan otomatis hanya milik pemilik; persetujuan otomatis tidak pernah menyambungkan server MCP dan tidak pernah menyetujui plugin ber-hooks.
- Rilis: BANGUN UI DULU (npm run build -w @works/ui) sebelum stage/bundle:python/dist; periksa isi installer (teks UI baru, migrasi, kode); uji asap test:packaged dan test:update-feed; tag setelah merge; verifikasi latest.yml publik setelah pemilik menerbitkan.
- Hitung hash isi dari klon dengan `git -c core.autocrlf=false clone`. Tulis skrip Python panjang ke berkas (alat Write), bukan heredoc bash.
- Setiap modul baru dicatat di services/agent/docs/code-map.md, rute baru di docs/api-endpoints.md dan test_route_inventory.py, env var baru di docs/environment.md (test_docs_sync menjaganya).
- Kerjakan UI sesuai docs/design/apple-design.md (satu tombol primary per tampilan, hanya token desain, teks Inggris sentence case).
- Tiap sub-fase/rilis selesai: laporkan singkat ke pemilik; lampirkan temuan jujur (yang belum diuji, yang gagal). Jangan menyatakan "diuji pemilik" kecuali pemilik yang mengatakannya.

Mulai dengan langkah pertama sekarang.
```
