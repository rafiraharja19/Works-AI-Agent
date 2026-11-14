# p14bl-l1-4-kode-galat

- **Judul:** 14b-L L1.4 Kode galat terstruktur
- **Branch:** `fase-14b-l1-4-kode-galat`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 2b (2026-11-15), setelah 11.2zc merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2 (aturan kerja), §5 L1.4, §6 baris 14b.12/84, §7 (ketergantungan); `docs/design/rencana-14b-l-paralel.md`.

Kerjakan: backend mengirim `code` stabil pada galat `budget_exceeded`, `interrupted`, `timeout`, `provider_unavailable`, `rate_limited`. Inventaris dulu kode yang sudah ada (termasuk `execution_uncertain` dari 11.2zc dan kode di `resume_response.py`/`pending_tool_calls.py`), tambah yang belum. Jangan ganti nama kode yang sudah dipakai UI (grep `apps/ui/src` untuk tiap kode). Dokumentasikan semua kode di `services/agent/docs/kode-galat.md` (kode, kapan muncul, HTTP/frame, contoh). Tes per kode. Hasil ini dipakai L2.7 (`describeError` di UI), jadi tabel dokumen harus lengkap.

Selesai bila: tes per kode lulus; `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal; laporan `docs/status/uji-14b-l/l1-4/laporan.md` (inventaris, kode baru, Belum/Tidak dicek); PR terbuka. Tanpa uji Electron.

Batas: `services/agent/**` (kode + tes + docs), laporan. Jangan sentuh `apps/ui` (L2.7).

**Titik berhenti (berhenti dan lapor ke main chat):** perlu migrasi; perlu mengganti nama kode yang dipakai UI; lebih dari 12 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR` sementara;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; banyak sesi berjalan bersamaan di berkas berbeda. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
