# T2 sesi 1: halaman Memory dan dua baris sidebar
- Status: berjalan
- Diperbarui: 2026-12-24 (sesi 9317f468, Sonnet 5.6)
- Branch / worktree: t2-memory-skills di `D:\Works-AI-Agent\t2-memory-skills`
- Langkah terakhir selesai: langkah 3 dari 5 (`efc5871e`)
- Langkah berikutnya: langkah 4 (alamat lama) lalu langkah 5 (usulan memori keluar dari Settings)
- Menunggu: main chat memecah sisa pekerjaan (batas 2 kali compact tercapai)
- Rencana disetujui: `docs/design/mockup-memory-skills.html`
- Bahan: `docs/design/audit-navigasi-halaman.md` §7 baris T2; N-1 sampai N-9 di `docs/design/works-design.md`
- Aturan khusus alur: tes dulu, satu commit per langkah, backend tidak diubah, jangan buka PR di sesi 1

## Catatan

### Selesai
1. `0ddbd40e`: jejak halaman (`components/trail.tsx`) dan peringatan belum disimpan (`hooks/use-unsaved-prompt.ts`) dipakai bersama.
2. `78a9b322`: `/memory`, `/memory/new`, `/memory/<id>`, termasuk Suggested di puncak daftar.
3. `efc5871e`: sidebar Memory dan Skills & tools berangka (juga rail); `/skills-tools` halaman sendiri berisi tampilan lama; `/knowledge` tinggal pengalihan; `memory-tab.tsx` dihapus (tesnya pindah ke `routes/memory.test.tsx`).

Verifikasi pada `efc5871e`: 11 berkas Vitest terkait 147 tes (144 lulus pada jalan bersama; 3 tes sumber yang masih menunjuk `knowledge.tsx` diperbaiki lalu 2 berkasnya lulus 24/24), typecheck lulus, `npm run lint` 0 error (87 warning), `npm run build` lulus. Electron, screenshot, CI: belum (tanpa PR).

### Sisa langkah 4 (tautan lama masih jalan lewat pengalihan)
Semua di `apps/ui/src/` kecuali disebut lain.
- `components/activity/activity-group.tsx:229`: "Open Knowledge" menjadi "Open Memory", hash `#/memory` (tes `activity-group.test.tsx`).
- `components/chat-history-search-modal.tsx:204`: hasil memori membuka `/memory/$id`; id = `conversationId` tanpa awalan `memory:`. Sekarang berhenti di daftar.
- `components/inbox-page.tsx:28`: tautan ke `/skills-tools` (`tab: waiting|installed`); cek apakah Inbox memuat usulan memori, bila ya ke `/memory?section=suggested`. Tes `inbox-decisions.test.tsx`, `pages.test.tsx`.
- `lib/desktop-commands.ts`, `routes/__root.tsx:64`, `apps/desktop/src/app-commands.json:8`: `go-knowledge` menjadi `go-memory`, "Go to Memory", tujuan `/memory` (Ctrl+3).
- `apps/desktop/test/g2-menu-interaksi.mjs:122`: hash `#/memory`.
- `components/settings/browser-section.tsx:114` ("Knowledge › Skills & tools"), `developer-section.tsx:187` ("in Knowledge, Catalog").
- Komentar `components/workspace/workspace-provider.tsx:70`.

### Sisa langkah 5
`components/settings/learning-card.tsx`: hapus cabang usulan memori (sekarang tampil di dua tempat: Settings dan Memory, dengan teks alasan yang tersalin di `components/knowledge/memory-suggestions.tsx`). Sisakan usulan skill, pengaturan, "Learned recently", dan satu tautan berangka ke `/memory?section=suggested`. Tes `learning-card.test.tsx`.

### Sesi 2 (Skills & tools, Catalog, Sources)
- `routes/skills-tools.tsx` masih memakai segmented control Installed / Catalog / Waiting / Sources (belum memenuhi N-rules).
- Pengalihan memakai bentuk sementara `?tab=`. Bentuk akhir di mockup: `/skills-tools?section=waiting`, `/skills-tools/catalog[/x]`, `/skills-tools/catalog/sources`, `?type=plugin`, `/skills-tools/review/<type>/<name>`. Ubah `routes/knowledge.tsx` bersama rute itu.

### Sesi 3 (Electron, screenshot, PR)
- Skrip e2e desktop masih memakai hash atau teks lama: `22u-knowledge-interaksi.mjs`, `25c-1-*`, `adopsi-17c`, `activity-interaksi.mjs`, `audit-14b-c-activity.mjs`, `galeri-aktivitas.mjs`, `desain-e1/e2`, `e2e.mjs`, `l3-*` di `apps/desktop/test/`.

### Fungsi lama yang belum punya tempat
- Semua fungsi tab Memory lama sudah ada di halaman baru (cari, saring jenis, tambah, ubah, bobot, hapus, pulihkan, lencana keadaan, "match", tampilkan lebih banyak).
- Usulan skill dari Learning masih di Settings > Learning; tujuan akhirnya Skills & tools › Waiting (sesi 2).
