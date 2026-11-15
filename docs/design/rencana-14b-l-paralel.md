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

## Keadaan per 2026-11-15 (akhir hari)
| Gelombang | Isi | Keadaan |
|---|---|---|
| 1 | L0.5–L0.7, L1.1–L1.3, L1.5, L1.6, L2.1, L2.4–L2.6, L2.8 (+ P27 Tasku light, 11.2zc) | ☑ merge (PR 532–547) |
| 2a | L0.8, L2.10 | ☑ merge (549, 550) |
| 2b | L1.4, L1.7, L2.2, L2.3, L2.9 | ☑ merge (552–556) |
| 3a | L2.7, L7.1, L3.1, L4.1 | ☑ merge (558–561) |
| 3b | L5.6, L5.3, L3.4 | ☑ merge (564–566) |
| CI-1 | percepat CI | ☑ merge (568) |
| 3c-1 | L3.2, L4.3, L6.4 (batch kecil pilihan pemilik, menguji alur CI-1) | ☑ merge (571, 572, 573) |
| 3c-2 | L3.3, L4.2, L5.1, L6.5, L7.4 | ☑ merge (578–582) |
| 3c-3 | L3.6, L3.8, L4.7a, L6.1 (+L6.1b), L6.3 | ☑ merge (584–588, 590) |
| 3c-4 | L3.7a, L3.11, L3.15, L5.2, L5.4 (brief `p14bl-l3-7a-*`, `l3-11`, `l3-15`, `l5-2`, `l5-4`) | ☑ merge (592–596) |
| 3c-5 | L4.4a, L3.7b, L6.2, L5.5, L4.7c (brief `p14bl-l4-4a-*`, `l3-7b`, `l6-2`, `l5-5`, `l4-7c`) | ☐ brief disiapkan; mulai atas aba-aba pemilik |
| 3c sisa | L3.5, L3.7b/c, L3.9–L3.10, L3.12–L3.14, L4.4–L4.6, L4.7b, L4.8, L5.5, L5.7, L6.2, L7.2, L7.3; baru: Export PDF, Notifications → Settings, chip/Search Activity | ☐ |

Catatan urutan untuk 3c:
- L3.2 menyentuh `routes/chat.tsx` (shortcut `mod+shift+o`); jangan paralel dengan sub-phase lain yang memegang `routes/chat.tsx` (mis. L6.1 parameter `c`).
- L3.5 butuh keputusan teks deskripsi tool terkunci/tak ditawarkan (sisa L2.2).
- L6.3 memakai `describeError` (L2.7); L5.5 memakai L1.6; L5.2 memakai L1.2.
- L3.9, L3.10, L3.12 butuh tinjauan keamanan pemilik.

## Aturan gelombang (pemilik 2026-11-15)
- Gelombang berikutnya baru dimulai setelah **semua** PR gelombang sebelumnya CI hijau dan merge, **dan** pemilik memberi aba-aba ("jangan mulai dulu" berlaku sampai pemilik menyuruh mulai).
- Maks. 3 sesi uji Electron bersamaan; sub-phase UI yang dipasang wajib uji Electron nyata terang + gelap.
- Dua sesi tidak memegang berkas yang sama; berkas bersama → berurutan.
- Keputusan visual/teks di luar mockup yang dilaporkan sesi (selisih radius, ukuran ikon, teks baru) ditanyakan ke pemilik (pilihan ganda, rekomendasi pertama) sebelum merge PR itu.

## Batas berkas gelombang 1 (mencegah tumpang tindih)
- `styles.css`, `lib/theme.ts`, `components/settings/**`: milik sesi Tasku light. Sesi L2 tidak menambah token; token yang belum ada → berhenti.
- `resume_response.py`, `pending_tool_calls.py`, migrasi: milik 11.2zc. Migrasi baru di sesi lain → minta nomor ke main chat.
- `apps/desktop/src/main.mjs`, `preload.cjs`: milik L1.6. L1.5 hanya boleh satu kanal IPC notifikasi, dicatat.
- `store/subagents.py`: L1.1. Frame `subagent_activity`: L1.3.
- `docs/design/mockup-14b.html`: L0.5/L0.6/L0.7 masing-masing seksi baru saja.

## Electron
Slot: Tasku light, 11.2zc, L1.6. Sub-phase L2 gelombang 1 tanpa uji Electron (komponen belum dipasang); uji Electron dilakukan di sub-phase pemakai (L3–L6).
