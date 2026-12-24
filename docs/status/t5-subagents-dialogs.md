# T5: Subagents satu halaman, New team dan New bot tanpa segmen

- Status: ditahan
- Diperbarui: 2026-12-25 WIB (sesi 2, claude-sonnet-5-6 effort high)
- Branch / worktree: t5-subagents-dialogs di D:\Works-AI-Agent\t5-subagents-dialogs
- Langkah terakhir selesai: butir 2 (New team, New bot) dan peringatan isian belum disimpan di halaman profil Subagents. Vitest components/bots, subagents-section, settings-subagents-page, team-section, text-sweep, primary-buttons, design-tokens, a11y, dialog: 23 berkas, 355/355 lulus; typecheck lulus; eslint berkas berubah 0 galat (1 peringatan lama `react-refresh/only-export-components` di team-draft-review.tsx). Electron, screenshot, build, PR, dan CI belum dijalankan.
- Langkah berikutnya: sesi 3: Electron, screenshot, dan PR.
- Menunggu: koordinator menugaskan sesi berikutnya
- Rencana disetujui: docs/design/audit-navigasi-halaman.md §7 baris T5 dan catatan T6
- Bahan: docs/design/mockup-settings-tanpa-tab.html (hanya bagian Subagents, New team, New bot)
- Aturan khusus alur: satu commit dan push per butir, tes dulu, JANGAN merge; tidak ada tombol tab/segmen dan tidak ada cincin fokus baru

## Catatan

### Belum dikerjakan
Electron, screenshot, build, PR, CI.

### Butir 1: Subagents (selesai)
- Alamat: `?section=subagents&profile=<id>` (New profile: `profile=__new__`). `seg=settings` lama dibuang oleh normalisasi rute; `profile` tak dikenal dibuang.
- apps/desktop/test/22-sa-1-interaksi.mjs dan 22-sa-2-interaksi.mjs masih merujuk segmen lama dan label "Save profile"; periksa juga tombol "New profile" di 25b-18 dan 25c-1. Perbarui sebelum Electron.
- Meninggalkan halaman profil dengan isian belum disimpan kini bertanya dulu (`useUnsavedPrompt`). Menghapus profil tidak bertanya.

### Beda dari mockup
- Switch "Suggest new profiles" tidak dibuat: tidak ada pengaturannya di backend.
- Dipertahankan walau tidak digambar: description, tools, skills, ikon, ID, result length, default profile, batas lain, cari/filter (hanya bila lebih dari 5 profil), saran "Suggested by Works", Forget dismissed, Make default, Duplicate, banner "Subagents are turned off".
- Label simpan "Save changes" dan "Create profile" (keputusan koordinator).

### Butir 2: New team dan New bot (selesai)
- Langkah pertama: baris "Describe it instead" (hanya team) dan "Use a template" di atas isian manual. Langkah berikutnya punya Back di kepala jendela (`DialogHeader onBack`); isian bertahan.
- Sesuai mockup, langkah deskripsi dan daftar templat tidak lagi punya tombol Cancel (tutup lewat X atau Esc); "Stop drafting" tetap ada saat draf berjalan.
- Judul langkah: "Describe the team", "Choose a template".
- Menutup dialog New team/New bot dengan isian tetap tanpa peringatan (perilaku lama).
- Selector 35-6d-team-draft-interaksi.mjs sudah diganti, belum dijalankan; 35-6 dan 35-6e belum dijalankan.
