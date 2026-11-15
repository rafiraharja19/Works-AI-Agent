# p14bl-l5-3-baris-delegasi

- **Judul:** 14b-L L5.3 Baris delegasi "Profil · tugas"
- **Branch:** `fase-14b-l5-3-baris-delegasi`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3b (2026-11-15), setelah L1.3 dan L2.9 merge

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §2, §5 L5 (L5.3), §7; `docs/status/uji-14b-l/l1-3/laporan.md` (field `task` di frame `subagent_activity`, maks 120 karakter); `docs/status/uji-14b-l/l1-1/laporan.md` dan `docs/status/uji-14b-l/l2-9/laporan.md` (ikon/tint, `SubagentAvatar`); seksi `subagen` di `docs/design/mockup-14b-spec/`; `docs/design/apple-design.md`.

Kerjakan: `apps/ui/src/components/activity/delegation-rows.tsx` menampilkan "Profil · tugas" (nama profil, pemisah ` · `, judul `task`; ellipsis bila panjang, tooltip teks penuh) dan `SubagentAvatar` dengan ikon/tint profil; `running` saat subagen bekerja. Frame tanpa `task` (run lama) tetap tampil nama profil saja.

Selesai bila: vitest (dengan/ tanpa `task`, panjang, running, aksesibilitas) hijau; `npm run lint` tanpa galat; uji Electron nyata (1 slot) dengan delegasi nyata atau skenario demo, terang + gelap; tangkapan di `docs/status/uji-14b-l/l5-3/`; laporan `docs/status/uji-14b-l/l5-3/laporan.md`; PR terbuka.

Batas: `components/activity/delegation-rows.tsx` (+ tes), tipe frame di `lib/` bila `task` belum ada di tipe. Jangan ubah `SubagentAvatar`, backend, `chat-message-item.tsx` (kecuali meneruskan prop, catat), `styles.css`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual/teks di luar mockup; data ikon/tint profil tidak sampai ke UI; lebih dari 8 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`; jalankan `design-tokens.test.ts` + `npm run lint` (apps/ui) sebelum push;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Pemilik (2026-11-15) meminta sisa 14b-L dijalankan paralel semaksimal mungkin; uji Electron paling banyak 3 sesi bersamaan. Mockup sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
