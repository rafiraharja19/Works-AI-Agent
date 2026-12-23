# 37.3 izin satu pintu mesin CLI: serah terima sesi 1 (2026-12-23)

- Status: berjalan, berhenti karena batas 2 kali compact
- Cabang: `fase-37-3-izin-cli`, dasar `c0e1dc2e`
- Rencana dan rancangan: [rencana](../design/rencana-fase-37-3-izin-cli.md)
- Kode: belum ada yang diubah. Tes belum ditulis atau dijalankan. PR belum dibuka.
- Panggilan model nyata: 0 dari 8
- Menunggu keputusan: perlakuan self-taint `cli_engine` di Full access (lihat rencana, bagian "Benturan")

## Terbukti dan hanya dibaca

Terbukti: tidak ada. Semua isi rencana berasal dari membaca kode dan dokumen.

## Sisa (butir 1 sampai 7 di rencana), usul pembagian

1. Sesi 2: penangan izin dan kartu hidup (butir 1, 2, 6).
2. Sesi 3: Full access dan Hard Stop (butir 3), sesudah keputusan self-taint.
3. Sesi 4: `PreToolUse`, tool bawaan, `_find_cli` dan Git Bash (butir 4, 5, 7), lalu ADR, `docs/security-model.md`, PR, `ci-ok`.

Butir 4 memakai CLI asli; bila `PreToolUse` tidak menangkap perintah yang diizinkan otomatis, berhenti dan tanya. Butir 5 jangan dinyalakan sebelum butir 1 sampai 4 lulus.

## Catatan kerja

- Tes ditulis lebih dulu; suite: contract, permissions, approval_policy, work_mode, full_access, engine, bot_policy.
- Keberadaan `services/agent/.venv` di worktree belum dicek.
- `origin/main` sudah maju satu commit (`1ae76d6c`, dokumen kontrak squash, #1094); belum di-merge.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
