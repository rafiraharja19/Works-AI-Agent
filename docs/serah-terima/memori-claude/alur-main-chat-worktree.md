---
name: alur-main-chat-worktree
description: "Main chat Opus (medium) hanya rencana/orkestrasi; satu worktree = satu sub-fase (Sonnet medium/high, Haiku maks medium); autoCompactWindow 500000"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 9c3575d5-3e32-4cb9-b6ac-0e769fb8e94d
  modified: 2026-11-15T04:39:18.215Z
---

Main chat Opus selalu effort medium: hanya merencanakan, mengorkestrasi, dan membuat rencana penyesuaian. Audit dan implementasi di sesi worktree (`start_session` fresh), siklus main chat → worktree → main chat → worktree. Worktree: Sonnet medium atau high menurut beban; Haiku maksimal medium untuk tugas mekanis. Satu worktree = satu sub-fase kecil; fase besar (10a, 9) dipecah dulu oleh Opus main chat menjadi tugas kecil dan spesifik untuk model lebih lemah; setelah PR merge dan hasil tercatat di repo, sesi ditutup. Eskalasi diputuskan Sonnet di worktree; keputusan penting diputuskan pemilik. `autoCompactWindow` 500000 untuk main dan semua worktree (`.claude/settings.json`).

**Why:** pemilik (2026-11-04) ingin konteks main chat ringan, biaya sesuai beban, dan compact aman karena tiap sesi menulis hasil ke `.md` di repo.

**How to apply:** tabel lengkap di `CLAUDE.md` bagian "Alur main chat dan sesi worktree". Brief berdiri sendiri; sesi berhenti di PR; merge hanya dengan izin dan CI hijau. Lihat [[model-split-plan-vs-implement]] dan [[simpan-sambil-jalan]].

Kecepatan (pemilik, 2026-11-06, setelah G4b terasa sangat lama): pecah kerja menjadi job kecil dan jalankan paralel bila berkasnya terpisah. Main chat membaca mockup dan menanyakan semua hal yang ambigu ke pemilik SEBELUM brief dikirim, supaya sesi tidak berhenti di tengah. Saat iterasi, galeri/uji Electron hanya menjalankan skenario yang terdampak; galeri penuh cukup sekali di akhir. Irisan yang menyentuh berkas sama tetap berurutan.

Tambahan 2026-11-11: butir yang tidak digambar mockup → sesi "mockup sisipan" dulu (pola 9.5a/10.4a), render ditunjukkan ke pemilik, baru implementasi. PR UI wajib punya screenshot berdampingan dengan mockup sebelum merge (pemilik: "Lengkapi dulu"). Celah keamanan yang ditemukan sesi uji → keputusan pemilik; pola yang dipilih: merge dokumen/tes dulu, tutup celah di sub-phase "b". Skrip merge/brief di `docs/serah-terima/skrip-main-chat/`.

Pembersihan (pemilik, 2026-11-04): bila main chat memakai sesi worktree untuk pekerjaan paralel, setelah semua pekerjaannya selesai main chat menghapus worktree yang tidak terpakai dan aman dihapus: PR merge atau tanpa komit di luar main, bersih, tidak ada kerja belum di-push, tidak ada sesi berjalan. Selain itu disisakan dan dilaporkan.

Batas sesi (pemilik, 2026-11-14): **tidak ada batas jumlah sesi worktree paralel** supaya kerja cepat selesai; **uji Electron paling banyak 3 sesi bersamaan**. Paralel tetap hanya untuk irisan yang berkasnya tidak bertumpuk.

Gelombang (pemilik, 2026-11-15): "Sebelum lanjut ke phase berikutnya, tunggu hingga semua ci hijau dan merge dahulu", lalu "jangan mulai dulu" sampai pemilik memberi aba-aba. Gelombang berikutnya mulai hanya bila keduanya terpenuhi. `start_session` hanya bisa di giliran yang diketik pemilik; siapkan brief, lalu minta pemilik mengetik "mulai". Merge PR dokumen juga butuh izin per PR. Rincian: checkpoint `docs/status/serah-terima-2026-11-15.md` §3. Lihat [[ci-self-hosted-runner]].

Hasil per sesi (pemilik, 2026-11-14): begitu satu sesi worktree selesai, main chat langsung membaca dan memproses hasilnya; jangan menunggu semua sesi selesai, kecuali sesi-sesi itu saling terkait dan harus berurutan. Caranya: saat sesi lain masih berjalan, jalankan perintah latar yang berhenti begitu ada PR baru atau commit baru di PR sesi (notifikasi latar membangunkan main chat).
