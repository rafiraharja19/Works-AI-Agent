# 14b 8.2a Nav Settings (5C)

- Status: menunggu pemilik
- Diperbarui: 2026-11-10 (sesi p8-2a-nav-settings, claude-haiku-5-5)
- Branch / worktree: fase-14b-p8-2a-nav-settings di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-p8-2a-nav-settings-5a9153 (dari origin/main e67a1aad)
- Langkah terakhir selesai: baca brief, baca nav `docs/design/mockup-14b-spec/settings.md` baris 158-181, cek pane lama di `apps/ui/src/routes/settings.tsx`
- Langkah berikutnya: menunggu keputusan main chat soal dua pane lama tanpa tempat di nav mockup (lihat Catatan)
- Menunggu: keputusan main chat/pemilik
- Rencana disetujui: brief di `origin/fase-14b-g5a-catatan:docs/status/penugasan/p8-2a-nav-settings.md`
- Bahan: `docs/design/mockup-14b-spec/settings.md`
- Aturan khusus alur: berhenti sebelum kode nav diubah (titik berhenti brief terpicu); tidak ada PR dibuka

## Catatan

Titik berhenti brief terpicu: pane lama tidak punya tempat di nav mockup.

Pane lama di `settings.tsx` (15 item) vs nav mockup (brief):
- Cocok: Appearance, Models (`models`), Usage (`usage`, = "Usage & budget"), Personal, Approvals, Access, Subagents, Browser & vault, External agents (= "Coding agents"), Remote, Data (= "Data & backups"), Diagnostics, Developer.
- Tanpa tempat: **Plugins & skills** (`plugins`, PluginsSection: "Add a plugin", "Waiting for approval", "Installed plugins"). Mockup tidak punya item ini. Kandidat: Connectors (belum jelas, brief tidak memetakan pane untuk Connectors). Deep link `section=plugins` dipakai `browser-section.tsx:104`.
- Tanpa tempat: **Desktop** (`desktop`, desktopOnly, DesktopSection: "Desktop app", "Maintenance", "Privacy"). Mockup tidak punya item Desktop. Notifications di mockup (General) tidak ada pane di Works.

Item mockup tanpa pane di Works (brief: jangan dibuat): Notifications, Automations (dan isinya dipindah dari Subagents/Approvals di 8.2e), Connectors.

Selisih lain yang dicatat (tidak memblokir):
- Developer di Works selalu tampil; mockup menyembunyikannya sampai Developer mode nyala (`#devItem`, style display:none). Brief minta "tersembunyi sampai Developer mode nyala", padahal toggle Developer mode berada di 8.2f.
- Urutan dan grup brief: General / Models / Safety / Work / Devices. Mockup memakai grup yang sama (`.grp`).

Pertanyaan untuk main chat:
1. Plugins & skills: masuk Connectors, atau tetap sebagai item di luar mockup?
2. Desktop: pindah ke Notifications, dipecah, atau tetap sebagai item di luar mockup?
3. Setelah jawaban: lanjutkan 8.2a di branch ini (nav + deep link + alias `keys`→`models`, tes, Electron 1280/1712 terang+gelap).

Tidak dihapus: tidak ada kode yang diubah. Belum ada tes yang dijalankan.
