# Fase 25b.12 Pratinjau kode dan aktivitas ringkas
- Status: selesai (menunggu merge main chat setelah 25b.0)
- Diperbarui: 2026-12-02 (sesi fase-25b-12, Sonnet 5.5)
- Branch / worktree: fase-25b-12-pratinjau-kode di D:/Works-AI-Agent/fase-25b-12-pratinjau-kode
- Langkah terakhir selesai: kode, tes, uji Electron terang+gelap 720/1280 (code preview), PR dibuka
- Langkah berikutnya: merge oleh main chat setelah CI hijau
- Menunggu: main chat (merge)
- Rencana disetujui: docs/design/rencana-fase-25-34.md baris 25b.12

## Catatan
- `code-preview-panel.tsx`: bar `h-9`, "Preview" 13/500 (`text-callout font-medium`), Reload/Close pakai `Button` plain sm (warna `--code-fg`), keterangan `text-caption` tanpa `opacity-70` (warna `--code-fg`/70).
- `activity-compact.tsx`: baris 13 (`activity-text`), gap 8, tinggi min 26, target mono 12 `text-foreground`, chevron ChevronRight/ChevronDown (tanpa rotasi), anak garis kiri 0,5 px + mono 12.
- Tidak dikerjakan: tombol "Open" pada bar pratinjau (belum ada fungsinya; menambah aksi baru di luar batas irisan). Chevron memakai `icon-sm` 14 px, bukan 11 mockup, karena lint `class-tokens` hanya mengizinkan 14/16/20.
- Uji Electron: seed dan data di folder Temp (`seed_ui_audit.py` menolak data dir di dalam repo). Foto: `fase-25b-12-assets/`. Activity compact hanya tampil saat giliran berjalan (streaming), tak bisa di-seed statis; dicakup tes jsdom.

## Ukur piksel vs mockup (cpv, actc), 2026-12-02
Skrip: `apps/desktop/test/25b-12-pratinjau-kode-ukur.mjs` (Electron nyata, terang+gelap, 720 dan 1280, toleransi 0,5 px). Bukti: `docs/status/fase-25b-12-assets/mockup-*.png`, `app-*.png`, `ukur.json`. Aktivitas ringkas hanya tampil saat giliran berjalan, jadi diukur dari DOM berkelas persis komponen yang dipasang di halaman app (CSS bundel asli), bukan keluaran React.

Cocok (≤0,5 px): tinggi bar 36, padding bar, gap 8, font bar 13/500, font keterangan 11 dan padding-nya; baris aktivitas tinggi 26, gap 8, font 13, warna baris, target mono 12 berwarna teks.

Beda yang butuh keputusan (di luar irisan atau mockup bertentangan dengan token):
1. (diputuskan pemilik: pertahankan app, 2026-12-02) Tombol: mockup `.btn.sm` 26,8 px tinggi, font 13, warna `--link`; `Button` sm app 28 px, font 12 (token), warna code-fg. Mengikuti mockup berarti mengubah `Button`.
2. (diputuskan pemilik: pertahankan app, 2026-12-02) Di bawah 768 px tinggi tombol 40 px: aturan sentuh global `styles.css` (`[data-chat-page] button`), bukan irisan ini.
3. (diputuskan pemilik: pertahankan app, 2026-12-02) Warna bar/keterangan: panel berada di permukaan kode bertema (`--code-bg`/`--code-fg`), mockup memakai warna halaman (fg/muted/link) tanpa tema kode. Alpha keterangan app 0,7 vs mockup muted 0,75 (terang) / 0,6 (gelap).
4. (diputuskan pemilik: pertahankan app, 2026-12-02) Chevron lebar 14 px vs 10 px mockup: aturan lint ikon hanya mengizinkan 14/16/20.
