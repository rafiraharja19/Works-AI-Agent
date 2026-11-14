# p14bl-l1-2-keadaan-sesi

- **Judul:** 14b-L L1.2 Keadaan sesi dari server
- **Branch:** `fase-14b-l1-2-keadaan-sesi`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 1 paralel (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` bagian 2 (aturan kerja), bagian 5 sub-phase ini, bagian 7 (ketergantungan); `docs/design/rencana-14b-l-paralel.md` (lajur dan batas berkas gelombang ini); `docs/design/apple-design.md`.

Kerjakan: Kerjakan L1.2 sesuai rencana: petakan lima data, endpoint `GET /api/conversations/l1-2/session-state` dari data yang sudah tersimpan. Data yang hanya di klien → **titik berhenti** dengan usulan skema. `EXPECTED_CONTRACT_SHA256` + `docs/api-endpoints.md` diperbarui. Tanpa uji Electron (slot Electron dipakai sesi lain); uji Electron dilakukan di sub-phase yang memakai komponen ini. Laporan `docs/status/uji-14b-l/l1-2/laporan.md`.

Batas: router baru + registrasi, store terkait (baca saja bila bukan miliknya), tes, `test_route_inventory.py`. Jangan sentuh `resume_response.py`, `pending_tool_calls.py` (11.2zc).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup dan laporan L0; migrasi; berkas di luar batas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- migrasi baru: berhenti dan minta nomor ke main chat (beberapa sesi backend berjalan paralel);
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin: L1 dan L2 mulai bersamaan dengan sisa gerbang P11, L0.5–L0.7 paralel. Banyak sesi berjalan bersamaan di berkas berbeda; uji Electron paling banyak 3 sesi bersamaan. Mockup (`docs/design/mockup-14b.html`) adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
