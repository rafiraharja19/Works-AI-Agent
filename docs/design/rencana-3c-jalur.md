# Rencana 3c end-to-end: 4 jalur + cabang integrasi

Disetujui pemilik 2026-11-16. Berlaku untuk sisa gelombang 3c (L3–L7) Fase 14b-L.

## Alur
1. Semua PR sub-fase 3c ber-base **`fase-14b-3c-integrasi`**, bukan `main`.
2. Main chat me-merge PR ke cabang integrasi begitu `ci-ok` pass (izin pemilik 2026-11-16, khusus cabang integrasi).
3. Setelah semua sub-fase di bawah selesai dan CI hijau: pemilik meninjau dan merevisi di cabang integrasi → revisi dikerjakan → satu PR `fase-14b-3c-integrasi` → `main`, di-merge hanya atas izin pemilik.
4. **Keputusan** visual, teks, skema, dan keamanan di tengah jalan: sesi memilih opsi rekomendasi (paling dekat mockup/rencana, paling sempit cakupannya), lalu mencatatnya di berkas sendiri `docs/status/keputusan-3c/<id>.md` (satu berkas per sub-fase, supaya PR tidak bentrok) dengan tangkapan layar; main chat menggabungkan ringkasannya ke [`docs/status/keputusan-3c.md`](../status/keputusan-3c.md). Pemilik meninjau semuanya saat revisi. Sesi tidak berhenti untuk bertanya, kecuali keputusan itu bisa merusak data atau keamanan sebelum ditinjau (mis. migrasi yang menghapus data): berhenti dan lapor.
5. **4 sesi tetap** (jalur) mengerjakan antreannya berurutan. Pemilik menyetujui penyimpangan dari aturan `CLAUDE.md` "satu sesi = satu sub-fase" khusus untuk alur ini. Laporan tetap per sub-fase: `docs/status/uji-14b-l/<id>/laporan.md`.

## Aturan per sub-fase (semua jalur)
- Mulai: `git fetch origin && git checkout -b fase-14b-<id>-<slug> origin/fase-14b-3c-integrasi`.
- Definisi sub-fase: `docs/design/rencana-14b-lanjutan.md` §5 dan baris rujukannya di `docs/design/rencana-14b.md`; mockup `docs/design/mockup-14b.html` sumber kebenaran.
- Uji bertahap (wajib): uji per berkas yang diubah, lalu vitest per folder dengan `--maxWorkers=2`, satu per satu; suite penuh = CI. Uji Electron per skenario, satu jendela, terang + gelap 1280, PNG di `docs/status/uji-14b-l/<id>/`. Maks. 3 sesi uji Electron bersamaan.
- Aturan lint token UI (lihat brief 3c sebelumnya): jalankan `design-tokens.test.ts`, `motion.test.ts`, `npm run lint` (apps/ui) sebelum push.
- Backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` hanya bila backend disentuh; migrasi baru → nomor berikutnya setelah yang terakhir di `main`/integrasi, catat di keputusan.
- PR `--base fase-14b-3c-integrasi`, judul `14b-L <id>: ...`. Tunggu CI dengan `gh pr checks <N> --watch --interval 60`; gagal → baca log, perbaiki akar (jangan longgarkan tes), push. Hijau → akhiri giliran dengan laporan singkat "PR N hijau". Main chat me-merge lalu mengirim "lanjut".
- Jangan merge sendiri. Jangan push ke `main`, tanpa force push; bentrok → `git merge origin/fase-14b-3c-integrasi`.
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

## Antrean jalur (berurutan; berkas dalam kurung = wilayah utama)

| Jalur | Sesi | Antrean |
|---|---|---|
| A Settings + keamanan | `l3-7b-cari` | L3.7b (PR 599) → L3.14 navigasi pane panjang (kit Settings) → L3.9 dialog Configure MCP (`access-section`) → L4.5 form MCP hanya di Connectors (`access-section`, bagian MCP `developer-section`) → L3.10 daftar kunci (`providers`/keys) → L3.12 pembuat aturan izin (`approvals-section`) → L3.13a simpan otomatis + PathPicker di Access, folder izin job, impor agent |
| B Halaman | `l4-4a-skills` | L4.4a → L4.4b Catalog/Waiting/Sources → L3.5 ToolList di Subagents + Skills & tools → L3.13b simpan otomatis + PathPicker di Plugins, Skills, Developer → L4.6 Knowledge (Memory + Skills & tools, tab Search dihapus) → L4.8 Catalog ringkas |
| C Chat | `l6-2-offline` | L6.2 → L5.7 buka berkas dari kartu Output (IPC `openPath`, hanya folder kerja/izin) → L7.3 virtualisasi thread → L5.2b pulihkan subagen/tugas latar/goal (kolom id pesan; migrasi tambah kolom saja) → **terakhir, setelah jalur lain selesai:** L7.2 sapuan motion |
| D Desktop + Tasks | `l5-5-jendela` | L5.5 → L3.15b Export PDF (Electron `printToPDF` lewat IPC) → L4.7b editor workflow + audit (Tasks) → L3.7c cari/filter daftar Tasks (Jobs/Workflows/Reminders) |

L4.7c (PR 600, sesi `l4-7c-activity`) selesai di batch 3c-5; sesinya ditutup setelah merge.

Urutan antarjalur yang harus dijaga:
- L4.5 (A) menyentuh `developer-section.tsx`: mulai setelah L4.4a (B) merge ke integrasi.
- L3.13a (A) dan L3.13b (B) berbagi pola simpan otomatis L2.4; jangan mengubah komponen bersama tanpa mencatat.
- L7.2 (C) paling akhir karena menyentuh banyak berkas.
- Hanya jalur C yang memegang `routes/chat.tsx`.

## Selesai bila
Semua antrean merge ke `fase-14b-3c-integrasi`, CI hijau pada PR integrasi → `main` (draf), `docs/status/keputusan-3c.md` lengkap. Lalu berhenti untuk revisi pemilik.
