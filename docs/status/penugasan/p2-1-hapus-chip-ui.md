# P2.1 Hapus chip lanjutan + Reading mode (frontend)

- Nama sesi: `p2-1-hapus-chip-ui`
- Id sesi: `local_89adc4e2-6e79-4a6f-aa01-7da4b26ebf01`
- Dimulai: 2026-11-06T22:20:58.479Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p2-1-hapus-chip-ui-f0abd9`
- PR: [#294](https://github.com/rafiraharja19/Works-AI-Agent/pull/294) (MERGED)
- Aktivitas terakhir: 2026-11-06T22:27:09.085Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **2.1 Hapus chip dan Reading mode di frontend** dari `docs/design/rencana-perbaikan-pasca-audit-14b.md` (baca "Aturan kerja tiap sub-phase" dan "### 2.1").

Langkah:
1. `git fetch origin && git checkout -B fase-14b-p2-1-hapus-chip-ui origin/main`.
2. `git grep -n -i "follow.up.chip\|followUpChip\|reading.mode\|readingMode" apps/ui` untuk daftar lengkap.
3. Hapus `apps/ui/src/components/chat-follow-up-chips.tsx`, `apps/ui/src/lib/follow-up-chip-rules.ts`, `apps/ui/src/lib/follow-up-chip-compose.ts` beserta pemakaiannya (`chat-message-item.tsx`, `routes/chat.tsx`) dan teks i18n terkait (sekitar baris 751-762 dan 868 berkas i18n). Hapus tombol Reading mode dari action row (`chat-actions.tsx` sekitar baris 21, 31-32, 139; `chat-bot-response.tsx` sekitar 178-184) dan item Reading mode di menu ⋯. Bila Reading mode tidak punya pintu masuk lain lagi, hapus juga state, store, dan style-nya.
4. JANGAN ubah `chat-sse.ts`, `chat/types.ts`, `chat-store.ts` bagian event chip (itu 2.2); cukup pastikan event chip yang masih datang tidak dipakai dan tidak menjatuhkan UI.
5. Uji: tes unit UI (`apps/ui`), typecheck/lint yang dipakai CI. `git grep -i "follow.up.chip\|reading.mode" apps/ui/src` bersih kecuali tipe/SSE yang sengaja ditinggal untuk 2.2.
6. Perbarui baris 2.1 di `docs/status/perbaikan-pasca-audit-14b.md` (hanya baris itu). Stage path eksplisit, commit `git -c user.name="RAFI RAHARJA" commit`, push, PR ke main, tunggu CI (baca status sekali per cek; merge hanya bila OPEN + MERGEABLE + semua SUCCESS), `gh pr merge --merge`. Konflik berkas status: merge `origin/main`, pertahankan semua baris.

Titik berhenti: bila penghapusan ternyata menyentuh lebih dari 2 berkas di luar daftar di atas (selain tes), berhenti dan lapor ke main chat.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite). Pemilik menyetujui rencana perbaikan pasca-audit demo 14b (P0–P11) pada 2026-11-06, di `docs/design/rencana-perbaikan-pasca-audit-14b.md` di main. Keputusan K3: semua chip lanjutan (chip statis frontend DAN chip topik LLM dari backend) dihapus; Revisi 3: tombol Reading mode dihapus dari action row; K13: Reading mode juga hilang dari menu ⋯. Sub-phase ini hanya frontend; penghapusan backend (2.2) menyusul setelah ini merge, jadi frontend harus tetap tahan terhadap event SSE chip dari backend lama. Sesi boleh merge sendiri setelah CI hijau (K15, `gh pr merge --merge`). Bahasa Indonesia.
