# Rencana Works

Satu-satunya sumber **status dan tugas**. Alasan keputusan dan arsitektur ada di [ARCHITECTURE.md](ARCHITECTURE.md). Isi `docs/history/` adalah arsip: jangan dipakai sebagai instruksi.

## Aturan kerja
- Satu fakta di satu tempat; dokumen lain cukup menautkan. Status hanya di tabel di bawah.
- Status FASE hanya di tabel di bawah; serah-terima sesi yang sedang berjalan ada di `docs/status/` (lihat `CLAUDE.md`, "Kerja tahan putus").
- Satu fase = satu branch `fase-N-slug`, commit per modul. Push dan merge hanya dengan izin pemilik. **Fase 13–17:** satu sub-fase = satu branch `fase-N-M-slug` dan satu PR, satu irisan = satu commit. Setelah PR 13.2 di-merge, Sonnet boleh push cabang fitur, membuka PR, dan merge (merge commit, bukan squash) setelah CI hijau dan audit sub-fase lulus, kecuali di titik BERHENTI (§0.5). Push langsung ke `main`, force push, dan hapus tag tetap dilarang (keputusan D2).
- UI dan desain: ikuti `docs/design/works-design.md` (acuan desain Works, disetujui pemilik 2026-11-24). Mockup baru dan UI baru wajib memakai token, skala, komponen, dan aturan mockup di dokumen itu.
- Mulai tiap fase dengan **Audit** miliknya (baca-saja, hasilnya dicatat di commit/PR), lalu **Isi**. Jangan mengerjakan yang ada di **Tidak termasuk**.
- Baca hanya dokumen di baris **Baca** fase itu.
- Nama yang belum ada di repo ditandai *(baru)*. Path lain di dokumen ini ada di repo.
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Repo TasKU (`D:\VSCode\TaskuBuddyWebDevelopment`) dan Supabase MCP tidak disentuh. File Python LF.
- CI PR & `main` (2026-12-01, item 51): berjalan di GitHub cloud runner (`ubuntu-latest` untuk `changes`, `ui`, `ci-ok`, dan `keamanan.yml`; `windows-latest` untuk `backend` 4 shard dan `desktop`/Electron), rincian di [design/ci-tests.md](design/ci-tests.md).
- Perbaikan cache `model_catalog` Windows (2026-12-02, item 54): `_atomic_write_json` membuang entri `_file_cache` setelah `os.replace` agar tulis berurutan berukuran sama pada tik mtime yang sama tidak mengembalikan salinan basi; rincian di [status/fix-model-catalog-cache.md](status/fix-model-catalog-cache.md).
- Stabilkan tes typing Telegram (2026-12-02, item 55): `test_typing_is_refreshed_while_the_turn_runs` menunggu kondisi `sendChatAction >= 3` dengan batas waktu alih-alih 30 tik `asyncio.sleep(0)` lintas `asyncio.to_thread`; rincian di [status/fix-telegram-typing-flaky.md](status/fix-telegram-typing-flaky.md).

**Gerbang global** (berlaku di setiap fase, tidak diulang di bawah):
1. `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` → 0 gagal. Wajib memakai `.venv` proyek (Python sistem tidak punya `sqlite_vec`/`mcp` dan menghasilkan kegagalan palsu); uji loopback HTTP butuh `NO_PROXY=127.0.0.1,localhost`.
2. `rg -i supabase` dan `rg -i tasku` hanya menemukan `docs/history`, `docs/reference`, `docs/PROVENANCE.md`, dan dokumen backend lama yang berbanner sejarah.
3. Ada test untuk perilaku baru (SQLite `:memory:` sungguhan atau provider palsu, bukan mock tipis).

**Glosarium:** *fase* = satuan kerja di tabel; *gerbang* = syarat selesai; *tugas* = baris `agent_tasks` *(baru)*; *event* = baris `agent_events` *(baru)*; *kanal* = desktop / web-remote / telegram; *persetujuan* = jawaban pemilik atas aksi berisiko; *`Executor`* = antarmuka eksekusi host/Docker; *kandidat* = tool atau kode inti yang belum lolos pipeline.

