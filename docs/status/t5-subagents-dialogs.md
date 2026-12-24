# T5: Subagents satu halaman, New team dan New bot tanpa segmen

- Status: ditahan
- Diperbarui: 2026-12-25 WIB (sesi 1b, claude-sonnet-5-6 effort high)
- Branch / worktree: t5-subagents-dialogs di D:\Works-AI-Agent\t5-subagents-dialogs
- Langkah terakhir selesai: butir 1 (Subagents satu halaman) selesai; Vitest subagents-section 34/34, settings-subagents-page 1/1, settings-panes + settings-index + text-sweep + primary-buttons + design-tokens 241/241, typecheck dan eslint berkas berubah lulus. Electron, screenshot, a11y, build, PR, dan CI belum dijalankan.
- Langkah berikutnya: butir 2 (New team dan New bot), lalu Electron, screenshot, dan PR.
- Menunggu: koordinator menugaskan sesi berikutnya
- Rencana disetujui: docs/design/audit-navigasi-halaman.md §7 baris T5 dan catatan T6
- Bahan: docs/design/mockup-settings-tanpa-tab.html (hanya bagian Subagents, New team, New bot)
- Aturan khusus alur: satu commit dan push per butir, tes dulu, JANGAN merge; tidak ada tombol tab/segmen dan tidak ada cincin fokus baru

## Catatan

### Belum dikerjakan
Butir 2-5, Electron, screenshot, a11y, build, PR, CI.

### Butir 1: Subagents (selesai)
- Alamat: `?section=subagents&profile=<id>` (New profile: `profile=__new__`). `seg=settings` lama dibuang oleh normalisasi rute; `profile` tak dikenal dibuang.
- apps/desktop/test/22-sa-1-interaksi.mjs dan 22-sa-2-interaksi.mjs masih merujuk segmen lama dan label "Save profile"; periksa juga tombol "New profile" di 25b-18 dan 25c-1. Perbarui sebelum Electron.
- Isian form profil yang belum disimpan hilang tanpa tanya saat Escape, Cancel, atau jejak (sama seperti menutup baris sebelumnya).

### Beda dari mockup
- Switch "Suggest new profiles" tidak dibuat: tidak ada pengaturannya di backend.
- Dipertahankan walau tidak digambar: description, tools, skills, ikon, ID, result length, default profile, batas lain, cari/filter (hanya bila lebih dari 5 profil), saran "Suggested by Works", Forget dismissed, Make default, Duplicate, banner "Subagents are turned off".
- Label simpan "Save changes" dan "Create profile" (keputusan koordinator).

### Butir 2: New team dan New bot (belum ada tes)
- components/bots/create-team-modal.tsx (mode manual/describe/template, SegmentedControl "How to create the team") dan create-bot-modal.tsx (mode manual/template, "How to create the bot").
- Mockup, fungsi dialog(): langkah pertama berisi baris cara ("Describe it instead" hanya team, "Use a template") di atas isian manual; langkah berikutnya punya tombol Back di kepala jendela.
- Pertahankan semua isian New bot (avatar, foto, Team, role, kebijakan) dan pilihan Team di langkah template.
- template-gallery.tsx menerima prop modeSwitch; team-draft memakai prop yang sama.
- Cari pola peringatan tutup-dengan-isian yang sudah ada (confirmAction di lib/confirm).
- Jangan sentuh components/bots/team-list.tsx (wilayah 36.0h).
