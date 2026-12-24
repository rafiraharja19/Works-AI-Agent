# T5: Subagents satu halaman, New team dan New bot tanpa segmen

- Status: ditahan
- Diperbarui: 2026-12-25 WIB (sesi 3, claude-sonnet-5-6 effort high; sesi berhenti di batas 2 kali compact)
- Branch / worktree: t5-subagents-dialogs di D:\Works-AI-Agent\t5-subagents-dialogs
- Langkah terakhir selesai: build, PR #1130, Electron, screenshot gelap dan terang, dan perbaikan tiga cacat yang terlihat.
- Langkah berikutnya: pastikan `ci-ok` PR #1130 hijau pada SHA terakhir (`rtk gh pr checks 1130`), lalu pemilik melihat screenshot. JANGAN merge tanpa persetujuan.
- Menunggu: persetujuan screenshot oleh pemilik
- Rencana disetujui: docs/design/audit-navigasi-halaman.md §7 baris T5 dan catatan T6
- Bahan: docs/design/mockup-settings-tanpa-tab.html (hanya bagian Subagents, New team, New bot)
- Aturan khusus alur: satu commit dan push per butir, tes dulu, JANGAN merge; tidak ada tombol tab/segmen dan tidak ada cincin fokus baru

## Catatan

### Sesi 3: Electron, screenshot, PR
- PR: https://github.com/rafiraharja19/Works-AI-Agent/pull/1130
- Skrip: `node apps/desktop/test/t5-subagents-interaksi.mjs <folderKeluaran>` (gelap/terang × 1280/720, 52 screenshot). Jalan terakhir exit 0 tanpa kegagalan. Catatan "info terpotong ['']" di daftar/pengaturan/lainnya adalah elemen tanpa teks (belum dipastikan elemen apa).
- 22-sa-1 dan 22-sa-2 disesuaikan ke UI baru, keduanya exit 0 tanpa kegagalan. Pemeriksaan lama untuk segmen diingat, menu baris/pane "More actions", dan ukuran pane dibuang.
- Lembar (tidak di-commit): `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/subagents-gelap.png` dan `subagents-terang.png`.
- Cacat diperbaiki (tes dulu): garis saran "Suggested by Works" kini menjorok; input berkas tersembunyi Import tidak lagi membuat seluruh layout bisa tergulir (`FilePickButton` diberi `relative`); chip awal New team yang terpilih kini terbaca (cacat ini sudah ada di main).
- Terlihat, tidak diubah: swatch warna avatar New bot menyisakan satu di baris kedua (sudah ada di main); baris "Make default" dan "Duplicate profile…" tidak punya tombol/chevron terlihat.

### Belum dijalankan
- Skrip Electron 35-6, 35-6d, 35-6e (selector 35-6d sudah diganti sesi 2).
- Skrip 25b-18 dan 25c-1; tombol "New profile" masih ada di kode, skripnya sendiri tidak diuji.
- Typecheck lokal tidak diulang setelah perbaikan chip (diserahkan ke CI). Suite penuh diserahkan ke CI.

### Butir 1: Subagents (selesai)
- Alamat: `?section=subagents&profile=<id>` (New profile: `profile=__new__`). `seg=settings` lama dibuang oleh normalisasi rute; `profile` tak dikenal dibuang.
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

### Sesi 4: tujuh koreksi tampilan (7d4b1cef)
- Show all, kepala grup ToolList, garis `paneNumber`, Advanced di kartu Limits, `TEAM_STARTERS` dihapus, "Choose photo" di bawah swatch, kartu templat gaya baru.
- Lokal: Vitest terdampak 285/285, typecheck, eslint (0 error), build, skrip Electron T5 0 gagal. `subagents-dekat.png` ada di folder lembar. Perakit lembar tidak tersimpan; lembar dirakit ulang dengan PIL.
