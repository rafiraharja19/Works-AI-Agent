# Rencana paralel 14b-L (2026-11-15)

Keputusan pemilik 2026-11-15 (mengubah urutan di `rencana-14b-lanjutan.md` §1 dan §7):
- sisa 14b-L sampai rilis 1.10.0 dijalankan **paralel semaksimal mungkin**, kecuali yang memang harus berurutan;
- **L1 dan L2 mulai sekarang**, bersamaan dengan sisa gerbang P11 (Tasku light, 11.2zc, demo ulang keempat, 11.3). Temuan demo keempat menjadi sub-phase L-G tambahan, bukan penahan L1;
- **L0.5, L0.6, L0.7 paralel** (seksi baru terpisah di berkas mockup yang sama; bentrok daftar isi diselesaikan saat rebase, merge berurutan). L0.8 setelah ketiganya merge;
- sesi worktree tanpa batas jumlah; **uji Electron paling banyak 3 sesi bersamaan**.

## Gelombang
| Gelombang | Sub-phase | Syarat mulai |
|---|---|---|
| 1 (2026-11-15) | L0.5, L0.6, L0.7; L1.1, L1.2, L1.3, L1.5, L1.6; L2.1, L2.4, L2.5, L2.6, L2.8 | sekarang |
| 2 | L1.4 (setelah 11.2zc merge: berkas galat bersama); L1.7 (slot Electron + setelah L1.6 karena `main.mjs`/`preload.cjs`); L2.2 (setelah L2.1); L2.3 (setelah L2.8, L2.4); L2.7 (setelah L1.4); L2.9 (setelah L1.1); L2.10 (setelah L0.5); L0.8 (setelah L0.5–L0.7) | syarat masing-masing |
| 3 | L3.x (lajur Settings, berurutan per pane), L4.x (lajur Halaman), L5.x (lajur Chat), L6.x, L7.x | komponen L2 dan fondasi L1 yang dipakai sudah merge |
| CI-1 (2026-11-15) | Percepat CI: ukur, path filter + job ringkasan, `concurrency` untuk PR, hook pre-push, mitigasi (brief `p14bl-ci-1-percepat-ci`) | semua PR 3a/3b (559, 560, 561, 564, 565, 566) merge; **gelombang 3c baru mulai setelah CI-1 merge** (keputusan pemilik 2026-11-15) |
| 4 | L8.1–L8.4, lalu L8.5–L8.8 (setelah semua sub-phase UI merge) | |
| 5 | L9.1 → L9.5 (rilis 1.10.0, berurutan) | |

## Batas berkas gelombang 1 (mencegah tumpang tindih)
- `styles.css`, `lib/theme.ts`, `components/settings/**`: milik sesi Tasku light. Sesi L2 tidak menambah token; token yang belum ada → berhenti.
- `resume_response.py`, `pending_tool_calls.py`, migrasi: milik 11.2zc. Migrasi baru di sesi lain → minta nomor ke main chat.
- `apps/desktop/src/main.mjs`, `preload.cjs`: milik L1.6. L1.5 hanya boleh satu kanal IPC notifikasi, dicatat.
- `store/subagents.py`: L1.1. Frame `subagent_activity`: L1.3.
- `docs/design/mockup-14b.html`: L0.5/L0.6/L0.7 masing-masing seksi baru saja.

## Electron
Slot: Tasku light, 11.2zc, L1.6. Sub-phase L2 gelombang 1 tanpa uji Electron (komponen belum dipasang); uji Electron dilakukan di sub-phase pemakai (L3–L6).
