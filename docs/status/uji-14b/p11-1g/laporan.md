# 11.1g Kartu izin dan Rencana

Tanggal 2026-11-13. Dasar `origin/main` 452a82d5. Keputusan pemilik dijawab lewat main chat.

| Beda | Hasil | Bukti |
|---|---|---|
| I4 (kartu) | **Tidak ada beda nyata; kode tidak diubah.** "Allow once" di kartu sudah baris `.opt` netral seperti mockup. Garis biru di foto Works = cincin fokus (baris 1 auto-fokus), mockup tak punya fokus. Tombol biru solid ada di Inbox (11.1j). | `kartu-inline-approval-*` |
| CC1 tombol | **Tetap primer hitam, kode tidak diubah** (keputusan pemilik). Catatan: di mockup "Approve and run" ber-class `.pri` (`background:var(--fill-primary)`), tetapi `--fill-primary`/`--on-primary` tidak terdefinisi di mockup, sehingga foto mockup tampil netral. Perlu diperbaiki di mockup nanti; mockup tidak diubah di PR ini. | `chat-changes-plan-*` |
| CC1 tag Revision | **Selesai.** `tools_plan.py` menghitung revisi per percakapan (naik tiap Revise, kembali 1 setelah Approve/Cancel) dan mengirim `revision`; `chat-sse.ts` meneruskannya; `PlanBody` menampilkan "Revision N" di pojok kanan judul hanya bila field ada. Hitungan di memori (hilang saat backend restart); tanpa migrasi DB. | vitest `plan-structured.test.tsx`, `test_tools_plan.py` |
| CC1 baris "Listed D:\Backup · 214 items" | Activity chat, bukan bagian kartu → **catat untuk 11.1h**. | |

## Catatan foto
Seed gerbang (`seed_ui_audit.py`, milik 11.1e) belum mengisi `revision` pada kartu Plan, jadi foto Works tidak menampilkan tag; perlu `"revision": 1` di seed agar tampil di gerbang. Tidak disentuh di PR ini.

## Uji
- vitest `question-card` + `chat-sse`: 53 lulus.
- `test_tools_plan`: 14 OK (termasuk revisi naik setelah Revise).
- `run_offline_tests.py`: 5042 tes, 0 gagal, 0 error (8 skip).
- Gerbang `kartu-inline approval` dan `chat-changes plan`, 1280/1712, terang+gelap: konsol 0 galat. Mentah di `D:\VSCode\Works-p11-1g-raw` (di luar repo).
