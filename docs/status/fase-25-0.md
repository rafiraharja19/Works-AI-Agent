# 25.0 Pensiun apple-design.md (KB-10)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-25 08:37 WIB (sesi Works UI / Antigravity)
- Branch / worktree: fase-25-0-pensiun-apple-design di D:\Works-AI-Agent\fase-25-0-pensiun-apple-design
- Langkah terakhir selesai: `desktop-commands.test.ts` dan `settings-panes.test.tsx` dipindah ke `works-design.md` Lampiran A (`A5`, `A3.1`); rujukan aktif di `apps/ui`, `apps/desktop`, root docs, dan `docs/` diperbarui ke `works-design.md`; `docs/design/apple-design.md` dihapus; typecheck, lint, Vitest terdampak, `@works/desktop`, dan `test_docs_sync.py` lulus
- Langkah berikutnya: menunggu `ci-ok` hijau dan izin merge pemilik
- Menunggu: izin merge pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md (§2 KB-10, §5 baris 25.0)
- Bahan: docs/design/works-design.md (§0, Lampiran A)

## Catatan
- Paritas tabel `works-design.md` Lampiran A (`A5` dan `A3.1`) terverifikasi identik dengan `apple-design.md` sebelum penghapusan.
- Rujukan sejarah di `docs/status/**`, log keputusan bertanggal di `works-design.md` A11, fase selesai di `docs/PLAN.md`, dan arsip rencana/audit/rilis/serah-terima dipertahankan apa adanya.
- Tanpa uji Electron karena tidak ada perubahan perilaku atau tampilan UI.
- Temuan lain: salinan live `~/.orca/bots/{works-planner,works-auditor,works-ui,works-debugger}/{SOUL,MEMORY}.md` di luar git perlu disinkronkan dari `docs/design/orca-bot-profiles.md` §3 oleh pemilik/Works Ops.
