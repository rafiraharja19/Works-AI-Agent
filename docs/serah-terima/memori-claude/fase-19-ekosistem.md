---
name: fase-19-ekosistem
description: "Keputusan Fase 19 (skill/MCP/plugin, kanal Gmail & WhatsApp) dan riwayat rilis 1.7.0-1.8.0; status terkini: tabel docs/PLAN.md"
metadata:
  node_type: memory
  type: project
  originSessionId: b68186ee-17d0-4a7c-9f44-4c704fbdb3d5
  modified: 2026-10-30T01:49:59.670Z
---

Pemilik menyetujui rencana Fase 19 pada 2026-10-29. Plan lengkapnya ada di `C:\Users\user\.claude\plans\splendid-gliding-harbor.md`, berisi laporan audit A1–A3 dan tabel sub-fase 19.0–19.9.

Keputusan pemilik pada 2026-10-29:
- Gmail dan Calendar lewat Google Workspace MCP (workspace-mcp, OAuth). IMAP generik tetap tidak. Ini membalik keputusan 2026-10-23 "tanpa Gmail/IMAP".
- Kanal baru: WhatsApp Web (QR, tidak resmi, nomor kedua) dan Email lewat Gmail API. Discord tetap tidak.
- Distribusi lewat katalog terkurasi (`catalog/curated.json`, item dipin ke SHA), bukan dibundel di installer.
- Fase 19 dikerjakan sebelum 14b.

Rilis:
- 1.7.0 = 19.1–19.5 + 19.10 + 19.11
- 1.8.0 = 19.6–19.9
- 1.8.1 = Fase 20 (audit, perbaikan, profil subagen)
- 14b tetap 1.9.0

Migrasi mulai dari 0055. Area uji baru: C17 dan C18.

Tambahan 2026-10-29: sub-fase **19.10** (browser lewat chat dengan kartu, tanpa daftar situs di GUI, mode `personal` = profil harian lewat Playwright Extension dan mode `works` = profil terpisah, aksi yang mengubah selalu kartu, boleh dari desktop dan Telegram). 19.10 ikut rilis 1.7.0 dengan urutan kerja 19.1 → 19.4, 19.10a, 19.10b, lalu 19.5.

Tambahan 2026-10-29 (sesi fork): sub-fase **19.11** (anggaran skill subagen **tanpa batas bawaan**, batas opsional diisi pemilik di GUI Settings > Subagents menggantikan `MAX_SKILL_CHARS = 6000`; peringatan profil yang menunjuk skill/tool tidak tersedia; kolom `suggested_profiles` di `curated.json`). Lalu **Fase 20** setelah Fase 19 selesai: 20.1 audit skill/tool/MCP/plugin terpasang (STOP, pemilik meninjau), 20.2 perbaikan temuan, 20.3 profil subagen per peran dari hasil audit (STOP, pemilik menyetujui daftar profil), rilis 1.8.1, area uji C19. Profil subagen sengaja dibuat SETELAH audit, bukan sebelum.

Status (dicek 2026-10-29): PR #103 (19.0) sudah merged. Sesi asal [local_e46e3923-5823-4bcf-a73e-ea9642c47292](#local_e46e3923-5823-4bcf-a73e-ea9642c47292) mengerjakan 19.1 di branch `fase-19-1-manifes-kurasi` (ada perubahan belum di-commit di checkout bersama; jangan sentuh). 19.1 sudah merged (PR #104). Penambahan 19.11 dan Fase 20 dicerminkan ke `docs/PLAN.md` dan `docs/uji-kapabilitas.md` lewat PR dokumen #105 (branch `fase-19-docs-1911-fase20`, dicek 2026-10-29: masih OPEN, menunggu pemilik). Kasus C19-08..19 dicadangkan untuk temuan audit 20.1.

