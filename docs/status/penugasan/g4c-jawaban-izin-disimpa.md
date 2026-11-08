# G4c: jawaban izin disimpan backend per tool call

- Nama sesi: `g4c-jawaban-izin-disimpa`
- Id sesi: `local_907a729f-9603-44be-b8cb-89fb4b4f0a35`
- Dimulai: 2026-11-06T06:58:01.595Z
- Cara mulai: own_initiative
- Model / effort: claude-sonnet-5-5 / high
- Konteks: fresh
- Branch: `claude/stoic-elion-728aab`
- PR: [#287](https://github.com/rafiraharja19/Works-AI-Agent/pull/287) (MERGED)
- Aktivitas terakhir: 2026-11-06T07:46:18.681Z
- Diarsipkan: tidak

## Brief

Tugas G4c (Fase 14b Works). Cabang baru dari `origin/main` (`8346ffe` atau lebih baru), PR ke `main`, berhenti di PR, JANGAN merge.

Masalah: PR 281 (G4b) menampilkan baris "Allowed once <perintah>" di antara aktivitas, seperti mockup. Tetapi jawaban izin hanya disimpan di memori UI (`apps/ui/src/lib/answered-approvals.ts`) dan dikunci menurut teks perintah (`target`). Akibatnya: (1) baris "Allowed once" bisa muncul di giliran lain yang menjalankan perintah yang sama, padahal izin tidak diberikan di sana — informasi keamanan yang menyesatkan; (2) baris hilang saat aplikasi ditutup.

Perbaikan: backend (`services/agent`) mencatat jawaban izin (allow once / allow for this chat / deny, waktu) per tool call yang meminta izin, dan mengirimnya bersama riwayat aktivitas/tool call ke UI (event stream dan pemuatan ulang riwayat). UI membaca dari data itu, tidak lagi dari `answered-approvals.ts` (hapus bila tidak terpakai). Baris tampil hanya untuk tool call yang benar-benar dijawab.

Aturan:
- Bila perlu migrasi skema DB, BERHENTI dan tanya dulu (lewat laporan) sebelum menulis migrasi — keputusan pemilik. Kalau data bisa ditaruh di kolom/JSON yang sudah ada tanpa migrasi, jelaskan pilihan itu di PR.
- Jangan menyentuh DB nyata: tes dan uji Electron memakai `WORKS_DATA_DIR` sementara.
- Ikuti mockup `docs/design/mockup-14b.html` (Agentic activity stream) untuk tampilan; jangan ubah keputusan G4a/G4b di `docs/status/komparasi/G4a.md` dan `G4b.md`.
- Python memakai newline LF. Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

Gerbang: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (0 gagal, tambah tes: jawaban tersimpan dan dikembalikan per tool call; perintah sama di giliran lain tidak membawa jawaban); di `apps/ui` typecheck, lint 0 galat, vitest penuh; `npm run test:activity-interaksi` di `apps/desktop` (skenario: izin dijawab → baris muncul; muat ulang → baris tetap; perintah sama di giliran baru tanpa izin → tidak ada baris). Galeri penuh TIDAK perlu; potret hanya skenario izin bila flag `--only` sudah ada di main, bila belum cukup screenshot manual terang/gelap. Tulis `docs/status/komparasi/G4c.md`. Catatan: CI runner lokal sedang diperbaiki job C1 paralel; bila job CI berakhir `cancelled` di langkah post/cache padahal langkah tes `success`, laporkan saja, jangan utak-atik CI.

## Latar (background)

Works adalah agent desktop pribadi (Electron + React + FastAPI + SQLite lokal), satu pengguna. Fase 14b merombak UI chat; mockup adalah sumber kebenaran desain (keputusan pemilik). Irisan G4b (PR 281) sudah merge dengan risiko 'Allowed once' yang pemilik minta diperbaiki belakangan ("Merge, perbaiki nanti"). Job ini salah satu dari enam job paralel; berkasnya backend dan activity, terpisah dari job lain (demo D1, galeri U1, CI C1). Main chat (Opus) mengorkestrasi; merge hanya dengan izin pemilik dan CI hijau.
