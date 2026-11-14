# p14bl-l2-9-subagent-avatar

- **Judul:** 14b-L L2.9 SubagentAvatar
- **Branch:** `fase-14b-l2-9-subagent-avatar`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 2b (2026-11-15), setelah L1.1 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L2 (L2.9); `docs/design/rencana-14b-l-paralel.md`; seksi `subagen` (kelas `.av`, `.run`) di `docs/design/mockup-14b-spec/`; laporan L1.1 `docs/status/uji-14b-l/l1-1/laporan.md` (ikon + tint `neutral`, `blue`, `green`, `amber`, `violet`; field API); `docs/design/apple-design.md` (reduced motion).

Kerjakan: komponen `SubagentAvatar` di `apps/ui/src/components/ui/subagent-avatar.tsx`:
- 22px, radius 6 (pakai token radius yang cocok; tanpa radius arbitrer bila lint melarang: pilih token terdekat dan catat);
- ikon + tint dari data subagen L1.1; fallback bila kosong/tak dikenal = neutral + ikon bawaan;
- prop `running` memberi animasi "bekerja" (`.run` berdenyut 1,4 dtk) yang mati saat reduced motion;
- label aksesibel = nama subagen; ikon `aria-hidden`;
- warna tint dari token yang ada.
Belum dipasang (pemakaian = L3.1, L5.3).

Selesai bila: vitest (tiap tint, fallback, running + reduced motion, aksesibilitas) hijau; `npm run lint` tanpa galat baru; laporan `docs/status/uji-14b-l/l2-9/laporan.md` (berkas, peta tint → token, Belum/Tidak dicek); PR terbuka. Tanpa uji Electron.

Batas: `components/ui/subagent-avatar.tsx` (+ tes). Jangan menambah token di `styles.css` (tint tanpa token: berhenti dan tanya).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual di luar mockup; token tint tidak ada; radius 6 tidak punya token dan lint menolak; berkas di luar batas; lebih dari 6 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
