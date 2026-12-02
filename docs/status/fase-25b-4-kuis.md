# Fase 25b.4 Kuis
- Status: berjalan
- Diperbarui: 2026-12-02 (sesi fase-25b-4-kuis, Sonnet)
- Branch / worktree: fase-25b-4-kuis di D:/Works-AI-Agent/fase-25b-4-kuis
- Langkah terakhir selesai: kode `chat-artifact-quiz.tsx` + tes `chat-artifact-quiz.test.tsx`; typecheck, eslint, vitest hijau
- Langkah berikutnya: CI `ci-ok` hijau, lalu merge oleh main chat setelah 25b.0
- Menunggu: main chat (merge)
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.4)
- Aturan khusus alur: hanya `chat-artifact-quiz.tsx` (+ tes); padding isi milik `frame()`

## Catatan
- Opsi = baris bernomor (kotak 20 px) dalam satu wadah bergaris `divide-y`; benar/salah diberi kotak nomor hijau/merah + ikon; opsi lain abu.
- Callout ok/bad memakai `bg-status-*-bg` tanpa opasitas; "Next"/"See score" primary di kaki (disabled sebelum menjawab); skor `text-title` tanpa kotak; Review plain, Try again secondary.
- Angka 1-9 memilih opsi bila ada, hanya saat fokus di dalam kuis (listener di wadah, tidak global agar tidak mencuri ketikan komposer).
- Uji visual: harness Vite sementara (dihapus), tema gelap, lebar 720 OK. Terang dan Electron nyata TIDAK diuji di sesi ini (harness tidak bisa mengganti tema; tanpa Electron).
