# p14bl-l3-1-pemilih-ikon

- **Judul:** 14b-L L3.1 Pemilih ikon/tint subagen
- **Branch:** `fase-14b-l3-1-pemilih-ikon`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3a (2026-11-15), setelah L1.1 dan L2.9 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L3 (L3.1), §7; `docs/status/uji-14b-l/l0-2/laporan.md` (permukaan 9, pemilih ikon subagen) + seksi itu di `docs/design/mockup-14b-spec/settings-lanjutan.md` (`.ig`, `.tn`, `.pvc`); `docs/status/uji-14b-l/l1-1/laporan.md` (field API ikon + tint `neutral`, `blue`, `green`, `amber`, `violet`); `docs/status/uji-14b-l/l2-9/laporan.md` (`SubagentAvatar`, peta tint → token); `docs/design/apple-design.md`.

Kerjakan: di dialog New/Edit profile subagen (`apps/ui/src/components/settings/subagents-section.tsx` dan dialognya) tambahkan baris "Icon" dengan pratinjau `SubagentAvatar` + "Change…" yang membuka pemilih: kisi ikon (dari `lib/subagent-icons.json`) + baris tint lima warna, sesuai mockup. Simpan lewat API L1.1. Daftar profil memakai `SubagentAvatar` bila mockup menunjukkannya. Keyboard penuh (panah di kisi, Enter pilih, Esc tutup) + label aksesibel.

Selesai bila: vitest (pilih ikon, pilih tint, simpan, keyboard, aksesibilitas) hijau; `npm run lint` tanpa galat; uji Electron nyata (1 slot) terang + gelap dengan data dir sementara, tangkapan layar di `docs/status/uji-14b-l/l3-1/`; laporan `docs/status/uji-14b-l/l3-1/laporan.md` (berkas, Belum/Tidak dicek); PR terbuka.

Batas: `components/settings/subagents-section.tsx` (+ tes), dialog profil subagen, satu komponen pemilih baru bila perlu. Jangan ubah `SubagentAvatar`, backend, atau `styles.css`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup; API L1.1 kurang; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
