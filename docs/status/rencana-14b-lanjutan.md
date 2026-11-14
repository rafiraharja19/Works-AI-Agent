# Rencana lanjutan 14b (L0–L10)
- Status: menunggu (mulai setelah 14b-PA P11; L0 boleh lebih awal)
- Diperbarui: 2026-11-06 (main chat, Opus)
- Branch / worktree: satu branch per sub-phase `fase-14b-l<id>-<slug>` dari `origin/main`
- Langkah terakhir selesai: rencana disetujui pemilik 2026-11-06
- Langkah berikutnya: L0.1 (mockup landing) setelah 0.2–0.4 pasca-audit merge (berkas mockup sama)
- Menunggu: rencana pasca-audit
- Rencana disetujui: [docs/design/rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md)
- Bahan: rencana lama `docs/design/rencana-14b.md` (§5, §7 sesudah 9f = jejak)
- Aturan khusus alur: sama dengan rencana pasca-audit (K15 merge sendiri setelah CI hijau; tanya pemilik untuk keputusan visual yang tidak diatur mockup)

## Tabel sub-phase
Status: ☐ belum · ◐ berjalan · ☑ merge · ⏸ menunggu pemilik.

| Id | Judul | Status | PR | Commit merge | Uji | Beda tersisa |
|---|---|---|---|---|---|---|
| L0.1–L0.8 | Mockup permukaan baru + lembar spesifikasi | ☐ | | | | |
| L-G | Revisi gerbang §3.6 (bila ada) | ☐ | | | | |
| L1.1–L1.7 | Fondasi backend dan desktop | ☐ | | | | |
| L2.1–L2.10 | Komponen dasar | ☐ | | | | |
| L3.1–L3.15 | Settings | ☐ | | | | |
| L4.1–L4.8 | Halaman | ☐ | | | | |
| L5.1–L5.7 | Chat lanjutan | ☐ | | | | |
| L6.1–L6.5 | Keadaan, galat, notifikasi | ☐ | | | | |
| L7.1–L7.4 | Splash, motion, kinerja | ☐ | | | | |
| L8.1–L8.8 | Kebersihan + perataan i18n | ☐ | | | | |
| L9.1–L9.5 | Rilis 1.10.0 | ☐ | | | | |
| L10.1–L10.8 | Fase 14c, rilis 1.11.0 | ☐ | | | | |

## Catatan
- Keputusan L1–L8 dan tabel keputusan R0 ada di rencana. Kata pemilik: "Saya juga mau mengaplikasikan aturan plan kita ini kedalam gerbang 3.6 dan plan seterusnya hingga rilis akhir … tetapi setelah itu kita tetap mengerjakan Rencana perbaikan pasca-audit demo 14b … dahulu."
- Baris per sub-phase diuraikan saat tahapnya dimulai.

## Keputusan pemilik 2026-11-15
Sisa 14b-L paralel semaksimal mungkin; L1 dan L2 mulai sebelum gerbang P11 lulus; L0.5–L0.7 paralel. Rincian lajur dan batas berkas: [rencana-14b-l-paralel.md](../design/rencana-14b-l-paralel.md). L0.1–L0.4 merge (PR 521, 523, 526, 530).
