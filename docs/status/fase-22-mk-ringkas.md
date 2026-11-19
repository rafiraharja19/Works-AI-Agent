# 22-mk Models & keys ringkas: audit, mockup, usulan rencana
- Status: menunggu merge oleh main chat (semua keputusan pemilik sudah masuk)
- Diperbarui: 2026-11-19 (sesi worktree, Sonnet; revisi ke-2 setelah jawaban pemilik)
- Branch / worktree: claude/fase-22-mk-ringkas-mockup-87ff05 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-mk-ringkas-mockup-87ff05
- Langkah terakhir selesai: audit, mockup, usulan 22.2-r; revisi 2026-11-19 mengikuti 7 jawaban pemilik (model dikelompokkan per provider, grup terlipat, Show all per grup, cari membuka grup otomatis); aturan grup bawaan (total ≤ 8 semua terbuka, selain itu grup pertama; urutan = kartu Providers) disetujui dan dipasang di mockup, tangkapan layar 3 model diganti; baris §11 apple-design ditulis
- Langkah berikutnya: main chat merge PR 705, lalu brief 22.2-r (G3)
- Menunggu: merge oleh main chat
- Rencana disetujui: bentuk pane disetujui pemilik 2026-11-19; docs/design/rencana-fase-22.md (baris 22.2-r, G3/G4)
- Bahan: docs/design/audit-models-keys-ringkas.md, docs/design/mockup-fase-22.html (tab Settings › Models & keys), docs/status/komparasi/bukti/22-mk-mockup/

## Catatan
- Keputusan pemilik 2026-11-19 (dari sesi pemberi tugas): satu kartu Models dengan baris + accordion (satu terbuka); segmented control Providers & models / Roles / API keys; API keys satu kartu per kegunaan, "Add another key" dan `secret:` di "Advanced", token Telegram hanya di Remote; kolom cari selalu ada.
- Hanya dokumen dan mockup; tidak ada kode aplikasi. Angka tinggi "sekarang" di audit adalah estimasi dari kelas CSS; angka "usulan" diukur di mockup (Edge headless). 22.2-r mengukur ulang di Electron.
- Temuan di luar tugas: `Add provider` tertulis `secondary` di `providers-section.tsx:141` padahal §11 menyebutnya primary (M-6); `primary-buttons.test.ts` tidak menangkapnya.
- Mockup bisa dibuka dengan parameter hash untuk keadaan tertentu, mis. `#bare=1&seg=pm&w=720&theme=dark&mcount=25` (dipakai untuk tangkapan layar).
