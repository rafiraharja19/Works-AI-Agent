# Fase 22.0: perbaikan dokumen status
- Status: menunggu pemilik (PR #665 ke `main` dibuka, belum di-merge)
- Diperbarui: 2026-11-17 (sesi ed6a0de3, Haiku 5.5)
- Branch / worktree: fase-22-0-dokumen-status di D:/VSCode/Works-AI-Agent/.claude/worktrees/fase-22-0-dokumen-status-0b035d
- Langkah terakhir selesai: empat dokumen disamakan dengan kode; `test_docs_sync` 4/4; suite penuh 5117 tes 0 gagal; PR #665 dibuka
- Langkah berikutnya: setelah pemilik mengizinkan merge PR 22.0 dan CI hijau, gelombang GC1 (14c-1, AS-40)
- Menunggu: izin pemilik untuk merge PR 22.0
- Rencana disetujui: docs/design/rencana-fase-22.md (§5 "22.0")
- Bahan: tidak ada
- Aturan khusus alur: hanya dokumen, tanpa kode; PR dokumen dilewati CI (`paths-ignore`); merge hanya dengan izin pemilik

## Catatan
- Bukti Fase 15 ada di PLAN §8 (tabel status, "Rilis 1.5.0 ☑") dan commit `5152b803`. Rencana §8 (cadangan) tidak memuat bukti itu; catatan di rencana §5 "22.0" yang menunjuk §8 rencana tidak akurat. Yang dipakai: PLAN §8.
- `parity.md`: baris 1–16 ✅ dengan sub-fase penutup dari kolom "Sub-fase" yang dicek ke PLAN §8 (15.1 untuk 1–3, 15.2 untuk 4–5, 15.3 untuk 6–7, 15.4 untuk 8–10, 15.5 untuk 11–13, 15.6 untuk 14, 15.7 untuk 15, 15.8 untuk 16). Baris 17 (Fase 17) tetap ❌. Judul kolom diubah menjadi "Status Works".
- `providers.md`: "Belum" yang masih benar: `generate_image` dan `generate_speech` memanggil `client.models.generate_content` langsung; unggah file hanya Gemini. Pemanggil one-shot sudah lewat `generate_once`.
- `apple-design.md`: §3.2 memakai urutan kode Globe · Folder · Terminal · ⋯ · Session rail; §10 butir 4 mengganti wizard `#/setup` dengan `SetupBanner` (wizard dihapus di `ff75cfdd`).
- Lapisan Fase 22U di tabel PLAN ditulis "Permukaan"; rencana tidak menyebut lapisannya. Perlu dikonfirmasi pemilik bila berbeda.
- Tes: worktree tidak punya venv, jadi `run_offline_tests.py` dijalankan dengan `D:/VSCode/Works-AI-Agent/services/agent/.venv`.