Status (2026-10-29, malam): RILIS 1.7.0 SELESAI (diterbitkan pemilik, auto-update dari 1.6.5 berhasil; PR #113 merged, tag v1.7.0). Merged: 19.0–19.4, 19.10a, 19.10b (#110, setelah pemilik uji dan tinjau keamanan), 19.11 (#111), 19.5 (#112). `@playwright/mcp@0.0.83` sudah mendukung `--extension`, tanpa kenaikan versi. `curated.json` baru 2 item (openclaw-weather, openclaw-skill-creator); sisanya ditambah bertahap dengan `scripts/manual/curate_item.py` setelah ditinjau. Berikutnya: 19.6 ADR Google + WhatsApp (BERHENTI) → 19.7 → 19.8 (BERHENTI keamanan) → 19.9 (rilis 1.8.0) → Fase 20 → 14b.
Update 2026-10-30: ADR 19.6 disetujui (#114: Google dua grant + neonize 0.5.2 di proses anak); 19.7 merged (#115 ditutup manual karena status GitHub basi setelah 502, isinya sudah di main); 19.8 kanal Email = PR #116 OPEN, JANGAN merge sampai pemilik menguji dan meninjau keamanan; 2026-10-30 pemilik: "skip dulu pengujian, tandai terbuka" (ditandai di PLAN dan komentar PR); butuh klien OAuth Google pemilik. 19.9 WhatsApp = PR #117 OPEN, bertumpuk di atas #116 (basis cabang fase-19-8-kanal-email; merge #116 dulu), BERHENTI: nomor kedua + uji live + tinjauan keamanan pemilik; API neonize belum terbukti live. 2026-10-30 malam: #116 (19.8 Email) dan #117 (19.9 WhatsApp) MERGED setelah uji live pemilik lulus; RILIS 1.8.0 SELESAI (PR #122, tag v1.8.0, pemilik menerbitkan dan auto-update jalan); pengaman data nyata di store/db.py MERGED (#123). Anomali terbuka: setelah update, DB nyata masih terbaca user_version 55 dan tidak ada tulisan sejak 08:12 walau app 1.8.0 "normal" (backend sehat, migrasi pada salinan DB berhasil); cek ulang setelah pemilik mengirim pesan di app. Berikutnya: 14b (rilis 1.9.0), 20.3 ditunda.
20.1 audit MERGED (#118) dan 20.2 MERGED (#120): dimulai lebih awal atas permintaan pemilik 2026-10-30; hasil audit: 0 skill/MCP/plugin terpasang di komputer pemilik; pemilik menyetujui MENUNDA 20.3 (profil subagen) sampai ia memasang beberapa item dari katalog, lalu 20.1 dijalankan ulang (`scripts/manual/audit_ekosistem.py`, bisa `--api-url` untuk tool MCP). Setelah #116/#117 lulus: rilis 1.8.0 (§7.2), lalu Fase 20 (20.1 audit), lalu 14b.
Update 2026-10-30 siang: 19.8 (#116) dan 19.9 (#117) MERGED setelah pemilik menguji live (Email dan WhatsApp lulus, termasuk persetujuan) dan meninjau keamanan. Rilis 1.8.0: installer dibangun, uji asap lulus, PR #122 OPEN; BERHENTI: pemilik menerbitkan (publish-update.mjs) dan memastikan auto-update dari 1.7.0 berhasil (ada migrasi 0056), lalu merge #122 dan tag v1.8.0. Setelah itu: 20.3 ditunda (tunggu item terpasang), lalu 14b (1.9.0).
Jebakan: jangan jalankan `curated_catalog.install` tanpa `WORKS_DATA_DIR` (menulis ke DB nyata %APPDATA%\Works). Job CI penuh ±24 menit nyaris menyentuh batas 25 menit; rerun saat komputer idle. Runner mati bila run.cmd tertutup (PR menggantung "queued").

**Why:** pemilik ingin Works bekerja seperti Hermes Agent dan OpenClaw, dengan kemampuan keduanya diprioritaskan.

**How to apply:**
- Langkah pertama: Sonnet mengerjakan 19.0 (hanya dokumen) di branch `fase-19-0-rencana` dari `main`, lalu BERHENTI untuk tinjauan pemilik.
- Titik STOP lain: ADR 19.6 (Google dan WhatsApp), tinjauan keamanan sebelum merge 19.8 dan 19.9, serta klien OAuth Google dan nomor kedua yang disiapkan pemilik.
- Terkait: [[fase-14b-chatbot-redesign]], [[model-split-plan-vs-implement]].
