# Status: fase-32-7-sapuan-teks (Fase 32.7, GU3)

Cabang `fase-32-7-sapuan-teks`. Irisan: sapuan teks tampil (KT-1, X-01, X-02, X-04) + tambahan pemilik 2026-12-11: ukuran font Settings sama seperti Orca.

## Daftar temuan (sebelum mengedit)
Pemindai: `apps/ui/src/lib/text-sweep.test.ts` (literal string + teks JSX; komentar, pengenal, nilai peran, nama produk dan tema dikecualikan dengan alasan di berkasnya).

| Folder | X-01 (kamus) | X-02 (`...`) | X-02 (kapital) | X-04 (agent/assistant) | Total |
|---|---|---|---|---|---|
| `components/settings` | 25 | 0 | 0 | 29 | 54 |
| `components/knowledge` | 4 | 0 | 0 | 8 | 12 |
| `components/tasks` | 0 | 0 | 0 | 8 | 8 |
| `components/inspector` | 4 | 0 | 0 | 0 | 4 |
| `components` (berkas akar) | 1 | 0 | 4 | 0 | 5 |
| `lib` | 2 | 0 | 0 | 2 | 4 |
| `routes` | 0 | 0 | 0 | 0 | 0 |
| Total | 36 | 0 | 4 | 47 | 87 |

Catatan:
- `...` (tiga titik) di teks tampil: 0 temuan; sisa `...` hanya di kode (spread, regex, komentar).
- Kapital: nama produk/area (Google Drive, Claude Code, Open Settings, tema kode, font) dikecualikan; yang diubah hanya "Side Chat" → "Side chat" dan "Margin Explain" → "Margin explain".
- Bahasa Indonesia: pemindai 14.5-d sudah 0 temuan.
- Kamus: MCP server → connector; Compact → Shorten history; Webhook → "app trigger" (Start from another app); Tool hooks → Scripts around tools; Manifest folder → Your own catalog folder. Pengecualian: `developer-section.tsx` (Developer mode).
- Vault (mockup-works-unified.html dan lain) tidak memuat istilah-istilah ini; tidak ada bentrok.
