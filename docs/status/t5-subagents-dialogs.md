# T5: Subagents satu halaman, New team dan New bot tanpa segmen

- Status: ditahan
- Diperbarui: 2026-12-25 01:25 WIB (sesi 9839c3b6, claude-sonnet-5-6 effort high)
- Branch / worktree: t5-subagents-dialogs di D:\Works-AI-Agent\t5-subagents-dialogs
- Langkah terakhir selesai: tes butir 1 ditulis (merah: 21 lulus, 13 gagal dari 34), branch sudah di origin/main cb81c1c3. Belum ada kode sumber yang berubah.
- Langkah berikutnya: implementasi butir 1 di apps/ui/src/components/settings/subagents-section.tsx, lalu butir 2-5.
- Menunggu: koordinator menugaskan sesi lanjutan (berhenti karena aturan tugas: compact pertama sebelum butir 5)
- Rencana disetujui: docs/design/audit-navigasi-halaman.md §7 baris T5 dan catatan T6
- Bahan: docs/design/mockup-settings-tanpa-tab.html (hanya bagian Subagents, New team, New bot)
- Aturan khusus alur: satu commit dan push per butir, tes dulu, JANGAN merge; tidak ada tombol tab/segmen dan tidak ada cincin fokus baru

## Catatan

### Belum dikerjakan
Butir 1-5 seluruhnya. Belum ada gerbang lain (text-sweep, primary-buttons, design-tokens, a11y, typecheck, eslint, build), Electron, screenshot, lembar gambar, PR, atau CI. Tes pertama ditulis pada panggilan alat ke-16 atau ke-17, sedikit lewat batas 15.

### Butir 1: Subagents
Tes di subagents-section.test.tsx adalah spesifikasinya. Yang perlu dikerjakan:
- Hapus Segment, SEGMENT_KEY, readSegment, writeSegment, SegmentBar (sessionStorage `works.subagents-segment`). Alamat lama `seg=settings` tidak perlu pengalihan lain: validateSearch sudah membuang `seg`.
- Satu halaman, grup "Profiles", "How they run" (SubagentsSettingsCard, form dan "Save settings" tetap), "More" (Import, Restore, Forget).
- Profil dan New profile jadi halaman berjejak: parameter `profile` di validateSearch dan effect normalisasi routes/settings.tsx, SubagentsTrail di sebelah TeamsTrail/ProviderTrail (pola teams-nav.tsx), Escape kembali ke daftar, `profile` tak dikenal dibuang dari alamat.
- Daftar: 5 pertama + "Show all N"; cari dan filter (ui Select "Show profiles") hanya bila lebih dari 5; tag "Off"; switch pindah ke halaman profil; Make default, Duplicate, Delete di halaman profil.
- Halaman profil: grup "Limits" (Time limit, Steps, Result length) terlihat; ID, ikon, Skills di balik "Advanced".
- Jebakan: tes peringatan masih menunggu teks "2 profiles" walau toolbar tidak tampil. Tes juga masih memakai label "Save profile" (mockup: "Save changes"); pilih satu dan samakan.
- Pakai CARD_LINE / CardButton dari components/kit.tsx atau Row untuk baris kartu (PR #1126 sudah di main).
- Berkas komponen baru harus didaftarkan di lib/settings-index.ts.
- apps/desktop/test/22-sa-1-interaksi.mjs dan 22-sa-2-interaksi.mjs masih merujuk segmen lama; periksa juga tombol "New profile" di 25b-18 dan 25c-1.

### Keputusan sementara, perlu diketahui koordinator
- Switch "Suggest new profiles" ada di mockup tetapi tidak punya pengaturan di backend. Tidak dibuat (butuh perubahan backend/skema).
- Fitur yang tidak digambar mockup dipertahankan: description, tools, skills, ikon, ID, result length, default profile, batas lain, cari/filter, saran "Suggested by Works", Forget dismissed, Make default, Duplicate, banner "Subagents are turned off".

### Butir 2: New team dan New bot (belum ada tes)
- components/bots/create-team-modal.tsx (mode manual/describe/template, SegmentedControl "How to create the team") dan create-bot-modal.tsx (mode manual/template, "How to create the bot").
- Mockup, fungsi dialog(): langkah pertama berisi baris cara ("Describe it instead" hanya team, "Use a template") di atas isian manual; langkah berikutnya punya tombol Back di kepala jendela.
- Pertahankan semua isian New bot (avatar, foto, Team, role, kebijakan) dan pilihan Team di langkah template.
- template-gallery.tsx menerima prop modeSwitch; team-draft memakai prop yang sama.
- Cari pola peringatan tutup-dengan-isian yang sudah ada (confirmAction di lib/confirm).
- Jangan sentuh components/bots/team-list.tsx (wilayah 36.0h).
