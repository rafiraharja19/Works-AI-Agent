# 22U U-knowledge: Knowledge satu halaman
- Status: selesai
- Diperbarui: 2026-11-19 (sesi worktree fase-22u-knowledge, Sonnet 5.5)
- Branch / worktree: claude/fase-22u-knowledge-b61a69 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-knowledge-b61a69
- Langkah terakhir selesai: kode, vitest knowledge+routes hijau (45 tes), typecheck dan eslint bersih, uji Electron nyata terang+gelap 720/1280/1920 (hasil.json + tangkapan layar di docs/status/komparasi/bukti/22u-knowledge/), baris §11.; PR #692 merge ke main (2026-11-19)
- Langkah berikutnya: tunggu ci-ok hijau; merge hanya dengan izin pemilik.
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (bagian 22U, baris U-knowledge)
- Aturan khusus alur: berkas irisan = `routes/knowledge.tsx`, `routes/skills-tools.tsx`, `components/knowledge/*`.

## Catatan
- Berkas di luar daftar irisan yang tersentuh (laporkan di PR): `components/settings/plugins-section.tsx` (form dan baris antrean plugin dipisah agar Waiting satu daftar; tidak ada irisan lain yang memilikinya) dan `routes/tabs-toolbar.test.tsx`.
- Keputusan visual yang tidak ditetapkan rencana (dipilih rekomendasi; DISETUJUI pemilik apa adanya 2026-11-19): (1) "Add…" = menu Skill…/Plugin… yang membuka dialog berisi formulir; (2) sub-tab Installed/Catalog/Waiting/Sources = segmen `pane` kedua di dalam halaman, di bawah toolbar; (3) lencana usulan tunggal = jenis (Skill/Tool/Plugin), sisanya teks abu; (4) kolom cari Memory memakai `ListToolbar` dengan filter Type dan tombol Add memory di kanan; (5) nama tool ramah tampil di font mono bawaan `ToolList` (komponen bersama, di luar irisan); id mentah ada di rincian.
