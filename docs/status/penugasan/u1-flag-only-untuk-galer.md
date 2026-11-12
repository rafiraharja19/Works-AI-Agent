# U1: flag --only untuk galeri aktivitas

- Nama sesi: `u1-flag-only-untuk-galer`
- Id sesi: `local_0e37e55c-801c-41a1-9406-025127563b23`
- Dimulai: 2026-11-06T06:58:10.984Z
- Cara mulai: own_initiative
- Model / effort: claude-haiku-5-5 / medium
- Konteks: fresh
- Branch: `claude/pensive-merkle-8890b1`
- PR: [#285](https://github.com/rafiraharja19/Works-AI-Agent/pull/285) (MERGED)
- Aktivitas terakhir: 2026-11-06T07:04:21.322Z
- Diarsipkan: tidak

## Brief

Tugas U1: tambahkan flag `--only <skenario,...>` ke `apps/desktop/test/galeri-aktivitas.mjs` (dijalankan lewat `npm run test:galeri-aktivitas` di `apps/desktop`). Cabang baru dari `origin/main` (`8346ffe` atau lebih baru), PR ke `main`, berhenti di PR, JANGAN merge.

Perilaku:
- Tanpa flag: seperti sekarang (semua skenario, terang dan gelap).
- `--only a,b`: hanya skenario bernama `a` dan `b` (nama sama dengan bagian nama berkas PNG, mis. `shell-gagal`, `izin-sekali`), terang dan gelap. Gambar skenario lain tidak disentuh/dihapus.
- Opsional kecil: `--theme light|dark` untuk satu tema saja.
- Nama skenario yang tidak dikenal → keluar dengan galat yang menyebut daftar nama yang valid.
- Bila skrip membuat `galeri-berdampingan` atau `teks.json`, hanya perbarui entri skenario terpilih; jangan menimpa berkas dengan isi parsial (bug lama: `teks.json` pernah ter-commit hanya berisi 3 entri).
- Tulis cara pakai di komentar kepala skrip.

Gerbang: jalankan `npm run test:galeri-aktivitas -- --only shell-gagal` dan pastikan hanya PNG `light-shell-gagal-*`/`dark-shell-gagal-*` yang berubah (`git status`); jalankan dengan nama salah dan pastikan galat jelas. Jangan commit PNG hasil uji. Uji memakai `WORKS_DATA_DIR` sementara (sudah dilakukan skrip); jangan sentuh DB nyata. Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit. Catatan: CI runner lokal sedang diperbaiki job C1 paralel; bila CI berakhir `cancelled` di langkah post/cache padahal langkah tes `success`, laporkan saja.

## Latar (background)

Works adalah agent desktop pribadi (Electron + React + FastAPI). Galeri aktivitas memotret ±172 PNG dan memakan ±1 jam; pemilik meminta kerja dipecah kecil dan dipercepat, jadi selama iterasi hanya skenario terdampak yang dipotret ulang. Job ini salah satu dari enam job paralel dengan berkas terpisah. Merge hanya oleh main chat dengan izin pemilik.
