# Fase 25b.16: Tombol dan kuis (irisan P1 audit 25b.13)
- Status: PR terbuka, menunggu tinjauan dan izin merge (https://github.com/rafiraharja19/Works-AI-Agent/pull/840)
- Diperbarui: 2026-12-02 (sesi worktree P1, Sonnet 5.5)
- Branch / worktree: `fase-25b-16-tombol-kuis` di `D:/Works-AI-Agent/fase-25b-16-tombol-kuis`
- Langkah terakhir selesai: A5 (`buttonVariants()` lewat `cn()`) dan A7 (petunjuk dan keadaan terjawab kuis) selesai, diuji, PR ke `main` dibuka
- Langkah berikutnya: tunggu CI dan izin pemilik untuk merge; sesudah merge, tutup sesi dan worktree
- Menunggu: izin merge pemilik
- Rencana disetujui: `docs/status/fase-25b-13-audit.md` di branch `fase-25b-13-audit` (PR #838), baris irisan P1 dan jawaban P-4(a)
- Bahan: `docs/status/komparasi/bukti/fase-25b-13/25b-4/` (branch audit); `docs/design/mockup-komponen-chat.html`; bukti hasil di `docs/status/komparasi/bukti/fase-25b-16/`
- Aturan khusus alur: berhenti di PR; jangan merge, jangan rilis

## Hasil uji (2026-12-02)
- Electron `25b-4`: 29/29 lulus, terang dan gelap, 720 dan 1280, tanpa error konsol.
- vitest `src/components/ui`: 116 lulus. vitest `src/components`: 1335 lulus (dijalankan sebelum penambahan `bg-background` dan `gap-2` pada kuis; uji kuis diulang sesudahnya).
- Uji kuis + `design-tokens`, `controls-gate`, `primary-buttons`: 161 lulus.
- `typecheck` bersih; eslint 0 error, 1 peringatan `react-refresh/only-export-components` di `button.tsx`.

## Pilihan yang tidak ditetapkan mockup
- Alasan opsi terpilih dan alasan jawaban benar digabung dalam satu callout, dipisah spasi tanpa label baru (P-4(a)).
- Paragraf penjelasan disembunyikan bila teksnya sama dengan alasan jawaban benar.
- Ikon lucide `Lightbulb` menggantikan emoji mockup (keputusan ikon app yang dipertahankan).
- Awalan callout berbobot 600, bukan 700 seperti `<b>` mockup, karena penjaga `design-tokens` melarang 700.
- `bg-background` hanya dipasang pada tombol plain di kuis (mengikuti `.btn.plain` mockup); primitif `plain sm` di tempat lain tetap transparan.

## Dampak di luar kuis
Pemanggil langsung `buttonVariants()` lain (bandingkan cabang "Use this version", "Reload branch") kini mendapat gaya `sm` yang benar (13/400, `bg-background`). Keduanya tidak diuji di Electron pada irisan ini.
