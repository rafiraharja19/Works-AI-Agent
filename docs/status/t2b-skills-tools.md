# T2b: halaman Skills & tools tanpa tab
- Status: **selesai; PR [#1113](https://github.com/rafiraharja19/Works-AI-Agent/pull/1113) menunggu review.** Belum di-merge.
- Diperbarui: 2026-12-24 (worker Orca task_e0db8259a27d, Sonnet 5.6)
- Branch / worktree: `t2b-skills-tools` di `D:\Works-AI-Agent\t2b-skills-tools`
- Acuan: `docs/design/mockup-memory-skills.html` (rinci), `docs/design/mockup-tasks-memory-skills-tanpa-tab.html` (gaya), "Sesi 2" di `docs/status/t2-memory-skills.md`

## Selesai
- Daftar satu halaman, rincian, tambah, tinjau, Catalog dan Sources; alamat lama `?tab=` / `?item=` dialihkan. Usulan skill dari Learning masuk kotak Waiting. Inbox membuka halaman tinjau; tool dan plugin tanpa Approve langsung (keputusan pemilik 24 Desember 2026).
- Catalog berupa daftar ringkas; rincian ada di `/skills-tools/catalog/$item`. "Installed from the catalog" pindah ke rincian skill. Tambahan di luar mockup: kartu "Left in the catalog" di Sources.
- Pencarian Settings menemukan Plugins.
- Koreksi koordinator: jarak kotak cari ke kotak Waiting 40 px, label pemeriksaan tool berbahasa Inggris, isian folder katalog bergaris (`PathPicker`, komponen bersama).
- Lembar screenshot: `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/skills-gelap.png` dan `skills-terang.png`.

## Verifikasi
- Vitest `src/routes src/components text-sweep design-tokens primary-buttons`: 254 berkas, 2130 lulus. `tsc --noEmit` lulus; lint 0 error, 87 warning; `npm run build` exit 0.
- Tidak dijalankan: uji keyboard dan screen reader manual.

## Skrip desktop (`apps/desktop/test/`, data sementara, satu per satu)
Lulus: `l4-6-knowledge` 12/12, `p11-2t2-tab-knowledge` 44/44, `22u-knowledge` (hanya laporan), `l4-4a` 14/14, `l4-4b` 20/20, `l4-5-form-mcp` 10/10, `l4-8-catalog-ringkas` 16/16, `l3-13b` 14/14, `desain-e2`, `25c-1`, `u-inbox`, `t2-memory` (gagal sekali karena halaman app tidak ditemukan, lulus saat diulang).

Gagal, dicatat dan tidak diperbaiki. **Skrip tidak dijalankan di `main`**; kesimpulan "juga di `main`" berasal dari diff: layar yang diperiksa tidak diubah branch ini.

| Skrip | Hasil | Yang gagal |
|---|---|---|
| `p6-2-git` | 120/128 | Teks popover Branches/Worktrees di composer (8 kombinasi) |
| `l3-5-toollist` | 10/12 | Settings › Subagents: hitungan "1 of" |
| `revisi-3c-b` | 8/12 | R5 mencari "MCP servers" (kartunya kini "Connectors"); R6 grup tool terkunci di Subagents |
| `p8-4-inbox` | 10/13 | Baris Done tidak redup (opacity 1); Deny -> Done |
| `p8-4b-izin-job` | 11/12 | Teks "adds:" di kartu izin Inbox |
| `adopsi-17c` | 1/5 | Filter Type di Memory; berhenti sebelum langkah Add skill yang diubah branch ini, jadi langkah itu **belum teruji** |
| `p9-9b-permukaan` | 58/81 | CodeView diagram di chat dan log audit di Tasks, lalu skrip berhenti. Cek skill-diff dan katalog (bagian branch ini) yang sempat jalan lulus |

`l4-8` tidak lagi memeriksa tinggi halaman < 2400 px: baris Catalog kini dua baris teks.

## Fungsi lama yang belum punya tempat / celah
- Isian env untuk tool yang sudah aktif: API tidak menyediakan `env_set` (UI lama juga tidak).
- Connector yang tidak tersambung tidak muncul di daftar Connectors.
- Terlihat di screenshot, bukan dari branch ini: tombol "Not now" di Inbox 2 px lebih pendek; kepala Inbox dekat bilah atas.
