# Fase 25b.18: Token (irisan P3 audit 25b.13)
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: `fase-25b-18-token` di `D:/Works-AI-Agent/fase-25b-18-token`
- Langkah terakhir selesai: hitungan kontras WCAG untuk latar status gelap .18; belum ada kode yang diubah.
- Langkah berikutnya: setelah jawaban, kerjakan A6 dan sisa A13, uji, bukti, PR.
- Menunggu: jawaban main chat soal catatan resep (4,32:1)
- Rencana disetujui: laporan `docs/status/fase-25b-13-audit.md` (branch `fase-25b-13-audit`), baris irisan P3
- Aturan khusus alur: `chat-calc.tsx` milik P2; A2 ditutup (P-2 b).

## Kontras WCAG, tema gelap (teks di atas tint yang dikomposit)

| Pasangan | Alpha | `--bg` #1c1c1e | `--card` / `--bg-elev` #2c2c2e | `--bg-elev-2` #3a3a3c | `--pop` #111113 |
|---|---|---|---|---|---|
| success | .12 | 6,77 | 5,51 | 4,55 | 7,69 |
| success | .18 | 5,94 | 4,87 | 4,07 | 6,75 |
| warning | .12 | 6,65 | 5,41 | 4,47 | 7,56 |
| warning | .18 | 5,83 | 4,78 | 4,00 | 6,64 |
| danger | .12 | 5,90 | 4,86 | 4,03 | 6,61 |
| danger | .18 | 5,44 | 4,52 | 3,80 | 6,10 |
| info | .12 | 6,11 | 5,02 | 4,16 | 6,86 |
| info | .18 | 5,63 | 4,66 | 3,91 | 6,33 |
| `--accent-link` di info-bg (catatan resep) | .12 | 5,66 | 4,65 | 3,86 | 6,36 |
| `--accent-link` di info-bg (catatan resep) | .18 | 5,22 | **4,32** | 3,62 | 5,87 |

- Empat pasangan status lolos AA di atas `--bg` dan `--card`.
- `chat-artifact-recipe.tsx:92` (di dalam kartu) turun menjadi 4,32:1. Mockup memakai token yang sama (`--link` di `--bg-accent` .18).
- Di atas `--bg-elev-2` semua gagal di .18; belum diperiksa apakah ada latar status di sana.
- Teks `text-accent` di `subagents-section.tsx:277,415` sudah gagal AA sebelum perubahan (gelap, card: 3,35 di .12; terang .08: 3,26). Dengan `text-accent-link`: gelap 4,65; terang .12: 4,49 di `--bg-elev`, 4,97 di `--bg`.
