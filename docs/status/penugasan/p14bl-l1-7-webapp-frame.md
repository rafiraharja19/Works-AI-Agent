# p14bl-l1-7-webapp-frame

- **Judul:** 14b-L L1.7 WebAppFrame Electron
- **Branch:** `fase-14b-l1-7-webapp-frame`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 2b (2026-11-15), setelah L1.6 merge (`main.mjs`)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L1.7, §7; `docs/design/rencana-14b.md` §14b.10d (baris 10d-1 dan 10d-2: CSP, berkas, kriteria); `docs/design/rencana-14b-l-paralel.md`.

Kerjakan berurutan:
1. Tes merah dulu: e2e Electron membuktikan iframe web-app menjalankan skrip inline (pesan balik terkirim).
2. Dokumen iframe terpisah `app://works/webapp-frame.html` dengan CSP sendiri: `script-src 'unsafe-inline'`, `connect-src 'none'`, `img-src data: blob:`, `form-action 'none'`, `frame-ancestors 'self'`.
3. HTML artifact dikirim lewat `postMessage` dan ditulis ke dokumen.
4. Tetap `sandbox="allow-scripts"` tanpa `allow-same-origin`; CSP aplikasi utama tidak berubah.
5. 10d-2: jalur remote web (header CSP dari FastAPI) disamakan, dengan tes header.

Uji Electron nyata (1 slot). e2e: skrip jalan, tinggi dilaporkan, akses ke induk/jaringan/navigasi atas tetap gagal. Unit: CSP dokumen utama tanpa `unsafe-inline`.

**Titik berhenti: tinjauan keamanan ulang oleh pemilik.** Tulis tinjauan (ancaman, mitigasi, yang diuji) di `docs/status/uji-14b-l/l1-7/laporan.md` dan buka PR.

Batas: `apps/desktop/src/csp.mjs`, protokol `app://` di `apps/desktop/src/main.mjs`, berkas `webapp-frame.html` baru, `apps/ui/src/components/chat/chat-artifact-webapp.tsx` (hanya mekanisme muat; tampilan = L5.6), header CSP di `services/agent`, `apps/desktop/test/e2e.mjs`, `units.test.mjs`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks; CSP aplikasi utama perlu diubah; berkas di luar batas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. L1.7 membuat widget web-app interaktif berjalan di Electron; tampilannya menyusul di L5.6. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
