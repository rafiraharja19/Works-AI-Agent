# T6 sesi 1 dari 2: menu pilihan nilai di Settings

Branch `t6-menu-nilai` (dari `main` 1b50e7d0). Acuan: `docs/design/audit-navigasi-halaman.md` §7 baris T6.

## Selesai

| Berkas (`components/settings/`) | Pemilih yang menjadi menu |
|---|---|
| `appearance-section.tsx` | Theme (ikon tema aktif di sebelah menu), Interface text size, Transcript text size, Transcript width, Card size, Motion |
| `chat-section.tsx` | Tool activity, Answer length |
| `approvals-section.tsx` | Rule action, Rule applies to |
| `browser-section.tsx` | Browser to use, Open links in |
| `external-agents-section.tsx` | Coding rules |
| `learning-card.tsx` | Learning level |
| `progress-updates.tsx` | Progress updates (Telegram dan WhatsApp) |
| `providers-section.tsx` | Price source |
| `usage-section.tsx` | Compression preview, Period, Group by |
| `access-section.tsx` | Filter servers by status (hanya kontrolnya; PR #1124 juga menyentuh berkas ini) |

Nilai, label, urutan, dan penyimpanan tetap. Keterangan pilihan aktif tetap di baris atau di bawah kartu seperti sebelumnya. Memilih nilai yang sama tidak memanggil penyimpanan.

Kartu pilihan bergambar atau berbaris (mis. quick add provider, ikon subagent, tema kode) tidak diubah.

## Sisa (sesi 2)

- `components/style-dashboard.tsx`, `chat-file-preview-panel.tsx`, `chat-artifact-action.tsx`, `chat-calc-tools.tsx`, `question-card/rule-panel.tsx`.
- Hapus varian `SegmentedControl` yang tidak terpakai (`underline` tetap untuk `sidebar-recents.tsx`).
- `apps/desktop/test/29-2-kontrol-pilihan-interaksi.mjs` dan skrip Electron lain yang mencari `radio` di Settings.
- Grep `radio` di `apps/desktop/test/` cocok di 59 skrip; belum dipilah mana yang menyentuh pemilih di atas (mis. `l3-4-tool-activity`, `fase-34-8`, `fase-34-9c`, `22-3b-coding-rules`, `g1-22-3a-answer-length`, `*-progres`).
- Screenshot terang dan gelap (1280 dan 720), persetujuan pemilik, PR.
