# T2a: halaman Memory dan dua baris sidebar
- Status: PR #1112 terbuka, **`ci-ok` merah** pada `e3cd04ac`; serah terima (batas 2 compact)
- Diperbarui: 2026-12-24 (worker Orca task_6fac700954ce, Sonnet 5.6)
- Branch / worktree: t2-memory-skills di `D:\Works-AI-Agent\t2-memory-skills`
- Keputusan koordinator: Memory digabung sebagai PR sendiri (T2a); isi Skills & tools menjadi PR berikutnya (T2b)
- Rencana disetujui: `docs/design/mockup-memory-skills.html`; pembanding PR: `docs/design/mockup-tasks-memory-skills-tanpa-tab.html`
- Bahan: `docs/design/audit-navigasi-halaman.md` §7 baris T2; N-1 sampai N-9 di `docs/design/works-design.md`

## Selesai
- `/memory`, `/memory/new`, `/memory/<id>` termasuk Suggested; sidebar Memory dan Skills & tools berangka; `/knowledge` tinggal pengalihan.
- Tautan, menu "Go to Memory" (Ctrl+3), dan hasil Search menunjuk Memory; usulan memori hanya diputuskan di Memory (Settings > Learning menautkan jumlahnya).
- Skrip baru `apps/desktop/test/t2-memory-interaksi.mjs` (56 cek); foto di `docs/design/screenshots/t2-memory/`.

## Serah terima: sisa pekerjaan T2a
PR: https://github.com/rafiraharja19/Works-AI-Agent/pull/1112 (run CI 51514799158). JANGAN merge.

1. Job `ui` merah, dari perubahan T2a: `src/lib/text-sweep.test.ts` (349 berkas lulus, 1 gagal; 2786 tes lulus, 1 gagal). Temuan tunggal: `X-02-case components/activity/activity-group.tsx:229: Open Memory`. Perbaiki teks atau daftar pengecualian sesuai aturan di tes itu, jalankan `rtk vitest run src/lib/text-sweep.test.ts` dari `apps/ui`, lalu cari teks "Open Memory" di tes dan skrip.
2. Job `desktop` merah: `terminal-pty-interaksi`, cek "kill: sesi, shell, dan ping mati; slot kembali" (`aktif=5 hidup=2412,4068`), didahului `AttachConsole failed` dari node-pty. T2a tidak menyentuh berkas terminal, jadi diduga flaky (belum dibuktikan). Jalankan ulang job; bila gagal lagi, bandingkan dengan CI `main` dan tanya koordinator.
3. Sesudah `ci-ok` hijau: perbarui tabel verifikasi di isi PR, lalu kirim `worker_done`.

Sudah lulus secara lokal (sebelum CI): typecheck, lint (0 error), Vitest berkas terkait, build UI, `t2-memory-interaksi` 56/56, `g2-menu` 18/18, unit desktop 89/89, `activity-interaksi` 100/100 (sebelum merge terakhir), `22-1a` 22/22 (sebelum perbaikan jarak). Suite Vitest UI penuh tidak dijalankan lokal; itu sebabnya temuan butir 1 baru muncul di CI.

Belum diperiksa: `audit-14b-c-activity.mjs`, `galeri-aktivitas.mjs`, keyboard saja dan pembaca layar, kontras, Restore serta keadaan memuat/gagal di Electron, build terpaket. `t2-memory-interaksi` tidak dijalankan ulang sesudah batas tunggunya dinaikkan ke 30 detik; satu kali flaky pada cek "0 memori: keadaan kosong" saat mesin sibuk.

Screenshot untuk pemilik (`docs/design/screenshots/t2-memory/`): `memory-light-1280`, `memory-dark-1280`, `memory-detail-light-1280`, `memory-cream-1280`. Menjalankan skrip Memory menulis ulang PNG itu.

## T2b (PR berikutnya: Skills & tools, Catalog, Sources)
- `routes/skills-tools.tsx` masih memakai segmented control Installed / Catalog / Waiting / Sources (belum memenuhi N-rules).
- Pengalihan memakai bentuk sementara `?tab=`. Bentuk akhir di mockup: `/skills-tools?section=waiting`, `/skills-tools/catalog[/x]`, `/skills-tools/catalog/sources`, `?type=plugin`, `/skills-tools/review/<type>/<name>`. Ubah `routes/knowledge.tsx` bersama rute itu.
- `components/knowledge/tools-card.tsx:45` masih menulis "waits for your approval in Knowledge, Tools."
- Usulan skill dari Learning masih di Settings > Learning; tujuan akhirnya Skills & tools › Waiting.

## Skrip e2e desktop yang masih memakai alamat atau teks lama (tidak dijalankan CI)
- Premisnya sudah hilang (halaman Knowledge bersegmen; bagian Memory-nya digantikan `t2-memory-interaksi.mjs`, bagian lain belum punya pengganti): `22u-knowledge`, `adopsi-17c`, `p11-2t2-tab-knowledge`, `l4-6-knowledge`, `l4-4a-skills-tools`, `l4-4b-catalog-waiting`.
- Masih memakai `#/knowledge` (tetap dialihkan) atau teks lama: `25c-1`, `32-7`, `desain-e1`, `desain-e2`, `e2e.mjs`, `p11-2t0`, `p11-2y`, `p27`, `switch`, `u22-panes-b`, `ui-sweep-scenarios`.
