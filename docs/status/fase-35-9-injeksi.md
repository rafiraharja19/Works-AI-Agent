# 35.9 bagian B (B1 sampai B5)

Cabang `fase-35-9-injeksi` (worktree `D:/Works-AI-Agent/fase-36-10b-stop`). PR 🔒, jangan merge. Temuan: [audit-35-9-b.md](audit-35-9-b.md).

B1 sampai B5 selesai: `e733b18c7` (backend), `d0d7f793a` (kartu dan Export), dokumen dan screenshot `docs/design/screenshots/35-9-injeksi/`. Sisa: CI hijau dan persetujuan pemilik.

## Di luar cakupan, belum diperbaiki (laporkan ke pemilik)

- `background._write_conversation` tidak memajukan `active_leaf_id`. Di mode pohon, riwayat percakapan latar kosong; `apps/ui/src/lib/chat/tree.ts:38` tampaknya melempar "Missing active path" (dibaca dari kode, belum dicoba di UI).
- Hasil `session_search` hanya ditandai `sessions`, bukan taint kuat.
- Tanda `untrusted` dari hasil latar hilang setelah pesannya keluar dari jendela riwayat (komentar `shortcut:` di `side_proposals.py`).
