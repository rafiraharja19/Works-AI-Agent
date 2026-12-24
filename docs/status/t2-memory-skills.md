# T2a: halaman Memory dan dua baris sidebar
- Status: PR dibuka, menunggu `ci-ok` dan persetujuan pemilik atas screenshot
- Diperbarui: 2026-12-24 (worker Orca task_6fac700954ce, Sonnet 5.6)
- Branch / worktree: t2-memory-skills di `D:\Works-AI-Agent\t2-memory-skills`
- Keputusan koordinator: Memory digabung sebagai PR sendiri (T2a); isi Skills & tools menjadi PR berikutnya (T2b)
- Rencana disetujui: `docs/design/mockup-memory-skills.html`; pembanding PR: `docs/design/mockup-tasks-memory-skills-tanpa-tab.html`
- Bahan: `docs/design/audit-navigasi-halaman.md` §7 baris T2; N-1 sampai N-9 di `docs/design/works-design.md`

## Selesai
- `/memory`, `/memory/new`, `/memory/<id>` termasuk Suggested; sidebar Memory dan Skills & tools berangka; `/knowledge` tinggal pengalihan.
- Tautan, menu "Go to Memory" (Ctrl+3), dan hasil Search menunjuk Memory; usulan memori hanya diputuskan di Memory (Settings > Learning menautkan jumlahnya).
- Skrip baru `apps/desktop/test/t2-memory-interaksi.mjs` (56 cek); foto di `docs/design/screenshots/t2-memory/`.

## T2b (PR berikutnya: Skills & tools, Catalog, Sources)
- `routes/skills-tools.tsx` masih memakai segmented control Installed / Catalog / Waiting / Sources (belum memenuhi N-rules).
- Pengalihan memakai bentuk sementara `?tab=`. Bentuk akhir di mockup: `/skills-tools?section=waiting`, `/skills-tools/catalog[/x]`, `/skills-tools/catalog/sources`, `?type=plugin`, `/skills-tools/review/<type>/<name>`. Ubah `routes/knowledge.tsx` bersama rute itu.
- `components/knowledge/tools-card.tsx:45` masih menulis "waits for your approval in Knowledge, Tools."
- Usulan skill dari Learning masih di Settings > Learning; tujuan akhirnya Skills & tools › Waiting.

## Skrip e2e desktop yang masih memakai alamat atau teks lama (tidak dijalankan CI)
- Premisnya sudah hilang (halaman Knowledge bersegmen; bagian Memory-nya digantikan `t2-memory-interaksi.mjs`, bagian lain belum punya pengganti): `22u-knowledge`, `adopsi-17c`, `p11-2t2-tab-knowledge`, `l4-6-knowledge`, `l4-4a-skills-tools`, `l4-4b-catalog-waiting`.
- Masih memakai `#/knowledge` (tetap dialihkan) atau teks lama: `25c-1`, `32-7`, `desain-e1`, `desain-e2`, `e2e.mjs`, `p11-2t0`, `p11-2y`, `p27`, `switch`, `u22-panes-b`, `ui-sweep-scenarios`.
