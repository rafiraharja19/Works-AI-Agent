# Rencana 26.6: audit keamanan Fase 26 + dokumen

Sumber: baris 26.6 [rencana-fase-25-34.md](rencana-fase-25-34.md). Basis diff: `850c70ec` (main sebelum merge #856). Lingkup: berkas yang disentuh PR #856, #857, #858, #860, #861 (`git diff 850c70ec..origin/main`, tanpa perubahan #859).

Langkah:
1. `securitymaxxing:diff`, `securitymaxxing:secrets`, `securitymaxxing:authz`. Fokus: nilai rahasia tidak sampai ke model, log, audit, transkrip, state chat, atau kanal; resume `__approval__` tidak bisa dipalsukan dari teks jawaban; policy izin dan hook tidak bisa dilewati; endpoint baru punya cek akses; `reason` dirender sebagai teks; tautan hanya https.
2. Laporan: `docs/design/audit-fase-26.md`.
3. Perbaiki temuan tinggi (sedang bila kecil dan jelas) dengan patch minimal + uji offline. Keputusan besar dieskalasi ke main chat.
4. Dokumen: `services/agent/docs/tools-and-permissions.md`, `docs/security-model.md`, `docs/uji-kapabilitas.md`.
5. Uji offline backend 0 gagal, PLAN, status, PR ke `main`. Berhenti di PR.
