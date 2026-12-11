# Serah-terima ke Orca Orchestrator (2026-11-24)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-24 (main chat Claude Desktop, Opus)
- Branch / worktree: fase-22-serah-terima-orca (hanya dokumen)
- Langkah terakhir selesai: Fase 22 G1, G2, G3, G3b dan 22.2-d merge (PR 700–727); rencana Fase 24 merge (PR 734, 735)
- Langkah berikutnya: Works Ops merapikan status basi; lalu Works Orchestrator mengajukan Decision Gate gelombang G2b + G2c + G3c
- Menunggu: aba-aba pemilik di Orca
- Rencana disetujui: docs/design/rencana-fase-22.md (§4 urutan, §5 sub-fase, §6 menunggu pemilik); docs/design/rencana-fase-24-kanal-grup.md
- Bahan: docs/design/orca-workflow.md, docs/design/orca-bot-profiles.md
- Aturan khusus alur: main chat Claude Desktop berhenti di sini; orkestrasi berikutnya di Orca (8 bot)

## 1. Posisi terakhir (diverifikasi dengan git 2026-11-24, main @ 22c984a8)

Sudah merge ke `main`:
- 14c lengkap dan rilis 1.11.0; 22U GU1, GU2, GU2b.
- Fase 22 G1 (22.1-a, 22.2-a, 22.2-e0 ADR, 22.3-a, 22.6-a, 22.6-b), G2 (22.1-b, 22.2-b, 22.3-b, 22.6-d, tes email race), G3 (22.2-c PR 722, 22.2-r PR 723, 22.3-c PR 725), G3b (22.3-d0 mockup + skema, PR 726), G4 sebagian (22.2-d PR 727).
- Rencana 22S, 23, 23W, 23X, 23M, 23R (PR 724–733) dan Fase 24 kanal grup (PR 734, 735).
- Setup Orca (PR 736–743) oleh sesi lain.

PR terbuka: 742 (docs Orca, bukan dari alur ini).

Peringatan:
- Checkout utama `D:\VSCode\Works-AI-Agent` punya perubahan `.gitattributes` yang belum di-commit (bukan dari alur ini). Tanyakan pemilik sebelum menyentuh.
- Sekitar 30 berkas `docs/status/fase-22*.md` dan `fase-22u*.md` di `main` masih menulis "berjalan" / "menunggu CI" padahal PR-nya sudah merge. Git menang; perlu dirapikan (tugas Works Ops, §3).

## 2. Keputusan pemilik yang masih berlaku dan belum tercatat di tempat lain

- 22.3-c: ukur hemat Terse **terbuka**, diukur sebelum R1; bila < 10% terhadap Brief, Terse dicabut. Kunci OpenRouter pemilik kena batas (402/403) pada 2026-11-20; skrip `scripts/manual/terse_measure.py` (24 prompt), model boleh diganti (`--model`), mis. `z-ai/glm-5.3-flash` lebih murah. Dijalankan pemilik dengan kuncinya sendiri; agent tidak membaca kunci Works.
- 22.3-d: skema **0078 `usage_call_style`** disetujui apa adanya (tabel terpisah, NOT NULL, `level_known`; statistik hanya `level_known=1`). Dashboard 22.3-e: chip level saja, baris sendiri di atas composer, popover 380 px, Answer style dulu, angka 5a baris, penanda 6a lencana "Estimated" (lihat `docs/status/fase-22-3d0.md`, rencana §5 baris 22.3-d).
- 22.2-e: mockup pemilih sumber harga sudah terpenuhi (keputusan 2026-11-19); langsung ke langkah (2) skema `price_source`, BERHENTI untuk persetujuan skema.
- Fase 24: mulai **setelah R1 rilis 1.12.0**.
- Merge: hanya dengan izin pemilik per PR dan `ci-ok` hijau; PR dokumen juga menunggu izin.

## 3. Antrean menuju R1 (rilis 1.12.0) dan bot yang mengerjakan

Urutan resmi: `docs/design/rencana-fase-22.md` §4. Gelombang berikut baru dimulai setelah semua PR gelombang sebelumnya merge, checkout utama `pull --ff-only`, dan aba-aba pemilik.

