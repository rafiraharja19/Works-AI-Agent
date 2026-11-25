# Fase 22.1-a Gerbang asal memori
- Status: selesai
- Diperbarui: 2026-11-19 (sesi worktree fase-22-1a-gerbang-asal-0c5fce, Sonnet 5.5)
- Branch / worktree: claude/fase-22-1a-gerbang-asal-0c5fce di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-1a-gerbang-asal-0c5fce
- Langkah terakhir selesai: audit (docs/design/audit-22-1a.md) + uji Electron 18/18 (bukti docs/status/komparasi/bukti/22-1a/); backend gerbang (learning.py, learning_turn.py, memory_extract.py) + tes; UI kartu Waiting + tes; docs; PR #703 merge ke main (2026-11-19)
- Langkah berikutnya: PR dibuka; tunggu ci-ok hijau, lalu izin merge pemilik. Tindak lanjut T-1/T-2 (docs/design/audit-22-1a.md)
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (§5 22.1-a)
- Aturan khusus alur: sentuh `memory_extract.py` (tidak di daftar berkas) karena flush kompaksi ada di sana; dilaporkan di PR

## Catatan
- Trace hanya (nama, ok): gerbang membaca nama tool. `read_file` di luar folder = `outside_access`; izin sesi folder luar lolos (celah dicatat di security-model.md).