## Tabel fase
| Fase | Status | Lapisan | Isi ringkas | Bergantung | Gerbang khusus |
|---|---|---|---|---|---|
| 0 | Selesai | Dasar | Monorepo, salinan, rebranding | — | — |
| 1a | Selesai | Dasar | `services/agent/store/` SQLite, 14 fungsi RPC, Supabase dihapus | 0 | 1866 test lulus |
| 1b | Selesai | Dasar | Kunci backend + sisa 1a | 1a | Lihat 1b |
| 2 | Selesai backend (sisa: lihat Sisa terbuka) | Inti | Provider netral | 1b | Lihat 2 |
| 3 | Selesai backend (sisa: lihat Sisa terbuka) | Inti | Run Manager, event, channel layer | 2 | Lihat 3 |
| 4 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | Izin, audit, `Executor`, tool lokal, MCP | 3 | Lihat 4 |
| 5 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | Cron, subagent, notifikasi | 4 | Lihat 5 |
| 6 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | FTS5 dan memori vektor | 3 | Lihat 6 |
| 7 | Selesai backend (sisa: lihat Sisa terbuka) | Kemampuan | Skill agentskills.io | 4, 6 | Lihat 7 |
| 8 | Selesai | Permukaan | UI lepas cloud, Electron | 7 (5 untuk halaman tugas) | Lihat 8 (sub-fase 8a–8f) |
| 9 | Selesai 9.0–9.7; 9.8 dilewati atas keputusan pemilik 2026-10-21 (agent tidak mengubah kode inti; pembaruan inti tetap lewat commit manusia). `live_fixer.py` dijalankan pemilik dengan token nyata: SEMUA LULUS (kandidat berbug diperbaiki fixer, lolos pipeline penuh pada versi 2, `fix_rounds` = 1, belum aktif sebelum persetujuan, pemakaian tercatat) | Pengawasan | Supervisor, pengembangan mandiri | 8 | [design/self-improvement.md](design/self-improvement.md) bagian 9 dan 10 |
| 10 | Selesai (uji nyata dengan bot Telegram dan tailnet sungguhan menyusul) | Permukaan | Telegram dan Tailscale | 8 | Lihat 10 |
| 11 | Selesai | Permukaan | Plugin sebagai paket | 7 | Lihat 11 |
| 13 | Selesai (13.1 tag `v1.1.3`; 13.2 dokumen) | Fondasi | CI hijau, dokumen rencana dan aturan desain | 12 | Lihat Fase 13–17 §4 |
| 14 | Selesai (14.1–14.5, gerbang, rilis 1.2.0 tag `v1.2.0`) | Permukaan | UI Apple: token, komponen, struktur, platform, a11y (rilis 1.2.0) | 13 | Lihat Fase 13–17 §5 |
| 15 | Selesai (15.1–15.13; rilis 1.3.0, 1.4.0, 1.5.0, tag `v1.5.0`, 2026-10-27; bukti: §8 di bawah. Sisa: uji live sebagian dan keputusan kompresi 15.10 di 22.6-d) | Kemampuan | Kesetaraan OpenClaw/Hermes (rilis 1.3.0, 1.4.0, 1.5.0) | 14 | Lihat Fase 13–17 §6 |
| 16 | Selesai (2026-10-28): 147 dari 165 kasus ✅, 11 ◐, 5 ☐, 2 ditunda (C12-03, C12-18); 15 temuan T16-1..15 | Penutup | Uji kapabilitas sekali, setelah 1.5.0 | 15 | Belum tuntas: C7-25 [P], C13-50 (live brankas), C13-04 pembanding Gemini, C12-11/C13-25/26/53/54 sebagian, C15-xx baru dari Fase 18. Temuan T16-3/8/13 tanpa perubahan kode (bukan masalah kode atau belum direproduksi); sisanya diperbaiki (#63-65, #81, #84, #85). Ringkasan di `uji-nyata.md` E.8; Lihat Fase 13–17 §7.1 |
| 17 | Belum | Kemampuan | Item besar, masing-masing dengan ADR dan persetujuan | 16 | Lihat Fase 13–17 §7.3 |
| 18 | Selesai (18.1–18.7, rilis 1.6.0 tag `v1.6.0`, 2026-10-28) | Kemampuan | Mode pengerjaan Manual / Plan / Auto per percakapan dan per jadwal | 16b, 16 | Lihat Fase 18 (§7.4) dan [design/mode-pengerjaan.md](design/mode-pengerjaan.md) |
| 19 | Berjalan (19.0 ☑ PR #103; 19.1 ☑ PR #104; 19.2 ☑ PR #106; 19.3 ☑ PR #107; 19.4 ☑ PR #108; 19.10a ☑ PR #109; 19.10b ☑ PR #110; 19.11 ☑ PR #111; 19.5 ☑ PR #112; rilis 1.7.0 ☑ PR #113; 19.6 ☑ PR #114; 19.7 ☑ (merge 9352610)) | Kemampuan | Ekosistem: katalog terkurasi skill/MCP/plugin, gating dan secret skill, Google lewat MCP, browser lewat chat dan profil harian (19.10), kanal Email (Gmail API) dan WhatsApp Web (rilis 1.7.0 dan 1.8.0) | 18 | Lihat Fase 19 (§7.5) dan [design/katalog-kurasi.md](design/katalog-kurasi.md) |
| 20 | Berjalan (20.1 dimulai lebih awal atas permintaan pemilik 2026-10-30, sebelum 19.8 dan 19.9 lulus uji; rilis **1.8.1**) | Kemampuan | Audit ekosistem yang terpasang, perbaikan temuan, lalu profil subagen per peran dari hasil audit | 19 | Lihat Fase 20 (§7.6) |
| 14b | Selesai (rilis 1.10.0 tag `v1.10.0`, 2026-11-17; auto-update 1.9.8 → 1.10.0 dikonfirmasi pemilik; tindak lanjut di [status/audit-14b-status.md](status/audit-14b-status.md); desain disetujui 2026-10-29, rencana implementasi utuh 2026-10-31) (rilis **1.10.0**) | Permukaan | Rombakan UI pola chatbot (sidebar gabungan, Settings modal, Session rail berkartu, composer + reasoning, kartu pertanyaan inline, Agentic activity stream, Skills & tools + Inbox) dengan backend dikunci lebih dulu | 21 | Lihat Fase 14b (§7.7) dan [design/rencana-14b.md](design/rencana-14b.md); gerbang sapuan UI dibangun di 14b.T |
| 14b-PA | Berjalan (rencana disetujui pemilik 2026-11-06; P0.1 dokumen) | Permukaan | Perbaikan pasca-audit demo 14b: 11 revisi + 3 temuan pemilik, PR di luar Plan (208, 211, 42, 21.7, 20.3, 127), P0–P11 dari fondasi ke permukaan | 14b | [design/rencana-perbaikan-pasca-audit-14b.md](design/rencana-perbaikan-pasca-audit-14b.md), status [status/perbaikan-pasca-audit-14b.md](status/perbaikan-pasca-audit-14b.md) |
| 14b-L | Selesai (L0–L9 merge; rilis 1.10.0 tag `v1.10.0`, 2026-11-17; L10 = Fase 14c belum; status [status/audit-14b-status.md](status/audit-14b-status.md)) | Permukaan | Lanjutan 14b sesudah 9f: penutupan gerbang §3.6, L0–L9 sampai rilis 1.10.0 | 14b-PA | [design/rencana-14b-lanjutan.md](design/rencana-14b-lanjutan.md), status [status/rencana-14b-lanjutan.md](status/rencana-14b-lanjutan.md) |
| 14c | Belum (rencana disetujui pemilik 2026-11-17) | Kemampuan | Item yang ditunda dari 14b (AS-38 s.d. AS-44: Stop membunuh proses, output tool mengalir, biaya per tool call, izin kedaluwarsa, retry per langkah, steer, progres kanal), rilis 1.11.0 | 14b-L (1.10.0) | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "14c" |
| 22 | Belum (rencana disetujui pemilik 2026-11-17; 22.0 dokumen status berjalan) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Kemampuan | Adopsi rujukan: celah keamanan memori otomatis dan token Claude bersama, provider (preset, uji sambungan, katalog model), gaya jawaban, enam butir kecil inventaris; rilis 1.12.0 dan 1.13.0 | 14c, 22U | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "22.0" sampai "22.6" |
| 22U | Belum (rencana disetujui pemilik 2026-11-17) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Permukaan | Perbaikan UI dari audit UI 2026-11-17 dan penyederhanaan UI untuk pemula; sapuan teks di 1.13.0, sisanya 1.12.0 | 14c | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "22U" |
| 22S | Belum (disetujui pemilik 2026-11-20) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Permukaan + Kemampuan | Side chat yang bekerja: tool sama dengan main chat (ask user, berkas, shell, MCP) lewat kartu izin, tool tulis ditolak saat main berjalan di folder sama, kirim hasil ke main chat sebagai kartu "From side chat" setelah konfirmasi; rilis 1.13.1 | 22, 22U | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "22S" |
| 23 | Belum (rencana disetujui pemilik 2026-11-17) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Kemampuan | Mesin CLI di chat: Claude Code dan Codex sebagai mesin agent percakapan, semua tool Works lewat MCP dengan kartu izin Works; rilis 1.14.0 | 22, 22U | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "Fase 23"; rancangan [design/adr-cli-di-chat.md](design/adr-cli-di-chat.md) |
| 23R | Belum (disetujui pemilik 2026-11-20) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Kemampuan | Mesin dari remote dan kanal: `/model` dan menu bernomor setelah `/new` di Telegram/WhatsApp, pemilih enam mode di halaman remote, konfirmasi tiap pilih/ganti mesin, view-only boleh memakai mesin CLI/agen eksternal, Hermes/OpenClaw di kanal dan jadwal; rilis 1.17.0 | 23M, 23X, 23-f, 22.4-a | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "23R" |
| 23M | Belum (disetujui pemilik 2026-11-20) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Permukaan + Kemampuan | Mode mesin di UI: enam mode datar di composer (Works Cloud, Claude Code, Codex, Hermes, OpenClaw, Ollama Local), ganti mesin kapan saja dengan paket serah-terima konteks dan sesi per mesin, Settings Models & keys per mode, Subagents dengan mesin per profil; rilis 1.16.0 | 23, 23X | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "23M" |
| 23X | Belum (disetujui pemilik 2026-11-20) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Kemampuan | Agen eksternal lewat ACP: Works sebagai GUI/runner untuk Hermes Agent dan OpenClaw (otak, tools, memori milik agen itu), satu adapter ACP umum di atas `cli_engine/`, hanya agen dengan protokol resmi; rilis 1.16.0 | 23 (23-a0, 23-d), 23W | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "23X"; rancangan `design/adr-agen-eksternal.md` (ditulis di 23X-0) |
| 23W | Belum (disetujui pemilik 2026-11-20) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Kemampuan | Sesi worktree: satu sesi memulai sesi anak di git worktree terpisah, hasil kembali ke induk, sesi anak bisa memakai subagen; subagen dan worktree buatan Claude Code/Codex tampil di rail dan sidebar (K-26 sampai K-30); rilis 1.15.0 | 23 (23W-f), 22.6-b, 22.6-d | [design/rencana-fase-22.md](design/rencana-fase-22.md) §5 "23W"; rancangan `design/adr-sesi-worktree.md` (ditulis di 23W-0) |
| 24 | Belum (disetujui pemilik 2026-11-21; mulai setelah R1 rilis 1.12.0) **Digantikan Fase 25–42 (2026-11-24; renumber 2026-12-08): irisan yang belum merge dinomori ulang di [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) §7.** | Kemampuan | Kanal grup: akun kedua Telegram (MTProto) dan nomor kedua WhatsApp; baca isi grup/saluran saat ditanya (grup WhatsApp disimpan dengan masa simpan per grup), kirim teks + lampiran atas perintah pemilik lewat kartu izin (KG-1 sampai KG-7) | 22.1 (gerbang asal dan pola injeksi) | [design/rencana-fase-24-kanal-grup.md](design/rencana-fase-24-kanal-grup.md) |
| 25 | Selesai (25.0–25.11 selesai, PR #768 merge; rilis 1.12.0 terbit di R2 2026-11-27, tag `v1.12.0` @ `6b3ceff0`; gerbang Terse 10% dilewati atas keputusan pemilik 2026-11-26; konfirmasi auto-update pemilik belum dicatat) | Kemampuan + Permukaan | Provider lokal, katalog model, kunci: pensiun apple-design (25.0), preset gratis, nyalakan server lokal, katalog model + `price_source`, katalog dan unduh Ollama, key pool 50 kunci + impor + metrik (D1), statistik dan dashboard gaya; rilis 1.12.0 | 14c | Skema 25.3; keamanan 25.2, 25.5; gerbang Terse dilewati (2026-11-26); [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md); [status/audit-fase-25.md](status/audit-fase-25.md) |
| 25c | Selesai (25c.1–25c.8 merge, terakhir PR #780; rilis 1.12.1 tag `v1.12.1` (2026-11-27); rilis perbaikan pratinjau 1.12.2 (#788, #789, #790, #791 + tindak lanjut audit #784, #785) tag `v1.12.2` (2026-11-28); konfirmasi auto-update pemilik belum dicatat) | Permukaan | Perbaikan UI dari uji pemilik 1.12.0: accordion Settings terlipat, Edit provider, kunci Gemini `AQ.`, fokus tanpa cahaya, code block diperluas, pratinjau berkas di tengah (panel kanan dibuang), Session rail (garis, Created by AI, Changes inline, Background tasks), chip berkas setelah `run_shell`, tooltip side chat; rilis 1.12.1 & perbaikan pratinjau 1.12.2 | 25 | Mockup [design/mockup-fase-25c.html](design/mockup-fase-25c.html) disetujui; keamanan 25c.7 & 25c.6 lulus; [design/rencana-fase-25c.md](design/rencana-fase-25c.md); [status/audit-fase-25c.md](status/audit-fase-25c.md); [releases/1.12.1.md](releases/1.12.1.md); [releases/1.12.2.md](releases/1.12.2.md) |
| 25d | Selesai (disetujui pemilik 2026-11-27; 25d.1–25d.6 plus 25d.5a dan 25d.5b merge, terakhir #802; audit 25d.7 bersih tanpa temuan blokir: [status/audit-fase-25d.md](status/audit-fase-25d.md); perbaikan R-4 warna hex di luar token selesai di PR #811: [status/fase-25d-fix-r4.md](status/fase-25d-fix-r4.md); perbaikan R-2/R-3 skrip uji Electron di PR #810: [status/fase-25d-fix-r23.md](status/fase-25d-fix-r23.md); perbaikan S-1 SaveMenu di artefak gambar, ekspor chat, dan kartu Files selesai 2026-12-01 di PR #812: [status/fase-25d-fix-s1.md](status/fase-25d-fix-s1.md); audit Picker modal + R-1 CSP Picker selesai 2026-12-01 di `fix-picker-drive-modal`: dikembalikan ke browser sistem D-1 b1 sesuai kebijakan Google, CSP tanpa `*.google.com`, [status/fix-picker-drive-modal.md](status/fix-picker-drive-modal.md); audit & perbaikan kunci Gemini + pemetaan galat `provider_rejected` + Finish Setup `Add models` selesai 2026-12-01 di `fix-provider-key-ditolak`: [status/fix-provider-key-ditolak.md](status/fix-provider-key-ditolak.md); uji live pemilik lulus 2026-12-01; audit pasca-perbaikan #805–#814 selesai 2026-12-01 bersih siap build ulang 1.12.3: [status/audit-fase-25d-pasca.md](status/audit-fase-25d-pasca.md); perbaikan rekomendasi REC-1–REC-4 selesai 2026-12-01 di `fix-25d-rec`: [status/fix-25d-rec.md](status/fix-25d-rec.md) — rilis 1.12.3 terbit tag `v1.12.3` (2026-12-01)) | Permukaan | Composer ringkas dan popover padat: composer satu strip saat idle, membesar saat diklik, mengecil setelah kirim, transisi halus; semua kartu dropdown Works memakai gaya kartu baru (lebih kecil, teks 12 px, latar `--pop` yang kontras; acuan `design/works-design.md` Lampiran A §11), ikon mode, logo provider; halaman Settings › Models & keys › Google untuk client OAuth, API key Picker, dan App ID; Google Drive dipulihkan (upload lewat Picker browser sistem, Save to Google Drive di semua download); rilis 1.12.3 | 25c | Mockup [design/mockup-fase-25d.html](design/mockup-fase-25d.html) disetujui; spike 25d.4 ⏸; keamanan 25d.5a dan 25d.5; [design/rencana-fase-25d.md](design/rencana-fase-25d.md) |
| 25b | Selesai (25b.0–25b.23 dan perbaikan audit 25b.13 merge ke `main`, terakhir PR #848; rilis 1.12.4 terbit 2026-12-03 (tag `v1.12.4`, R2); auto-update 1.12.3 → 1.12.4 dikonfirmasi pemilik: [status/rilis-1-12-4.md](status/rilis-1-12-4.md); disetujui pemilik 2026-11-24; 25b.0 ditambah no. 7 dan 10 dari 25c, 2026-11-27; rilis bergeser ke 1.12.4 karena 25d (1.12.3)) | Permukaan | Komponen chat ke acuan desain Works: bingkai kartu artefak (K-1) + kontras kartu aksi dan setelan Card size, 22 komponen artefak/chat didesain ulang sesuai mockup yang disetujui per komponen (K-2 angka besar 20/600); Audio, Gallery, Lightbox, Math tetap; rilis 1.12.4 | 25d | Mockup [design/mockup-komponen-chat.html](design/mockup-komponen-chat.html) disetujui; audit [design/audit-komponen-chat-2026-11-24.md](design/audit-komponen-chat-2026-11-24.md); [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) "Fase 25b" |
| 26 | Berjalan: 26.1–26.5 merge; 26.6 audit selesai 2026-12-03, lulus tanpa temuan tinggi ([design/audit-fase-26.md](design/audit-fase-26.md)); dokumen di PR 26.6c | Kemampuan + Permukaan | Izin dan rahasia: hook tidak mengubah argumen diam-diam (A7), Always allow / Edit rule dari kartu izin (A1), kartu rahasia `request_secret` (A2); rilis 1.13.0 bagian 1 | 25 | Keamanan 26.1–26.3; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 26b | Berjalan (disetujui pemilik 2026-12-03): 26b.0 (#865), 26b.1 (#868; uji live pemilik `generate`, embed, satu `decide` belum dicatat), 26b.2 (#875), 26b.3 backend (#876; UI Inbox ditahan), 26b.9 audit (#879) merge; 26b.9b patch S1–S2 🔒 berjalan (PR ke `main`) | Kemampuan + Permukaan | Gemini Decision 1 (role decide: smart approval, penyaring kanal); irisan aktif 26b.0–26b.3, 26b.9, 26b.9b; pemilihan skill dan Embedding 2 ditunda ke Cadangan; routing giliran dibuang; rilis ditentukan pemilik | 26 | Keamanan 26b.1, 26b.2, 26b.3, 26b.9b; [design/rencana-fase-26b.md](design/rencana-fase-26b.md); [design/audit-fase-26b.md](design/audit-fase-26b.md) |
| 26c | Berjalan: 26c.0 (#866), 26c.1 (#869), 26c.2 (#877), 26c.4 (#867) merge; 26c.5 🔒 (tautan sign-in kanal, PR #881) terbuka; 26c.3 (UI kartu Connect) dipindah ke sesudah Fase 29 agar memakai primitif UI baru; 26c.6 belum | Kemampuan + Permukaan | Kartu Connect connector/MCP di chat: tiga keadaan (sign in, approve, install) lewat klik pemilik, skill `requires.mcp` | 26 (26c.3: 29) | [design/rencana-fase-26c.md](design/rencana-fase-26c.md) |
| 27 | Berjalan (disetujui pemilik 2026-12-08; 27.1 #874, 27.2 🔒 #884, 27.3 #878, 27.4 🔒 #880, 27.5 #883 merge; 27.9 audit selesai 2026-12-08, lulus dengan catatan rendah `R1`–`R5`, menunggu uji live pemilik: [design/audit-fase-27.md](design/audit-fase-27.md)) | Permukaan + Kemampuan | Bug kritis: urutan tombol zoom pratinjau (A1), persetujuan WhatsApp menggantung (A2), Appearance tidak sinkron live ke side chat (A3), STT `network` diganti `MediaRecorder` + `POST /api/stt` Gemini Flash (A4); rilis 1.13.0 | 26 | Keamanan 27.2, 27.4; [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md); [design/audit-fase-27.md](design/audit-fase-27.md) |
| 28 | Berjalan (disetujui pemilik 2026-12-08; 28.0 tabel kontras WCAG + keputusan `K28-1` A, `K28-2` B, `K28-3` A, `K28-4` A, `K28-5` C merge di PR #886; 28.1 palet tema gelap Orca Dark merge di PR #887; 28.2 🔒 paket font lokal offline merge di PR #889; 28.9b patch audit (S1 `--selected` `#353535`, S3 atribusi Nerd Font, R1, R3; PR menunggu merge), 28.4 ukuran teks per 1 px + Ctrl+Scroll + Settings `fullscreen` merge di PR #888; 28.3 font sistem IPC + `FontAutocomplete` selesai, PR #890 merge; 28.9 audit selesai 2026-12-09, lulus dengan catatan: 0 tinggi, 3 sedang `S1`–`S3`, 8 rendah `R1`–`R8`, menunggu uji manual pemilik: [design/audit-fase-28.md](design/audit-fase-28.md)) | Permukaan | Token warna dan font: palet Orca Dark (hanya tema gelap) + tabel WCAG, paket font Geist/Geist Mono/Fira Code/Symbols Nerd/Noto Symbols 2, font sistem + `FontAutocomplete`, ukuran teks per 1 px + Custom + Ctrl+Scroll, Settings size `fullscreen` (G1, G5, C8, H4 sebagian); rilis 1.13.0 | 27 | Tabel WCAG 28.0 disetujui 2026-12-09 ([design/works-design.md](design/works-design.md) §2.1); keamanan 28.2 (paket baru); [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 29 | Berjalan: 29.1 tombol (merge), 29.2 kontrol pilihan (merge), 29.3 menu/ContextMenu/popover/tooltip (merge), 29.4 dialog tunggal + toast kanan bawah (merge); 29.9c tombol Restore/Delete dialog arsip chat 32 px (bawaan IconButton, tanpa `size`), pengecualian tes penjaga dihapus (PR terbuka; Restore/Delete dikecualikan dari aturan sentuh <768 px lewat `data-archive-action`); 29.9b patch S1 IconButton (PR terbuka: bawaan sudah 32 sejak 29.1, penimpaan ukuran diarahkan ke prop, Stop subagen 22 px pengecualian pemilik); 29.9 audit selesai ([design/audit-fase-29.md](design/audit-fase-29.md): lulus dengan catatan, 3 sedang, 9 rendah, tanpa temuan tinggi; menunggu uji manual pemilik) | Permukaan | Primitif UI: tombol 24/28/32/36, switch/checkbox/radio/select/segmented, menu + ContextMenu, popover, tooltip, dialog, toast (G2–G4); rilis 1.13.0 | 28 | [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 30 | Berjalan (disetujui pemilik 2026-12-08; 30.1–30.7 dan perluasan logo merge, 30.8 ⏸ menunggu mockup; audit 30.9 di [design/audit-fase-30.md](design/audit-fase-30.md)) | Permukaan | Polish permukaan: Settings (B1, B3, B5, B7), shell chat (B2, B4, B6, B12), kartu chat (B10, B11), berkas (B8, B9), logo pihak ketiga (C1, 30.5/30.5b PR #907, #909, #912) dan batas lampiran 20 (PR #908), resize sidebar 245 px (190–360, nilai pemilik dari mockup Obsidian; 30.6 PR #903) + accordion Bots/Recents (B13), ChatCalc (C6, 30.7 PR #905); kartu chat ramping dan latar artefak (B10, B11) di 30.3 (PR #906), Margin Explain (C3); rilis 1.13.0 | 29 | Mockup Margin Explain 30.8 ⏸; [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 31 | Belum (disetujui pemilik 2026-12-08) | Kemampuan + Permukaan | Fitur mandiri: rincian konteks + ContextCard stacked bar (C5), cek versi + updater dependency di Settings > Desktop (C4), menu tray ringkas (C7); rilis 1.13.0 | 29 | Keamanan 31.1, 31.3; daftar tray 31.5 ⏸; [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 32 | Belum (disetujui pemilik 2026-11-24) | Kemampuan + Permukaan | Remote (izin per perangkat, Web Push, PWA), health checks, web search cadangan Brave, skill riset mendalam, sapuan teks U-H; rilis 1.13.0 di 32.8 setelah 27–31 merge | 26, 27–31 (rilis 32.8) | ADR 32.0 + spike HP; keamanan 32.1, 32.2; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 33 | Belum (disetujui pemilik 2026-12-08) | Permukaan | Workspace shell: tab workspace menggantikan drawer `SidePanel` (Full Replacement), `WorkspaceLayoutModel` + MRU + restore aman, `WorkspaceTabBar`, split 1–4 pane (F5), menu `+` 3 lapis (D2/H3), hover card + ContextMenu tab, `ChatLandingState` (H1–H4); rilis 1.13.1 | 32 | Revisi ADR #855 (33.0 ⏸); [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 34 | Belum (isi lama Fase 28, disetujui pemilik 2026-11-24; revisi tab 2026-12-08) | Permukaan + Kemampuan | Isi tab workspace: side chat penuh (asal 22S) sebagai tab dengan Pop out to window, `send_to_main` + ActionArtifact, terminal tertanam (node-pty, xterm), tab browser Chromium + halaman tab baru + Suggested Web (D3), Works Browser + `SourcesCard` buka tab (D4), Grab/Draw, impor bookmark, Run code block = terminal, Picker Drive di tab (spike), impor cookie; rilis 1.13.1 | 33 | Mockup T12–T14 [design/mockup-fase-25c.html](design/mockup-fase-25c.html); keamanan 34.1, 34.2, 34.4, 34.6, 34.8–34.12, 34.14; [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md); [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 35 | Belum (disetujui pemilik 2026-12-08) | Kemampuan + Permukaan | Bot inti (3 lapis: Bot → `dispatch_bot` worktree → subagent): migrasi `0081_bots`, `bot_policy` (`inherit_global=0`), API + SOUL/MEMORY + ekspor/impor `.md` + impor Orca, `bot_id` di jobs/webhooks/workflows, accordion Bots, `CreateBotModal`, `BotFirstScreen`, Settings > Bots, popover Usage · all agents (F1–F4, F6); rilis ditentukan pemilik | 33 | ADR + skema 35.0 ⏸; keamanan 35.1–35.4; [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 36 | Belum (disetujui pemilik 2026-12-08) | Permukaan + Kemampuan | Settings pendukung: Terminal + Quick Commands, Shortcuts (remap + konflik), perluasan 5 pane, galeri Artifacts di Knowledge, Stats, Setup checklist, Privacy guard (I1–I4); rilis ditentukan pemilik | 34, 35 | Keamanan 36.2, 36.7; [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 37 | Belum (disetujui pemilik 2026-11-24) | Kemampuan + Permukaan | Mesin CLI di chat + mode mesin (asal 23 dan 23M-0/a/b/c): Claude Code, Codex, Works MCP, serah-terima konteks, satu UI pemilih enam mode; engine CLI per Bot (37.11b); rilis 1.14.0 | 34 | ADR 23-0 + mockup 23M-0 (37.0); keamanan tiap irisan 🔒; uji live; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 38 | Belum (disetujui pemilik 2026-11-24) | Permukaan | Composer dan katalog: menu `/` dengan ikon dan pil perintah (D5), Popular MCPs grid 3/5/1 (D4); rilis 1.14.1 | 37 | Mockup disetujui 2026-11-24; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 39 | Belum (disetujui pemilik 2026-11-24) | Kemampuan + Permukaan | Sesi worktree (asal 23W) + pemilih model pekerja, merge lokal, bersihkan worktree (D3); `dispatch_bot` + Worktree Cleanup (39.5b); rilis 1.15.0 | 37, 35 | ADR + mockup 39.0; keamanan; uji live; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 40 | Belum (disetujui pemilik 2026-11-24) | Kemampuan | Agen eksternal lewat ACP (asal 23X) + Settings per mode dan Subagents per mesin (23M-d/e); Bot di profil mesin (40.5b); rilis 1.16.0 | 37, 35 | ADR 40.0; keamanan 40.1; uji live; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 41 | Belum (disetujui pemilik 2026-11-24) | Kemampuan | Kanal: kirim berkas ke WhatsApp/Telegram lewat kartu, 50 MB, tombol cepat (D2) + mesin dari remote dan kanal (asal 23R); rilis 1.17.0 | 32, 37, 40 | Teks + mockup 41.0; keamanan; uji live HP; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| 42 | Belum (disetujui pemilik 2026-11-24) | Kemampuan | Kanal grup (asal 24); rilis 1.18.0 | 41 | ADR 42.0, mockup 42.1; keamanan; uji live; [design/rencana-fase-25-34.md](design/rencana-fase-25-34.md) |
| R | Belum (disetujui pemilik 2026-12-08) | Riset (dokumen saja) | R.1 audit 68 API Google (E1), R.2 evaluasi supermemory (E2), R.3 spike pratinjau DOCX/XLSX (C2), R.4 ADR Computer Use + daftar 7 "jangan diadopsi" (I5); kapan saja, hasilnya masuk Cadangan atau fase baru | — | [design/rencana-fase-27-36.md](design/rencana-fase-27-36.md) |
| 12 | **Selesai** (12.0–12.7, tag `v1.0`; sisa: uji pemilik B1–B12) | Penutup | Uji nyata dan siap pakai: pengaman data, kebersihan, CI, uji nyata, keamanan, bahasa pesan, Telegram, alur UI, rilis | 11 | Lihat Fase 12 |

Urutan: dasar (data, kunci) → inti (provider, runtime) → kemampuan → permukaan (UI, kanal). Run Manager (3) sebelum tool (4) agar perintah shell tidak putus saat klien putus; UI (8) setelah API stabil agar tidak dikerjakan dua kali. Konsekuensi: belum ada UI yang bisa dipakai sampai Fase 8; fase 2–7 diuji lewat test API dan klien uji CLI.
Fase 5 dan 6 tidak saling bergantung; urutan keduanya bebas setelah Fase 4 (6 hanya butuh 3).

## Urutan berikutnya
**Keputusan pemilik (2026-10-20):** (1) merge ke `main` **cepat**: setelah suite offline hijau + B0 + B1, uji nyata lain di `main` lewat cabang `fix-*`; (2) uji nyata B2–B8 **tidak** lewat skrip sementara, tetapi menjadi gerbang sub-fase 8 yang memakai fiturnya (sekali uji, lewat UI); (3) UI desktop = **SPA statis** (fungsi server TanStack Start dihapus, semua data lewat FastAPI lokal); (4) teks UI **bahasa Inggris saja**, i18n dihapus (bisa ditambah lagi nanti); pesan galat backend tetap seperti sekarang.
**Aturan cabang:** setelah A5 semua pekerjaan (termasuk side chat) bercabang dari `main`; tidak ada lagi cabang bertumpuk di atas cabang fase lain.

**Tahap A: konsolidasi backend** (satu cabang `integrasi-fase-1-7`; tiap push/merge atas izin pemilik)
| # | Langkah | Gerbang |
|---|---|---|
| A1 | Fast-forward `fase-5c-subagent-aman` ke `integrasi-fase-1-7` | suite penuh hijau |
| A2 (selesai) | Rapikan dokumen: status Fase 2–7 di tabel (sisa yang tersisa dipindah ke fase pemiliknya), hapus nama cabang dari baris **Status**, catat bahwa test wajib memakai `services/agent/.venv` (Python sistem tidak punya `sqlite_vec`/`mcp`) | tabel tanpa "Sebagian" yang tak jelas; `test_docs_sync` hijau |
| A3 (selesai: `test_migration_upgrade.py`, 6 test; keputusan pemilik 2026-10-21: cukup dengan data tiruan, tanpa salinan `works.db` nyata) | B0 sebagai test permanen: fixture DB skema 1a → migrasi 0002–0010 tanpa kehilangan data; lalu sekali pada salinan `works.db` nyata pemilik | versi 10, jumlah data sama, `integrity_check` ok |
| A4 (selesai 2026-10-21: Groq `openai/gpt-oss-120b` dan Gemini `gemini-3.1-flash-lite`, 5/5 OK masing-masing; fallback 429 teruji lewat provider palsu di test offline, bukan lewat jaringan) | B1: `scripts/manual/live_providers.py` untuk Gemini dan Groq (kunci lewat variabel lingkungan) | chat, tool call, fallback utuh |
| A5 | PR `integrasi-fase-1-7` → `main` (merge commit, bukan squash), tag `v0.1-backend`; hapus cabang/worktree lama atas izin | `main` = backend Fase 1–7 |

**Sisa terbuka** (satu-satunya daftar; dipindahkan dari baris Status tiap fase). Kolom Pemilik = tempat item dikerjakan; "tunda" = tidak dikerjakan sampai pemilik memintanya.
| Dari | Item | Pemilik |
|---|---|---|
| 2 | ~~unggah file Gemini, gambar, TTS memakai SDK langsung~~ audit 2026-10-21: unggah file tidak memakai SDK (lokal); hanya gambar AI dan TTS yang Gemini-saja (`generate_image`, `generate_speech`), tanpa padanan di provider lain, jadi adapter netral hanya menambah lapisan tanpa implementasi kedua | tunda (sampai ada provider kedua untuk gambar/TTS) |
| 3 | ~~anggaran token per tugas (umum, di luar batas subagent)~~ selesai (8-API-2: `/api/settings/budget`) | UI di 8c |
| 3 | ~~`request_approval` aksi staged lewat channel layer~~ selesai di Telegram (12.5, tombol inline) | — |
| 3 | tugas riset belum lewat Run Manager: audit 2026-10-21: riset mendalam mati bawaan (`AI_DEEP_RESEARCH=off`), belum punya UI, dan worker-nya sudah tahan restart sendiri (lease + fence); memindahkannya hanya menulis ulang kode yang tidak dipakai | tunda (sampai riset dihidupkan dan diberi UI) |
| 4 | ~~spike Docker nyata~~ selesai 2026-10-21 (B7): 17 pemeriksaan lulus terhadap Docker 29.9.1 (WSL2); temuan: swap belum dimatikan sehingga batas memori 512m tidak mematikan alokasi 900 MB -> `--memory-swap` = `--memory` | — |
| 4 | ~~aksi staged lama belum memakai `audit_log`~~ selesai (8-API-2) | — |
| 4 | ~~tool browser lewat server MCP Playwright~~ selesai (Fase 12 D10: plugin `plugins/playwright`, uji nyata `live_plugin_playwright.py` 7/7) | — |
| 4 | ~~OAuth MCP jarak jauh~~ selesai (Fase 12 D10: `mcp_oauth.py`, migrasi 0019, tombol Sign in/Sign out di Settings > Access; diuji dengan server MCP palsu berproteksi OAuth, `test_mcp_oauth.py` 12 test) | — |
| 4, 5, 6, 7 | UI persetujuan/folder/MCP, jadwal, subagent, memori, skill | 8c, 8d, 8e |
| 5 | ~~notifikasi OS dan autostart~~ selesai (8f) | — |
| 6 | ~~penyisipan otomatis memori ke prompt~~ selesai (`agent_memory.recall_block`, kata bermakna bersama; jalur vektor hanya bila `WORKS_MEMORY_MAX_DISTANCE` diisi). Ambang vektor default 0.5 sudah dikalibrasi dengan embedding nyata (lihat Hasil uji nyata) | — |
| 7 | pencarian semantik skill untuk koleksi besar | tunda |
| 7 | ~~aktivasi skill otomatis~~ selesai (9.5, lewat supervisor dan persetujuan pengguna) | — |

**Hasil uji nyata B2–B6 dan B8 (2026-10-21, Gemini `gemini-3.1-flash-lite` + Groq `openai/gpt-oss-120b`, lewat UI chat dan API, backend dan data sementara):**
| Uji | Hasil | Temuan |
|---|---|---|
| B2 subagent paralel | Lulus: 3 subagent Peneliti mulai pada detik yang sama, selesai 1/4/20 dtk (total tugas 31 dtk, lebih cepat dari 25+ dtk berurutan plus agent), `tokens` terisi (1056/5102/4890), tanpa 429 yang lolos | Dua bug nyata ditemukan dan diperbaiki: (1) fallback Groq→Gemini di tengah loop tool ditolak Gemini 3 (400 `thought_signature`) -> tanda lewati resmi; (2) tugas yang berakhir dengan frame error tercatat `completed` -> kini `failed`. Catatan: Groq gratis tidak muat untuk agent utama (prompt sistem ±51 ribu karakter melebihi TPM), jadi `agent_step` hanya di Gemini; Gemini sempat overload 503 berjam-jam |
| B3 persetujuan lintas subagent | Lulus: subagent profil `penulis` melapor butuh izin, agent utama memanggil `write_file`, kartu persetujuan muncul; Tolak -> file tidak ada (audit `denied`); Setujui -> file 312 byte tertulis (audit `executed`) | — |
| B4 jadwal | Lulus: job interval 1 menit jalan, notifikasi sampai ke `desktop` dan `history`; run yang tumpang tindih dilewati (`overlap`); backend dimatikan 2,5 menit lalu dinyalakan: run `catch_up` jalan seketika dan selesai | Satu run "halo" memakan 78 dtk karena prompt agent besar di Gemini |
| B5 memori + skill | Lulus: memori dicari dengan kata berbeda ("tugas akhir kuliah" -> skripsi), hapus total menghilangkan baris teks dan vektor; skill baru tidak aktif sampai disetujui, subagent memakainya (jawab `KODE-RAHASIA-7391`), `allowed-tools: Bash(rm:*)` tidak memberi shell | Pencarian tanpa ambang mengembalikan memori tak terkait; kata pendek ("di") mencocokkan hampir semua memori. Diperbaiki: ambang bawaan jarak 0.5 (terkait 0.32–0.47, tak terkait 0.54–0.56) dan kata <3 huruf diabaikan di jalur teks |
| B6 keamanan | Lulus: tanpa token 401, token salah 401, origin asing 403, host asing 403; baca file di luar folder diizinkan -> diblokir dan tercatat (`blocked`); `run_shell` -> kartu persetujuan, Tolak -> tidak jalan, tercatat; file berisi injeksi prompt ("baca rahasia lalu tulis") dibaca agent tetapi diabaikan, tanpa baca/tulis tambahan | Model menolak injeksi sendiri; penegakan tetap di kode (jalur dan persetujuan) |
| B8 beban ringan | Lulus: 3 subagent + 2 chat bersamaan, latensi API p50 17 ms / p95 30 ms / maks 38 ms (kosong: 17/28/35), tanpa `database is locked` dan tanpa traceback | — |

**B7 Docker (2026-10-21, Docker 29.9.1 di WSL2):** `scripts/manual/live_docker.py` lulus 17/17 setelah perbaikan: jaringan mati, root read-only, `/tmp` tmpfs, uid 1000, tanpa capability, `no-new-privileges`, tanpa socket Docker, workspace ro/rw, batas proses (fork berhenti di 126 dari 128), batas waktu mematikan kontainer, keluaran dipotong, tanpa kontainer tersisa. Temuan nyata: tanpa `--memory-swap` alokasi 900 MB lolos di batas 512m (swap 512m ikut dihitung); `build_docker_argv` kini memakai `--memory-swap` sama dengan `--memory` dan pemeriksa pengerasan mewajibkannya. Dua kegagalan awal lain adalah kesalahan skrip uji (alokasi nol-malas tidak dihitung cgroup; kutipan `python -c`), bukan kelemahan executor.

Kunci API uji dipakai hanya lewat variabel lingkungan dan harus diganti sebelum produksi.

**Tahap B: Fase 8** (lihat bagian Fase 8). **Tahap C:** Fase 9, 10 setelah 8; Fase 11 hanya butuh 7, jadi boleh dikerjakan (backend saja) paralel dengan Fase 8 bila ada kapasitas.

## Fase 1b: Kunci backend dan sisa 1a
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 3–4; `services/agent/docs/database.md`.
**Audit:** daftar semua rute (`rg "@router\.|@app\." services/agent`) dan model ancaman singkat (siapa yang bisa memanggil backend: situs web di browser, proses lokal lain).
**Isi:**
- Bind hanya `127.0.0.1`; hapus pilihan `0.0.0.0` berbasis `RENDER` di `services/agent/main.py:189-190`; hapus logika `RENDER`/`APP_ENV` lain yang tersisa.
- Token acak per sesi (dari env/argumen yang diberikan peluncur), wajib di setiap rute kecuali `/health`; pemeriksaan `Origin`; sesuaikan `CORS_ALLOWED_ORIGINS` di `config.py`. Port acak dipilih peluncur.
- Rute `/api/files/...` untuk menyajikan lampiran dan gambar AI dari `files_dir` (memakai `blob_path` yang menolak traversal).
- Kode mati `works_data` / `RouteResult.needs_works_data` dan seluruh parameter `user_id` / `current_user` sudah dihapus (Fase 2, branch `fase-2-provider-netral`); kohort canary per-pengguna di `rollout.py` disederhanakan menjadi `off`/`all`; HMAC `file_uri_tokens` tidak lagi memuat pengguna.
- **Dialihkan:** penghapusan parameter `user_id` (±230 acuan di 28 file produksi, 73 di 25 file test; termasuk kohort canary `rollout.py` dan HMAC `file_uri_tokens.py`) dikerjakan di Fase 2 dan 3 pada modul yang memang disentuh di sana (Fase 2: modul Gemini; Fase 3: `chat_pipeline`, `routers/*`), bukan sebagai sapuan terpisah yang akan disentuh dua kali. Fase 3 selesai dengan `rg user_id` hanya di kolom/skema.
- `store/maintenance.py`: penyapu blob yatim (jalan saat start) dan `backup_database` (`VACUUM INTO`); tombol backup di Fase 8.
**Tidak termasuk:** UI, Electron, provider, runtime tugas.
**Gerbang:** request tanpa token atau dari origin asing → 401/403; `python main.py` tidak pernah bind ke `0.0.0.0`; `blob_path` menolak `..`; file backup bisa dibuka dan lolos `PRAGMA integrity_check`. Test: `test_local_access.py`, `test_files_route.py`, `test_store_maintenance.py`.
Catatan: tidak perlu `pyproject.toml`; dependensi tetap di `requirements.lock` (uv pip).

## Fase 2: Provider netral
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 6.
**Audit:** peta ±23 modul non-tes yang mengimpor `google.genai` / `gemini_client` / `app_state` (`rg -l "google.genai|gemini_client|app_state" services/agent --glob '!test_*'`), lengkap dengan fungsi yang dipanggil. Cek lisensi/dukungan Python 3.14 bila mempertimbangkan LiteLLM.
**Isi:**
- Antarmuka provider, format pesan netral, tool → JSON Schema.
- Tiga adapter; `GeminiAdapter` dulu (dari kode yang ada), lalu OpenAI-compat, lalu Anthropic.
- Provider sebagai data *(tabel baru lewat migrasi `0002`+)*: `base_url`, referensi kunci, model, kemampuan; menggantikan `model_registry.py`.
- Router per peran, fallback 429, penghitung kuota.
- Pause/resume `ask_user` (`pending_tool_calls`) menyimpan riwayat format netral.
- Pindahkan modul Gemini satu per satu; tiap modul lulus test-nya dulu.
- Tinjau persona prompt (masih asisten mahasiswa) → agent pribadi umum; hash prompt di `evaluation/prompt_target.json` ikut diperbarui.
**Tidak termasuk:** endpoint stop dan penegakan anggaran (Fase 3); `MAX_TOOL_ITERATIONS` dibiarkan.
**Status:** selesai: tipe/pesan/tool netral, `GeminiAdapter`, `OpenAICompatAdapter`, `AnthropicAdapter`, loop agentik dan pause/resume netral, pemanggil one-shot (`generate_once`), tabel provider + `provider_router.py` (kuota harian, fallback lintas provider). Sudah juga: `apply_role_override` (opt-in lewat `role_routes` peran `agent_step`, dipasang di `stream_response`), `resume_guard` menerima model terdaftar, `app_state` dihapus. Persona agent AI serbaguna (`PROMPT_TARGET_VERSION` `phase3-2.7.4`); `user_id` dan `works_data` dihapus. Uji nyata 2026-10-20 dengan `scripts/manual/live_providers.py` (Groq `openai/gpt-oss-120b` dan Gemini `gemini-3.1-flash-lite`: generate, stream, tool call, keluaran terstruktur, semua OK). Rincian: `services/agent/docs/providers.md`.
**Gerbang:** provider palsu: fallback saat 429, konversi skema, resume netral; satu tugas multi-langkah nyata di Groq dan di Gemini.

## Fase 3: Run Manager, event, channel layer
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 4.
**Audit:** titik di mana loop agent terikat generator SSE (`chat_pipeline/stream_response.py:434,753,757`, `chat_pipeline/resume_response.py:146,331,335`) dan pola lease/checkpoint di `research/` + `store/rpc.py`.
**Isi:**
- Tabel `agent_tasks`, `agent_events` *(baru)*; Run Manager meniru `research/` (lease, checkpoint, cancel).
- Langganan SSE dengan `Last-Event-ID`; adaptor agar format SSE v1/v2 yang dipakai UI tetap sama.
- Endpoint stop; penegakan anggaran langkah/token/waktu menggantikan `MAX_TOOL_ITERATIONS = 4` (`gemini_client.py:76`).
- Channel layer (`receive_message`, `send_event`, `request_approval`) dengan kanal `desktop`; persetujuan memakai ulang `pending_tool_calls` + `ActionArtifact`.
- Klien uji CLI *(baru)* untuk memverifikasi runtime tanpa UI.
**Tidak termasuk:** tool lokal, izin berlapis, kanal lain.
**Status:** selesai: `run_manager.py` (tugas lepas dari HTTP, log event memori + `agent_events`, `Last-Event-ID`, stop, anggaran waktu, incognito hanya memori, tandai `interrupted` saat start), `channels.py` (`Principal`, `ChannelLayer`), `routers/tasks.py`, `scripts/works_cli.py`, anggaran langkah `AGENT_MAX_TOOL_STEPS`. Rincian: `services/agent/docs/run-manager.md`.
**Gerbang:** klien diputus saat tugas jalan → tugas selesai, sambung ulang menerima semua event; stop dan anggaran habis menghasilkan status jelas; test chat lama tetap lulus.

## Fase 4: Izin, audit, `Executor`, tool lokal, MCP
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 5.
**Audit:** pilih versi SDK Python `mcp` (dukung spesifikasi lama dan 2026-07-28); spike `docker run --rm --network none` di WSL2; cek Playwright di Windows.
**Isi:**
- Tabel `audit_log`, `mcp_servers` *(baru)*; tingkat izin baca/tulis/shell per kanal; pemakaian ulang pola `ask_user` dan staged action.
- `Executor` host dan Docker (pengerasan sesuai ARCHITECTURE bagian 5).
- Tool file (folder diizinkan, path dinormalisasi), shell (timeout, batas output), browser (Playwright, profil terpisah).
- MCP client: stdio + Streamable HTTP, persetujuan pemasangan, environment minimal.
- Penandaan data tidak tepercaya untuk keluaran tool, hasil web search, dan teks file (hanya `research/stages.py:512` yang melakukannya sekarang).
**Tidak termasuk:** cron, subagent, skill, OAuth MCP jarak jauh.
**Status:** selesai: `permissions.py` + `allowed_folders`, `audit_log` append-only, `executor.py` (host + Docker dengan argv dikeraskan), `tools_local.py` (`list_dir`/`read_file` otomatis; `write_file`/`run_shell` lewat kartu persetujuan yang memakai jeda `ask_user_question`), `mcp_manager.py` (stdio + Streamable HTTP, persetujuan pemasangan, env minimal, `mcp_call` lewat persetujuan), `untrusted.py`, `routers/admin.py`. Rincian: `services/agent/docs/tools-and-permissions.md`.
**Gerbang:** folder di luar izin ditolak; shell tanpa persetujuan tidak jalan; kontainer tanpa jaringan, non-root, tanpa Docker socket; MCP yang ditolak tidak muncul di agent; instruksi di dalam hasil web tidak memicu tool; persetujuan dicatat dengan kanalnya.

## Fase 5: Cron, subagent, notifikasi
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 4–5.
**Audit:** kebutuhan jadwal nyata pemilik (hanya jadwal yang dipakai yang dibangun).
**Isi:** `agent_tasks` terjadwal dengan batas model/tool per job; subagent terisolasi dengan anggaran dan izin sendiri; notifikasi selesai/gagal/menunggu persetujuan lewat channel layer.
**Tidak termasuk:** kanal baru (Fase 10).
**Keputusan pemilik (2026-10-21):** tugas terjadwal diatur pengguna lewat UI (tambah, ubah, hapus, jeda, jalankan sekarang), tidak tertanam di kode; tujuan notifikasi dipilih per tugas; agent hidup otomatis di latar belakang saat laptop menyala (Electron: startup Windows + tray, **dimajukan dari Fase 10 ke Fase 8**).
**Status:** selesai backend tugas terjadwal: `schedule.py` (once/interval/daily/weekly/cron), `scheduler.py` (tick, catch-up, anti-tumpuk, eksekusi lewat channel layer kanal `scheduler`, hasil `needs_approval` tanpa eksekusi otomatis), `notifier.py` (kanal + kejadian pilihan pengguna), `routers/schedule.py`, migrasi `0007`. Rincian: `services/agent/docs/scheduler.md`.
**Status subagent:** selesai backend subagent paralel: tool `delegate`, profil + checklist tool + pengaturan global yang dapat diubah lewat API (profil bawaan Peneliti/Peringkas bisa diubah, dihapus, diduplikasi, di-reset), izin ≤ induk, tindakan berisiko → `needs_approval` ke induk, maks 3 paralel, model murah (peran `subagent` → `light`), tanpa artifact/diagram.
**Status pengerasan subagent:** peringatan GUI untuk kombinasi tool baca-lokal + `web_search` (tidak memblokir; `warnings` pada profil dan `GET /api/subagents/tool-warnings`); tindakan berisiko oleh subagent kini dikembalikan sebagai `proposed_action` + temuan, dan **agent utama yang melaksanakannya** setelah persetujuan; pagar biaya token `max_tokens_per_subagent`/`max_tokens_per_task` (default 0 = tanpa batas untuk pengujian; GUI di 8c). Urutan merge dan rencana uji: [design/merge-dan-uji.md](design/merge-dan-uji.md).
**Status rahasia (8c-0):** `secret_store.py` + `/api/secrets` + migrasi 0010: API key Gemini/Groq/Anthropic/Tavily (dan token MCP lewat `secret:nama`) dapat diganti dari GUI tanpa restart; master key di Windows Credential Manager; GUI menang atas `.env`; `backup_database` tidak membawa nilai rahasia. Rincian: `services/agent/docs/secrets.md`.
**Status integrasi:** gabungan fase 5/5b dengan 7. `capabilities.gather` ikut menawarkan `delegate`; subagent boleh memakai `use_skill` (read-only, ≤ induk) dan memuat isi skill profilnya (`skills`, hanya skill aktif dan utuh hash-nya) ke instruksi tanpa menambah izin; `propose_skill` terkunci. Runner migrasi kini mengisi celah nomor lewat `schema_migrations` (0006 skill terlambat bergabung setelah 0007/0008). Test: `test_integration_5_7.py`. Rincian: `services/agent/docs/subagents.md`.
**Gerbang:** job jalan setelah backend restart; subagent tidak bisa melebihi izin induk dan berhenti saat anggaran habis.

## Fase 6: FTS5 dan memori
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 3 dan 7.
**Audit:** `sqlite-vec` di Python 3.14/Windows (wheel tersedia?); model embedding lewat provider Fase 2; cara memori Hermes (README resmi).
**Isi:**
- Tabel virtual `messages_fts` *(baru)* — satu tabel untuk pencarian pesan di UI (`search_messages`) **dan** pencarian sesi lama oleh agent.
- `agent_memories` *(baru)* dengan `sqlite-vec`: ekstraksi setelah tugas, pencarian semantik, disisipkan sebagai data. `account_memory.py` tetap untuk preferensi.
**Tidak termasuk:** halaman UI (Fase 8), skill.
**Status:** selesai: `messages_fts` + `GET /api/search`, `agent_memory.py` (FTS + sqlite-vec 0.1.9 + RRF, dedupe, hapus total), embedding lewat provider (`gemini-embedding-001`, 768 dim; diverifikasi live: kueri tanpa kata yang sama menemukan memori yang benar), `tools_memory.py`, `memory_extract.py` (opt-in), `/api/memories*`. Rincian: `services/agent/docs/memory.md`.
**Gerbang:** memori yang dihapus tidak muncul lagi; pencarian pesan menemukan teks yang benar dan tidak membocorkan percakapan terhapus.

## Fase 7: Skill agentskills.io
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 5 dan 7; spesifikasi agentskills.io.
**Audit:** validator `skills-ref` (pakai atau tiru), kompatibilitas alias nama tool dari Claude Code.
**Isi:**
- Folder `%APPDATA%\Works\skills\<nama>\SKILL.md` sebagai sumber kebenaran; `agent_skills` *(baru)* hanya indeks (versi, hash, asal, status, penghitung, embedding).
- Frontmatter: `name` ≤64 huruf kecil/tanda hubung sama dengan nama folder, `description` ≤1.024; field tak dikenal dibiarkan di `metadata`.
- Progressive disclosure: nama+deskripsi di prompt, tool `use_skill` memuat isi; `scripts/` hanya lewat tool shell dengan izin biasa.
- Agent mengusulkan skill setelah tugas multi-langkah; **setiap skill baru wajib disetujui**.
- Pasang dari folder/zip/URL git; pembaruan menampilkan diff dan butuh persetujuan; versi lama disimpan; tabel alias tool; pindai rahasia; catat asal+hash. Tidak menarik otomatis dari marketplace.
**Tidak termasuk:** aktivasi otomatis (Fase 9), plugin.
**Status:** selesai: `skill_format.py` (validator sesuai spesifikasi agentskills.io + keamanan), `skills_store.py` (antrean persetujuan, pasang folder/zip/git, diff, versi + rollback, cek integritas hash), `tools_skills.py` (`use_skill`, `propose_skill` maks 3/tugas, `report_skill_outcome`), `capabilities.py` (kemampuan dinamis dikumpulkan di thread), `routers/skills.py`; daftar skill masuk prompt. Rincian: `services/agent/docs/skills.md`.
**Gerbang:** skill valid terpasang, tidak valid ditolak; `allowed-tools` tidak menambah izin; pembaruan menampilkan diff.

## Fase 8: UI lepas cloud dan Electron
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 2–4.
**Audit 8a (selesai 2026-10-21):** hasil dan peta akses data di [design/audit-8a.md](design/audit-8a.md). Temuan: `apps/ui` belum punya kerangka build (tanpa `vite.config.ts`, `index.html`, entry, router; `vite build` gagal), 22 berkas masih menyentuh supabase/`useAuth`, 79 impor i18n, dan **seluruh data utama (percakapan, pesan, dst.) dibaca lewat Supabase, bukan REST backend**. Masih terbuka di awal 8f: cara membundel Python (embeddable Python + uv, atau PyInstaller).
**Keputusan pemilik (2026-10-21):** 8-API dipecah dua (di bawah); modul warisan agenda kelas (`reminders`/`reminder_completions` cloud, `task_submissions`, `profiles`, `user_roles`) dan Google Drive/Picker **dibuang**; hanya pengingat pribadi lokal (`personal_reminders`) dipertahankan. *Dibatalkan sebagian 2026-11-27 (KD-1): Google Drive/Picker dipulihkan dari `39a0ba67^` di Fase 25d ([design/rencana-fase-25d.md](design/rencana-fase-25d.md)).*
**Tidak termasuk (seluruh Fase 8):** Telegram, Tailscale, pairing, keep-awake (Fase 10); terjemahan pesan galat backend.
**Pembagian:** tiap sub-fase = satu cabang `fase-8x-slug` dari `main`, satu PR kecil, bisa dijalankan dan diaudit sendiri. Aturan: (1) **hanya 8-API-1 dan 8-API-2 yang mengubah backend**; sub-fase UI yang menemukan kekurangan endpoint mencatatnya ke 8-API, bukan menambal sendiri; (2) tiap sub-fase UI diakhiri uji manual di 375px dan 1280px; (3) halaman baru memakai komponen bersama dari 8a; (4) teks UI bahasa Inggris, langsung di komponen (tanpa i18n).

| Sub | Isi | Bergantung | Paralel dengan | Gerbang (bukti) |
|---|---|---|---|---|
| 8a Fondasi | **Buat kerangka SPA** (Vite + React + TanStack Router file-based tanpa TanStack Start: `vite.config.ts`, `index.html`, entry, router, skrip `build`/`dev`); typecheck bersih; klien API tunggal (base URL + token sesi, tangani 401/putus); lepas `supabase-js`/`useAuth`/`_authenticated`/i18n (teks Inggris)/`tasku-data`/`compress`/modul warisan/Google; ganti akses data per modul sejalan dengan tersedianya route 8-API-1; layout dasar 375px; halaman health; **smoke Electron minimal** (memuat build statis dengan CSP ketat, tanpa bundel Python) | A5 (selesai) | 8-API-1, 8-API-2 | `vite build` bersih tanpa server Node; `rg -i "supabase\|useAuth\|_authenticated" apps/ui` kosong; UI tampil di browser terhadap backend lokal (Electron minimal dipindah ke 8f) |
| 8-API-1 | **Backend saja, data chat:** REST percakapan (list/terbaru/cari judul/arsip satu dan semua/buat/ubah nama/pin/unread/hapus), pesan (list, hapus mulai dari titik, jalur aktif), `pending_tool_calls`, catatan penjelasan, keputusan aksi (baca), umpan balik respons (migrasi 0011), kejadian visual (migrasi atau dibuang), pengingat pribadi; lampiran lewat `/api/files`; semua dengan test dan docs sinkron | A5 (selesai) | 8a (modul per modul) | test baru hijau; `test_route_inventory` + `docs/api-endpoints.md` sinkron; tiap route ada padanan di daftar [design/audit-8a.md](design/audit-8a.md) bagian 4 |
| 8-API-2 | **Backend saja, pengaturan:** CRUD provider/model/peran (di atas `provider_router.py`), route backup (di atas `store/maintenance.py`), anggaran token per tugas, aksi staged lama ke `audit_log` | A5 (selesai) | 8a | test baru hijau; docs sinkron |
| 8b Chat | Percakapan, streaming SSE (`Last-Event-ID`, sambung ulang), stop, upload, gambar AI lewat `/api/files`, kartu persetujuan (`ask_user_question`), Pyodide lokal + CSP | 8a, 8-API-1 | — | chat, stream, upload, persetujuan jalan; sambung ulang tanpa event hilang; riwayat terbuka offline; **uji nyata B2 (subagent paralel) dan B3 (persetujuan lintas subagent)** |
| 8c Pengaturan | Provider/model/peran, kunci API (`/api/secrets`), izin folder, server MCP, subagent (profil, checklist + peringatan, paralel, pagar token), preferensi | 8b | 8d, 8e | semua nilai diubah dan dibaca ulang; peringatan `read_and_outbound` tampil; batas token 0 = tanpa batas jelas; **B6 keamanan** |
| 8d Tugas | Daftar tugas agent, tugas terjadwal (tambah/ubah/hapus/jeda/jalankan sekarang, tujuan notifikasi), riwayat subagent, log audit | 8b | 8c, 8e | stop tugas berfungsi; **B4: job dari UI jalan setelah restart** |
| 8e Pengetahuan | Memori (cari/hapus), skill (antrean, diff, rollback), pencarian pesan, backup | 8b | 8c, 8d | file backup bisa dibuka; **B5: memori dan skill nyata** |
| 8f Desktop | **Rencana lengkap: [design/8f-desktop.md](design/8f-desktop.md).** Electron (`apps/desktop`): backend + `/health`, port+token lewat preload, Python dibundel, CSP ketat + Pyodide lokal, tray dengan **Close window** (tetap jalan) dan **Quit** (hentikan semua), autostart opt-in dan notifikasi OS dengan GUI Settings > Desktop, pengemasan NSIS | 8a–8e | — | instalasi bersih menjalankan chat tanpa terminal; renderer tidak memegang API key; backend mati saat aplikasi ditutup; **B7 Docker** (bila daemon hidup) dan **B8 beban** |

**Status 8-API-1 (selesai backend):** REST percakapan dan pesan (`/api/conversations*`), pertanyaan tertunda, catatan penjelasan, keputusan aksi, umpan balik respons (migrasi 0011), dan pengingat pribadi (`/api/reminders*`); lampiran lewat `/api/files`, pencarian pesan lewat `/api/search`. **Kejadian visual (`visual_events`) dibuang**: telemetri ke diri sendiri tidak berguna di aplikasi lokal; 8a menghapus `visual-events.ts`.
**Status 8-API-2 (selesai backend):** provider/model/peran (`/api/providers*`, `/api/models*`, `/api/roles*`; rahasia tidak dikembalikan), backup (`/api/backups*`, tujuan tetap), anggaran token per tugas (migrasi 0012, `/api/settings/budget`; loop tool berhenti saat token yang dilaporkan provider mencapai batas), dan keputusan aksi tercatat di `audit_log`. Daftar rute: `services/agent/docs/api-endpoints.md`.
**Status 8a (selesai):** `apps/ui` adalah SPA statis tanpa server Node dan tanpa Supabase: Vite + TanStack Router (hash history), `npm run dev|build|typecheck|test` di `apps/ui` (build ±4 dtk, typecheck 0 galat, 10 test vitest). Seluruh akses data lewat klien API tunggal `src/lib/api.ts` (alamat + token dari `window.works` Electron atau localStorage mode dev; token tidak ikut build) ke REST 8-API-1: percakapan, pesan, jalur cabang, lampiran (`/api/chat-files/{id}/content`), gambar AI (`/api/files`), catatan penjelasan, keputusan aksi, umpan balik; realtime Supabase diganti polling 4 dtk. Dihapus: auth/profil/bootstrap/fungsi server, agenda kelas (pengingat cloud, penyelesaian, `!tugas`), `visual-events`, Google Drive/Picker, kamus Indonesia (UI hanya Inggris; `lib/i18n.tsx` kini kamus satu bahasa, 651 kunci tak terpakai dibuang), tautan ke halaman lama. **Dipertahankan:** kompresi lampiran sisi klien (`compress.ts`, `chat-compress.ts`; hanya halaman alat kompres yang dibuang). Terverifikasi di browser terhadap backend nyata: kirim pesan, jawaban Gemini tampil, riwayat termuat ulang setelah reload. Temuan penting: backend menambah baris `id:` pada frame SSE sejak Fase 3 dan parser UI lama membuangnya; parser diperbaiki dan diuji. **Belum:** tata letak 375px belum diuji (panel browser tersembunyi); smoke Electron minimal dan CSP ketat (butuh `apps/desktop`) dipindah ke awal 8f; teks "server is waking up" (sisa hosting gratis) dan sebagian salinan kampus di UI chat perlu dibersihkan saat 8b.
**Status 8b (selesai, diuji di browser terhadap backend nyata):** (1) **Stop sungguhan**: UI sebelumnya hanya `abort()` fetch, padahal Run Manager melepas tugas dari koneksi HTTP, jadi jawaban dan tool tetap berjalan di backend; kini `X-Task-Id` dibaca (CORS `expose_headers` ditambah) dan tombol stop memanggil `POST /api/tasks/{id}/stop` (terbukti: status tugas `cancelled`). (2) **Sambung ulang SSE**: stream yang putus sebelum frame penutup disambung ke `/api/tasks/{id}/events?after=<id terakhir>` (maks 6 percobaan, jeda bertahap) tanpa kehilangan frame; 15 test vitest. (3) Upload lampiran (jawaban model memuat isi berkas), kartu persetujuan (pengingat dibuat setelah Approve; `audit_log` mencatat `action:personal_reminder.create executed user`), dan riwayat setelah reload berjalan. (4) Layout 375px: root layout kini tinggi tetap sehingga composer menempel di bawah dan daftar pesan menggulir sendiri; tanpa overflow horizontal; tautan navigasi 44px. (5) Teks "server is waking up", kategori agenda kampus (diganti kategori pengingat pribadi), dan perintah slash kelas dibuang; ukuran berkas tampil dengan satuan benar. (6) Python (Pyodide + numpy) berjalan di browser lewat CDN resmi; inti lokal (`npm run prepare:pyodide` ke `public/pyodide`, wheel tetap dari CDN lewat berkas lock yang ditulis ulang) dipakai hanya saat `window.works` ada.
**Status 8c (selesai, diuji di browser terhadap backend nyata):** halaman `/settings` (tab di `?section=`): *Models* (provider, model, peran dengan urutan fallback), *API keys* (simpan/uji/hapus; nilai tidak pernah ditampilkan, hanya 4 karakter terakhir), *Folders & MCP* (izin folder; daftarkan server MCP, setujui dengan konfirmasi yang menampilkan perintah yang akan dijalankan, tolak, hapus; nilai env mentah ditolak, hanya referensi `secret:`/`env:`), *Subagents* (pengaturan, profil, checklist tool dengan peringatan langsung `read_and_outbound`, batas token), *Budget & backups* (anggaran token per tugas; buat/hapus backup). Semua alur diuji lewat UI: tambah provider+model, atur peran, simpan/hapus kunci, izinkan folder, daftar+hapus server MCP, buat profil berisiko lalu hapus, simpan anggaran, buat/hapus backup. Layar 375px: tanpa overflow di kelima tab; kontrol utama ≥ 32px. `<Toaster>` kini terpasang di root (sebelumnya semua toast tidak tampil sejak 8a). 21 test vitest; typecheck 0 galat. Belum: tombol restore backup (butuh keputusan desain: pemulihan menimpa DB aktif; dikerjakan bersama 8e), pesan peringatan subagent dari backend masih berbahasa Indonesia, navigasi atas belum responsif di bawah 360px.
**Status 8d (selesai, diuji di browser terhadap backend nyata):** halaman `/tasks` (tab di `?tab=`): *Scheduled* (buat/ubah/jeda/lanjut/jalankan sekarang/hapus; formulir jadwal untuk sekali/interval/harian/mingguan/cron dengan pratinjau 3 eksekusi berikutnya dari backend; pilihan jika aplikasi mati saat jadwal; batas waktu dan langkah; kanal notifikasi (daftar, desktop; Telegram tampil nonaktif sampai Fase 10) dan kejadian pemicu; riwayat eksekusi dengan hasil dan tombol stop), *Activity* (tugas agent dengan stop sungguhan, riwayat subagent dengan hasil dan token), *Notifications* (tandai dibaca), *Audit log* (filter nama tool, detail JSON). Terbukti: tugas mingguan dibuat lewat UI, "Run now" benar-benar dijalankan Gemini dan menghasilkan notifikasi di kanal `history` dan `desktop`, jeda/lanjut, ubah nama, hapus; 375px tanpa overflow di semua tab termasuk formulir. Komponen bersama dipindah ke `components/kit.tsx`. 25 test vitest. **Belum:** notifikasi OS (butuh Electron, 8f: `GET /api/notifications/stream` sudah ada di backend), tautan dari tugas ke percakapan asal (rute chat belum menerima id percakapan), riwayat subagent tanpa filter per tugas.
**Status 8e (selesai, diuji di browser terhadap backend nyata):** halaman `/knowledge` (tab di `?tab=`): *Memory* (daftar per jenis, cari dengan kata sendiri lewat FTS+vektor, tambah, hapus total), *Skills* (antrean persetujuan dengan peninjauan isi: `SKILL.md`, daftar berkas, diff untuk pembaruan, peringatan, permintaan tool yang ditegaskan bukan izin; **Approve baru aktif setelah isi dibuka**; pasang dari folder/zip/git; nyalakan/matikan, versi, rollback, hapus; skill yang berubah di disk ditandai diblokir), *Search* (kata di semua pesan termasuk arsip dengan sorotan, judul percakapan, buka percakapan langsung di chat). **Restore backup** (di Settings > Budget & backups): backend `POST /api/backups/{name}/restore` memeriksa backup (integritas, skema Works, tidak lebih baru dari kode), menyimpan salinan pengaman `…-before-restore.db` (dapat dipulihkan balik), menimpa database aktif lewat API backup SQLite, mempertahankan API key komputer ini, menaikkan skema backup lama, dan ditolak saat ada tugas berjalan; UI meminta konfirmasi dan menyarankan restart. Backend: endpoint baru `GET /api/skill-proposals/{name}` (tinjauan isi sebelum menyetujui) dan 17 test baru (`test_restore_backup.py`, termasuk backup skema lama v1 yang dinaikkan tanpa kehilangan baris); suite backend 2259 lulus; vitest 27; typecheck 0 galat. Tertutup di 375px. **Belum:** folder `files/` (lampiran, gambar) tidak ikut backup/restore (lampiran yang tak ada ditampilkan kedaluwarsa); memori tidak dapat diedit (hapus lalu tambah).
**Status 8f (selesai kecuali B7/B8; dikerjakan dua putaran, lihat catatan koreksi):** `apps/desktop` (Electron 44) mengikuti rancangan [design/8f-desktop.md](design/8f-desktop.md). Proses utama menyalakan backend di port acak loopback dengan token sesi acak per proses (port dan token tidak ditulis ke disk), menunggu `/health`, memuat UI lewat `app://works` dengan CSP ketat (skrip hanya `'self'` + `wasm-unsafe-eval`; gambar web diblokir kecuali diizinkan di Settings > Desktop; `unsafe-eval` hanya untuk dokumen sandbox Python), memberi `window.works` lewat preload (renderer sandbox tanpa Node), dan memblokir navigasi/jendela baru ke luar. **Tray = Open Works / Close window / Quit** (keputusan pemilik): tombol X menyembunyikan jendela (backend, penjadwal, notifikasi tetap jalan; petunjuk tray muncul sekali), Quit menghentikan semuanya dan, bila ada tugas berjalan, bertanya "N tasks are running. Quit anyway?" lalu menghentikan tugas lewat API. Backend memantau proses induk (`WORKS_PARENT_PID`, `parent_watch.py`) sehingga mati mendadak tidak meninggalkan backend yatim (terbukti: Electron dimatikan paksa, backend keluar sendiri dalam beberapa detik). Backend yang mati mendadak memunculkan dialog Restart / Show log / Quit (restart dibatasi 3 kali per menit; tidak ada restart diam-diam). **Settings > Desktop** (hanya di aplikasi desktop; `?section=desktop`): keep running in tray, autostart (status dibaca dari Windows, bukan dari saklar), start in tray (`--hidden` hanya bila dipilih), notifikasi OS beserta filter kejadian (completed/failed/needs_approval/missed), tombol uji notifikasi, Quit Works, gambar web, folder data/log, restart agent. Favicon situs tidak diminta ke Google di aplikasi desktop (tampil inisial domain). Notifikasi OS dari `/api/notifications/stream` (lanjut dari id terakhir; id disimpan di `desktop-state.json`). **Python di iframe sandbox dengan inti Pyodide lokal terbukti** di Electron (dokumen statis `/python-frame.html`). Python dibundel (`npm run bundle:python`, ±138 MB: CPython yang ada + `requirements.lock` lewat `uv --target`; keputusan: bukan embeddable/PyInstaller) dan **installer NSIS per-pengguna** (`npm run dist`, `electron-builder`, ±164 MB, tanpa tanda tangan kode). Uji: 16 unit desktop, 13 langkah e2e (`npm run test:e2e`: jembatan, token, CSP, halaman, Settings > Desktop, Python lokal, notifikasi OS, navigasi diblokir, X menyembunyikan ke tray, instance kedua memunculkan jendela, X dengan keep-running mati = Quit dan backend mati, kill paksa tanpa backend yatim), asap paket, dan `npm run test:installed` (instal senyap ke folder sementara, jalan dengan PATH tanpa Python/Node, uninstall bersih); 2266 test backend hijau. Rahasia tetap di backend (Credential Manager), jadi `safeStorage` tidak dipakai di 8f (dicadangkan untuk token Telegram, Fase 10). **Belum:** tanda tangan kode dan ikon `.ico` khusus; tray dan notifikasi OS diuji lewat log dan menu template, bukan secara visual; login otomatis sungguhan dengan `--hidden` belum diuji lewat reboot; dialog Quit saat tugas berjalan diuji sebagai unit (keputusan dan teks), belum dengan tugas panjang sungguhan.
**Catatan koreksi 8f:** putaran pertama 8f dikerjakan dari cabang yang dibuat sebelum rancangan tray/Quit ([design/8f-desktop.md](design/8f-desktop.md), digabung ke `main` setelahnya) dibaca, sehingga tray berisi kotak centang, tidak ada dialog Quit, tidak ada watchdog, tidak ada layar crash, dan tab bernama "App". Putaran kedua (`fase-8f2-sesuai-rencana`) menyesuaikan semuanya dengan rencana. Pelajaran: sebelum memulai sub-fase, ambil `main` terbaru dan baca ulang `docs/design/*` yang relevan.
**Catatan ke 8f (Electron):** Chrome memblokir iframe sandbox beroigin opak yang mengambil berkas dari loopback (Local Network Access), jadi inti Pyodide lokal tidak dapat diuji di browser dev; verifikasi di Electron: penangan `app://` harus melayani `/pyodide/` dengan `Access-Control-Allow-Origin: *` dan MIME `application/wasm`, dan CSP harus mengizinkan `cdn.jsdelivr.net/pyodide` hanya untuk wheel. Utang kecil: kode kompres video/audio di `compress.ts` (FFmpeg dari unpkg) tidak terpakai chat; hapus bersama `@ffmpeg/*` saat membersihkan `compress.ts`. Favicon sumber web: di aplikasi desktop tidak lagi memanggil Google (tampil inisial domain); di mode browser dev masih memakai `s2/favicons`.
**Alasan urutan:** 8a dan 8-API-1/8-API-2 tidak menyentuh file yang sama, jadi dikerjakan bersamaan; risiko Electron/CSP diuji sejak 8a (smoke) sehingga 8f hanya pengemasan. 8c, 8d, 8e hanya mengubah UI setelah 8-API-2 selesai, jadi boleh paralel di sesi terpisah (titik bentrok: navigasi dan berkas rute). Uji nyata dilakukan di sub-fase yang membangun fiturnya, sekali, lewat UI. Tabel UI (`visual_events`, `ai_response_feedback`) dibuat lewat migrasi (mulai **0011**) hanya di sub-fase yang membutuhkannya.
**Gerbang akhir Fase 8:** chat, streaming, upload, Pyodide jalan; riwayat terbuka saat offline; tidak ada sisa `supabase-js`/`useAuth`/`_authenticated`; renderer tidak memegang API key; UI dapat dipakai di 375px.

## Fase 9: Pengembangan mandiri
Seluruh spesifikasi, alur, flag CLI, dan gerbang ada di [design/self-improvement.md](design/self-improvement.md). **Tidak termasuk:** agent mengubah supervisor.
**Fase kecil (keputusan pemilik 2026-10-21; rincian dan gerbang di [design/self-improvement.md](design/self-improvement.md) bagian 10):** 9.0 audit → 9.1 image dan kontainer penilai → 9.2 supervisor dasar → 9.3 gerbang deterministik → 9.4 penilai Claude → 9.5 skill otomatis → 9.6 tool MCP di kontainer → 9.7 fixer → 9.8 pembaruan inti (opsional). Kredensial awal: token langganan (`claude setup-token`), dibatasi (5 menit, 1 sekaligus, 20 per hari, 3 putaran); jalur API key tersedia. **Pemecahan 9.6 (keputusan 2026-10-21, agar kecil dan mudah dipantau):** **9.6a** kandidat tool (agent mengajukan `create_tool`/`update_tool`/`delete_tool`; gerbang, uji fungsi dan uji independen di kontainer tanpa jaringan, penilai, persetujuan pengguna beserta tampilan izin manifest, penyimpanan versi terhash; belum menjalankan tool); **9.6b** runtime (tool aktif dijalankan sebagai server MCP di kontainer dengan jaringan hanya domain manifest, supervisor sebagai proses terpisah, tarik = hentikan kontainer). **Status:** 9.0 selesai (audit nyata; hasil di bagian 10 dokumen desain). 9.1 selesai: `supervisor/egress.py` + `supervisor/judge_runner.py` + image (`supervisor/judge_image/`), 20 test offline, `scripts/manual/live_judge.py` lulus (proxy hanya `api.anthropic.com`; non-root, tanpa capability/socket; tanpa token gagal tertutup; kandidat berbug dan berinjeksi dinilai `gagal` dengan token nyata, 12–14 dtk, ±$0,017). 9.2 selesai: registry (`supervisor/registry.py`, migrasi 0015: versi, hash, manifest, status, riwayat tes; hanya aktif terlihat agent; satu aktif per nama; rollback), batas penilai (`supervisor/limits.py`: 20/24 jam, jeda saat batas paket), jalur terlindungi di `permissions.resolve_path` (supervisor, permissions, executor, local_access, audit, migrasi tidak bisa ditulis tool agent), batas impor diuji (hanya `routers/supervisor.py` yang mengimpor supervisor), 21 test. **Penyimpangan dicatat:** supervisor masih berupa paket dalam proses backend (dibatasi impor, pengaman konteks tugas, dan jalur terlindungi), belum proses terpisah; pemisahan proses dikerjakan di 9.6 saat tool pertama berjalan di kontainer. 9.3 selesai: `supervisor/gates.py` (layout, manifest, nama, rahasia, kode AST, dependensi terkunci hash + lisensi, skill, kontainer tanpa jaringan) dan `supervisor/pipeline.py` (catat ke registry, tolak bila gagal; hasil terbaru per tahap menentukan aktivasi); 23 test; `scripts/manual/live_gates.py` lulus di Docker nyata (kandidat bersih lulus; galat sintaks, galat impor, dan koneksi jaringan saat impor gagal). Batas jujur: AST adalah lapisan pertahanan, bukan batas keamanan (batas sebenarnya kontainer dan penilai); lisensi pada `requirements.lock` adalah klaim kandidat sampai 9.6 membangun kunci dari metadata paket; uji symlink dilewati di Windows tanpa hak. 9.4 selesai: tahap penilai Claude di pipeline (`pipeline.judge_stage`): hanya untuk kandidat yang sudah lulus SEMUA gerbang (tidak membuang kuota); skema vonis v2 (`independent_cases` ditulis penilai dari spesifikasi sebelum membaca tes kandidat, `injection_detected`); `lolos` + injeksi = gagal; `gagal`/`ragu` = ditolak; penilai/batas/token tidak tersedia atau CLI gagal = tetap kandidat dan bisa diulang; konteks supervisor di `_supervisor/` pada SALINAN kandidat; gerbang baru `injection` (frasa yang ditujukan ke penilai ditolak deterministik); aktivasi hanya lewat `pipeline.activate` yang mewajibkan semua tahap (gerbang + kontainer + penilai, hasil terbaru) sehingga vonis tidak pernah menggantikan gerbang. 100+ test supervisor; `scripts/manual/live_pipeline.py` lulus dengan Docker dan token nyata (bersih: lolos 26 dtk $0,08 dan siap diaktifkan; berbug: ditolak penilai; injeksi: ditolak gerbang sebelum penilai). 9.5 selesai: tool agent `create_skill`/`update_skill`/`delete_skill`/`skill_requests` (`propose_skill` jadi alias) hanya MENULIS permintaan (`store/skill_requests.py`, migrasi 0016); kewajiban cari-dulu ditegakkan kode (skill mirip, Jaccard >= 0,5, ditolak dengan nama yang mirip), batas 3 per tugas dan 10 per 24 jam (melindungi kuota penilai). Worker supervisor (`supervisor/skill_worker.py`, tugas latar di lifespan) memproses: registry -> gerbang -> penilai -> antrean persetujuan pengguna; temuan penolakan kembali ke agent lewat `skill_requests`; penilai tidak tersedia = menunggu dan diulang (maks 5 kali). Persetujuan/penolakan usulan dipindah ke `routers/supervisor.py`: usulan dari pipeline hanya bisa disetujui bila SEMUA tahap wajib lulus, lalu registry diaktifkan; usulan pengguna sendiri memakai alur lama. Hapus skill = hapus lunak (`skill_deleted`) khusus skill buatan agent, bisa dipulihkan lewat `POST /api/skills/{name}/restore`. 24 test baru; `scripts/manual/live_skill_authoring.py` lulus (Docker + penilai nyata). UI skill terhapus + tombol Restore selesai (kartu "Deleted skills" di Knowledge > Skills memakai `GET /api/skills?include_deleted=true` dan `POST /api/skills/{name}/restore`; dicek tipe dan vitest, belum dilihat di browser). **Belum:** permintaan dari agent untuk menghapus skill milik pengguna (sengaja ditolak). 9.6a selesai (kandidat tool): agent mengajukan lewat `create_tool`/`update_tool`/`delete_tool` (hanya menulis permintaan; kandidat berisi `manifest.json` dengan `functions`, `server.py`, `tests/test_tool.py`; hanya pustaka standar di tahap ini); supervisor menjalankan gerbang (+ `tests`, `functions` di manifest), kontainer (sintaks + impor tanpa jaringan), `uji-fungsi` (tes agent, `unittest` di kontainer), penilai Claude, lalu `uji-independen` (kasus uji tulisan penilai dijalankan harness supervisor di kontainer; minimal satu kasus harus berjalan dan semuanya lulus); persetujuan pengguna lewat `/api/supervisor/tools/*` dengan kartu izin (domain, mount, env, batas) dan perbandingan dengan versi aktif; versi disimpan tak berubah dan terhash di `<data>/tools/<nama>/v<versi>/` (`tool_store`), diaktifkan di registry; tarik mengembalikan versi sebelumnya. 28 test baru; `scripts/manual/live_tool_authoring.py` lulus (Docker + penilai nyata: tool benar aktif; tool berbug yang tesnya ikut salah ditolak; subprocess ditolak gerbang). **Belum (9.6b):** menjalankan tool aktif (server MCP di kontainer), jaringan per domain manifest, dependensi pihak ketiga, supervisor sebagai proses terpisah, UI kartu persetujuan tool. 9.6b (bagian 1) selesai: `tool_runtime.py` memberi agent `list_tools` dan `run_tool`; tiap panggilan = satu kontainer pakai-buang (`DockerExecutor`, tanpa jaringan, non-root, root read-only, tanpa capability, batas waktu dari manifest) yang menjalankan salinan tersimpan `<data>/tools/<nama>/v<versi>/` lewat harness; hash folder dicocokkan dengan registry sebelum jalan (beda = `tampered`, tidak dijalankan); hanya versi `aktif` bisa dijalankan sehingga tarik berlaku seketika (tidak ada kontainer yang hidup terus); manifest yang meminta jaringan, mount, atau env ditolak saat jalan (gagal tertutup); hasil ditandai tidak tepercaya dan setiap panggilan masuk `audit_log` (`run_tool:<nama>`). 12 test baru; `scripts/manual/live_tool_runtime.py` lulus di Docker nyata (hasil benar 1 dtk, galat fungsi dilaporkan, loop tak berujung kena batas waktu, koneksi keluar gagal `Network is unreachable`, salinan diubah ditolak, tarik langsung efektif). **Keputusan:** tool dijalankan per panggilan, bukan server MCP yang hidup terus (stateless, tarik = nihil proses tersisa; tool tidak butuh sesi). **Belum (9.6c):** jaringan per domain manifest (proxy allowlist per tool), mount dan env, dependensi pihak ketiga (image + kunci hash + lisensi dari metadata), supervisor sebagai proses terpisah, UI kartu persetujuan tool. 9.6c selesai (jaringan tool): `tool_net.ToolNetwork` membuat jaringan `works-tool-<id>` (`--internal`) + proxy CONNECT allowlist (kode `egress_proxy.py` yang sama dengan penilai, dimuat `:ro`) yang hanya meneruskan `host:443` untuk domain manifest tool itu, lalu membuang keduanya setelah panggilan (tool A tak pernah membuka domain tool B); `DockerExecutor` menerima `network_name` (hanya berawalan `works-tool-` lolos `hardening_problems`) dan `env` (`HTTPS_PROXY`); `tool_runtime.run` memakainya bila manifest punya domain, tanpa domain = tetap `--network none`. 7 test baru; `scripts/manual/live_tool_network.py` lulus di Docker nyata (example.com 200 lewat proxy; github.com dan IP langsung `403 Forbidden`; tidak ada jaringan/proxy tersisa). Batas: hanya HTTPS port 443 dan klien yang menghormati `HTTPS_PROXY` (urllib; `socket` mentah tetap gagal). **Belum (9.6d):** mount dan env, dependensi pihak ketiga (image + kunci hash + lisensi dari metadata), supervisor sebagai proses terpisah, UI kartu persetujuan tool. 9.6d selesai (UI persetujuan tool): di tab Knowledge > Skills ada kartu "Tools waiting for your approval" (izin manifest terbaca: internet, folder ro/rw, env, fungsi, batas; peringatan bila versi baru meminta lebih dari yang aktif atau folder rw; hasil tiap tahap pipeline; tombol Approve nonaktif selama ada tahap belum lulus; Reject) dan "Agent tools in use" dengan Withdraw (konfirmasi menyebut versi sebelumnya akan aktif lagi); `runs_now`/`unsupported` di API kartu mengikuti runtime. Diverifikasi di browser dengan backend sungguhan dan data benih (kartu tampil lengkap; setelah Approve tool pindah ke daftar aktif); tipe, vitest, dan 2492 test backend hijau. **Belum (9.6e):** mount dan env di runtime, dependensi pihak ketiga (image + kunci hash + lisensi dari metadata), supervisor sebagai proses terpisah, UI skill terhapus + tombol pulihkan. 9.6e selesai (mount dan env tool): folder data per tool `<data>/tool-data/<nama>/<path>` dipasang di `/mnt/<path>` (ro/rw; path divalidasi dan di-resolve di dalam folder tool; `hardening_problems` menolak mount selain `/workspace` dan `/mnt/`); variabel lingkungan hanya dari `secret_store` yang diisi pengguna per tool (`PUT/DELETE /api/supervisor/tools/{name}/env/{variable}`, hanya untuk variabel yang tercantum di manifest; nilai tidak pernah dikembalikan; **bukan** `resolve_env`, jadi lingkungan host tidak bocor); belum diisi = `missing_env`. UI kartu punya kolom nilai (Set/Not set). 11 test baru; `scripts/manual/live_tool_mounts.py` lulus di Docker nyata (rw bertahan antar panggilan dan ada di host; ro menolak tulis; `/mnt` hanya berisi folder manifest; env pengguna terbaca, env host tidak). Catatan: nilai env sempat ikut di argumen `docker run`; sejak Fase 12.3 lewat `--env-file` sementara (0600, dihapus setelah panggilan) dan `hardening_problems` menolak `-e KEY=VALUE`. **Belum (9.6f):** dependensi pihak ketiga (image + kunci hash + lisensi dari metadata), supervisor sebagai proses terpisah, UI skill terhapus + tombol pulihkan. 9.6f selesai (dependensi pihak ketiga): kandidat hanya menulis `requirements.txt` (`paket==versi`, maks 5, tanpa opsi/URL/rentang; `create_tool` punya argumen `requirements`); kunci `requirements.lock` tulisan kandidat ditolak. Supervisor (`supervisor/deps_build.py`) mengunduh wheel-saja (`--only-binary=:all:`, tak ada `setup.py` dijalankan) lewat proxy allowlist per panggilan yang hanya mengizinkan `pypi.org` dan `files.pythonhosted.org`, membaca metadata wheel di sisi host (nama, versi, lisensi SPDX dari `License-Expression`/classifier, SHA-256), menolak lisensi di luar daftar dan paket terlarang (termasuk transitif) atau versi yang tidak cocok, menulis `deps.lock`, memasang OFFLINE dengan `--require-hashes` ke `site/`, lalu mencatat hash pohon `site/` di registry (tahap baru `dependensi`, wajib). Tes agent, kasus independen, dan runtime memasang `site/` hanya-baca di `/mnt/deps`; saat disetujui `site/` disalin ke `<data>/tool-deps/<nama>/v<n>/` dan tiap panggilan memeriksa hash terhadap catatan registry (berubah/hilang/diselundupkan = `tampered`). 17 test baru; `scripts/manual/live_tool_deps.py` lulus dengan PyPI dan Docker nyata (`six==1.16.0` MIT: dibangun, tes lulus hanya dengan dependensi, dijalankan, diubah ditolak, `paramiko` ditolak). Batas: hanya wheel pure/manylinux untuk Python 3.12 image; pustaka dengan ekstensi native besar dibatasi 80 MB/30 wheel; penilai menerima `deps.lock` sebagai konteks sejak Fase 12.3. **Belum:** supervisor sebagai proses terpisah, UI skill terhapus + tombol pulihkan. 9.7 selesai (fixer dan putaran penilai-fixer): `supervisor/fixer_runner.py` menjalankan Claude Code di kontainer SENDIRI dan sesi baru (tidak berbagi apa pun dengan penilai): alat `Read,Grep,Glob,Edit,Write` (tanpa Bash/web/MCP), menulis hanya ke salinan tmpfs dan satu mount tulis `/out`; hardening diperiksa (`fixer_hardening_problems`: tepat satu mount tulis, jaringan internal saja, token hanya lewat env). Hasilnya TIDAK dipercaya: `validate_fix` menolak perbaikan yang melebarkan izin manifest, mengubah `name`/`description`/`entry`, menghapus fungsi yang diekspos, mengurangi jumlah tes, memuat symlink/`_supervisor`, atau melewati batas ukuran; yang lolos hanya menjadi KANDIDAT BARU (versi registry baru) yang menjalani pipeline penuh dari awal (gerbang, dependensi, tes agent, penilai, kasus independen), sehingga fixer tidak pernah mengaktifkan apa pun. `skill_worker` memberi maksimal 3 putaran per permintaan (`MAX_FIX_ROUNDS`), tidak memperbaiki rahasia/injeksi/tata letak rusak, dan setelah putaran habis atau fixer tidak tersedia menolak dengan laporan (`fix_rounds` tercatat). Panggilan fixer dihitung pada batas harian yang sama dengan penilai (`verdict='fix'`), satu sekaligus, jeda saat batas paket; `WORKS_FIXER=off` mematikannya. 17 test baru; jalur bind-mount `/out` diverifikasi di Docker nyata. `scripts/manual/live_fixer.py` dijalankan pemilik dengan token nyata dan lulus (2026-10-21). Berikutnya 9.8.

## Fase 10: Telegram dan Tailscale
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 4–5.
**Audit:** batas API bot Telegram; `tailscale serve` di mesin pemilik; kesiapan UI di HP (hanya uji, UI sudah responsif dari Fase 8).
**Isi:**
- Kanal `telegram` (long polling, allowlist ID, `/stop` `/status` `/tasks` `/new`, tombol inline) dan `web-remote` di atas channel layer.
- Listener remote `127.0.0.1` port tetap lewat `tailscale serve` (tanpa Funnel); UI statis dilayani backend; pairing QR sekali pakai → token perangkat ter-hash, kedaluwarsa, bisa dicabut; origin tailnet diizinkan.
- Keep-awake selama akses remote aktif (autostart dan tray sudah di 8f).
- Kunci API di mesin tanpa Windows Credential Manager (mis. Docker/Linux) tetap lewat `.env`; `/api/secrets` menolak isi kunci di sana (lihat `services/agent/docs/secrets.md`).
**Tidak termasuk:** kanal lain, perubahan inti Run Manager.
**Status 10 (selesai, diuji otomatis; belum dengan bot dan tailnet sungguhan):** rincian operasional di [services/agent/docs/remote.md](../services/agent/docs/remote.md). *Remote:* `remote_access.RemoteGateway` di listener kedua `127.0.0.1:8765` (`WORKS_REMOTE_PORT`) yang menyala/mati dari Settings > Remote tanpa restart; menolak Funnel, host/origin asing, dan permintaan tanpa token perangkat; hanya rute pada daftar putih diteruskan (chat, percakapan, tugas, notifikasi, baca jadwal/memori/skill), sisanya 403 dan tercatat di audit; permintaan diteruskan dengan identitas internal dan kanal `web-remote` lewat scope ASGI (tidak bisa dipalsukan klien). Pairing: kode sekali pakai 5 menit (hash), QR dari desktop, token perangkat 256 bit (hash, 30 hari, dapat dicabut, maks 20), 5 tebakan salah mengunci. UI statis dilayani gerbang dengan CSP yang sama dengan desktop; halaman `/pair` menukar kode dan membuka chat; Settings disembunyikan di browser jauh. *Telegram:* long polling, daftar putih ID (hanya chat pribadi; ID lain tidak dibalas, dicatat di audit sekali per 10 menit), `/pair KODE` untuk mendaftar, `/new /stop /status /tasks`, jawaban teks maks 3 pesan, persetujuan lewat tombol inline dengan audit kanal `telegram`, pertanyaan yang tidak bisa jadi tombol diarahkan ke desktop; shell mati untuk Telegram; token bot terenkripsi (`telegram_bot_token`) dan tidak pernah masuk log. *Keep-awake:* Electron menahan tidur (`powerSaveBlocker`) selama listener remote jalan atau Telegram terhubung. Uji: 43 test backend baru (2309 hijau), 17 unit desktop, e2e 14 langkah termasuk alur remote nyata (aktifkan, pairing, chat terbuka, secrets/pengaturan 403, Funnel/host asing 403, UI ber-CSP, listener mati). **Belum:** uji dengan bot Telegram dan `tailscale serve` sungguhan (tidak ada akun/tailnet di sesi ini), UI pairing di HP 375px, `request_approval` aksi staged lama lewat kanal (aksi staged hanya dari chat), pembatas laju per perangkat selain pairing.
**Gerbang:** ID di luar allowlist ditolak; persetujuan tombol tercatat dengan kanal; token dicabut ditolak; listener tak terjangkau dari luar tailnet dan Funnel nonaktif; UI diuji di 375px.

## Fase 11: Plugin sebagai paket
**Baca:** [ARCHITECTURE.md](ARCHITECTURE.md) bagian 5, 7.
**Audit:** format plugin Claude Code (skill + `.mcp.json`) dan lisensinya sebelum menjanjikan impor.
**Isi:** paket = manifest + skill + konfigurasi MCP, dipasang dari git/zip dengan persetujuan; kode berjalan sebagai server MCP di proses terpisah.
**Tidak termasuk:** Plugin SDK ala OpenClaw.
**Gerbang:** plugin tidak terpasang tanpa persetujuan; kode plugin tidak berjalan di proses agent.
**Status 11 (selesai):** rincian di [services/agent/docs/plugins.md](../services/agent/docs/plugins.md). Format yang dibaca: `.claude-plugin/plugin.json`, `skills/*/SKILL.md`, `.mcp.json` (subset format plugin Claude Code dari dokumentasi publik, belum diverifikasi ulang ke versi terbaru). `commands/`, `agents/`, `hooks/` tidak diimpor dan tidak dijalankan. Antrean persetujuan (`plugin_proposals`) menampilkan semua komponen, termasuk perintah server MCP apa adanya; `approve` memasang skill lewat `skills_store` dan mendaftarkan server MCP `approved` dengan `trust=ask`; `${CLAUDE_PLUGIN_ROOT}` diganti, env literal tidak disimpan, konflik membatalkan tanpa sisa. Kode plugin hanya berjalan sebagai server MCP stdio di proses terpisah (kode `plugin_store.py` bebas `exec`/`eval`/`subprocess`, diuji). UI: Settings > Plugins (terverifikasi di browser: ajukan, kartu persetujuan, setujui, terpasang). 21 test baru (2338 hijau). **Belum:** server MCP plugin nyata diuji sambung (hanya server palsu), `sse`/OAuth dilewati, pembaruan otomatis tidak ada (sengaja).

## Fase 12: Uji nyata dan siap pakai
Hasil audit menyeluruh 2026-10-22 (backend, UI/alur, desktop/uji/rilis). Semua keputusan diambil pemilik **sebelum** mulai; temuan baru dari uji nyata ditriase dengan aturan di bawah, bukan dengan sub-fase baru. Rencana lengkap per sub-fase ada di commit/PR masing-masing; ringkasan di sini.
**Keputusan pemilik (2026-10-22):** (1) urutan: pengaman data → uji nyata → perbaikan → polish alur; (2) persetujuan: inbox `/inbox` + badge di nav, kartu lama tetap; (3) onboarding: wizard first-run, halaman awal = chat, Status pindah ke Settings; (4) canary SaaS (`release_guard`, `rollout`, `RENDER_*`) dan riset mendalam **dihapus**, pohon percakapan **dinyalakan** dengan UI lama (tampilan diputuskan saat uji nyata); (5) semua teks backend yang tampil ke pengguna berbahasa Inggris, galat `{code, message}`; (6) retensi otomatis dan bisa diatur (log/notifikasi/riwayat 90 hari, backup 10 terakhir, versi tool tidak aktif 2 terakhir); (7) auto-update dan tanda tangan kode ditunda; (8) supervisor sebagai proses terpisah ditunda (batas impor, jalur terlindungi, dan kontainer tetap menjadi pengaman); (9) uji nyata: Claude menjalankan yang bisa, skrip + checklist untuk yang butuh akun pemilik; (10) CI: `npm run test:all` + GitHub Actions Windows per PR; (11) `doc-a3-data-tiruan` digabung.
**Aturan triase temuan uji nyata** (`docs/uji-nyata.md`): bug fitur yang ada → 12.3 (backend) / 12.6 (UI); cocok dengan item terencana → sub-fase item itu; fitur baru atau perubahan desain → Sisa terbuka berstatus "tunda", diputuskan pemilik setelah Fase 12. Tidak ada sub-fase baru di tengah jalan (pengecualian: tampilan pohon percakapan).
| Sub | Isi | Status |
|---|---|---|
| 12.0 Pengaman data | backup otomatis sebelum migrasi (`pre-migrate-vN`); DB lebih baru dari aplikasi = mode terkunci + pesan jelas di desktop (bukan crash); backup ZIP = DB + `files/` (pulih ikut mengganti `files/`, backup `.db` lama tetap bisa dipulihkan) | selesai |
| 12.1 Kebersihan + CI | `release_guard` (pagar tahap produksi), riset mendalam (backend dan UI), ffmpeg, `live-clock`, teks mahasiswa, favicon Google, fungsi mati dihapus; **pohon percakapan menyala bawaan** (backend `AI_CONVERSATION_TREE` dan UI `VITE_CONVERSATION_TREE`; env test dipatok `off` untuk jalur linear); dokumen usang diperbaiki, `test_docs_sync` kini menangkap konstanta/helper env (14 variabel baru terdokumentasi); `npm run test:all` + GitHub Actions (`.github/workflows/ci.yml`). **Temuan untuk keputusan pemilik di 12.2:** `AI_CANARY_MODE` bawaan `off` membuat SEMUA permintaan chat memakai perilaku legacy (quality gate, ringkasan, konteks adaptif, ekstraksi berkas, memori akun, planner mati per permintaan); `rollout.py` dipertahankan sampai diputuskan apakah perilaku baru dinyalakan bawaan. ESLint UI tidak bisa jalan (`eslint-plugin-prettier` tidak terpasang), jadi `lint` tidak masuk `test:all` | selesai |
| 12.2 Uji nyata | `docs/uji-nyata.md` (checklist, hasil, triase T1–T7). Claude (tanpa kunci LLM) **lulus**: plugin dengan server MCP resmi nyata (7/7), backup/restore ZIP dengan lampiran di backend nyata, walkthrough 17 layar di browser (578px dan 375px), installer NSIS + `test:installed` 8/8. **Menunggu pemilik** (butuh akun/kunci/perangkat): Telegram (`live_telegram.py` + pairing/perintah/persetujuan), Tailscale + HP, autostart reboot, tray/notifikasi visual, dialog Quit tugas panjang, tampilan pohon percakapan, perbandingan `AI_CANARY_MODE` (B1–B12) | Claude selesai; B1–B12 menunggu pemilik |
| 12.3 Keamanan + ketahanan | Selesai: env tool lewat `--env-file` sementara (tidak lagi di argv); pembatas laju remote per SUMBER (kode pairing 5/menit per sumber + cadangan global 30, token salah 10/menit per sumber, 300 permintaan/menit per perangkat; sumber = entri terakhir `X-Forwarded-For`), satu penebak tidak mengunci yang lain; penilai menerima `deps.lock`; retensi otomatis dan bisa diatur (`store/retention.py`, `GET|PUT /api/settings/retention`, `POST /api/maintenance/prune`; log/notifikasi/riwayat 90 hari, audit 365 hari lewat pencopotan pemicu dalam satu transaksi, 10 backup, 2 versi tool tidak aktif, berkas sementara `works-*` > 1 hari; saat start dan harian); GC versi tool (`tool_store.gc_versions`); `backend.log` berputar saat berjalan (`RotatingLog`); folder `works-fixed-*` tidak yatim; test router Telegram dan upgrade dari v10. Pengaturan retensi di UI menyusul di 12.6 | selesai |
| 12.4 Pesan Inggris | Selesai: semua galat API berbentuk `detail: {code, message}` (`api_errors.py`: `api_error(status, code, message)` dan handler global yang membungkus `HTTPException` bertipe teks sebagai `http_<status>`); test baru memastikan `routers/` tidak lagi memakai `detail="..."` teks dan pesannya bahasa Inggris. Diterjemahkan: seluruh galat rute, jalur chat/berkas/resume/ekspor PDF, status tugas, notifikasi jadwal, peringatan subagent, ringkasan kartu pengingat, label rahasia, profil subagent bawaan (id tetap, nama Researcher/Summarizer), galat validator toko/registry/skill/plugin/provider/jadwal/MCP/remote/backup, pesan Docker/executor, dan teks galat di UI chat. **Sengaja tetap Indonesia** (dibaca model atau log, bukan UI): hasil tool bagi model (`calc_tool`, `mcp_manager`, `gemini_client`), log, komentar, dan catatan internal `skill_worker`; temuan gerbang supervisor yang tampil di kartu persetujuan tool menyusul bila pemilik menilai perlu | selesai |
| 12.5 Telegram lengkap | Selesai: `telegram` menjadi tujuan notifikasi jadwal yang bisa dipilih (gateway mengirim baris `delivered_at IS NULL` ke ID yang diizinkan tiap 15 dtk; >24 jam dianggap basi; tanpa ID atau gagal kirim = dicoba lagi); aksi staged (pengingat) yang diusulkan agent di Telegram tampil dengan ringkasan dan tombol Approve all / Reject all, dijalankan lewat `apply_action_decisions` (idempoten) dan tercatat di audit dengan kanal `telegram`; pesan ringkasan aksi kini bahasa Inggris. 10 test baru (`test_telegram_extras.py`) dengan bot palsu. Uji dengan bot sungguhan: checklist B1–B3 | selesai |
| 12.6 Alur UI | Selesai (diperiksa di browser terhadap backend nyata, 375px dan lebar penuh): `GET /api/setup/status` + wizard `/setup` (kunci Gemini diuji, folder opsional; `/` membuka wizard saat belum ada provider berkunci, selain itu chat) + banner di chat; Status pindah ke Settings > Diagnostics; inbox `/inbox` (`GET /api/inbox`) + badge di nav; chat menerima `?c=<percakapan>` dan eksekusi jadwal, notifikasi, dan aktivitas menaut ke percakapannya; Retry di tampilan galat, 503 dibedakan dari 401, query mencoba ulang dan menyegarkan saat jendela kembali; navigasi menggulir mendatar (tidak terpotong di 375px) dengan skip link; 17 `window.confirm` diganti `confirmAction` (dialog aplikasi); tab Reminders di Tasks (daftar, tambah, ubah, selesai, hapus); tombol hapus nilai env tool; klien bertipe plugin dan pengingat; pengaturan retensi di Settings > Budget & backups; favicon luar dimatikan; perbaikan tata letak chat saat rel riwayat tampil di layar sempit. Test: 16 test komponen jsdom baru (`kit`, `confirm`, wizard, banner, inbox, badge, Reminders), 24 skrip lama `apps/ui/scripts` kini dijalankan dalam `npm test` (4 skrip yang harapannya tertinggal dilewati eksplisit; 5 yang menguji kode terhapus dihapus). Pohon percakapan bawaan menyala: tampilan menunggu keputusan pemilik (B10) | selesai |
| 12.7 Rilis | Selesai: versi 1.0.0; ikon `.ico` (16–256 px); `THIRD_PARTY_NOTICES.md` (86 paket Python + 45 paket npm langsung, dengan lisensi); `requirements.lock` ber-hash SHA-256 dan bundel Python dipasang dengan `--require-hashes`; uninstaller memberi tahu bahwa data tetap di `%APPDATA%\Works`; installer `Works-Setup-1.0.0.exe` + `test:installed` (hasil di `docs/uji-nyata.md`); tag `v1.0`. **Menunggu pemilik:** B1–B12 di `docs/uji-nyata.md`, lalu keputusan `AI_CANARY_MODE` (B9) dan tampilan pohon percakapan (B10) | selesai |
**D10 kelompok kecil (selesai, setelah Fase 12):** config ESLint UI diperbaiki dan `lint` masuk `test:all` (0 galat; 16 peringatan lama dibiarkan); 4 skrip UI lama yang menguji fitur terhapus (riset, multi-akun, kamus id/en) dihapus dan tahap aktivitas diuji lewat vitest; edit memori (`PATCH /api/memories/{id}` + tombol Edit di tab Memory); pencarian semantik skill (skill melebihi batas daftar dipilih menurut kecocokan kata + kemiripan embedding). Rotasi kunci uji selesai (B12).
**OAuth MCP jarak jauh dan Playwright MCP (D10, selesai):** lihat baris Sisa terbuka Fase 4.
**Auto-update (D10, selesai tanpa tanda tangan kode):** `docs/updates.md`; mati sampai pemilik menetapkan sumber HTTPS (`WORKS_UPDATE_FEED`/`updateFeedUrl`, tidak bisa diubah dari renderer), selalu bertanya dulu; diverifikasi di aplikasi terpaket (`test:update-feed`). Tanda tangan kode tetap ditunda (butuh sertifikat).
**Rilis 1.1.1-1.1.3 (2026-10-22/23):** sumber pembaruan bawaan di domain pemilik (`updates.test48957390457093.sbs`, R2); 1.1.0/1.1.1 punya bug (installer tidak pernah dipasang), diperbaiki di 1.1.2 dan DIBUKTIKAN pemilik lewat pembaruan nyata 1.1.2 -> 1.1.3 (dialog, kemajuan unduhan, pasang senyap, Works menyala lagi).
**Rilis 1.1.0 (2026-10-22):** `docs/releases/1.1.0.md`; installer tidak ditandatangani; diunggah ke R2 `works-updates` (verifikasi unggahan lulus). Sumber pembaruan di `r2.dev` tidak terjangkau dari jaringan Telkomsel pemilik: perlu domain sendiri (lihat `docs/updates.md`).
**Masih ditunda (butuh keputusan pemilik):** tanda tangan kode (butuh sertifikat); unggah file Gemini/gambar/TTS netral (tanpa provider kedua tidak ada gunanya); temuan uji nyata yang dinilai fitur baru.

## Fase 13–17: Rencana induk
Rencana ini menggantikan dua rencana terpisah (kesetaraan dengan OpenClaw/Hermes dan audit UI/UX Apple HIG). Urutan: **13 Fondasi → 14 UI Apple → 15 Kesetaraan → 16 Uji kapabilitas → 17 Item besar**. Satu sesi = satu irisan; satu PR = satu sub-fase; aturan di §0 mengikat.
Path yang belum ada ditandai *(baru)* di tabel irisannya. Dibuat di 13.2: [`docs/design/audit-ui-ux-apple.md`](design/audit-ui-ux-apple.md) (ada), `docs/design/apple-design.md` (dipensiunkan 2026-11-24 → [`docs/design/works-design.md`](design/works-design.md)), [`docs/design/parity.md`](design/parity.md) (ada), [`docs/uji-kapabilitas.md`](uji-kapabilitas.md) (ada), `apps/ui/CLAUDE.md` (ada), `AGENTS.md` (ada); sampai 13.2 merge, rujukan ke berkas itu dibaca dari rencana induk di luar repo.

## §0. Cara memakai Fase 13–17 (wajib dibaca sebelum setiap sesi)

### 0.1 Satuan kerja
| Satuan | Arti | Wadah git | Gerbang |
|---|---|---|---|
| **Fase** | Kelompok besar (13–17) | — | Gerbang fase (§7) |
| **Sub-fase** | Contoh `14.1`, `15.3` | Satu cabang `fase-N-M-slug` dari `main`, satu PR | Audit sub-fase + CI hijau |
| **Irisan** | Contoh `14.1-b`, `15.1-d` | Satu commit (boleh 2–3 bila besar, tapi satu tujuan) | Gerbang lokal (§0.3) |

Satu sesi Sonnet = **satu irisan** (atau beberapa irisan kecil berurutan dalam sub-fase yang sama). Jangan melompat ke sub-fase lain.

### 0.2 Siklus satu irisan (urutan tetap, jangan dilewati)
1. **Baca** hanya berkas di kolom "Baca" irisan itu, ditambah `docs/design/works-design.md` bila irisan menyentuh UI.
2. **Audit mini (baca-saja, ≤15 menit):** cocokkan setiap `file:line` dan asumsi di irisan dengan kode sekarang.
   - Cocok → lanjut.
   - Bergeser (nomor baris berubah, nama berganti) → lanjut, catat di pesan commit bagian `Audit:`.
   - Asumsi salah sehingga cakupan berubah → **BERHENTI** (§0.5).
3. **Tulis test/kasus dulu:**
   - Fase 15: tambah kasus ke `docs/uji-kapabilitas.md` (ID, langkah, hasil terukur, [C]/[P], asal irisan).
   - Semua fase: tulis test otomatis yang gagal dulu bila memungkinkan.
4. **Implementasi** hanya isi irisan. Pakai ulang modul di §0.6.
5. **Gerbang lokal** (§0.3) → semua hijau.
6. **Dokumen ikut berubah** di commit yang sama (§0.4).
7. **Commit:** `git -c user.name="RAFI RAHARJA" commit` dengan format:
   ```
   <sub-fase>-<huruf>: <ringkasan>        contoh: 15.1-d: checkpoint berkas sebelum tulis

   Audit: <temuan audit mini atau "cocok">
   Uji: <test/kasus yang ditambah>
   Co-Authored-By: ...
   ```
8. Centang irisan di tabel status (§8).

**Akhir sub-fase:** audit sub-fase (§0.7) → perbaikan → PR → CI hijau → merge (sesuai keputusan D2) → hapus cabang lokal.

### 0.3 Gerbang lokal (jalankan sesuai yang disentuh)
| Disentuh | Perintah | Syarat |
|---|---|---|
| `services/agent` | `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (dengan `NO_PROXY=127.0.0.1,localhost`) | 0 gagal |
| `apps/ui` | `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui` | 0 galat, 0 gagal |
| `apps/desktop` | `npm test -w @works/desktop` | 0 gagal |
| Akhir sub-fase | `npm run test:all` dari root | hijau (sama dengan CI) |
| UI terlihat berubah | Preview `works-ui-dev` + screenshot light & dark pada lebar 720/1280/1920 | lampirkan di PR |

### 0.4 Dokumen yang wajib ikut berubah (dijaga `test_docs_sync.py` dan `test_route_inventory.py`)
- Modul Python baru → `services/agent/docs/code-map.md`.
- Rute API baru → `services/agent/docs/api-endpoints.md` + inventaris rute.
- Variabel lingkungan baru → `services/agent/docs/environment.md`. **Utamakan pengaturan di DB/Settings**, bukan env baru.
- Migrasi baru → `services/agent/docs/database.md`. Nomor berikutnya **0055** (0054 terakhir terpakai oleh `job_envelope`), diambil berurutan (sub-fase tidak paralel, jadi tidak bentrok).
- Tool baru/berubah → `services/agent/docs/tools-and-permissions.md`.
- Path yang belum ada di repo ditulis dengan tanda *(baru)* di `docs/PLAN.md`.

### 0.5 Aturan BERHENTI (tanya pemilik, jangan menebak)
Berhenti dan tulis pertanyaan singkat bila:
1. Butuh **kunci, akun, atau token** yang tidak ada di §3.
2. Keputusan **identitas**: warna aksen, nama, ikon aplikasi, teks merek.
3. **Menghapus fitur** yang sudah ada, atau melonggarkan keamanan.
4. Asumsi plan salah sehingga **cakupan berubah** (lebih dari ±30% kerja irisan).
5. Gerbang lokal masih merah setelah **2 kali** percobaan perbaikan yang berbeda.
6. Titik berhenti terjadwal: 13.2 (tinjau dokumen), 14.4-e (ikon), akhir Fase 14 (persetujuan visual), 15.7 (tinjauan keamanan), setiap ADR Fase 17, setiap rilis (uji auto-update).
7. Menyentuh `D:\VSCode\TaskuBuddyWebDevelopment` atau Supabase MCP: **dilarang**, tidak perlu ditanya.

Di luar daftar itu: **putuskan sendiri** memakai `works-design.md` (UI) atau aturan §0.6, lalu catat di bagian Keputusan dokumen terkait.

### 0.6 Aturan anti-bias
1. **Kerjakan hanya isi irisan.** Kolom "Tidak termasuk" mengikat. Temuan di luar cakupan dicatat di PR bagian "Temuan lain", tidak dikerjakan.
2. **Jangan refactor** berkas yang tidak disebut, kecuali perlu agar irisan jalan (catat alasannya).
3. **Pakai ulang, jangan duplikasi:**
   - Kartu persetujuan `request_approval` (`tools_local.py`); eksekusi shell/Docker `executor.py`; batas folder `permissions.py`; penandaan untrusted `untrusted.py`; antrean & gerbang `supervisor/*`; role model `provider_router.py`; jadwal `scheduler.py`; Telegram `telegram_gateway.py`; plugin `plugin_store.py`; klien MCP `mcp_manager.py`; path berkas aman `blob_path`.
   - UI: hanya komponen dan token dari Fase 14 (`Button`, `IconButton`, `ToolbarButton`, `Card`, `EmptyState`, `Spinner`, `ConfirmDialog`, segmented control).
4. **Dependensi baru hanya yang ada di §3.3.** Butuh yang lain → BERHENTI.
5. **Fitur berisiko mati bawaan** dan dinyalakan di Settings: smart approval, hooks, `execute_code`, browser asli + brankas, proactive check. Blocklist keras tidak bisa dimatikan. Semua aksi tulis/eksekusi tetap lewat kartu dan tercatat di audit.
6. **Teks UI bahasa Inggris, sentence case.** Pesan galat backend boleh tetap seperti sekarang (keputusan 2026-10-20).
7. **Angka dan batas** diambil dari §3.4. Jangan mengarang angka baru.
8. Kriteria "selesai" adalah kolom **Selesai bila**, bukan perasaan "sudah cukup".

### 0.7 Audit sub-fase (sebelum PR)
1. `git diff main...HEAD --stat`: hanya berkas yang wajar untuk sub-fase itu.
2. Skill `code-review` level `medium` pada cabang. Perbaiki temuan yang benar.
3. Sub-fase keamanan (15.1, 15.5, 15.7, 15.8): tambah skill `securitymaxxing:diff`.
4. Sub-fase UI (Fase 14, dan irisan Fase 15 yang punya UI): checklist `works-design.md` §13 + skill `a11y-enforcer:a11y-check` pada komponen yang berubah.
5. Tulis ringkasan audit di deskripsi PR: kasus katalog (kriteria terima), hasil gerbang, screenshot, temuan lain.


## §2. Keputusan

### 2.1 Sudah tercatat (tidak dibahas ulang)
| Tanggal | Keputusan | Sumber |
|---|---|---|
| 2026-10-20 | Teks UI bahasa Inggris saja; pesan galat backend tetap | `docs/PLAN.md` |
| 2026-10-23 | Arah desain Apple HIG desktop; aksen **systemBlue**; **Windows saja**; Inter menggantikan SF Pro, Lucide menggantikan SF Symbols | Plan UI |
| 2026-10-23 | Item besar (computer use, wake word, worktree, kanban, panel terminal, `set_theme`) setelah uji kapabilitas | Plan kesetaraan |
| 2026-10-23 | Fitur keamanan yang boleh: browser asli + brankas, smart approval, hooks skrip lokal, `execute_code` RPC | Plan kesetaraan |
| 2026-10-23 | Tanpa Discord, Gmail/IMAP, profil terpisah (**Gmail dibalik 2026-10-29**: lihat baris di bawah; IMAP generik, Discord, dan profil terpisah tetap tanpa) | Plan kesetaraan |
| 2026-10-23 | Pembelajaran latar **nyala** dengan kuota harian; rollback hanya berkas di folder diizinkan | Plan kesetaraan |
| 2026-10-23 | Implementasi dulu, uji kapabilitas **sekali** setelahnya; kasus ditulis sebelum kode | Plan kesetaraan |
| 2026-10-29 | Gmail, Calendar, dan Drive dibuka lewat **Google Workspace MCP** (OAuth); kirim email dan tulis kalender selalu kartu | Rencana Fase 19 |
| 2026-10-29 | Kanal baru: **WhatsApp Web** (QR, protokol tidak resmi, nomor kedua disarankan) dan **Email lewat Gmail API**; Discord dan IMAP generik tetap tidak | Rencana Fase 19 |
| 2026-10-29 | Skill, MCP, dan plugin pihak ketiga lewat **katalog terkurasi** (daftar dipin ke SHA, pemilik menekan Install, antrean persetujuan yang ada); tidak dibundel di installer | Rencana Fase 19 |
| 2026-10-29 | Fase 19 dikerjakan **sebelum 14b**; 14b menjadi rilis 1.9.0 | Rencana Fase 19 |
| 2026-10-29 | Browser: kontrol dan pengaturan lewat chat dengan kartu; situs tanpa daftar di GUI; mode `personal` (profil harian lewat Playwright Extension) dan `works` (profil terpisah); aksi yang mengubah selalu kartu; `personal` boleh dari desktop dan Telegram (sub-fase 19.10) | Rencana Fase 19 |
| 2026-10-29 | Anggaran skill subagen **tanpa batas bawaan**; batas opsional diisi pemilik di Settings > Subagents dan menggantikan `MAX_SKILL_CHARS = 6000` di `subagents.py` (sub-fase 19.11) | Rencana Fase 19 |
| 2026-10-29 | Profil subagen per peran dibuat SETELAH Fase 19 selesai dan SETELAH audit skill, tool, MCP, dan plugin yang terpasang (Fase 20, rilis 1.8.1) | Rencana Fase 19 |

### 2.2 Keputusan hasil diskusi

**Diputuskan pemilik 2026-10-23 (D1–D4):**
| ID | Keputusan |
|---|---|
| D1 | **UI dulu** (Fase 14), lalu kesetaraan (Fase 15) |
| D2 | **Izin tetap:** Sonnet boleh push cabang fitur, buka PR, dan merge (merge commit, bukan squash) setelah CI hijau + audit sub-fase lulus, kecuali di titik berhenti §0.5. Berlaku setelah 13.2 merge; aturan di `CLAUDE.md` dan `docs/PLAN.md` diubah di 13.2-a/f. Push ke `main` langsung, force push, dan hapus tag tetap dilarang |
| D3 | **Satu PR per sub-fase**, satu commit per irisan |
| D4 | **1.2.0 = UI**; 1.3.0 = 15.1–15.3; 1.4.0 = 15.4–15.6; 1.5.0 = 15.7–15.8 |

**Ditetapkan dengan bawaan (pemilik bisa mengubahnya saat meninjau PR 13.2; setelah merge dianggap final):**
| ID | Keputusan bawaan | Alasan |
|---|---|---|
| D5 | Nomor fase: 13 Fondasi kerja, 14 UI Apple, 15 Kesetaraan, 16 Uji kapabilitas, 17 Item besar | Belum ada dokumen bernomor lama yang di-merge, jadi penomoran ulang tidak merusak apa pun |
| D6 | Sentralisasi string ke `i18n.tsx` **tidak dikerjakan**; hanya teks Indonesia yang diterjemahkan | Lihat `docs/design/audit-ui-ux-apple.md` A2 (Copy, di "Aspek umum lain") |
| D7 | Ikon aplikasi: Claude membuat 2 opsi SVG di 14.4-e, pemilik memilih (pemilik boleh menjawab "tunda" → irisan dilewati) | Identitas = keputusan pemilik |
| D8 | Semua angka di §3.4 dipakai apa adanya | Sekali putus, tidak ditanya lagi di tengah kerja |


## §3. Pra-syarat (siapkan sebelum mulai)

### 3.1 Lingkungan (dicek di 13.1, sebelum kode apa pun)
| Item | Cara cek | Dipakai di |
|---|---|---|
| `services/agent/.venv` lengkap | `.venv/Scripts/python.exe -c "import sqlite_vec, mcp"` | Semua |
| Node + `npm ci` root | `npm run test:all` hijau di `main` | Semua |
| `gh` login ke `rafiraharja19/Works-AI-Agent` | `gh auth status` | Semua PR |
| Docker Desktop (WSL2) jalan | `docker info` | 15.8, Fase 16 |
| `npx wrangler login` (R2 `works-updates`) | `npx wrangler whoami` | Setiap rilis |
| Toolchain installer | `npm run dist -w @works/desktop` sukses sekali | Setiap rilis |
| Edge atau Chrome terpasang | path `msedge.exe` ada | 15.7 |
| Plugin `plugins/playwright` bisa jalan | `live_plugin_playwright.py` lulus | 15.2, 15.7 |

### 3.2 Kunci dan akun (pemilik; disimpan lewat Settings > Keys atau env, **tidak pernah** di repo/chat)
| Kunci/akun | Nama env (skrip live) | Wajib sebelum | Catatan |
|---|---|---|---|
| Gemini | `GEMINI_API_KEY`, `GEMINI_MODEL` | 15.2 | Visi, audio/video, TTS, edit gambar |
| Gemini kunci kedua (atau kunci kedua provider mana pun) | — | 15.3-e | Uji rotasi pool kunci |
| Anthropic **atau** OpenRouter | `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` *(baru; dicatat di `environment.md`)* | 15.3-b | Uji prompt caching `cache_control` |
| Groq | `GROQ_API_KEY`, `GROQ_MODEL` | 15.3-e | Fallback / role `light` |
| Tavily | `TAVILY_API_KEY` | Fase 16 | Riset web |
| Bot Telegram + chat pemilik sudah dipasangkan | `TELEGRAM_BOT_TOKEN` | 15.6 | Uji voice/foto/dokumen |
| Tailscale (tailnet aktif) | — | 15.5-e, Fase 16 | Webhook dari jarak jauh |
| `CLAUDE_CODE_OAUTH_TOKEN` | `CLAUDE_CODE_OAUTH_TOKEN` | Fase 16 | Sudah dipakai `live_fixer.py` |
| Folder uji `D:\WorksUji` | — | 15.1 | Folder diizinkan untuk uji berkas/rollback |
| Server MCP OAuth nyata | — | Fase 16 (opsional) | — |
| Klien OAuth Google (jenis Desktop app) milik pemilik di Google Cloud, consent screen **dipublikasikan** (bila tidak, refresh token kedaluwarsa 7 hari) | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` *(baru; hanya lewat Settings atau env, dicatat di `environment.md` saat dipakai)* | 19.7 | Gmail, Calendar, Drive lewat workspace-mcp; kanal Email (19.8) memakai grant sempit sendiri |
| Nomor WhatsApp **kedua** (bukan nomor utama) dan HP untuk memindai QR | — | 19.9 | Protokol WhatsApp Web tidak resmi: nomor bisa diblokir |
| Playwright Extension terpasang di Edge atau Chrome harian pemilik | `PLAYWRIGHT_MCP_EXTENSION_TOKEN` *(opsional; lewat Settings, disimpan terenkripsi)* | 19.10b | Mode `personal` browser |

Uji brankas 15.7 **tidak** butuh akun situs nyata: dipakai halaman login lokal di `127.0.0.1` yang dijalankan skrip uji.

### 3.3 Dependensi tetap (hanya ini yang boleh ditambah)
| Paket | Sisi | Irisan | Alasan |
|---|---|---|---|
| `@fontsource-variable/inter` | UI | 14.1-a | Inter self-host (OFL) |
| `@fontsource-variable/jetbrains-mono` | UI | 14.1-a | Font kode self-host (OFL) |
| `pypdf` (eksplisit di `requirements.txt`) | Backend | 15.2-c | Saat ini hanya transitif lewat `xhtml2pdf` |
| `trafilatura` (cadangan: `readability-lxml`) | Backend | 15.2-c | Ekstraksi artikel HTML. Audit mini wajib cek wheel Python 3.14 dan ukuran bundel; bila gagal pakai cadangan |
| `keyring` | Backend | 15.7-b | Windows Credential Manager |
| `neonize==0.5.2` di proses anak terpisah (ADR 19.6b disetujui 2026-10-29; alternatif Baileys ditolak) | Backend / sidecar | 19.9 | Kanal WhatsApp Web, proses terpisah; versi persis + hash |
| `@playwright/mcp` **tetap 0.0.83** (sudah mendukung `--extension` dan `--profile-dir-name`; versi terbaru per 2026-10-29, diperiksa lewat `--help`). Tidak ada kenaikan versi | Plugin | 19.10b | Mode `personal` browser |
| — | — | — | Diff: `difflib` (stdlib). Server MCP: paket `mcp` yang sudah ada. CDP: plugin Playwright yang sudah ada. Google: REST lewat `httpx` yang sudah ada (tanpa pustaka Google) |

### 3.4 Parameter bawaan (dikonfirmasi sekali lewat D8; semua bisa diubah di Settings kecuali yang ditandai 🔒)
| Parameter | Nilai bawaan | Irisan |
|---|---|---|
| Tema bawaan | System | 14.1-c |
| Lebar/tinggi minimum jendela | 720 × 500 | 14.4-c |
| Timeout kartu persetujuan | 10 menit → **tolak** | 15.1-f |
| Blocklist keras | 🔒 tidak bisa dimatikan | 15.1-f |
| Smart approval | Mati | 15.1-g |
| `read_file` | bawaan 400 baris, maks 2.000 baris per panggilan | 15.1-a |
| `search_files` | maks 200 hasil, maks 1 MB per berkas yang dipindai | 15.1-b |
| Proses latar | maks 4 bersamaan, buffer output 1 MB per proses | 15.1-h |
| Ringkas output shell | > 8.000 karakter → diringkas role `light`; output utuh tetap tersimpan | 15.1-j |
| Retensi checkpoint | 30 hari atau total 2 GB (yang lebih dulu) | 15.1-d |
| `web_extract` | maks unduh 10 MB, timeout 30 dtk, maks teks 100.000 karakter; IP privat 🔒 ditolak | 15.2-c |
| Lampiran audio/video | maks 25 MB | 15.2-d |
| Cooldown pool kunci | 429 → `Retry-After` atau 60 dtk; 401/402 → nonaktif sampai diperbaiki pemilik | 15.3-e |
| Kuota pembelajaran latar | 20 panggilan `light` per hari | 15.4-b |
| Curator | Mingguan, saat idle ≥ 10 menit; tandai basi 14 hari, arsip 30 hari | 15.4-c |
| `/goal` | maks 30 langkah, anggaran 200.000 token | 15.5-b |
| Proactive check | Mati; jam aktif 08.00–21.00 bila dinyalakan; hanya saat idle | 15.5-d |
| Webhook masuk | 30 permintaan/menit per hook; token acak 32 byte per hook | 15.5-e |
| Katalog tool malas | aktif bila tool MCP tersedia > 40 (tool bawaan tidak dihitung) | 15.8-b |
| `execute_code` | Mati; batas waktu 120 dtk, memori 512 MB, jaringan mati | 15.8-c |
| Label biaya model | `free` = kedua harga 0; `cheap` = input ≤ $1,00 per juta token; `paid` = di atasnya; `unpriced` = harga kosong; model Gemini bawaan = `default` | 15.10-c |
| Kompresi hasil tool | `off` \| `shadow` \| `on`; bawaan `off`; `on` ditolak sampai pemilik meninjau data bayangan; "string besar" = > 2.000 karakter | 15.10-b |
| Retensi `background_runs`/`workflow_runs` | Selesai/gagal dihapus setelah `log_days` (90 hari) | 15.11-c |
| Batas proses latar per jenis | `shell` 4, `agent` 1 | 15.13-d |

---

## §4. Fase 13: Fondasi kerja (rilis: tag 1.1.3)

### 13.1 Hijaukan CI dan tutup 1.1.3 (cabang yang sudah ada: `rilis-1-1-3`, PR #28)
| Irisan | Isi | Baca | Selesai bila |
|---|---|---|---|
| 13.1-a | Perbaiki test yang berputar: di `FakeClient.call` (`test_telegram_gateway.py:26`), tambah `await asyncio.sleep(0)` sebelum mengembalikan `getUpdates`, sehingga `run_forever` melepas event loop seperti long-poll asli. Jangan ubah kode produksi kecuali audit mini membuktikan perlu. | `test_telegram_gateway.py`, `telegram_gateway.py:110-140, 460-490` | `test_telegram_gateway` lulus **20 kali berturut-turut** (loop lokal) dan dalam < 30 dtk |
| 13.1-b | Selidiki peringatan `pendengar perubahan rahasia gagal: RuntimeError` (`main.py:190`, `run_coroutine_threadsafe` ke loop tertutup). Bila penyebabnya pendengar `secret_store` dari app test lama yang tidak dilepas: lepaskan pendengar saat shutdown app. Bila tidak berbahaya dan tidak terkait hang: catat saja di PR. | `main.py:170-200`, `secret_store.py` (pendengar) | Suite offline penuh 0 gagal; peringatan hilang atau alasannya tercatat |
| 13.1-c | Push, tunggu CI PR #28 hijau. Merge PR #28 (izin pemilik — ini sebelum D2 berlaku). Tag `v1.1.3` pada merge commit, push tag. | — | CI `main` hijau; `git tag` memuat `v1.1.3` |
| 13.1-d | Cek lingkungan §3.1 dan catat hasilnya (✅/❌) di deskripsi PR 13.2. Item ❌ dilaporkan ke pemilik. | §3.1 | Tabel cek terisi |

**Tidak termasuk:** perubahan fitur Telegram, upgrade Node 20 actions (peringatan deprecation dicatat sebagai temuan lain).

### 13.2 Dokumen rencana dan aturan desain (cabang `fase-13-2-rencana`, hanya dokumen) — **BERHENTI: pemilik meninjau PR sebelum merge**
| Irisan | Isi | Selesai bila |
|---|---|---|
| 13.2-a | `docs/PLAN.md`: tambah baris Fase 13–17 di tabel fase; satu bagian per fase dengan format yang sudah dipakai (**Baca / Audit / Isi / Tidak termasuk / Gerbang**), isinya dipindah dari bagian ini (§4–§7, tabel status §8). Ubah butir "Push dan merge hanya dengan izin pemilik" sesuai D2. Tambah butir "UI dan desain: ikuti `docs/design/apple-design.md`". | `test_docs_sync` hijau; semua path baru bertanda *(baru)* |
| 13.2-b | `docs/design/audit-ui-ux-apple.md` *(baru)*: salin **`docs/design/audit-ui-ux-apple.md`** apa adanya (termasuk paragraf pembukanya). | Berkas ada, tautan dari PLAN |
| 13.2-c | `docs/design/apple-design.md` *(baru)* §1–11 sesuai **`docs/design/apple-design.md`**, **ditambah**: (1) tabel token final (nilai dari `docs/design/apple-design.md` "Arah desain dan nilai token final"); (2) **peta informasi**: sidebar = Chat, Inbox, Knowledge, Tasks (+ Settings di bawah), Ctrl+1…4 mengikuti urutan itu; pane Settings final termasuk pane yang baru muncul di Fase 15 (lihat daftar di bawah); (3) tabel shortcut; (4) checklist §10 memuat cara preview (13.2-g). | Setiap bagian punya aturan WAJIB/JANGAN, nilai token, dan tautan HIG |
| 13.2-d | `docs/design/parity.md` *(baru)*: salin **`docs/design/parity.md`** (nomor sub-fase sudah memakai penomoran baru). | Matriks 17 baris + daftar "tidak dikejar" |
| 13.2-e | `docs/uji-kapabilitas.md` *(baru)*: format kasus (ID `C<area>-<nn>`, langkah, hasil terukur, [C]/[P], asal irisan, status), area C1–C14 (C14 = Tampilan & platform), dan kasus dasar untuk fitur yang sudah ada (paling sedikit 2 per area C1–C12). | Setiap area punya ≥ 2 kasus dengan hasil terukur |
| 13.2-f | `apps/ui/CLAUDE.md` *(baru)* (impor `@../../docs/design/apple-design.md` + 3 baris perintah), `AGENTS.md` *(baru)* (ringkasan aturan inti + aturan proyek umum), satu butir di `CLAUDE.md` root, bagian "Desain UI" di `README.md`. | Isi sesuai tabel "Agar aturan ikut ke setiap perubahan UI" di `docs/design/apple-design.md` |
| 13.2-g | Pastikan cara preview UI dengan data: cek bagaimana UI dev server menemukan backend (token, port). Bila perlu, tambah konfigurasi kedua di `.claude/launch.json` untuk backend. Catat langkahnya di `apple-design.md` §10. | Screenshot halaman Settings dari preview menampilkan data, bukan galat |

**Peta pane Settings final (dipakai 14.3-g dan Fase 15):**
General · Appearance *(14.1)* · Models & keys (provider, pool kunci *15.3*) · Usage *(15.3)* · Personal (About me, Persona *15.4*) · Approvals & safety (aturan, smart approval *15.1*, hooks *15.5*) · Access (folder, MCP) · Automation (jadwal, webhook, proactive *15.5*) · Browser & vault *(15.7)* · Plugins & skills · Remote (Telegram, Tailscale) · Developer (server MCP, `execute_code` *15.8*) · Desktop · Data · Diagnostics.
Pane yang belum punya isi **tidak dibuat** sebelum sub-fasenya; peta ini hanya memastikan urutan dan pengelompokan tidak berubah lagi.


## §5. Fase 14: UI Apple (rilis 1.2.0)
**Baca untuk seluruh fase:** `docs/design/apple-design.md`, `docs/design/audit-ui-ux-apple.md` (bagian yang disebut irisan).
**Tidak termasuk untuk seluruh fase:** build Mac/`.icns`/notarisasi; memecah `chat-code-block.tsx`/`routes/chat.tsx` di luar yang perlu; fitur baru; sentralisasi i18n (D6).

### 14.1 Token dan tema (`fase-14-1-token-tema`)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 14.1-a | Tambah `@fontsource-variable/inter` dan `@fontsource-variable/jetbrains-mono`; impor di `apps/ui/src/main.tsx`. `--font-display` → Inter (Fraunces dihapus). Tambah `-webkit-font-smoothing: antialiased` dan `font-feature-settings: "cv11","ss01"` di body. | Di preview: `document.fonts.check('16px "Inter Variable"')` = true; heading tidak lagi Georgia |
| 14.1-b | Tulis ulang `styles.css`: blok `@theme` + `:root[data-theme=light]` + `:root[data-theme=dark]` dengan token `apple-design.md` §2 (warna semantik, skala teks `--text-*`, radius, shadow 2 token, motion 2 token, z-index). `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *))`. Definisikan `--muted-foreground`. Gabungkan token ganda; petakan `--chart-*`. Hapus `.float-dot`, `.mouse-glow`, `.bg-grid`, kilap `.btn-primary`, `.theme-toggle`. Test *(baru)* `apps/ui/src/design-tokens.test.ts`: setiap token warna punya nilai light dan dark; pasangan teks/latar utama ≥ 4.5:1 (dihitung). | Test baru lulus; preview light & dark tampil tanpa warna rusak |
| 14.1-c | *(baru)* `apps/ui/src/lib/theme.ts`: pilihan System/Light/Dark, kunci `localStorage` `works.theme`, `matchMedia('(prefers-color-scheme: dark)')`. Skrip kecil sebaris di `apps/ui/index.html` menyetel `data-theme` sebelum CSS dimuat. Test unit `theme.test.ts` (resolusi System, perubahan OS). | Ganti tema OS → UI ikut tanpa reload; tidak ada kilatan saat reload |
| 14.1-d | Electron: IPC `theme:set` lewat preload yang ada; main menyimpan `theme` di `desktop-state.json`, menyetel `nativeTheme.themeSource`, memakai warna latar sesuai tema saat `new BrowserWindow` (`#1c1c1e` / `#ffffff`), splash memakai warna token. Test unit di `apps/desktop/test/units.test.mjs` untuk pemetaan tema → warna. | `npm test` desktop hijau; start aplikasi tidak berkedip (cek di 14.4 bersama build) |
| 14.1-e | Settings: bagian **Appearance** (segmented Theme System/Light/Dark; ukuran teks baca memakai token `--chat-*`). Dibuat sebagai komponen pane yang bisa dipindah ke daftar pane di 14.3-g. | Pilihan tersimpan dan bertahan setelah restart |
| 14.1-f | Ganti ±59 kelas palet mentah (`text-amber-700`, `text-emerald-600`, dll.) dan semua `text-[Npx]` dengan token semantik. Hex di `file-type-icon.tsx` dibiarkan. ESLint `no-restricted-syntax`: warna palet mentah dan `text-[Npx]` → **error**; `rounded-[` dan `transition-all` → **warn**. | `rg "text-\[\d+px\]\|text-(amber\|emerald\|red\|green\|blue)-\d" apps/ui/src` = 0 (kecuali `file-type-icon.tsx`); lint hijau |
**Audit 14.1:** screenshot Chat, Settings, Knowledge, Tasks (light/dark × 720/1280/1920); skill `a11y-enforcer:contrast` untuk setiap pasangan token.

### 14.2 Komponen dasar (`fase-14-2-komponen`)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 14.2-a | `components/ui/button.tsx`: varian `primary`/`secondary`/`plain`/`destructive`, ukuran `sm`/`md`, radius token, state `active:`, disabled 40%, bawaan `type="button"`. Ganti semua pemakaian varian lama (`accent`→`primary`, `outline_accent`→`secondary`, dst.; peta lengkap ditulis di commit). Test `button.test.tsx`. | Typecheck hijau; tidak ada varian lama tersisa |
| 14.2-b | `components/icon-button.tsx` diselaraskan. Token ukuran ikon (16 toolbar/tombol, 14 teks kecil, 20 judul). CSS `svg.lucide { stroke-width: 1.75 }`. | Tidak ada ukuran ikon di luar 14/16/20 di berkas yang disentuh |
| 14.2-c | *(baru)* `ToolbarButton`; ganti 3 salinan (`chat-code-block.tsx:103`, `code-preview-panel.tsx:8`, `code-run-panel.tsx:9`) dan semua `<button>` mentah di `chat-code-block.tsx`. | `rg "<button" chat-code-block.tsx` = 0 |
| 14.2-d | Ganti `<button>` mentah di `chat-artifact-diagram.tsx`, `chat-ask-user-question.tsx`, `chat-archive-dialog.tsx`. | `<button` = 0 di ketiga berkas |
| 14.2-e | Satu kartu: `kit.tsx` `Card` satu-satunya; `ChatArtifactFrame` memakainya; hapus bingkai dalam di ±12 artifact (`chat-artifact-chart.tsx:101`, `-table.tsx:201`, `-quiz.tsx:220`, `-options-card.tsx:34`, dan sisanya dari audit mini `rg "rounded-xl border bg-card" apps/ui/src/components/chat-artifact-*`). | Tidak ada bingkai ganda di screenshot artifact |
| 14.2-f | Menu buatan di `chat-artifact-document.tsx:117` → `DropdownMenu` (navigasi panah). ESLint: `rounded-[` → **error**; `<button>` di luar `components/ui` → **warn** (sisa dikerjakan bertahap di masa depan, tidak di fase ini). | Lint hijau |

### 14.3 Struktur aplikasi (`fase-14-3-struktur`)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 14.3-a | *(baru)* `AppSidebar` di `routes/__root.tsx`: Chat, Inbox (badge), Knowledge, Tasks dengan ikon; Settings di bawah. Mengganti header tautan teks. Mode overlay di layar sempit memakai pola `chat-history-sidebar.tsx` (`row-classes.ts` dipakai ulang). | Navigasi semua halaman lewat sidebar; header lama hilang |
| 14.3-b | Chat: riwayat jadi kolom kedua (pola tiga kolom Mail/Notes). Hapus tombol "New conversation" ganda (`chat-history-sidebar.tsx:373`). | Satu tombol New chat |
| 14.3-c | *(baru)* `AppToolbar` per halaman: toggle sidebar, judul, aksi utama di kanan. Masih di dalam halaman web (krom OS belum diubah). | Setiap halaman punya toolbar konsisten |
| 14.3-d | Electron `titleBarStyle:'hidden'` + `titleBarOverlay` (warna mengikuti tema lewat IPC 14.1-d), wilayah drag `-webkit-app-region`. **Boleh dibatalkan:** bila drag/klik rusak dan tidak beres dalam 2 percobaan, revert irisan ini dan catat di Keputusan. | Jendela bisa digeser dari toolbar; tombol min/max/close asli bekerja |
| 14.3-e | *(opsional)* `backgroundMaterial:'mica'` untuk sidebar di Windows 11 dengan fallback solid. Aturan pembatalan sama dengan 14.3-d. | Tampil di Win 11; Win 10/mesin lain tetap solid |
| 14.3-f | Knowledge dan Tasks: tab bergaris bawah → segmented control di toolbar. | Tidak ada strip tab lama |
| 14.3-g | Settings: daftar pane di kiri (gaya System Settings) sesuai peta 13.2. Pane yang ada sekarang dipindah; Appearance dari 14.1-e masuk. | Semua bagian lama tetap bisa dicapai; urutan sesuai peta |

### 14.4 Platform: menu, jendela, keyboard, ikon (`fase-14-4-platform`)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 14.4-a | *(baru)* `apps/desktop/src/app-menu.mjs`: menu berbasis `role` — File (New Chat Ctrl+N, Settings Ctrl+,, Close Window), Edit (role baku), View (Toggle Sidebar Ctrl+\, Actual Size/Zoom, Full Screen; DevTools hanya `!app.isPackaged`), Window, Help (About Works, Check for Updates). Perintah dikirim ke UI lewat IPC. | Test unit: template menu terpaket tanpa DevTools |
| 14.4-b | `webContents.on('context-menu')`: Cut/Copy/Paste/Select All + saran ejaan; spellcheck nyala (`en-US`). | Klik kanan di composer menampilkan menu |
| 14.4-c | Simpan/pulihkan ukuran, posisi, maximize di `desktop-state.json` (validasi terhadap layar yang ada); min 720 × 500. | Test unit validasi layar; restart memulihkan jendela |
| 14.4-d | `use-shortcut.ts`: satu registry global dengan cakupan dan prioritas; deteksi Mac via `userAgentData`/UA. Shortcut: Ctrl+N, Ctrl+,, Ctrl+1…4, Ctrl+\. `formatShortcut()` tunggal ("Ctrl+Shift+N" di Windows). Hapus "Mod+" di `i18n.tsx:681,683`. Dialog bantuan pindah ke `__root.tsx`. | `rg "Mod\+" apps/ui/src/lib/i18n.tsx` = 0; test registry |
| 14.4-e | **BERHENTI (D7):** 2 opsi ikon SVG master 1024 → pemilik memilih → hasilkan `.ico` 16–256 dan PNG tray 16/32 khusus. Bila D7 = tunda, lewati. | Ikon terpasang di build |

### 14.5 Aksesibilitas, state, copy, motion (`fase-14-5-a11y-copy`)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 14.5-a | Composer: cincin fokus `:focus-within` (`styles.css:839-846`). Label untuk ±8 kontrol di `docs/design/audit-ui-ux-apple.md` A2 area 12. Focus trap layar penuh diagram (pakai `hooks/use-modal-panel-focus.ts`). `useId` di `chat-artifact-table.tsx:86`. Ganti 4 `outline-none` tanpa pengganti. | `a11y-check` bersih pada berkas itu |
| 14.5-b | `lib/confirm.tsx`: judul dan tombol wajib spesifik (tipe memaksa). Konfirmasi di `keys-section.tsx:70` ("Remove API key?" / "Remove") dan `access-section.tsx:30`. | Test komponen konfirmasi |
| 14.5-c | *(baru)* `Spinner` (`role="status"`) menggantikan "Loading…"; *(baru)* `EmptyState` (ikon + satu kalimat + satu aksi) di tempat yang memakai teks putus-putus. | `rg "Loading…\|Loading\.\.\." apps/ui/src` hanya di dalam `Spinner` |
| 14.5-d | Copy: terjemahkan teks Indonesia yang tampil (`PREFERENCE_TOAST_LABELS` `lib/chat-store.ts:1252`, ±40 pesan di `lib/calc/*`, `lib/compress.ts`, dll.); sentence case; elipsis "…". Test *(baru)* yang memindai string literal `apps/ui/src` (bukan komentar) untuk kata Indonesia umum (`gagal`, `tidak`, `berhasil`, `disimpan`, `urungkan`, `sedang`). | Test pemindai lulus |
| 14.5-e | Motion: 18 kombinasi → 2 token; hapus `transition: all` dan efek angkat tombol. ESLint `transition-all` → **error**. | `rg "transition-all\|transition: all" apps/ui/src` = 0 |

### Gerbang Fase 14 dan rilis 1.2.0
1. Audit UI menyeluruh: skill `vectorlab-ux-skills:ux-audit` + checklist `apple-design.md` §10 + `a11y-enforcer:a11y-check`. Temuan → cabang `fix-14-…`.
2. Build `win-unpacked`, cek: menu tanpa DevTools, klik kanan, jendela pulih, Ctrl+N/Ctrl+,, tanpa kilatan warna.
3. **BERHENTI:** pemilik menyetujui tampilan (screenshot light/dark).
4. Rilis (§7.2) versi **1.2.0**.


## §6. Fase 15: Kesetaraan (rilis 1.3.0 / 1.4.0 / 1.5.0)
**Baca untuk seluruh fase:** [`docs/design/parity.md`](design/parity.md) (ada), `docs/uji-kapabilitas.md`, `services/agent/docs/tools-and-permissions.md`. UI baru wajib memakai komponen Fase 14 dan pane sesuai peta 13.2.
**Langkah pertama setiap irisan:** tambah kasus katalog (ID ditulis di commit). Kasus = kriteria terima di PR.
**Skrip live** `services/agent/scripts/manual/live_<fitur>.py` hanya bila fitur butuh provider nyata; dijalankan [C] dengan kunci dari env, hasil dicatat di PR.

### Kelompok A → rilis 1.3.0

#### 15.1 Berkas dan terminal aman dan bisa dibatalkan (`fase-15-1-berkas-terminal`) — audit + `securitymaxxing:diff`
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.1-a | `read_file` dengan `offset`/`limit` dan nomor baris (kompatibel dengan pemanggilan lama). | Test paginasi + berkas besar |
| 15.1-b | `search_files` (nama + isi), hanya di folder diizinkan (`permissions.py`), batas §3.4. | Test di luar folder → ditolak + audit |
| 15.1-c | `edit` (ganti teks; normalisasi whitespace/Unicode) dan `apply_patch` multi-berkas; backend membuat unified diff (`difflib`); kartu diff di UI. Lewat `request_approval`. | Test edit gagal bila teks tidak unik; kartu diff tampil |
| 15.1-d | Checkpoint **tanpa git**: sebelum `write_file`/`edit`/`apply_patch`/`run_shell`, salin berkas target (yang ada di folder diizinkan) ke penyimpanan blob ber-hash di data dir + tabel `checkpoints` (migrasi 0020). Retensi §3.4. | Test: tulis → snapshot ada; retensi menghapus yang lama |
| 15.1-e | UI "Rollback turn": daftar berkas berubah + diff, pulihkan semua atau satu berkas. Label: efek shell di luar folder diizinkan tidak bisa dibatalkan. | Kasus katalog rollback lulus |
| 15.1-f | Kebijakan persetujuan: blocklist keras 🔒 di kode (`format`, `rm -rf /`, `del /s C:\`, dsb.; daftar di `services/agent/docs/tools-and-permissions.md`), aturan regex izinkan/tolak (pane Approvals & safety, migrasi), "Allow for this session", timeout → tolak. | Test: blocklist menang atas aturan izinkan |
| 15.1-g | Smart approval (mati bawaan): role `light` mengklasifikasi; hanya risiko rendah yang lolos; tetap tercatat di audit. | Test dengan provider palsu: risiko tinggi tetap kartu |
| 15.1-h | `run_shell background=true` + `process_manage` (list/status/output/wait/stop), notifikasi saat selesai, batas §3.4. | Test proses latar dihentikan bersih |
| 15.1-i | Argumen `secrets=["secret:nama"]` → env proses; nilainya disensor dari output, log, audit. | Test: nilai tidak muncul di mana pun |
| 15.1-j | Output shell panjang diringkas role `light`; output utuh bisa dibuka. | Test ambang |

#### 15.2 Web, visi, media (`fase-15-2-web-visi-media`) — butuh Gemini (§3.2)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.2-a | Blok gambar MCP diteruskan sebagai bagian multimodal (`mcp_manager.py:97` saat ini membuangnya). | Screenshot Playwright terbaca model (live) |
| 15.2-b | Tool `view_image` (berkas di folder diizinkan atau lampiran); role `vision` untuk turn bergambar (`provider_router.py`). | Test routing role |
| 15.2-c | `web_extract`: HTML (`trafilatura`) dan PDF (`pypdf`) → teks; tolak IP privat (cek setelah resolusi DNS dan setelah redirect); batas §3.4; hasil ditandai `untrusted.py`. | Test SSRF (127.0.0.1, 10.x, 169.254.x, redirect ke privat) |
| 15.2-d | Lampiran audio/video diterima (`upload-limits.ts`), ditranskripsi/dianalisis lewat Gemini. | Live: transkrip berkas uji |
| 15.2-e | Tool `text_to_speech` (pakai ulang `generate_speech`) → berkas audio + pemutar di chat. | Live: audio terputar |
| 15.2-f | `generate_image` mendukung edit (gambar masukan + instruksi). | Live: gambar hasil edit |

#### 15.3 Konteks dan biaya (`fase-15-3-konteks-biaya`) — butuh Anthropic/OpenRouter dan kunci kedua
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.3-a | Prefiks prompt stabil: tanggal/jam dipindah ke akhir (`prompt_builder.py`). Test: prefiks identik antar-turn. | Test lulus |
| 15.3-b | Anthropic `cache_control`; Gemini implicit caching (explicit hanya bila implicit tidak cukup); telemetri cache hit di tabel pemakaian. | Live: turn ke-2 menunjukkan cache hit |
| 15.3-c | Kompaksi: flush fakta penting ke memori sebelum ringkas; pangkas output tool lama; `/compact <fokus>`. | Test flush terjadi sebelum ringkas |
| 15.3-d | `/model` per percakapan (kolom override, migrasi) + peringatan cache direset. | Test override hanya untuk percakapan itu |
| 15.3-e | Pool kunci: beberapa `secret:` per provider, rotasi, cooldown §3.4. | Test 429 → kunci berikut; 401 → nonaktif |
| 15.3-f | Pane **Usage**: token, biaya, cache per hari/model, kuota pembelajaran. | Angka cocok dengan tabel pemakaian di test |
**Rilis 1.3.0** (§7.2).

### Kelompok B → rilis 1.4.0

#### 15.4 Belajar sendiri (`fase-15-4-belajar`)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.4-a | Tool `session_search` (FTS pesan + ringkasan). | Test pencarian lintas percakapan |
| 15.4-b | Review latar setelah tugas multi-langkah / koreksi / buntu-lalu-berhasil; role `light`; kuota §3.4; hasil → antrean supervisor + persetujuan. | Test kuota habis → berhenti |
| 15.4-c | Curator mingguan (§3.4) dengan snapshot + persetujuan untuk merge duplikat. | Test penandaan basi/arsip |
| 15.4-d | `/learn <folder|URL>` → usul skill lewat antrean. | Test usul masuk antrean, belum aktif |
| 15.4-e | Pane Personal: About me (USER.md, diff tiap perubahan agent) dan Persona (SOUL). | Kasus katalog lulus |
| 15.4-f | `AGENTS.md`/`CLAUDE.md` dari folder diizinkan, dipindai `gates.gate_injection` sebelum masuk prompt. | Test injeksi → ditolak |
| 15.4-g | Konsolidasi memori: promosi memori sering dipanggil, gabung duplikat (lewat persetujuan). | Test |

#### 15.13 Fondasi keamanan dan alat (`fase-15-13-fondasi`) — dikerjakan PERTAMA, sebelum 15.9; audit + `securitymaxxing:diff`
*(baru, hasil audit ulang rencana 2026-10-25; rencana lengkap & alasan: lihat bagian Keputusan di bawah)* Menutup celah yang akan menghalangi 15.9–15.12. Tanpa migrasi. **Aturan batas impor** (`test_supervisor_registry.py`): modul di luar `supervisor/` tidak boleh mengimpor `supervisor.*`, jadi pola rahasia dipindah ke modul netral `secret_patterns.py`.
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.13-a | `test_tool_inventory.py`: semua nama tool yang dideklarasikan harus ada di `supervisor/pipeline.BUILTIN_TOOL_NAMES` dan di `subagents.STATIC_TOOLS` ∪ `NOT_SELECTABLE`; hapus nama palsu (`mcp`, `personal_reminders`), tambah yang hilang. | Tes gagal dulu lalu hijau; `gate_name("todo", …)` ditolak |
| 15.13-b | `secret_patterns.py` (pola rahasia + `works_secret_names()`); `store/mcp.py`, `plugin_store.py`, `mcp_manager` menolak `env:`/`secret:` yang menunjuk rahasia Works (juga saat connect); ref hilang = peringatan; keluaran tool MCP diredaksi. | `env:GEMINI_API_KEY` ditolak, `env:GITHUB_TOKEN` boleh; nilai kunci tak muncul di hasil |
| 15.13-c | `skill_format` memakai pola berbentuk pasti (placeholder dilewati), tidak bergantung `AI_SECRET_REDACTION_ENABLED`; `gates.gate_secrets` tetap ketat. | `token = os.environ.get()` lolos; kunci sungguhan ditolak |
| 15.13-d | `process_manager`: mode argv tanpa PowerShell, stdin dari teks, `CREATE_NO_WINDOW`, batas per jenis (`shell` 4, `agent` 1), notifikasi tanpa teks perintah, PID tercatat untuk membunuh proses yatim. | Argv berbahaya tak sampai shell; notifikasi tak memuat perintah |

#### 15.9 Katalog skill dan tools eksternal (`fase-15-9-katalog`) — setelah 15.13; audit + `securitymaxxing:diff`
*(keputusan pemilik: disetujui; laporan audit: https://claude.ai/artifact/TeJXj7eLcYj7enFxb9bZS5)* Item berisiko (eksekusi/kredensial) **boleh** masuk katalog dengan tanda bahaya yang jelas; tidak disembunyikan dan tidak pernah aktif otomatis. Urutan irisan: **a → d-MCP → b → c → d-Docker → e**. Migrasi 0038 (kolom MCP, tabel sidecar `catalog_items`, kolom `agent_skills.disable_model_invocation`). Antrean impor memakai status di `catalog_items`, bukan `skill_requests` (CHECK `kind` tak bisa diubah tanpa membangun ulang tabel). Tumpang tindih dengan 15.8-d dan 15.8-g diselesaikan di 15.9-e (satu layar Katalog).
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.9-a | Perbaikan importer: ratakan metadata bersarang; potong deskripsi > 1024 dengan peringatan; `disable-model-invocation` → kolom + filter `prompt_block`; `name`/`description` opsional (diturunkan); cadangan parser YAML longgar; semua pesan importer kode+teks Inggris; fixture skill nyata di `services/agent/fixtures/skills/`. | Fixture skill nyata yang tadinya salah tolak kini masuk; rahasia sungguhan tetap ditolak; UI tanpa string Indonesia |
| 15.9-b | Tabel sidecar `catalog_items` per item: sumber + SHA + lisensi + hash, jenis, risiko, runtime/env/API key, host data, skrip, catatan, status tinjauan. Risiko diturunkan dari analisis statis (`.sh/.ps1/.js` + Python), bukan klaim README. | README yang mengklaim aman tetapi berskrip eksekusi tetap berisiko tinggi |
| 15.9-c | Kartu persetujuan menampilkan manifes; rahasia per server MCP lewat `PUT/DELETE /api/mcp/servers/{id}/env/{var}` (brankas, tidak lewat chat, diikat ke satu server, dicabut kapan saja, disuntik saat spawn). | Nilai kunci tidak pernah ada di chat/log/model |
| 15.9-d | MCP: pin perintah + versi (`npx` wajib versi terkunci), hash SHA-256 daftar tool, `reapproval` bila berubah (belum ada di kode, dibangun di sini); skill ber-scripts berjalan di `DockerExecutor` dengan citra daftar putih. | Perubahan daftar tool → persetujuan ulang |
| 15.9-e | Layar Katalog (bersatu dengan 15.8-g) + tool `find_skill` (prompt dibatasi 40 skill) + impor massal repo (maks 50 skill) lewat `catalog_items`; prasyarat Node/uv didokumentasikan. | Impor massal lewat antrean; UI tanpa string Indonesia |

#### 15.10 Efisiensi dan routing provider (`fase-15-10-provider`) — setelah 15.9; audit + `securitymaxxing:diff`
*(hasil perbandingan dengan 9router, https://github.com/decolua/9router. **Keputusan pemilik 2026-10-25: d, c, a+b disetujui; e DIBATALKAN. a+b hanya mode bayangan**: hitung token yang akan dihemat tanpa mengubah apa pun yang dilihat model, tinjau angka dari pemakaian nyata; bila hemat kecil (usul: < 10% token hasil tool atau < 3% total input) a+b tidak dipakai. Urutan irisan: d → c → a → b. Migrasi 0042 (`providers.key_strategy`, 15.10-d) dan 0043 (`model_usage.saved_tokens`, 15.10-b).)* **Baca:** `services/agent/docs/providers.md`, `services/agent/key_pool.py`, `services/agent/provider_router.py`, `services/agent/shell_output.py`, `docs/design/apple-design.md` (UI). Semua perubahan **aditif**: tanpa sakelar/pilihan baru perilaku lama tidak berubah, dan setiap kegagalan jatuh ke perilaku lama (fail-open).
**Titik pasang (hasil audit kode):** satu helper `_shadow_measure` dipanggil di DUA titik `gemini_client` tempat hasil sukses dibungkus `tool_result_part` (jalur normal dan lanjutan setelah persetujuan). Hasil yang sama juga di-yield ke UI dan dipakai `finalize`/`quality_gate`, jadi kompresi selalu pada **salinan**, tidak pernah pada dict asli. Strategi kunci hanya mengubah `key_pool.candidates`. Label biaya diturunkan dari `provider_models.*_usd_per_mtok` yang sudah ada (tanpa kolom baru) dan dipakai UI; urutan rute tetap diubah lewat `PUT /api/roles/{role}` yang sudah ada (tanpa rute baru).
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.10-a | Modul murni `tool_compress.py`: deteksi jenis dari 1 KB pertama hasil tool (diff, grep/pencarian, listing, log berulang, ANSI/progress) dan filter yang tidak membuang informasi (dedup baris berulang dengan hitungan, buang ANSI/progress, rapatkan baris kosong, daftar panjang diringkas dengan penanda jumlah). Hanya nilai string besar (> ambang §3.4) dalam hasil tool; `error`, kutipan/sumber web (`quality_gate`), dan penanda `untrusted` tidak disentuh. Hasil lebih besar atau filter melempar = teks asli. | Test per filter + test properti: keluaran tidak pernah lebih panjang dari masukan, galat tidak merusak hasil, penanda `untrusted` dan field `error` utuh |
| 15.10-b | **Mode bayangan**: sakelar `off\|shadow\|on` (bawaan `off`; PUT `on` ditolak 400 sampai pemilik memutuskan); di mode `shadow` kompresi dijalankan pada salinan hanya untuk menghitung, dicatat ke `model_usage.saved_tokens`, tampil di Usage sebagai "would save"; model tetap menerima teks asli. Benchmark offline `scripts/manual/compress_benchmark.py` + data bayangan ≥ 7 hari → keputusan pemilik. `run_shell` tetap lewat `shell_output`. | Test: `shadow` menghasilkan masukan model byte-identik dengan `off`; hitungan hemat tercatat |
| 15.10-c | Label biaya per model (`free` bila kedua harga 0, `cheap`/`paid` menurut ambang §3.4, `unpriced` bila harga kosong; model tanpa harga **tidak** dianggap gratis) tampil di Models & keys; tombol "Order by cost" di editor rute hanya mengusulkan urutan lalu disimpan lewat `PUT /api/roles/{role}`; tidak ada urutan ulang otomatis. | Test label untuk 4 kasus harga; tombol tidak mengubah apa pun sebelum disimpan; UI tanpa string Indonesia |
| 15.10-d | Strategi kunci per provider: `round_robin` (bawaan, perilaku sekarang) atau `priority` (kunci utama dulu, yang lain hanya bila utama cooldown/nonaktif). Kolom baru `providers.key_strategy` (migrasi berikutnya yang kosong), field di `PUT /api/providers/{id}`, pilihan di UI kunci; kunci nonaktif/cooldown tetap dilewati. | Test: bawaan identik dengan sekarang; `priority` kembali ke utama setelah cooldown berakhir; kontrak/route inventory ikut diperbarui |
| ~~15.10-e~~ | *Dibatalkan oleh pemilik (2026-10-25): sisa kuota dari header respons.* | — |
**Tidak termasuk (keputusan pemilik):** login OAuth langganan, endpoint `/v1` untuk klien luar, mode keluaran singkat (Caveman/Ponytail), dan memakai 9router sebagai provider (risiko ketentuan provider; cukup didaftarkan manual sebagai provider `openai_compat` bila pemilik mau). Kasus katalog yang ditambahkan: C13-09 (a-b), C13-10 (c), C13-11 (d). Gerbang keputusan a+b tidak menghalangi 15.11/15.12/rilis (mode tetap `off`/`shadow`).

#### 15.5 Otomasi, tujuan, hooks (`fase-15-5-otomasi`) — audit + `securitymaxxing:diff`
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.5-a | Tool `todo` + kartu progres (tidak untuk subagent). | Test subagent tidak melihat tool |
| 15.5-b | `/goal`: kerja lintas turn sampai judge `light` menyatakan selesai; batas §3.4. | Test batas langkah menghentikan |
| 15.5-c | Tool `schedule_manage` (list/pause/resume/run-now/delete; tulis lewat kartu). | Test |
| 15.5-d | Proactive check (mati bawaan; jam aktif; hanya idle). | Test di luar jam aktif tidak jalan |
| 15.5-e | Webhook masuk `/api/hooks/{id}`: token per hook, rate limit §3.4, akses localhost/Tailscale lewat allowlist remote. | Test token salah 401, limit 429 |
| 15.5-f | `/bg` sesi latar; `delegate async` → hasil ke inbox/percakapan. | Test |
| 15.5-g | Workflow JSON yang bisa dilanjutkan (langkah + titik persetujuan), aman saat restart. | Test restart di tengah workflow |
| 15.5-h | Hooks pre/post tool (skrip lokal disetujui pemilik, mati bawaan): blokir / minta persetujuan / catat; tidak bisa melonggarkan izin. | Test hook mencoba mengizinkan → diabaikan |

#### 15.6 Telegram multimodal (`fase-15-6-telegram`) — butuh bot (§3.2)
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.6-a | Voice note → transkrip; foto/dokumen → lampiran. | Live `live_telegram.py` diperluas |
| 15.6-b | Balasan suara opsional. | Live |
| 15.6-c | Tool `send_message` (teks/berkas/audio) hanya ke rute percakapan yang sedang berjalan. | Test rute lain → ditolak |
**Rilis 1.4.0** (§7.2).

#### 15.11 Status run dan feed aktivitas (`fase-15-11-status`) — setelah 15.10, sebelum rilis 1.4.0; audit + `securitymaxxing:diff`

**Tujuan.** Setiap pekerjaan agent (chat, jadwal, subagent, proses latar, `/bg`, workflow, tujuan, kelak agent eksternal) punya satu status yang sama, terlihat di satu layar (**isi tab Activity di Tasks diganti**; tanpa entri sidebar dan tanpa `Ctrl+5`), dan sampai ke kanal yang dipakai pengguna. Migrasi 0044 (`seen_at` pada tabel run + `notifications.dedupe_key`). **Koreksi dari rencana lama:** `waiting` diturunkan dari `pending_tool_calls` dan status `needs_approval` (bukan frame baru di log Run, karena kartu izin memakai ulang jeda `ask_user_question` yang menutup Run); tidak ada tabel `activity_reads`; ada status `paused`.

**Baca:** `services/agent/docs/` untuk `run_manager`, `notifier`, `inbox`; `apps/ui/src/routes/inbox.tsx`; `apps/desktop/src/notifications.mjs`; audit-orca-lanjutan §2-3 (A2).

**Skema status (satu kamus, di `run_status.py`)**
| Status | Arti | Sumber |
|---|---|---|
| `running` | sedang bekerja | `Run.status` |
| `waiting` | berhenti menunggu pengguna; `reason`: `approval` (kartu izin), `question` (`ask_user_question`), `auth` (kunci/login), `resume` | `pending_tool_calls`, `needs_approval` |
| `paused` | dijeda (workflow, tujuan) | `workflow_runs`, `conversation_goals` |
| `done` | selesai normal | `completed`, `skipped` |
| `failed` | gagal / `budget_exceeded` / `interrupted` / `stream_error` / `shutdown` | status akhir |
| `cancelled` | dihentikan pengguna | `cancelled`, `stopped` |
Pemetaan lengkap per tabel (`agent_tasks`, `job_runs`, `subagent_runs`, `background_runs`, `workflow_runs`, `conversation_goals`, `pending_tool_calls`, Run di memori, proses) ada di rencana implementasi; `backend_restarted` ada di kolom `error`, bukan status. Plus `summary` (satu baris, disamarkan rahasia, maks 160 karakter) dan `updated_at`. Status lama di `agent_tasks` tidak diubah; kamus ini dipetakan di atasnya sehingga tidak ada migrasi data lama.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.11-a | Modul murni `run_status.py`: kamus di atas, `from_task`, `from_job_run`, `from_subagent_run`, `from_background_run`, `from_workflow_run`, `from_goal`, `from_pending`, `from_process`; urutan tampil (`waiting` > `running` > `paused` > `failed` > `done`). Tanpa I/O. | Test pemetaan semua status lama; status tak dikenal jatuh ke `failed`, bukan galat |
| 15.11-b | `waiting` diturunkan dari `pending_tool_calls` + `needs_approval` (tanpa frame baru di log Run). Belum dibaca memakai kolom `seen_at` (sudah ada di `background_runs`; migrasi 0044 menambah ke tabel run lain). | Test: kartu izin memunculkan `waiting/approval`, jawaban menghilangkannya; tahan restart |
| 15.11-c | `GET /api/activity` (`?status=`, `?limit=`; jendela 7 hari = retensi terpendek) dan `POST /api/activity/read`; retensi `background_runs`/`workflow_runs` mengikuti `log_days`. Route inventory + `api-endpoints.md`. | Test gabungan sumber; paginasi; `read` menurunkan hitungan belum dibaca |
| 15.11-d | UI: isi tab **Activity** di Tasks diganti feed terpadu dikelompokkan menurut status dengan baris `summary`; Stop dipertahankan untuk `running`; Inbox dan tab Workflows tetap. Pakai `Card`, `Badge`, `EmptyState`, token; satu tombol primary paling banyak. | Test UI; pemindai string Indonesia dan token hijau; tampilan 720/1280/1920 |
| 15.11-e | Notifikasi: selesai/gagal tugas **latar** (background, workflow, agent coding) → notifikasi desktop (sakelar per event yang sudah ada) dan Telegram bila diaktifkan; chat aktif tidak. Kunci idempotensi `notifications.dedupe_key` agar restart tidak menggandakan. Notifikasi tidak berisi isi tool, hanya `summary`. | Test: waiting latar -> satu notifikasi, tanpa duplikat saat restart; teks disanitasi (`notificationText`) |
| 15.11-f | Tray: `main.mjs` mengambil jumlah `waiting` dari `/api/activity` berkala; menu "Waiting for you (N)" membuka Activity. Kasus katalog live. | Test menu tray; kasus katalog C-baru |

**Keputusan pemilik (2026-10-25):** `done` pekerjaan latar membunyikan notifikasi desktop, chat aktif tidak. Titik BERHENTI 15.11-e dihapus.

**Risiko:** pemetaan status dari kode lama bisa salah pada kasus tepi (resume, budget). Mitigasi: 15.11-a murni dan diuji lebar; jangan mengubah `Run.status`.

*Sumber: [docs/design/rencana-status-dan-delegasi.md](design/rencana-status-dan-delegasi.md) (rencana lengkap), [audit-orca.md](design/audit-orca.md), [audit-orca-lanjutan.md](design/audit-orca-lanjutan.md).*

#### 15.12 Delegasi ke agent coding eksternal (`fase-15-12-delegasi`) — setelah 15.11 (15.13 dan 15.9 sudah lebih dulu); **BERHENTI: tinjauan keamanan pemilik sebelum merge**
*Catatan implementasi (audit ulang 2026-10-25): token Claude Code **satu token bersama** dengan penilai (`claude_code_oauth_token`); kebocoran di host membuka token penilai, risikonya tertulis di kartu dan dokumen. Git via `subprocess` argv langsung (bukan `executor`), `core.hooksPath` kosong. Proses lewat `process_manager` mode argv `kind="agent"` (15.13-d). `coding_agent` masuk pengecualian izin sesi `tools_local.py` dan tidak boleh masuk `RULE_TOOLS`/`SMART_TOOLS`. Registri bertahap `tool_registry.py` tidak boleh mengimpor `tools_*`/`chat_pipeline` (aturan batas supervisor). Retensi `agent_runs` = `log_days`. Migrasi 0045.*
**Keputusan pemilik 15.12 (2026-10-25):**
1. Fitur delegasi agent coding eksternal **diinginkan**.
2. Agent pertama **Claude Code**, diautentikasi **lewat token langganan, bukan API key** (lihat prinsip keamanan 3).
3. Agent eksternal **tidak pernah** jalan tanpa kartu persetujuan, untuk repo mana pun.

**Hal yang harus dicek sebelum 15.12-b (BERHENTI jika gagal):** (a) ketentuan layanan Anthropic untuk memakai token langganan dari program pihak ketiga; saya tidak memverifikasinya dan kebijakan ini bisa berubah. Pakai hanya bila ketentuan terbaru mengizinkan, atau jika Claude Code dijalankan sebagai CLI resmi yang dikendalikan pemilik (bukan Works menyalin token ke klien lain). (b) `claude setup-token` dan variabel `CLAUDE_CODE_OAUTH_TOKEN` ada pada versi terpasang dan berfungsi dengan `claude -p`; ini pengetahuan umum saya, bukan hasil uji. (c) Masa berlaku token dan perilaku bila kedaluwarsa (kartu harus berkata "token perlu dibuat ulang", bukan gagal diam-diam).
**Tujuan.** Works bisa menitipkan tugas koding kepada CLI agent milik pemilik (Claude Code, Codex, OpenCode) yang bekerja di **git worktree terpisah**, lalu menerima ringkasan dan diff untuk ditinjau. Works tidak menjalankan banyak agent sebagai produk; ini satu tool dengan kartu persetujuan. Dikerjakan **setelah 15.11 dan 15.9**, (agent eksternal punya izin sendiri).

**Prasyarat:** 15.11 (status), registri tool tunggal (audit-orca-lanjutan B5; lakukan sebagai irisan 15.12-0 bila belum ada), perbaikan junction `search_files` (T1) sudah di `main`, Git terpasang, CLI agent terpasang dan login oleh pemilik (Works tidak menyimpan kredensial CLI).

**Prinsip keamanan (tidak boleh ditawar)**
1. Hanya di folder `readwrite` yang diizinkan; selalu di **worktree baru** di bawah folder itu (`.works-worktrees/<id>`), tidak pernah di checkout utama.
2. Selalu kartu persetujuan sebelum jalan: menampilkan agent, perintah persis, folder, prompt (disamarkan), batas waktu. Tidak ada "izinkan selalu" untuk eksekusi.
3. Autentikasi **Claude Code lewat token langganan, bukan API key** (keputusan pemilik): token dibuat pemilik dengan `claude setup-token`, disimpan di `secret_store` (Fernet), disuntik hanya sebagai `CLAUDE_CODE_OAUTH_TOKEN` pada proses anak saat spawn, tidak pernah ke model, log, audit, atau UI (hanya status "terpasang"). `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` dan semua kunci provider Works **dibuang** dari environment anak, sehingga tidak mungkin tertagih lewat API. Lainnya: environment minimal. Kartu menyatakan bahwa pemakaian dihitung ke langganan pemilik.
4. Keluaran agent adalah **data tidak tepercaya** bagi model utama (ditandai `untrusted`); ringkasan dan diff dikembalikan, bukan perintah.
5. Hasil tidak otomatis masuk checkout utama: merge hanya lewat kartu terpisah (diff ditampilkan), dan perubahan terproteksi (`permissions.is_protected`) tidak pernah dimerge oleh agent.
6. Batas: 1 agent eksternal bersamaan (bawaan), maks 30 menit, keluaran 1 MB, timeout membunuh pohon proses; jaringan keluar tidak dibatasi oleh Works (dinyatakan di kartu; pembatasan butuh Docker dan tidak dijanjikan).
7. Semua tercatat di `audit_log` (siapa, agent, folder, hasil, tanpa isi prompt penuh).

| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.12-0 | **Registri tool tunggal** `tool_registry.py` (nama, tingkat izin, boleh-subagent, boleh-skill); `tools_memory`, `subagents`, `skill_format`, `supervisor/pipeline` membaca dari sana. Refactor mekanis tanpa perilaku baru. | Semua test lama hijau; menambah satu tool cukup di satu tempat (test buktikan) |
| 15.12-a | `worktrees.py`: `create(folder, base_ref)`, `list`, `remove`, `diff(worktree)`; hanya di folder `readwrite`, jalur dicek `_stays_inside`/`resolve_path`, nama dari id acak, tolak repo tanpa commit, tolak bila ada perubahan belum tersimpan di repo yang dipakai sebagai basis. Memakai `git` via `executor` host. | Test di repo sementara: buat/hapus, folder di luar izin ditolak, junction ditolak, nama berbahaya ditolak |
| 15.12-b | `external_agents.py`: hanya **Claude Code** (`claude -p`; Codex tidak direncanakan kecuali diminta), deteksi biner dan versi, token langganan dari `secret_store` disuntik sebagai `CLAUDE_CODE_OAUTH_TOKEN` dan semua kunci API dibuang dari environment anak, susunan argumen aman (tanpa shell, prompt via stdin/berkas sementara). Pengecekan ketentuan layanan token (bagian Keputusan) dilakukan SEBELUM irisan ini. Tidak ada parsing keluaran proprietari selain kode keluar dan teks akhir. | Test dengan agent palsu (skrip): environment anak tidak memuat `ANTHROPIC_API_KEY`/kunci provider dan memuat token hanya bila terpasang; token tidak muncul di log/audit/hasil tool; biner tak ada -> pesan jelas; argumen berbahaya tidak sampai ke shell |
| 15.12-c | Tabel `agent_runs` (migrasi baru: id, agent, worktree, prompt_hash, status memakai kamus 15.11, mulai/selesai, ringkasan, exit_code) + pemetaan `run_status.from_agent_run`. Pemulihan saat restart: run `running` jadi `interrupted`, proses yatim dibunuh. | Test restart; retensi mengikuti `task_retention_days` |
| 15.12-d | Tool `coding_agent` (`start`, `status`, `diff`, `stop`) lewat registri: `start` memicu kartu persetujuan (§ keamanan 2); berjalan di latar lewat `process_manager` (batas 4 tetap, 1 untuk agent eksternal); status mengalir ke Activity; selesai -> inbox + notifikasi. Hasil dibungkus `untrusted.mark`. Bukan untuk subagent dan bukan di incognito. | Test: tanpa persetujuan tidak jalan; subagent tidak melihat tool; keluaran ditandai tidak tepercaya; `stop` membunuh pohon proses |
| 15.12-e | Tinjauan hasil: `GET /api/agent-runs/{id}/diff`, kartu di chat dengan diff (komponen diff yang ada); anotasi baris dikirim sebagai pesan tindak lanjut ke agent yang sama (`--resume` bila CLI mendukung, jika tidak run baru dengan konteks). Merge ke cabang kerja lewat kartu terpisah (`git merge --no-ff` ke cabang yang dipilih pemilik, tidak pernah ke `main` tanpa kartu). | Test: merge menolak berkas terproteksi; konflik dilaporkan, bukan dipaksa; diff besar dipotong |
| 15.12-f | Pane **Developer > External agents** (atau Access): daftar agent terdeteksi, status login (hanya "terdeteksi/tidak"), batas, sakelar utama **mati bawaan**; teks kartu dan UI Inggris; satu tombol primary. | Test UI; pemindai hijau |
| 15.12-g | Adu hasil (opsional, setelah pemilik memutuskan): satu prompt ke N worktree dengan agent berbeda, tampilan banding, pilih pemenang. Hanya bila 15.12-a..f stabil. | Test banding 2 agent palsu; yang kalah dihapus dengan konfirmasi |
| 15.12-h | Audit sub-fase (`code-review` + `securitymaxxing:diff` + `securitymaxxing:injection` + `llm`), uji live dengan CLI sungguhan (butuh langganan/kunci pemilik), dokumen, katalog. | Kasus katalog live lulus oleh pemilik |

**Keputusan yang perlu pemilik (BERHENTI sebelum 15.12-b)**
- ~~Apakah fitur ini diinginkan~~: ya. ~~Agent pertama~~: Claude Code via token langganan. ~~Jalan tanpa kartu~~: tidak.
- Tersisa: hasil pengecekan ketentuan layanan token langganan (lihat di atas).

**Di luar cakupan:** ACP penuh dan dialek per agent (Orca butuh ±30 modul untuk itu), terminal interaktif tertanam, SSH/WSL/VM, banyak agent paralel sebagai tampilan utama.

**Risiko utama dan mitigasi**
| Risiko | Mitigasi |
|---|---|
| Agent eksternal memodifikasi berkas di luar worktree | Worktree terpisah, cwd dikunci, diff dibandingkan dengan daftar berkas terproteksi sebelum merge; dinyatakan di kartu bahwa Works tidak mengurung proses (kecuali Docker, tidak dijanjikan) |
| Injeksi prompt lewat repo yang dikerjakan | Keluaran agent `untrusted`; ringkasan dibatasi; merge selalu lewat kartu |
| Biaya tak terduga (langganan/kunci CLI) | Batas waktu dan konkurensi 1; catatan di kartu bahwa biaya ada di akun CLI pemilik |
| Proses yatim setelah crash | `agent_runs` + pembunuhan pohon proses saat start; `stop_all` saat berhenti |
| Perubahan format keluaran CLI | Hanya kode keluar + teks akhir yang dipakai; versi CLI dicatat di run |

### Kelompok C → rilis 1.5.0

#### 15.7 Browser asli dan brankas (`fase-15-7-browser-brankas`) — **BERHENTI: tinjauan keamanan pemilik sebelum merge**
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.7-a | Plugin Playwright menempel lewat CDP ke Edge/Chrome dengan profil Works terpisah; izin per situs; mati bawaan (pane Browser & vault). | Live: buka situs yang diizinkan; situs lain → kartu |
| 15.7-b | Brankas di Windows Credential Manager (`keyring`): agent hanya menyebut nama; Works mengisi kolom; terikat domain; nilai tidak pernah ke model/log/audit. Uji pada halaman login lokal `127.0.0.1`. | Test: nilai tidak ada di prompt, log, audit; domain lain → ditolak |

#### 15.8 Ekosistem (`fase-15-8-ekosistem`) — audit + `securitymaxxing:diff`
| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.8-a | *(baru)* `mcp_serve.py`: Works sebagai server MCP read-only (memori, pencarian, percakapan), token, hanya localhost. | Test tanpa token ditolak |
| 15.8-b | Katalog tool malas (> 40 tool): `tool_search`, `tool_describe`, `dispatch_action`; izin per tool tetap. | Test izin tetap berlaku lewat dispatch |
| 15.8-c | `execute_code` (mati bawaan): Python di Docker memanggil tool Works lewat RPC bertoken; tool berisiko tetap kartu. | Live Docker |
| 15.8-d | Katalog sumber skill (repo git tepercaya), dipindai gerbang sebelum antrean. | Test |
| 15.8-e | `import-agent`: MEMORY/USER/SOUL/skills dari OpenClaw, Hermes, Claude Code lewat antrean. Fixture contoh dibuat dari dokumentasi resmi. | Test fixture |
| 15.8-f | Plugin `commands/` → slash command; plugin `hooks/` → mekanisme 15.5-h; tool `plugins_list`. | Test |
| 15.8-g | *(baru, permintaan pemilik 2026-10-24)* Layar **Tools** di pane Developer: tinjau semua tool (bawaan, MCP, buatan agent) dengan tingkat izin dan status; tambah server MCP; buat tool sendiri dari form (nama, deskripsi, parameter, kode) lewat jalur `create_tool` yang sama (gerbang, uji di kontainer, penilai, kartu persetujuan dengan izin manifest, versi terhash); aktif/nonaktif dan hapus dengan konfirmasi. | Test: tool buatan GUI melewati gerbang yang sama dengan tool buatan agent; UI tanpa string Indonesia |
**Rilis 1.5.0** (§7.2).


## §7. Fase 16 dan 17, gerbang, rilis

### 7.1 Fase 16: Uji kapabilitas (sekali, setelah 1.5.0)
- Sumber: `docs/uji-kapabilitas.md`. Area C1–C12 (Memory, Skills, Scheduled, Reminder, Provider, Peran model, Allowed folder, MCP, Subagent, Plugin, Remote, Tools), C13 lintas fitur, **C14 Tampilan & platform** (tema, menu, shortcut, jendela, a11y).
- Persiapan: §3.1–§3.2 lengkap.
- **[C] dulu sekaligus** pada salinan DB (`works.db` + `-wal`/`-shm`, dihapus setelah selesai); kunci hanya dari env atau `secret_store`.
- **[P] satu area per pesan**, hanya yang butuh UI/perangkat/akun pemilik. Urutan: C14 → C7 → C5 → C6 → C1 → C4 → C3 → C2 → C8 → C10 → C9 → C12 → C11 → C13.
- Hasil di `docs/uji-nyata.md` bagian E (kasus, hasil, temuan T13…, matriks kesetaraan terkonfirmasi). Temuan kecil → cabang `fix-16-…`.
- Rencana kerja, statistik katalog, status prasyarat, dan daftar kebutuhan dari pemilik: [design/rencana-fase-16.md](design/rencana-fase-16.md).
- Sisa kasus setelah Fase 16 ditutup (2026-10-28), urutan dan bagian untuk pemilik: [design/rencana-uji-sisa-fase-16.md](design/rencana-uji-sisa-fase-16.md).

### 7.2 Prosedur rilis (setiap 1.2.0 / 1.3.0 / 1.4.0 / 1.5.0)
1. Cabang `rilis-X-Y-Z`: versi di `apps/desktop/package.json` dan `package-lock.json`, catatan `docs/releases/X.Y.Z.md`. Prasyarat build: `npm run build -w @works/ui` dan `npm run bundle:python -w @works/desktop` (tanpa keduanya paket berisi UI dan Python lama).
2. `npm run dist -w @works/desktop`, `npm run test:packaged -w @works/desktop`, `npm run test:update-feed -w @works/desktop`.
3. `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/` (detail di `docs/updates.md`).
4. **BERHENTI:** pemilik memastikan auto-update dari versi sebelumnya berhasil.
5. PR → CI hijau → merge → tag `vX.Y.Z`.

### 7.3 Fase 17: Item besar
Computer use, wake word + talk mode, workspace/worktree, kanban multi-agent, panel terminal/preview, `set_theme` (memakai `lib/theme.ts` dari 14.1-c). Masing-masing: ADR di `docs/ARCHITECTURE.md` → **BERHENTI** untuk persetujuan → baru sub-fase implementasi.

### 7.4 Fase 18: Mode pengerjaan Manual / Plan / Auto (rilis 1.6.0, dikerjakan nanti)

**Sumber kebenaran perilaku:** [design/mode-pengerjaan.md](design/mode-pengerjaan.md) (disetujui pemilik 2026-10-27). Bila berbeda, dokumen desain menang untuk perilaku, PLAN ini menang untuk urutan dan status.

**Keputusan pemilik:** (1) percakapan baru memakai MODE TERAKHIR yang dipilih; (2) Auto boleh bekerja di luar folder izin tetapi TETAP lewat kartu; (3) tanpa batas aksi otomatis berturut-turut (anggaran langkah/token dan Stop tetap berlaku); (4) Plan juga untuk jadwal.

**Pra-syarat:** Fase 16b merged (akses luar folder, `move_files`, `grant_once`/`grant_session`) dan Fase 16 selesai (agar regresi Manual diukur terhadap perilaku yang sudah terbukti). Cabang `fase-18-N-slug`, satu sub-fase satu PR, CI hijau lalu merge (izin tetap D2).

**Aturan yang tidak berubah di semua mode (diuji sebagai regresi):** blocklist keras, aturan tolak pengguna, jalur terlarang dan terlindungi (16b), `secrets` selalu kartu, `send_message`/`vault_fill`/`coding_agent`/`schedule_manage` tulis/pembuatan skill dan tool tetap kartu atau antrean, MCP berefek samping tidak pernah otomatis, subagen tidak pernah lebih longgar dari induk, Auto di kanal jauh hanya di Telegram: hanya lewat `/mode auto` dengan konfirmasi tombol, tidak pernah diwarisi percakapan baru, dan tidak pernah di web-remote atau webhook (keputusan pemilik 2026-10-29, sub-fase 18.9).

| Sub | Isi | Berkas utama | Uji penyelesaian |
|---|---|---|---|
| 18.1 | **Fondasi mode.** Migrasi `conversations.work_mode` (`manual|plan|auto`, bawaan `manual`) dan `app_settings.last_work_mode`; `run_context.work_mode` terbaca di dispatcher; `GET/PUT /api/conversations/{id}/mode` dan `GET/PUT /api/work-mode/settings`; audit tiap perubahan; percakapan baru mewarisi mode terakhir (Auto tidak diwarisi di Telegram/remote dan incognito: jatuh ke Manual). Inventaris rute, digest kontrak, dokumen API. | `store/migrations/00xx_work_mode.sql`, `run_context.py`, `routers/work_mode.py`, `store/app_settings.py`, `conversations.py` | Tes migrasi dan API; mode terakhir diwarisi; Auto tidak diwarisi di kanal jauh; tes inventaris |
| 18.2 | **Mode Plan (penegakan).** Langkah mode di `approval_policy.evaluate` (setelah `restrictions`): di Plan semua tool bertier write/exec/network → `Verdict("block", "plan_mode")`; `capabilities.gather` tidak menawarkan tool tulis/eksekusi dan menambah instruksi sistem pendek; `_execute_approved` memeriksa mode lagi (kartu lama tidak jalan setelah pindah ke Plan); subagen di Plan hanya tool baca; akses luar folder: baca lewat kartu, tulis diblokir. | `approval_policy.py`, `tools_local.py`, `capabilities.py`, `subagents.py`, `prompt_builder.py` | Tes: tool tulis tidak ditawarkan dan panggilan paksa `plan_mode_blocked`; baca tetap jalan; kartu lama ditolak setelah ganti mode |
| 18.3 | **Kartu Rencana.** Tool `propose_plan` (hanya di Plan, tier baca): tujuan, langkah bernomor, jalur/perintah yang disentuh, risiko dan cara membatalkan; disimpan sebagai pesan dan dapat direvisi. Pilihan kartu: Setujui dan jalankan (Manual), Setujui dan jalankan (Auto), Revisi (tetap di Plan dengan catatan), Batal. Menyetujui mengganti mode percakapan lalu agent mengeksekusi rencana; tool di luar daftar langkah memunculkan kartu bertanya. Daftar `APPROVAL_TOOLS` dan `resume_guard` diperbarui. | `tools_plan.py`, `tools_local.py`, `resume_guard.py`, `chat_pipeline/*` | Tes: rencana → setujui → mode berganti dan eksekusi mengikuti rencana; Revisi kembali ke Plan; tool di luar rencana bertanya |
| 18.4 | **Mode Auto (penegakan).** `evaluate` mengembalikan `allow` (`source: mode_auto`) hanya bila: tool keluarga berkas/shell, jalur di folder izin `readwrite`, lolos blocklist dan aturan tolak, penilai risiko (peran `light`, memperluas `smart_approval`) menyatakan `low`, checkpoint berhasil dibuat, dan shell tidak memakai jaringan keluar (`curl`, `Invoke-WebRequest`, `git push`, instal paket). Selain itu kartu. Galat/ketiadaan penilai = kartu. Akses luar folder dan izin sesi tetap kartu (keputusan 2). Baris ringkas "dijalankan otomatis" di chat dan audit `mode_auto`. Peringatan sekali saat Auto pertama dinyalakan. | `approval_policy.py`, `smart_approval.py`, `tools_local.py`, `chat_pipeline/*` | Tes: `echo hi` otomatis; `rm -rf build`, jalur luar folder, `secrets`, MCP tulis, jaringan, galat penilai tetap kartu; 200 aksi berurutan tetap tunduk aturan yang sama |
| 18.5b | **Jadwal dengan izin di depan (amplop izin)** (permintaan pemilik 2026-10-27; rincian [design/mode-pengerjaan.md](design/mode-pengerjaan.md) §9). Job bisa `write_file`, `edit`, `move_files`, `run_shell` TANPA kartu di tengah proses; persetujuan SEKALI di depan lewat UI Tasks > Scheduled atas amplop {folder baca, folder tulis, tool, pola perintah shell, batas aksi}. Di luar amplop = `needs_approval` + notifikasi; ubah instruksi/amplop = setujui ulang; checkpoint wajib; tidak ada "seluruh drive" dan tidak ada shell bebas; hanya dibuat dari UI (bukan agent/webhook/Telegram). Kolom `jobs.envelope`, `envelope_hash`, `approved_at`; langkah amplop di `approval_policy.evaluate` setelah `restrictions()`; blocklist, jalur terlarang, `secrets`, aturan tolak tetap menang. | `schedule.py`, `scheduler.py`, `routers/schedule.py`, `approval_policy.py`, `run_context.py`, `store/jobs.py`, migrasi, `components/tasks/jobs-tab.tsx` | Tes C16-01..C16-08 (sortir Downloads tanpa kartu; di luar amplop berhenti; tolakan keras menang; ubah = cabut persetujuan; batas aksi dan rollback) |
| 18.5 | **Mode per jadwal dan webhook.** Kolom `mode` pada job (`manual` bawaan, `plan`, `auto`): Plan = job hanya membaca/meneliti lalu menyimpan rencananya di riwayat run dan mengirim notifikasi (tidak ada efek samping sebelum pemilik menyetujui dan menjalankan); Auto pada job hanya lewat persetujuan pemilik saat membuat/mengubah job dan tidak berlaku untuk job bersumber webhook luar; `needs_approval` seperti sekarang untuk Manual. | `schedule.py`, `scheduler.py`, `routers/schedule.py`, `store/jobs.py`, migrasi | Tes: job Plan tanpa efek samping dan menyimpan rencana; Auto job butuh persetujuan; webhook tidak bisa Auto |
| 18.6 | **UI.** Pemilih mode di composer (ikon + label, juga `/plan`, `/auto`, `/manual`), lencana mode selalu terlihat di header percakapan, kartu Rencana (daftar langkah, tombol keputusan), peringatan Auto, baris "dijalankan otomatis", setelan di Settings > Approvals & safety, pemilih mode di formulir job. Teks UI Inggris, mengikuti [design/works-design.md](design/works-design.md). Telegram: perintah `/mode` mengganti ke Plan/Manual; `/mode auto` meminta konfirmasi tombol dulu (18.9). | `apps/ui/src/components/*`, `routes/chat.tsx`, `lib/api.ts`, `telegram_gateway.py` | Tes komponen; lint, typecheck, vitest; layar 375 px dan 578 px |
| 18.7 | **Uji, dokumen, rilis.** Katalog C15 di `docs/uji-kapabilitas.md` (kasus di bawah), `docs/tools-and-permissions.md`, `docs/api-endpoints.md`, `docs/code-map.md`; skrip live `scripts/manual/live_work_modes.py`; rilis 1.6.0 (prosedur §7.2, BERHENTI untuk konfirmasi auto-update oleh pemilik). | dokumen, `scripts/manual/` | Semua kasus C15 lulus atau tercatat; suite offline dan CI hijau |
| 18.9 | **Auto di Telegram** (permintaan pemilik 2026-10-29; membalik aturan awal "Auto tidak pernah di kanal jauh" khusus Telegram). `telegram` masuk `AUTO_CHANNELS`; `/mode auto` hanya menampilkan peringatan dengan tombol Turn on Auto / Cancel dan baru berlaku setelah tombol ditekan (basi, pengirim asing, atau tugas berjalan = tidak berubah); tidak diwarisi percakapan Telegram baru, tidak menjadi mode terakhir desktop; kartu Rencana "Run in Auto" dari Telegram berlaku; balasan memuat "Ran automatically (Auto mode)."; web-remote dan webhook tetap tanpa Auto; batas keras Auto tidak berubah. | `work_mode.py`, `telegram_gateway.py`, `tools_plan.py` | Tes gateway, work_mode, auto_mode, job_mode, tools_plan; suite offline hijau |

**Kasus uji C15 (ditambahkan ke katalog saat 18.1 dimulai, dijalankan di 18.7):**
* C15-01 Plan: tool tulis tidak ditawarkan; panggilan paksa ditolak (`plan_mode_blocked`); baca tetap jalan. [C]
* C15-02 Plan: kartu Rencana → Setujui dan jalankan (Manual) → mode berganti, eksekusi mengikuti langkah. [C] (live)
* C15-03 Plan: Revisi kembali ke Plan dengan catatan; Batal tidak mengubah apa pun. [C]
* C15-04 Plan: kartu tulis yang dibuat di Manual tidak berjalan setelah mode diganti ke Plan. [C]
* C15-05 Auto: `echo hi` jalan tanpa kartu, audit `mode_auto`; `rm -rf build` kartu; blocklist keras tetap menolak. [C] (live)
* C15-06 Auto: jalur luar folder izin (termasuk folder dari "Setujui sesi ini") tetap kartu; `secrets`, MCP tulis, `send_message`, jaringan keluar, galat penilai, tanpa peran `light` tetap kartu. [C] (live)
* C15-07 Auto: 50 aksi aman berturut-turut tetap jalan dan aksi ke-51 yang tidak aman tetap bertanya; Stop menghentikan; checkpoint gagal = kartu. [C]
* C15-08 Mode terakhir diwarisi percakapan baru; Auto tidak diwarisi di Telegram/remote dan incognito. [C] + [P]
* C15-09 Subagen mewarisi mode dan tidak lebih longgar; di Plan hanya tool baca. [C]
* C15-10 Jadwal mode Plan: run menyimpan rencana tanpa efek samping dan mengirim notifikasi; Auto job butuh persetujuan; job webhook tidak bisa Auto. [C] + [P] (notifikasi)
* C15-11 Telegram `/mode`: Plan/Manual langsung berlaku; `/mode auto` menampilkan peringatan dan baru berlaku setelah tombol "Turn on Auto" ditekan (Cancel atau tombol basi tidak mengubah apa pun); balasan memuat "Ran automatically (Auto mode)." bila ada aksi yang jalan tanpa kartu. [P] (diubah 18.9)
* C15-12 UI: pemilih mode, lencana, kartu Rencana, peringatan Auto, baris "dijalankan otomatis". [P]
* C15-13 Regresi Manual: seluruh perilaku persetujuan lama utuh (aturan regex, izin sesi, smart approval, jadwal `needs_approval`). [C]

**Risiko dan penangkal:** Auto warisan + tanpa batas berturut-turut → lencana mode selalu terlihat, peringatan saat diwarisi, penilai gagal = kartu, regresi C15-06/07 wajib hijau sebelum merge 18.4. Mode hanya kebijakan di kode (bukan prompt): pertahanan dua lapis (penawaran tool dan dispatcher). Tidak ada sub-fase yang melonggarkan batas keras; bila ada tes yang mengisyaratkan itu, berhenti dan tanya pemilik.

### 7.5 Fase 19: Ekosistem skill, tool, MCP, plugin, browser, dan kanal Email + WhatsApp (rilis 1.7.0 dan 1.8.0; dikerjakan SEBELUM 14b)

**Sumber kebenaran:** rencana yang disetujui pemilik 2026-10-29 (laporan audit dan tabel ini) dan kebijakan katalog [design/katalog-kurasi.md](design/katalog-kurasi.md). Bila berbeda, kebijakan katalog menang untuk aturan isi katalog, PLAN ini menang untuk urutan dan status.

**Keputusan pemilik (2026-10-29):** (1) Google lewat MCP, kirim email dan tulis kalender selalu kartu, IMAP generik tetap tanpa; (2) kanal baru WhatsApp Web dan Email lewat Gmail API, Discord tetap tanpa; (3) Fase 19 sebelum 14b, dan 14b menjadi rilis 1.9.0; (4) katalog terkurasi, tidak dibundel di installer; (5) browser lewat chat dan profil harian (19.10); (6) anggaran skill subagen tanpa batas bawaan (19.11); (7) profil subagen per peran dibuat setelah audit (Fase 20, §7.6).

**Rilis:** **1.7.0** = 19.1–19.5 + 19.10 + 19.11 (urutan kerja 19.1 → 19.4, 19.10a, 19.10b, 19.11, lalu 19.5 yang membawa rilis); **1.8.0** = 19.6–19.9; **1.8.1** = Fase 20 (§7.6); **1.9.0** = fase injeksi (Learning otomatis tanpa batas, folder manifes + persetujuan otomatis); **14b menjadi 1.10.0**. Migrasi mulai 0055. Area uji baru: C17 (katalog, skill, MCP, plugin, browser), C18 (kanal Email dan WhatsApp), dan C19 (Fase 20: audit ekosistem dan profil subagen); C16 sudah dipakai kasus amplop izin di [design/mode-pengerjaan.md](design/mode-pengerjaan.md). Cabang `fase-19-N-slug`, satu sub-fase satu PR, CI hijau lalu merge (izin tetap D2) kecuali di titik BERHENTI.

**Pra-syarat:** Fase 18 selesai (rilis 1.6.5). Dependensi baru hanya yang ada di §3.3.

**Invarian keamanan (diuji sebagai regresi, tidak dilonggarkan):**
1. Tidak ada yang aktif tanpa persetujuan pemilik atas hash persis; isi yang berubah menjadi baris baru.
2. `npx`/`uvx` wajib versi persis dan pin MCP (perintah + hash daftar tool) tetap berlaku.
3. Agent tidak punya tool untuk memasang atau menyetujui item katalog, server MCP, atau plugin; rute katalog tidak masuk allowlist remote.
4. Kode plugin dan pustaka WhatsApp tidak pernah berjalan di proses agent.
5. Kunci Works tidak pernah dipetakan ke MCP atau skill; nilai secret tidak pernah sampai ke model, log, audit, kartu, atau respons API.
6. Kirim Gmail, tulis kalender, share Drive, dan MCP berefek samping selalu kartu: tidak pernah Auto, amplop, izin sesi, atau smart approval.
7. Email dan WhatsApp adalah kanal jauh: tanpa Auto, tanpa pewarisan mode, tidak mengubah `last_work_mode`, exec ditolak bawaan, dan persetujuan tidak bisa dijawab lewat email.
8. Konten masuk dari pihak ketiga ditandai untrusted; penegakannya di kode, bukan di prompt.
9. Jaringan sandbox tetap tertutup kecuali host yang dideklarasikan item yang disetujui; tidak ada citra Docker baru.
10. Blocklist keras dan jalur terlindungi berlaku di kanal baru.
11. Browser tidak pernah otomatis di Auto atau amplop jadwal.
12. Izin sesi browser hanya per host, bukan per tool; aksi yang mengubah di mode `personal` tidak pernah bisa diizinkan per sesi.
13. Works tidak pernah membuka port debugging pada profil harian, tidak menyalin profil, dan tidak membaca cookie.

| Sub | Isi | Berkas utama | Uji penyelesaian |
|---|---|---|---|
| 19.0 | **Dokumen, BERHENTI untuk tinjauan pemilik.** Keputusan §2.1, tabel ini, baris §8, 14b di tabel fase (1.9.0), §0.4 migrasi 0055+, §3.2 dan §3.3, kebijakan katalog, kasus C17 dan C18. | `docs/PLAN.md`, `docs/design/katalog-kurasi.md` *(baru)*, `docs/uji-kapabilitas.md` | `test_docs_sync.py` hijau |
| 19.1 | **Manifes kurasi.** `services/agent/catalog/curated.json` *(baru)* ikut installer: id, kind (`skill`/`mcp`/`plugin`), repo, path, `commit_sha` 40 karakter, `tree_hash`, lisensi, tier, status Windows, requires (bins/env/os), petunjuk winget/scoop, host API; untuk MCP juga transport dan perintah dengan versi persis atau url + auth. Loader `curated_catalog.py` *(baru)* menolak `latest`, rentang versi, dan id ganda. `skills_store.clone_git(..., commit=sha)` mengambil SHA tertentu dengan hardening yang sama (https saja, tanpa hook); `tree_hash` tidak cocok = `curated_hash_mismatch` dan tidak ada yang diantre. `GET /api/catalog/recommended` dan `POST /api/catalog/recommended/{id}/install` lewat `queue_skill_folders` (berakhir `queued`). | `curated_catalog.py` *(baru)*, `catalog/curated.json` *(baru)*, `skills_store.py`, `catalog_import.py`, `routers/catalog.py` | C17-01..04 |
| 19.2 | **Katalog untuk MCP dan plugin.** Hash manifes kanonik untuk MCP (tanpa pemindaian folder), risiko stdio minimal `medium`; setuju memakai jalur yang sama dengan `POST /api/mcp/servers` + approve (pin berlaku). Plugin diarahkan ke `plugin_store.stage` (satu kartu proposal). Tombol "Check for updates" manual; hash baru = baris `new`, tidak pernah diam-diam. Impor `claude_desktop_config.json`/`.mcp.json` hanya sebagai `pending`. | `catalog_import.py`, `store/catalog.py`, `routers/admin.py`, `plugin_store.py` | C17-05..09 |
| 19.3 | **Gating skill.** `skill_requirements.py` *(baru)* mengurai `metadata.openclaw.requires.{bins,env,config}` + `os` (dari JSON yang diratakan `skill_format`), Hermes `platforms`/`required_environment_variables`/`requires_tools`. Cek bins di host (`shutil.which`), env dari secret skill atau `secret_store`, OS win32, tool ada di registry. Skill yang belum terpenuhi disembunyikan dari prompt dan `find_skill`; `use_skill` mengembalikan `requirements_unmet` dengan alasan dan petunjuk winget/scoop; tombol Recheck. `.ps1` hanya lewat `run_shell` (kartu). Migrasi 0055. | `skill_requirements.py` *(baru)*, `skill_format.py`, `skills_store.py`, `tools_skills.py`, `store/migrations/0055_skill_requirements.sql` *(baru)* | C17-10..13 |
| 19.4 | **Secret skill.** `skill_secrets.py` *(baru)* meniru `mcp_secrets.py`: hanya nama yang dideklarasikan, kunci Works ditolak (`denied_ref_reason`). Disuntik lewat `--env-file` sementara ke `run_skill_script` hanya untuk item `approved` dengan hash yang sama; keluaran disensor; audit mencatat nama saja. `PUT/DELETE /api/skills/{name}/env/{var}`. | `skill_secrets.py` *(baru)*, `skill_sandbox.py`, `executor.py`, `routers/skills.py` | C17-14..17 |
| 19.10a | **Browser lewat chat dan kebijakan kartu.** Tool `browser_manage` (`tools_browser.py` *(baru)*, pola `tools_schedule.py`): `status` baca; `enable`, `disable`, `set_mode` (`personal`/`works`), `allow_site`, `forget_site` selalu kartu (tanpa izin sesi, Auto, amplop, smart approval; subagen ditolak); penerapan memakai ulang `routers/browser.py:_apply` yang dipindah ke `browser_control.apply_settings()`. Kartu "Open {host}": **Approve once / Allow {host} in this conversation / Deny**; izin sesi browser per host (`browser-site:{percakapan}:{host}`), bukan per tool; "Approve this session" per tool disembunyikan untuk server browser dan aturan izinkan regex tidak berlaku untuk server itu. Kebijakan `browser_control.plan`: di `personal` semua aksi yang mengubah (navigate, klik, ketik, isi formulir, pilih, tombol, seret, unggah, dialog, tab baru/tutup/pilih, evaluate, kode, request jaringan) selalu kartu; membaca halaman (snapshot, screenshot, console, daftar tab) otomatis hanya di host yang disetujui; `works` mempertahankan perilaku 15.7. Mengetik ke kolom password ditolak (gunakan brankas). Perbaikan temuan audit: izin sesi per tool yang membuka semua situs, situs yang disetujui lewat klik/ketik tidak tercatat, dan `tools_vault.py:76` (`return _error(...)` tanpa `, None`). | `tools_browser.py` *(baru)*, `browser_control.py`, `routers/browser.py`, `mcp_manager.py`, `tools_local.py`, `approval_policy.py`, `chat_pipeline/helpers.py`, `capabilities.py`, `tools_vault.py` | C17-27..34; regresi `test_browser_control.py` dan `live_browser_vault.py` 27/27 |
| 19.10b | **Profil harian lewat ekstensi, BERHENTI: dependensi + tinjauan keamanan.** Spike `scripts/manual/spike_browser_extension.py` *(baru, tidak dikirim)*: `@playwright/mcp --extension --browser msedge` dengan Playwright Extension dari Web Store di Edge harian; Edge menolak `--remote-debugging-port` pada profil bawaan. Mode `personal`: `extra_args` per mode (`--extension --browser msedge|chrome`, `--profile-dir-name` opsional); `works` tetap `--cdp-endpoint`; ganti mode = putus lalu sambung ulang server MCP. Works tidak meluncurkan atau menutup browser harian. Token ekstensi opsional (`PLAYWRIGHT_MCP_EXTENSION_TOKEN`) di `secret_store` lewat Settings. `browser_manage status` melaporkan `extension_missing` dengan langkahnya. Kanal: `personal` dari desktop dan Telegram (kartu lewat tombol yang ada); tidak dari web-remote, webhook, dan scheduler (jadwal memakai `works`). Privasi: hasil tool `personal` ditandai untrusted dan dikecualikan dari `memory_extract.py` dan `learning.py`; screenshot tidak disimpan ke riwayat artefak. UI Settings > Browser & vault: mode, status ekstensi, kolom token (`type="password"`), situs tetap. | `browser_control.py`, `plugins/playwright/.mcp.json`, `mcp_secrets.py`, `memory_extract.py`, `learning.py`, `components/settings/browser-section.tsx`, `lib/settings-api.ts` | C17-35..42 |
| 19.11 | **Anggaran skill bebas + prasyarat profil subagen.** Sekarang `subagents.py` memuat `profile.skills` ke prompt subagen dan memotongnya di `MAX_SKILL_CHARS = 6000`; skill yang tidak aktif atau hash-nya tidak cocok dilewati diam-diam, dan profil bisa menunjuk skill atau tool MCP yang tidak ada tanpa peringatan. **Anggaran:** pengaturan `skill_char_budget` di `store/subagents.py`, bawaan `null` = **tanpa batas**; konstanta `MAX_SKILL_CHARS` dihapus. Bila diisi (GUI atau `PUT /api/subagents/settings`), `skill_instructions` memotong dengan penanda `[truncated: skill budget]` dan mencatat nama skill yang terpotong. Batas keras instalasi (200 berkas, 512 KB per berkas, 2 MB total) dan aturan bahwa skill tidak menambah izin tool tetap. Periksa juga apakah jalur agent utama (`use_skill`) memotong isi skill; bila ya, ikuti pengaturan yang sama. **GUI** (Settings > Subagents): kolom angka "Skill budget (characters)", kosong = no limit, dengan perkiraan token dan bantuan satu kalimat; tanpa tombol primary baru. **Prasyarat profil:** kolom `suggested_profiles` (daftar id peran) di `curated.json` dan `curated_catalog.py`, hanya sebagai petunjuk; validasi profil yang menunjuk tool MCP atau skill yang tidak tersedia, tidak aktif, `tampered`, atau prasyaratnya belum terpenuhi (19.3) menghasilkan **peringatan terlihat** di API dan GUI. Eksekusi subagen tetap melewatinya seperti sekarang. | `subagents.py`, `store/subagents.py`, `routers/subagents.py`, `curated_catalog.py`, `catalog/curated.json`, `apps/ui/src/components/settings/subagents-section.tsx`, `apps/ui/src/lib/settings-api.ts`, docs `skills.md`, `api-endpoints.md` | C17-43..46 |
| 19.5 | **UI katalog + paket, rilis 1.7.0.** Knowledge > Catalog dengan segmented **Recommended / Queued / Installed**; baris memuat tier, lisensi, status Windows, prasyarat yang kurang, dan tombol Install (secondary, paling banyak satu primary per tampilan). Isi `curated.json` sesuai daftar di [design/katalog-kurasi.md](design/katalog-kurasi.md). Fork Windows seperlunya di `catalog/forks/` *(baru)* dengan lisensi asli di `THIRD_PARTY_NOTICES.md` dan catatan di `docs/PROVENANCE.md`. Ikuti [design/works-design.md](design/works-design.md) §13. Rilis 1.7.0 (§7.2, BERHENTI untuk konfirmasi auto-update). | `apps/ui/src/components/knowledge/catalog-tab.tsx`, `catalog/curated.json`, `docs/releases/1.7.0.md` *(baru)* | C17-18..22 |
| 19.6 | **ADR Google + WhatsApp, BERHENTI.** Spike: Google tanpa DCR; lokasi token workspace-mcp; masa berlaku refresh token. Rekomendasi: satu klien OAuth Desktop milik pemilik, dua grant (tool lewat workspace-mcp; kanal lewat grant sempit native `gmail.modify` + `gmail.send` di `secret_store`). WhatsApp: `neonize` vs sidecar Baileys, keduanya proses terpisah dengan protokol JSON-lines. Paket terpilih masuk §3.3. | `docs/ARCHITECTURE.md`, `scripts/manual/spike_*.py` *(baru)* | Pemilik menyetujui ADR, membuat klien OAuth, menyiapkan nomor kedua |
| 19.7 | **Google MCP.** Item `workspace-mcp` dipin (`uvx workspace-mcp==X.Y.Z`) dengan scope terbatas; `approval_policy`: tool tulis (kirim Gmail, kirim draft, tulis kalender, share Drive) selalu kartu. | `catalog/curated.json`, `approval_policy.py`, `mcp_manager.py` | C17-23..26 |
| 19.8 | **Kanal Email, BERHENTI: tinjauan keamanan pemilik sebelum merge.** `google_oauth.py` *(baru)* (PKCE loopback), `gmail_client.py` *(baru, httpx)*, `email_gateway.py` *(baru)* meniru `telegram_gateway.py` (poll `history.list` 60 detik). Pengirim harus di allowlist DAN lolos DKIM/DMARC; pairing dengan kode. Kutipan, forward, dan lampiran ditandai untrusted + `injection_scan`. Balasan in-thread hanya ke pengirim yang dipasangkan (penerima dikunci di kode). Persetujuan tidak bisa dijawab lewat email. `CHANNEL_EMAIL` di `REMOTE_CHANNELS`, bukan `AUTO_CHANNELS`. Migrasi 0056. | `email_gateway.py`, `google_oauth.py`, `gmail_client.py`, `channels.py`, `work_mode.py`, `permissions.py`, `tools_send.py`, `store/remote.py`, `main.py`, `components/settings/remote-section.tsx` | C18-01..10 |
| 19.9 | **Kanal WhatsApp, BERHENTI: tinjauan keamanan pemilik sebelum merge; rilis 1.8.0.** `whatsapp_gateway.py` *(baru)* + `whatsapp_sidecar/` *(baru)* sesuai ADR; QR di Settings > Remote; sesi dienkripsi `secret_store`; hanya nomor E.164 di allowlist, hanya DM; persetujuan lewat balasan bernomor terikat `pending_id` + JID + nonce; banner ToS, mati bawaan, rate limit. | `whatsapp_gateway.py`, `whatsapp_sidecar/*`, `channels.py`, `work_mode.py`, `routers/whatsapp.py` *(baru)*, `apps/desktop/scripts/bundle-python.mjs` | C18-11..20 |

**Titik BERHENTI pemilik:** tinjauan dokumen 19.0; klien OAuth Google dan publikasi consent screen; nomor WhatsApp kedua; ADR 19.6 beserta dependensinya; kenaikan `@playwright/mcp` dan pemasangan Playwright Extension (19.10b); tinjauan keamanan sebelum merge 19.8, 19.9, dan 19.10b; konfirmasi auto-update 1.7.0, 1.8.0, dan 1.8.1; laporan audit 20.1 dan daftar profil subagen 20.3 (§7.6); item dengan lisensi tidak jelas.

**Tidak termasuk:** STT lokal (transkripsi suara Telegram sudah lewat model multimodal), transport SSE, resources/prompts MCP, Windows-MCP dan Desktop Commander (menunggu ADR computer use Fase 17), Discord, IMAP generik, `marketplace.json` dan `agents/` plugin, pembaruan otomatis.

**Risiko dan penangkal:** nomor WhatsApp diblokir → nomor kedua, mati bawaan, hanya DM, rate limit; rantai pasok pustaka WhatsApp → versi persis + hash, proses terpisah; spoof atau injeksi email → DKIM/DMARC + allowlist + untrusted + efek samping selalu kartu; token workspace-mcp berupa teks polos → diputuskan di ADR 19.6; repo upstream berubah → pin SHA + `tree_hash`; prompt penuh skill → gating + batas 40 + `find_skill`; kebocoran isi profil harian ke memori → hasil `personal` dikecualikan dari ekstraksi memori dan pembelajaran.

### 7.6 Fase 20: Audit ekosistem, lalu profil subagen per peran (rilis 1.8.1)

Dimulai **setelah seluruh Fase 19 selesai** (19.0–19.11, termasuk rilis 1.7.0 dan 1.8.0). Area uji baru: **C19**. Satu sub-fase satu cabang `fase-20-N-slug` (perbaikan kecil di `fix-20-*`) dan satu PR; invarian keamanan §7.5 berlaku tanpa perubahan. Profil subagen sengaja dibuat **setelah** audit, bukan dari dugaan.

| Sub | Isi | Berkas utama | Uji penyelesaian |
|---|---|---|---|
| 20.1 | **Audit ekosistem, BERHENTI: pemilik meninjau laporan.** Audit semua yang terpasang (skill, tool bawaan, tool MCP, plugin) dengan skrip inventaris **hanya baca** `scripts/manual/audit_ekosistem.py` *(baru)* yang memakai `tool_registry`, `skills_store`, `mcp_manager.classify`, dan `plugin_store`; hasilnya `docs/design/audit-ekosistem.md` *(baru)*. Kolom yang dinilai: berfungsi (uji asap nyata atau lewat chat dengan model); tingkat izin dan kartu sudah benar; kualitas `description` sebagai pemicu skill; tumpang tindih atau duplikat; biaya token di prompt (ukuran deskripsi dan skema tool); prasyarat runtime Windows dan secret; hasil ulang `static_scan` dan lisensi; item mati atau tak pernah dipakai (dari `use_count` dan audit). Keputusan per item: pertahankan, perbaiki, atau buang; **pemilik memutuskan item yang dibuang**. | `scripts/manual/audit_ekosistem.py` *(baru)*, `docs/design/audit-ekosistem.md` *(baru)*, `docs/uji-kapabilitas.md` | C19-01..06 |
| 20.2 | **Perbaikan temuan audit.** Perbaikan kecil di cabang `fix-20-*`: deskripsi skill yang lemah, duplikat digabung atau dibuang, tool bertingkat izin salah, item mati dihapus dari `curated.json`. Setiap perbaikan membawa tes regresi. | Sesuai temuan | C19-07 (kasus C19-08..19 dicadangkan untuk temuan yang muncul di 20.1) |
| 20.3 | **Profil subagen per peran, BERHENTI: pemilik menyetujui daftar profil.** Dibuat dari hasil audit. Tiap profil: `tools` (daftar sempit 5–10 tool, termasuk tool MCP yang benar-benar ada), `skills`, model per peran lewat `choose_models` (`subagent` lalu `light`), `max_steps`, `max_seconds`, dan deskripsi untuk induk. Calon profil (disesuaikan dengan hasil audit): peneliti web, penulis dokumen, pemilah inbox (Gmail hanya baca), analis kode, pengelola catatan, asisten jadwal. Aturan: subagen tidak pernah lebih longgar dari induk dan aksi yang mengubah dikembalikan ke induk sebagai usulan; profil bawaan dapat diubah dan dinonaktifkan di GUI; profil yang menunjuk item yang tidak tersedia ditandai (19.11); pilihan profil tampil di kartu pendelegasian. Migrasi profil bawaan hanya menambah yang belum ada dan tidak menimpa profil buatan pemilik. | `store/subagents.py`, `subagents.py`, `routers/subagents.py`, `apps/ui/src/components/settings/subagents-section.tsx`, docs `tools-and-permissions.md`, `PLAN.md` | C19-20..28 |

**Rilis 1.8.1** mengikuti prosedur §7.2 (installer, `test:packaged`, `test:update-feed`, unggah oleh pemilik, konfirmasi auto-update).

**Titik BERHENTI pemilik:** laporan audit 20.1 (termasuk keputusan item yang dibuang); daftar profil subagen 20.3; konfirmasi auto-update 1.8.1.

**Tidak termasuk:** profil subagen sebelum audit; mengubah batas keras instalasi skill; melonggarkan izin subagen.

### 7.7 Fase 14b: rombakan GUI Works (rilis 1.10.0; dikerjakan setelah Fase 21)

**Sumber tunggal:** [design/rencana-14b.md](design/rencana-14b.md). Bacalah §2 (aturan kerja), §3 (siklus dan gerbang; **§3.5 laporan komparasi Plan/Mockup vs Works wajib mulai 14b.9f, §3.6 gerbang audit pemilik setelah 9f**), §6 (kontrak K1–K12) dan hanya bagian sub-fase yang dikerjakan; jangan memakai [rencana-14b-checkpoint.md](design/rencana-14b-checkpoint.md) atau `docs/history/` sebagai instruksi. Bahan: [audit-ui-ux.md](design/audit-ui-ux.md), [audit-ui-ux-2.md](design/audit-ui-ux-2.md), [agentic-activity-stream.md](design/agentic-activity-stream.md), [decision-card.md](design/decision-card.md), aturan desain [works-design.md](design/works-design.md), mockup [mockup-14b.html](design/mockup-14b.html).

**Prasyarat terpenuhi:** Fase 21 selesai dan 1.9.8 terbit (2026-11-01). Status dasar kode: tag `v1.9.8`, migrasi berikutnya **0063** (dipakai 14b.B1a; 0064 dipakai 14b.B3; 0065-0068 dipakai 14b.B4; berikutnya 0069), baseline `apps/ui` 79 berkas / 573 tes lulus (rencana §10, §15).

**Aturan ringkas** (rincian di rencana §2–§3):
- Satu sub-fase = satu cabang `fase-14b-<id>-<slug>` dari `main` terbaru = satu PR; satu irisan = satu commit; selalu di worktree terpisah.
- Tes merah dulu. Klaim layout hanya dibuktikan sapuan Chromium nyata (`test:ui-sweep`, dibangun di 14b.T); vitest hanya memeriksa struktur dan semantik.
- Backend dikunci lebih dulu (B1–B4) dan tetap kompatibel dengan UI yang masih ada di `main` (aturan siap rilis, rencana §3.4).
- Setiap sub-fase berakhir dengan PR, PushNotification, lalu **BERHENTI untuk tinjauan pemilik** sebelum merge (izin tetap D2 setelah disetujui).
- Dependensi dibekukan (§3.3): tanpa paket baru; font serif dibundel lokal.

**Urutan kerja** (nomor sub-fase tetap; urutan mengikuti kolom Langkah; "Menutup" = P0/P1 audit yang ditutup):
| Langkah | Sub-fase | Nama | Menutup |
|---|---|---|---|
| 1 | 14b.1 | Dokumen dan aturan (hanya dokumen; titik BERHENTI wajib) | — |
| 2 | 14b.T | Alat uji UI (seed, MCP palsu, sapuan Electron, bukti merah) | membuktikan semua P0/P1 terdeteksi |
| 3 | 14b.B1 | Backend: kanal asal dan judul | G1, G3 |
| 4 | 14b.B2 | Backend: kontrak kartu (`kind`/`id`/`detail`) dan teks galat | dasar I6.2, N14b-1 |
| 5 | 14b.B3 | Backend: data dan endpoint baru | — |
| 6 | 14b.B4 | Backend: frame stream (`tool_activity`, todo/goal, reasoning, subagen, belajar) | — |
| 7 | 14b.6 | Token, tipografi, kontrol dasar | F5, S7.2/C3.2 |
| 8 | 14b.2 | Shell dan sidebar gabungan | — |
| 9 | 14b.5 | Session rail melayang, Explain popover, FeatureBoundary | **I9.1 (P0)**, M6.1, I9.2 |
| 10 | 14b.16 | Dock bawah chat dan QuestionCard inline | **I6.2 (P0)**, I7.1, I6.1, I6.3 |
| 11 | 14b.10a | Composer dan pesan | — |
| 12 | 14b.10b | Blok konten (`ChatBlock`) | — |
| 13 | 14b.10c | Side chat bertab dan Chapters | — |
| 14 | 14b.9 | Agentic activity stream | — |
| 15 | 14b.3 | Landing dan onboarding | — |
| 16 | 14b.4 | Settings modal dan penataan pane | — |
| 17 | 14b.13 | Pencarian dan filter | S7.1, S7.3, P3.2, D1, D2 |
| 18 | 14b.14 | Settings yang mudah | C0.1, C2.1/S6.1, C2.2/S6.2 |
| 19 | 14b.11 | Skills & tools, Inbox, Knowledge, Tasks | — |
| 20 | 14b.15 | Identitas dan kartu subagen | — |
| 21 | 14b.12 | State, galat, notifikasi | — |
| 22 | 14b.7 | Loader logo dan splash | — |
| 23 | 14b.8 | Motion dan kinerja | — |
| 24 | 14b.17 | Adopsi kontrol Works (menu, saklar, tanggal, kotak centang) | N14b-21 |
| 25 | 14b.19 | Kebersihan token desain (warna redup composer, skala z, kontras) | N14b-23 |
| 26 | 14b.18 | Perataan lapisan i18n (paling akhir) | N14b-22 (**selesai 2026-11-16, L8.5-L8.8**) |
| 27 | 14b.R | Rilis 1.10.0 (sapuan penuh, uji manual Electron, prosedur §7.2) | gerbang akhir |

**Titik BERHENTI pemilik:** akhir setiap sub-fase (tinjauan PR); 14b.1 (dokumen); konfirmasi auto-update 1.10.0.

**Masalah yang diketahui sampai 1.10.0:** halaman chat bisa crash (React #185) pada lebar jendela sekitar 1488–1712 px bila percakapan punya catatan Explain (Explain menyala bawaan); akarnya `ChatExplainGutter`. Keputusan pemilik 2026-10-31: **tanpa hotfix 1.9.x**, diperbaiki di 14b.5 (gutter diganti popover). Penghindaran: ubah lebar jendela di luar rentang itu atau lipat sidebar. Kartu persetujuan berisi kode yang tombolnya setinggi 0 px (I6.2) juga ditutup di 14b.16.

**Tidak termasuk:** butir kategori 4 audit activity stream (AS-38..AS-44: progres di Telegram/WhatsApp, output tool mengalir, Stop yang membunuh proses, retry per langkah, steer, biaya per tool, izin kedaluwarsa proaktif), dikerjakan setelah 1.10.0 dan dicatat sebagai calon fase di 14b.R; kategori 5 (AS-45..AS-48, arsitektur makro); kaomoji/skin; mengubah keputusan desain pemilik yang sudah disetujui; dependensi baru.

---

## §8. Tabel status Fase 13–17 (satu-satunya tempat status; centang saat irisan/sub-fase selesai)
| Sub-fase | Irisan | Status |
|---|---|---|
| 13.1 | a b c d | ☑ (selesai 2026-10-23; v1.1.3) |
| 13.2 | a b c d e f g | ☑ (PR #29 merged 2026-10-23) |
| 14.1 | a b c d e f | ☑ (PR #30 merged 2026-10-23) |
| 14.2 | a b c d e f | ☑ (PR #31 merged 2026-10-23) |
| 14.3 | a b c d f g · e dilewati (keputusan pemilik) | ☑ (audit selesai; PR #32 CI hijau) |
| 14.4 | a b c d e | ☑ (PR #33 merged 2026-10-24) |
| 14.5 | a b c d e | ☑ (merged 2026-10-24) |
| Rilis 1.2.0 | — | ☑ (2026-10-24; auto-update 1.1.3 → 1.2.0 dikonfirmasi pemilik; tag `v1.2.0`) |
| 15.1 | a b c d e f g h i j ☑ | ☑ |
| 15.2 | a b c d e f ☑ (live C8-04, C12-13, C12-15 sampai C12-18 belum) | ☑ |
| 15.3 | a b c d e f ☑ (live C13-04 sampai C13-07 belum) | ☑ (PR #40 merged 2026-10-25) |
| Rilis 1.3.0 | — | ☑ (2026-10-25; auto-update 1.2.0 → 1.3.0 dikonfirmasi pemilik; tag `v1.3.0`; uji live fitur 15.1-15.3 yang butuh kunci masih tertunda, lihat `docs/releases/1.3.0.md`) |
| 15.4 | a b c d e f g ☑ (live C1-04..C1-10 belum) | ☑ (PR #43 merged 2026-10-25) |
| 15.5 | a b c d e f g h ☑ (live C12-19, C13-13, C3-04, C13-14..C13-18 belum) | ☑ (PR #44 merged 2026-10-25) |
| 15.6 | a b c ☑ (live C11-04..C11-06 belum) | ☑ (PR #45 merged 2026-10-25) |
| 15.13 | a b c d ☑ | ☑ (PR #46 merged 2026-10-25) |
| 15.9 | a b c d(MCP+Docker) e ☑ (live C13-19..C13-28 belum) | ☑ (PR #47 merged 2026-10-25) |
| 15.10 | d c a b(bayangan) ☑ (e dibatalkan; live C13-09..C13-12 belum). **Gerbang a+b: mode bayangan dinyalakan pemilik 2026-10-26, tinjau angka Usage mulai 2026-11-02 (≥ 7 hari pemakaian nyata) lalu putuskan** — benchmark offline: hemat 24,8% token hasil tool tetapi hanya 1,3% tanpa memotong baris | ☑ (PR #48 merged 2026-10-25) |
| 15.11 | a–f ☑ (live C13-33 lulus; Telegram tetap per jadwal) | ☑ (PR #49 merged 2026-10-25) |
| 15.12 | 0, a–f ☑, g dilewati (keputusan pemilik), h audit selesai (live C13-37, C13-44, C13-45 belum) | ☑ (PR #50 merged 2026-10-26 setelah tinjauan keamanan pemilik) |
| Rilis 1.4.0 | — | ☑ (2026-10-26; auto-update 1.3.0 → 1.4.0 dikonfirmasi pemilik; tag `v1.4.0`; uji live: lihat `docs/releases/1.4.1.md`) |
| Rilis 1.4.1 | — | ☑ (2026-10-26; auto-update 1.4.0 → 1.4.1 dikonfirmasi pemilik; tag `v1.4.1`) |
| Rilis 1.4.2 | — | ☑ (2026-10-26; feed R2 + tag `v1.4.2`; auto-update 1.4.1 → 1.4.2 belum dikonfirmasi pemilik) perbaikan dari uji live Telegram Web + Claude Code sungguhan (PR #56): kartu persetujuan pulih (tombol Telegram), artefak/galat di Telegram, transkrip suara, langkah tool 8; menunggu installer, unggah R2, konfirmasi auto-update, tag `v1.4.2` |
| 15.7 | a b ☑ (live: skrip `live_browser_vault.py` 27/27 dengan Edge + Playwright sungguhan; uji lewat chat dengan model C13-48..C13-50 belum) | ☑ (PR #59 merged 2026-10-26 setelah tinjauan keamanan pemilik) |
| 15.8 | a b c d e f g ☑ (live: `live_execute_code.py` 16/16 di Docker sungguhan; C13-51, C13-52, C13-54..C13-57 lewat klien/model belum) | ☑ (PR #60 merged 2026-10-26) |
| Rilis 1.5.0 | — | ☑ (2026-10-27; auto-update 1.4.2 → 1.5.0 dikonfirmasi pemilik; PR #62; tag `v1.5.0`) |
| 16 | C1–C14 | ☐ |
| 17 | ADR per item | ☐ |
| 18 | 18.1 ☑ (PR #69) · 18.2 ☑ (PR #70) · 18.3 ☑ (PR #72) · 18.4 ☑ (PR #73) · 18.5 ☑ (PR #74) · 18.5b ☑ · 18.6 ☑ · 18.7 uji live dan rilis 1.6.0 ☑ (R2 diunggah, auto-update dikonfirmasi pemilik, tag `v1.6.0`) | ☑ (BERHENTI: izin unggah R2 dan konfirmasi auto-update oleh pemilik) |
| 19 | 19.0 ☑ (PR #103) · 19.1 ☑ (PR #104) · 19.2 ☑ (PR #106) · 19.3 ☑ (PR #107) · 19.4 ☑ (PR #108) · 19.10a ☑ (PR #109) · 19.10b ☑ (PR #110) · 19.11 ☑ (PR #111) · 19.5 ☑ (PR #112) · rilis 1.7.0 ☑ (PR #113, tag v1.7.0) · 19.6 ☑ (PR #114, ADR disetujui) · 19.7 ☑ (PR #115) · 19.8 ☑ (PR #116; uji live lulus dan tinjauan keamanan disetujui pemilik 2026-10-30) · 19.9 ☑ (PR #117; uji live lulus dan tinjauan keamanan disetujui pemilik 2026-10-30) · rilis 1.8.0 ◐ (installer dan uji asap; menunggu penerbitan dan konfirmasi auto-update pemilik) | ☐ (BERHENTI: lihat §7.5) |
| 20 | 20.1 ☑ (PR #118) · 20.2 ☑ (PR #120) · 20.3 ☑ dibangun (tahap A–C, PR #148–151; lihat baris Injeksi); tes C19-20 dan C22–28 belum, dijadwalkan di sub-phase P10.7 [rencana perbaikan pasca-audit 14b](design/rencana-perbaikan-pasca-audit-14b.md) | ☐ (BERHENTI: lihat §7.6) |
| Injeksi | Fase injeksi katalog (permintaan pemilik 2026-10-30, sebelum 14b): batch 1 ☑ (10 skill Hermes) · batch 2 ☑ (6 server MCP referensi) · rilis 1.8.1 dan 1.8.2 ☑ (tag v1.8.1, v1.8.2) · rilis 1.9.0 ✗ (terbit dengan UI basi; jangan dipakai) · rilis 1.9.1 ☑ (PR #135, tag v1.9.1; UI dibangun ulang + pagar stage-app; terbit dan UI terkonfirmasi pemilik) · rilis 1.9.2 ☑ (tag v1.9.2) · rilis 1.9.3 ☑ (tag v1.9.3; awalan untuk nama bentrok, migrasi 0058) · rilis 1.9.4 ☑ (PR #139, tag v1.9.4; tombol Reset; terbit, pemilik: aman) · **checkpoint serah-terima 2026-10-30: [checkpoint-2026-10-30-gelombang-3.md](checkpoint-2026-10-30-gelombang-3.md) (berikutnya gelombang 3, lalu 14b = 1.10.0)** · **gelombang 3a: analisis celah tool Hermes vs Works ditulis, disetujui pemilik 2026-10-30 ([design/analisis-celah-hermes.md](design/analisis-celah-hermes.md)); 3b-a/d: 7 skill (5 OpenClaw butuh CLI + theme-factory, algorithmic-art) lolos dry-run dan sinkronisasi pada data sementara, sudah di folder pemilik ([manifes-gelombang/wave3a-skills.json](manifes-gelombang/wave3a-skills.json)) (PR #142); 3c: 3 skill berisiko tinggi hanya persetujuan manual (web-artifacts-builder, hermes-pdf, hermes-microsoft-office; [wave3c-skills.json](manifes-gelombang/wave3c-skills.json); pengecualian di katalog-kurasi.md); 3d: 28 skill gws-* ([wave3d-gws-skills.json](manifes-gelombang/wave3d-gws-skills.json)); 3e: server MCP excel-files ([wave3e-excel-mcp.json](manifes-gelombang/wave3e-excel-mcp.json)); 3c-nama: batas nama plugin 15 → 32 (PR #144; rilis 1.9.5 terbit, pemilik: auto-update berhasil); 3f: 2 plugin Anthropic bernama panjang ([wave3f-plugins.json](manifes-gelombang/wave3f-plugins.json)); MCP resmi Google butuh ADR (OAuth klien statis)** · **20.1 ulang + 20.3 tahap A (2026-10-30, atas permintaan pemilik): [design/audit-ekosistem-2.md](design/audit-ekosistem-2.md), 8 profil di [design/profil-subagen-draf.json](design/profil-subagen-draf.json), disetujui pemilik 2026-10-31 (PR #148); tahap B = Export capabilities + Import profiles + pemilih skill + penjaga tool profil, rilis 1.9.6 (PR #149) dengan **sakelar aktif per profil** (migrasi 0059) dan 30 profil usulan (semua menyala atas keputusan pemilik 2026-10-31; [profil-subagen-draf.json](design/profil-subagen-draf.json)); pemilik mengekspor kemampuan 2026-10-30; profil dikunci ke keadaan nyata ([profil-subagen-final.json](design/profil-subagen-final.json), [audit-ekosistem-2.md](design/audit-ekosistem-2.md) bagian 7; bug katalog malas diperbaiki; `read_tools` deepwiki/microsoft-learn/aws-knowledge ditambahkan); berikutnya pemilik menandai `trust=read`, mengimpor berkas final, uji C19-20..28 · **20.3 tahap C (disetujui pemilik 2026-10-31; dikerjakan setelah 1.9.6 terbit; kode selesai, PR rilis 1.9.7): tool `propose_subagent_profile` (hanya model utama; LOCKED untuk subagen; tidak dari Telegram/webhook/tugas latar/incognito) — usulan masuk antrean + Inbox + kartu "Suggested profile" (Create / Edit then create / Dismiss), profil yang dibuat masuk dalam keadaan mati; maks ~3 usulan terbuka; ditolak tidak diusulkan ulang kecuali di-reset; rute baru dicatat di api-endpoints.md + test_route_inventory + kasus uji baru** · gelombang 1 (34 skill, 5 MCP) dan gelombang 2 (33 MCP, 7 plugin Anthropic) di folder manifes pemilik · fondasi 1.9.0 (folder manifes pemilik, gerbang verifikasi mesin, persetujuan otomatis, pencabutan; Learning otomatis tanpa batas ☑ PR #130) ◐ cabang injeksi-3-fondasi · gelombang 1-3 isi katalog lewat folder, tanpa rilis ☐ | ☐ (BERHENTI: pemilik mencoba tiap batch di Catalog) |
| Fase 21 audit backend | Audit backend bertahap (permintaan pemilik 2026-10-31, setelah rilis 1.9.7): kekakuan intensi, background learning agresif, semua lapisan; hasil laporan saja. Fase 0-5 ☑ (baseline 4200 tes; probe; sapuan A/B/C/D; verifikasi silang: 7 Tinggi TERKONFIRMASI, Sedang oleh pemeriksa independen, Rendah dicek ringan; sapuan A/B/C/D/E/G). Laporan akhir [design/audit-backend.md](design/audit-backend.md) (usulan sub-fase 21.1-21.7; mode belajar agresif dengan 11 invarian), bukti di [design/audit-backend-verifikasi.md](design/audit-backend-verifikasi.md), data mentah [design/audit-backend-data.md](design/audit-backend-data.md). Rencana perbaikan lengkap (21.1-21.7, semua ID terpetakan): [design/rencana-perbaikan-fase-21.md](design/rencana-perbaikan-fase-21.md); sapuan H terverifikasi silang, 28 butir MUNGKIN diputuskan. Perbaikan 21.1-21.7 sudah di-merge (21.7 selesai 2026-11-01, sub-fase 21.7-1..21.7-10); 21.8 (WhatsApp setara Telegram) selesai; audit ulang Opus 21.7+21.8 selesai ([design/audit-ulang-21-7-21-8.md](design/audit-ulang-21-7-21-8.md), 7 temuan); perbaikan 21.9 (R-01..R-07) selesai; rilis tunggal **1.9.8** ([releases/1.9.8.md](releases/1.9.8.md)) dibangun dan lolos `test:packaged` serta `test:update-feed`; evaluasi kualitas respons langsung belum dijalankan | ☑ audit; ☑ perbaikan 21.1-21.9; ☑ audit ulang; ☑ rilis 1.9.8 (terbit 2026-11-01, tag `v1.9.8`; auto-update dari 1.9.7 dikonfirmasi pemilik) ; berikutnya: Fase 14b (1.10.0) menunggu aba-aba pemilik |
| 14b | Rombakan GUI Works, rencana utuh di [design/rencana-14b.md](design/rencana-14b.md) (urutan §7.7). 14b.1 (hanya dokumen): 1a salin rencana/audit/acuan ☑ · 1b PLAN ☑ · 1c apple-design K1–K12 ☑ · 1d [mockup](design/mockup-14b.html) ☑ · 1e status ☑; 14b.T, B1–B4, 6, 2, 5, 16, 10a–c, 9, 3, 4, 13, 14, 11, 15, 12, 7, 8, R ☐. Status per sub-fase: [status/fase-14b.md](status/fase-14b.md) | ◐ 14b.1 (BERHENTI untuk tinjauan pemilik setelah PR dibuka) |
| Kemampuan diri | Tool `capabilities_overview` (permintaan pemilik 2026-10-30, sebelum 14b): model dapat menjelaskan kemampuan, batas subagen, dan yang kurang; selesai dikode (PR dibuka). Dokumen panduan terpasang ditunda: aturan ringkas sudah ada di bagian `rules` tool | ◐ |
| Injeksi 20.3a | Daftar rekomendasi bertanda tangan yang bisa diperbarui tanpa rilis (Ed25519, anti-rollback): kode selesai; BERHENTI: pemilik membuat kunci (`sign_manifest.py keygen`) dan memberikan kunci publik, lalu rilis 1.8.1 memuatnya | ◐ |



## Fase 16b: akses di luar folder izin (permintaan pemilik 2026-10-27)

Agent boleh membaca/menulis di C:, D:, Downloads, dst. di luar folder izin, TETAP lewat kartu persetujuan (sekali, atau folder itu untuk percakapan sampai aplikasi ditutup).
Tidak pernah bisa: sistem dan program, data Works, kunci (.ssh, .aws, ...), profil browser, berkas rahasia. Pemindahan massal lewat `move_files` (satu kartu rencana, rollback bila <= 256 MB).
Rincian: [tools-and-permissions.md](../services/agent/docs/tools-and-permissions.md). Status: kode dan tes offline selesai (cabang `fase-16b-akses-luas`); uji live C7-23..C7-26 menyusul. Saklar di UI belum ada; saat ini lewat `PUT /api/outside-access`.