| Langkah | Irisan | Bot | Catatan berkas / titik berhenti |
|---|---|---|---|
| 0 | Rapikan status basi `docs/status/fase-22*`/`fase-22u*` (set `Status: selesai` sesuai git), bersihkan worktree lama 4 syarat tanpa `--force` | Works Ops | Hanya dokumen; daftar worktree yang tidak memenuhi syarat dilaporkan |
| G2b | 22.2-b2 🔒 nyalakan server lokal sekali klik | Works Backend | `routers/providers.py` (sama dengan 22.2-f, 22.2-e: berurutan) |
| G2c | 22.2-a2 preset model gratis · 22.2-f0 mockup unduh model lokal (BERHENTI) · lalu 22.2-f 🔒 | Backend (a2), Planner (f0), Backend (f) | 22.2-f setelah 22.2-b2; tabel sumber katalog ditinjau pemilik |
| G3c | 22.3-d statistik gaya (migrasi 0078), lalu 22.3-e dashboard UI | Backend, lalu UI | Paralel aman dengan G2b/G2c (berkas lain); 22.3-e uji Electron |
| G4 | 22.2-e katalog model: skema `price_source` (BERHENTI), lalu kode | Backend | Setelah 22.2-b2/22.2-f bila `routers/providers.py` bentrok; nomor migrasi setelah 0078 |
| G4b | 22.2-g UI accordion + progress unduh | UI | Setelah 22.2-d dan 22.2-f |
| — | Ukur Terse | Pemilik (Ops membantu perintah) | Sebelum R1 |
| R1 | Rilis 1.12.0 | Works Ops | Prosedur rilis PLAN; izin tetap R2 |

Sesudah R1: G5–G8 (22.4 remote + 22.6-c/e/f), GU3 (U-H) → R2 1.13.0, GS1–GS4 (22S) → 1.13.1, Fase 23 → 1.14.0, 23W → 1.15.0, 23X + 23M → 1.16.0, 23R → 1.17.0, Fase 24 kanal grup. Semua dimulai dengan ADR/mockup yang BERHENTI untuk pemilik (rencana §6). Cadangan: rencana §8. Baris lama PLAN yang belum ditutup (17, 19, 20, 14b-PA, sisa 16) belum dicocokkan dengan git: tugas audit Works Auditor bila pemilik minta.

## 4. Prompt transisi (tempel ke chat bot di Orca)

### Works Ops (pertama)
```text
lanjut. Baca docs/status/serah-terima-2026-11-24-orca.md (§1 dan §3 langkah 0). Tugas: (1) rapikan berkas docs/status/fase-22*.md dan fase-22u*.md yang PR-nya sudah merge di main: set "Status: selesai" dan perbarui "Langkah terakhir selesai" sesuai git/gh (git menang), satu cabang fase-22-rapi-status, satu PR dokumen; (2) daftar semua worktree dan tandai yang memenuhi 4 syarat pembersihan (orca-workflow.md §4) — jangan hapus sebelum saya setujui daftarnya; (3) laporkan perubahan .gitattributes yang belum di-commit di checkout utama tanpa menyentuhnya. Berhenti di PR dan daftar.
```

### Works Orchestrator (setelah PR Works Ops merge)
```text
lanjut. Sumber posisi: docs/status/serah-terima-2026-11-24-orca.md, lalu docs/design/rencana-fase-22.md §4–§6. Gelombang berikut menuju R1 1.12.0: G2b (22.2-b2), G2c (22.2-a2, 22.2-f0 mockup), dan G3c (22.3-d dengan skema 0078 usage_call_style yang sudah disetujui). Susun antrean sesuai berkas (routers/providers.py berurutan: 22.2-b2 → 22.2-f → 22.2-e), pilih bot per irisan seperti tabel §3, tulis spec tiap worker ke berkas (--spec-file) dengan guardrails orca-workflow.md §3 dan baris irisan dari rencana §5, lalu ajukan Decision Gate gelombang sebelum worker-start. Jangan merge tanpa izin saya per PR.
```

### Works Planner (saat 22.2-f0 dijadwalkan, atau bila saya minta sisipan)
```text
lanjut. Kerjakan 22.2-f0 mockup unduh model lokal dari docs/design/rencana-fase-22.md §5 (keputusan KL-2): tambahkan ke docs/design/mockup-fase-22.html tab Settings › Models & keys sesuai tata letak 22.2-r, semua keadaan (belum terpasang, mengunduh dengan progress, gagal, selesai, ruang disk kurang). Tanyakan tiap pilihan visual ke saya (pilihan ganda, rekomendasi pertama). Buka PR dokumen, berhenti.
```

## Catatan
- Main chat Claude Desktop sesi `f3f9c984` menutup alurnya di dokumen ini. Sesi worktree lama (Claude Desktop) tidak dipakai ulang.
- Tes yang pernah rapuh di CI: `activity-interaksi.mjs` ("window.__push tidak ada"), email race (sudah diperbaiki PR 715), timeout backend ~45 menit. Kegagalan `test_docs_sync` (modul baru belum di `code-map.md`) dan `controls-gate.test.tsx` (`<Checkbox` untuk toggle) adalah kegagalan nyata yang sering muncul.
