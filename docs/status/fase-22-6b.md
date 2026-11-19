# Fase 22.6-b Henti darurat (M-80)
- Status: berjalan
- Diperbarui: 2026-11-19 (sesi worktree zealous-khayyam, Sonnet 5.5)
- Branch / worktree: claude/fase-22-6b-henti-darurat di D:\VSCode\Works-AI-Agent\.claude\worktrees\zealous-khayyam-4de915
- Langkah terakhir selesai: audit mini (semua berkas ada di main edf6bc51); backend selesai: `automation_pause.py` (baru), setelan `ui.automation_paused`, gerbang scheduler/proactive/webhook/belajar latar/Telegram/WhatsApp/email; `test_automation_pause.py` 18 lulus.
- Langkah berikutnya: UI (sakelar di Automations, S-15/S-03), tray (`main.mjs`, `app-commands.json`), `apple-design.md` §11, audit `securitymaxxing:diff` ke `docs/design/audit-22-6b.md`, uji Electron, PR.
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (§5 baris 22.6-b), mockup docs/design/mockup-fase-22.html
- Aturan khusus alur: berhenti di PR; merge hanya izin pemilik.

## Catatan
- Berkas di luar daftar irisan: `automation_pause.py` (baru, satu pintu jeda/lanjut + balasan kanal) dan `test_automation_pause.py`.
- Email: saat dijeda riwayat Gmail tidak dimajukan, jadi surat diproses setelah dilanjutkan (batas: riwayat Gmail kedaluwarsa ±1 minggu = mulai dari sekarang).
- Perintah kanal selain pesan biasa/lampiran (mis. `/stop`, `/status`) tetap jalan saat dijeda.
- Webhook: 503 `paused` hanya setelah token sah (token salah tetap 401).
