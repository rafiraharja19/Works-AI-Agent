# Fase 26.5: UI kartu rahasia

- Status: ditahan
- Diperbarui: 2026-12-03 (sesi 9cfb1794, Sonnet)
- Branch / worktree: fase-26-5-kartu-rahasia (`.claude/worktrees/loving-visvesvaraya-e5149d`)
- Langkah terakhir selesai: backend `url`/`target`, kartu rahasia di chat, Inbox, dan transkrip, vitest; di-commit dan di-push
- Langkah berikutnya: sisa di bawah, dalam sesi baru (sesi ini sudah dua kali compact)
- Menunggu: main chat memecah sisa pekerjaan
- Rencana disetujui: baris 26.5 `docs/design/rencana-fase-25-34.md`
- Bahan: mockup `docs/design/mockup-fase-25-34.html` tab A2; `apps/ui/src/components/secret-card/`; `services/agent/tools_secret.py`; `services/agent/routers/secrets.py`
- Aturan khusus alur: nilai rahasia tidak boleh tersimpan di state chat, store, localStorage, atau log sesudah Save/Cancel; input dikosongkan sesudah dikirim; vitest membuktikan keduanya; screenshot terang/gelap wajib; jangan merge

## Sisa pekerjaan
1. Uji Electron nyata (data sementara `WORKS_DATA_DIR`, nilai palsu), terang dan gelap, lebar 720/1280/1920, chat dan Inbox.
2. Skrip Playwright/Electron menyimpan PNG semua keadaan ke `docs/design/screenshots/fase-26-5/` (`page.screenshot({ path })`); lihat maksimal 2 gambar skala 0,5, teks diverifikasi lewat `read_page`. Keadaan: menunggu (dengan dan tanpa tautan), Show, Replace, galat, Retry, tersimpan, batal. Kanal tanpa UI baru (K4).
3. Checklist §13 dan satu baris keputusan di Lampiran A §11 `docs/design/works-design.md` (2026-12-03).
4. Buka PR ke `main`, bind, baca CI, tawarkan Auto-fix; tunggu persetujuan pemilik atas screenshot; jangan merge.

## Sudah diverifikasi
- Backend (`run_offline_tests.py -k`): tools_secret 17, tool_activity 10, activity 20, ask_user 14, pending 39, tools_local 75 (1 skip), resume 75, chat 93; semua OK.
- UI: vitest `components/secret-card`, `activity/approval-row`, `activity/activity-group`, `components/inbox*` (6 berkas, 65 lulus, maxWorkers=2); sesudah perbaikan tipe fixture, `secret-card` 17 lulus; `tsc --noEmit` bersih; lint 0 galat (62 warning fast-refresh).
- Belum: tampilan nyata (Electron), suite UI penuh (CI).

## Keputusan pemilik (K1-K4, lewat main chat)
- K1: generik; tersimpan = ikon centang + "Saved as secret:nama"; batal = "Key not added."; jenis kunci tidak disebut.
- K2: judul "Works needs an API key"; tautan "Get a key at <host>" dari field `url` opsional tool `request_secret`: hanya https, dibatasi panjang, host tampil jelas, dibuka lewat jalur tautan eksternal app.
- K3: "secret:nama already has a value. Saving replaces it." dengan tombol "Replace" bergaya danger.
- K4: tidak ada UI desktop baru untuk permintaan dari kanal.

## Untuk ditunjukkan ke pemilik bersama screenshot
- Di Inbox, kartu rahasia disarangkan di dalam baris item; mockup tidak menggambar penempatan ini.
