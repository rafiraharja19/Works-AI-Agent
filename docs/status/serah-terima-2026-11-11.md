# Serah-terima ke akun Claude lain (2026-11-11)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (main chat 14b, Opus 5.5 medium, sesi `60483b07`)
- Branch / worktree: main chat di `D:\VSCode\Works-AI-Agent\.claude\worktrees\works-phase-14b-main-554320`, branch dokumen `fase-14b-g5a-catatan` (brief + tabel status; di-merge ke main lewat PR dokumen serah-terima ini)
- Langkah terakhir selesai: P9 9.0–9.6, 9.12, 9.13 dan P10 10.1–10.6 (termasuk 10.5b) merge (PR 398–415, CI hijau); PR 42 ditutup dengan rujukan; pemilik memerintahkan berhenti
- Langkah berikutnya: tunggu aba-aba pemilik, lalu 9.7 Shiki (jalur A) paralel dengan 10.7 dan 10.8 (P10)
- Menunggu: aba-aba pemilik untuk melanjutkan; R1 terbuka sampai pemilik melapor lagi
- Rencana disetujui: [rencana-perbaikan-pasca-audit-14b.md](../design/rencana-perbaikan-pasca-audit-14b.md) (induk P0–P11), [rencana-14b-21.md](../design/rencana-14b-21.md) (P9), [rencana-gelombang-5-pasca-audit.md](../design/rencana-gelombang-5-pasca-audit.md) (P7/P8, keputusan G5-0 s.d. G5-14)
- Bahan: [penugasan/README.md](penugasan/README.md) (153 brief), [../serah-terima/skrip-main-chat/](../serah-terima/skrip-main-chat/) (skrip merge dan brief), [../serah-terima/memori-claude/](../serah-terima/memori-claude/) (salinan memori)
- Aturan khusus alur: bagian "Aturan pemilik" di bawah dan di [serah-terima-2026-11-08.md](serah-terima-2026-11-08.md); semuanya tetap berlaku

## Cara melanjutkan (akun baru, urutan wajib)
1. Baca `CLAUDE.md` di akar repo (aturan tetap: main chat vs worktree, model/effort, commit, larangan).
2. Jalankan `bash scripts/status-kerja.sh` (papan kerja dari semua branch).
3. Baca dokumen ini sampai habis, lalu bagian "Prosedur kerja main chat", "Perintah penting", dan "Jebakan" di [serah-terima-2026-11-08.md](serah-terima-2026-11-08.md). Prosedur itu masih berlaku; perubahannya dicatat di bawah.
4. Baca tabel status [perbaikan-pasca-audit-14b.md](perbaikan-pasca-audit-14b.md). Sumber progres per sub-phase. Bila bertentangan dengan git, percayai git (`gh pr list --state merged --limit 30`).
5. Untuk sub-phase berikutnya: baca bagiannya di [rencana-14b-21.md](../design/rencana-14b-21.md) §11 (P9) atau §P10 di rencana induk, lalu contoh brief terbaru di [penugasan/](penugasan/) (`p9-6-code-font.md`, `p10-5b-celah-deteksi.md`).
6. Memori Claude lokal: `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\memory\` (milik pengguna Windows, terbaca dari akun Claude lain di komputer yang sama). Salinannya di [../serah-terima/memori-claude/](../serah-terima/memori-claude/).

## Peta progres Fase 14b (per 2026-11-11)
| Bagian | Keadaan | Bukti |
|---|---|---|
| P0–P6, gelombang 1–4 | merge | tabel status; serah-terima 11-04 dan 11-08 |
| Gelombang 5: P7 kolom chat (7.1–7.11), P8 Settings (8.1–8.3), T9 | merge, kecuali 7.9b | PR 373–397 |
| P9 9.0 dokumen, 9.1–9.6, 9.5a mockup, 9.12, 9.13 | merge | PR 398–414 |
| P9 9.7–9.11, 9.14, 9.15 | belum | [rencana-14b-21.md](../design/rencana-14b-21.md) §11 |
| P10 10.1–10.6 (+10.4a mockup, 10.5b) | merge | PR 401, 403, 406, 407, 409, 410, 413, 415 |
| P10 10.7 (tes 20.3), 10.8 (katalog bertanda, PR 127) | belum | rencana induk §P10 |
| 5D Inbox (8.4 → 8.5) | belum, setelah P9 | rencana gelombang 5 |
| 7.9b (tulis catatan Explain), usage di 7.5 | belum; butuh backend, rencana terpisah | keputusan G5-12 |
| R1 ruang kosong bawah viewport | ◐ terbuka (tidak tereproduksi) | [rencana-r1-ruang-bawah.md](../design/rencana-r1-ruang-bawah.md) |
| P11 gerbang akhir; rencana lanjutan L0–L10 | belum | rencana induk; [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md) |

## Urutan berikutnya dan aturan paralel
- **Jalur A P9 berurutan** (berkas sama: `styles.css`, `chat-code-block.tsx`, `question-card/*`, `routes/settings.tsx`): 9.7 → 9.8 → 9.9a → 9.9b → 9.9c → 9.10 → 9.11.
  - 9.7 Shiki: **ukur ukuran paket dulu**, pemilik menetapkan batasnya sesudah itu (§12).
  - 9.7, 9.8, 9.9c, 9.11 bertanda "Sonnet high" di rencana; jalankan sebagai Sonnet medium (effort sesi tidak boleh melebihi main chat).
- **9.14 pane Notifications** setelah 9.11 (9.13 sudah merge). **9.15** uji manual Electron terakhir.
- **P10 paralel dengan jalur A** (berkas berbeda): 10.7 dan 10.8 belum dicek apakah saling bebas; baca rencana dulu.
  - 10.7: pemilih profil di kartu delegasi hanya bila mockup `subagen` memuatnya; bila diam, tanya pemilik.
  - 10.8: kerjakan sampai titik kunci, lalu berhenti menunggu kunci pemilik.
- Maksimal 3 sesi Electron bersamaan (runner CI berbagi mesin).
- Butir yang tidak digambar mockup: buat **mockup sisipan dulu** (pola 9.5a/10.4a), tunjukkan render ke pemilik, merge setelah disetujui, baru implementasi.

## Keputusan pemilik dalam periode ini (2026-11-10 s.d. 11-11)
- G5-12: 7.9 dipecah 7.9a (sudah) dan 7.9b (butuh API tulis `explain_notes`).
- G5-13: webhook "last <waktu>" dari `last_triggered_at`; jadwal Proactive sebagai teks dari interval + jam aktif.
- G5-14: judul chapter bawaan = teks pertanyaan pengguna ≤ 80 karakter.
- PR 392 (7.11): merge + T9 untuk kegoyahan R7 (akar di tes, bukan produk).
- R1: ditandai terbuka; pemilik tidak melihat ruang kosong di Electron uji, akan melapor lagi bila muncul.
- P9 §12: jam tenang = bisukan notifikasi OS, Inbox tetap menerima (di 9.14, kunci `quietHours` dari 9.12); kunci global `notifyTelegram`; Shiki diukur dulu; mockup sisipan 9.5a untuk dropdown font; kategori chat disambung di 9.13.
- 9.5a (dropdown font) dan 10.4a (banner "Browser is being controlled by Works" + Stop, kartu rail "Browser activity") disetujui pemilik.
- 9.3: screenshot berdampingan dengan mockup wajib sebelum merge ("Lengkapi dulu").
- 10.5: celah deteksi `risk_of` ditutup di sub-phase terpisah 10.5b (sudah merge), dokumen 413 di-merge lebih dulu.
- 2026-11-11 terakhir: "setelah semua hijau dan semua di merge, stop pekerjaan". Jangan memulai sesi baru tanpa aba-aba.

## Perubahan prosedur sejak serah-terima 11-08
- **Brief** ditulis lewat skrip Python (lihat [../serah-terima/skrip-main-chat/README.md](../serah-terima/skrip-main-chat/README.md)), di-commit ke branch dokumen main chat, lalu sesi membacanya dengan `git show origin/<branch-dokumen>:docs/status/penugasan/<nama>.md`. Hitungan indeks penugasan sekarang 153.
- **Merge** memakai `waitmerge.sh` sebagai satu perintah latar (bukan loop `until` lama yang macet karena `gh pr checks` keluar kode 1 saat gagal).
- **Giliran otomatis** (notifikasi sesi/latar) tidak boleh memulai sesi: `start_session` dengan `initiation: "own_initiative"` (kartu yang diklik pemilik). `user_asked` hanya di giliran pemilik sendiri.
- **Brief harus menyebut** PR pendahulu yang belum merge: sesi boleh `git merge origin/<branch PR itu>` dan mencatatnya di PR; main chat merge berurutan (pendahulu dulu, lalu `gh pr update-branch`).
- **Sesi jangan menjalankan suite penuh berulang**: sekali cukup; beban ganda memperlambat runner.
- **Runner CI**: tiga runner `LENOVOLOQ15IRX9`, `-2`, `-3`. Pada 2026-11-11 `-3` offline dan runner sempat mati di tengah job ("received a shutdown signal") dua kali. Kegagalan seperti itu bukan tes: jalankan ulang setelah pemilik menyalakan runner. Runner dinyalakan/dimatikan hanya oleh pemilik.

## Yang perlu dicek akun baru
- Tabel status di main sudah memuat baris P9/P10 (dari PR dokumen serah-terima ini). Bila PR itu belum merge, tabel terbaru ada di branch `fase-14b-g5a-catatan`.
- Worktree sesi selesai masih ada di `D:\VSCode\Works-AI-Agent\.claude\worktrees\`. Bersihkan hanya yang aman (PR merge, bersih, tanpa kerja belum di-push, tanpa sesi berjalan) dengan `git worktree remove` tanpa `--force`; laporkan sisanya ke pemilik.
- Folder data sementara Electron uji manual: `C:\Users\user\AppData\Local\Temp\works-r1-manual-2OQJ21` (belum dihapus; hapus di C: butuh izin pemilik).
- Tes vitest `legacy-scripts > test-prism-language-map.mjs` gagal di worktree (Prism tidak terpasang), lulus di CI. Tes backend goyah yang dikenal: `test_channels_21_6_8` EmailRace, `test_execute_code.test_the_wrapper_is_removed_afterwards` (Temp global dibagi dua runner); jalankan ulang job yang gagal.

## Aturan pemilik (ringkas; versi lengkap di serah-terima 11-08 dan `CLAUDE.md`)
- Tanya pemilik untuk **setiap** keputusan visual atau pilihan, sebagai pilihan ganda dengan opsi yang disarankan di urutan pertama.
- Mockup `docs/design/mockup-14b.html` sumber kebenaran.
- Merge sendiri (K15) hanya bila OPEN + MERGEABLE + semua check SUCCESS, `gh pr merge --merge`. PR mockup menunggu persetujuan tampilan. PR dokumen menunggu OK eksplisit pemilik. Keputusan keamanan baru = pemilik.
- Jangan push ke `main` langsung, jangan force push. DB nyata tidak disentuh (`WORKS_DATA_DIR` sementara). Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP. Jangan hapus berkas di C: tanpa izin.
- Tes goyah diperbaiki lewat sub-phase T-n, tidak pernah dilonggarkan.
- Bedakan yang diverifikasi main chat dengan yang hanya dilaporkan sesi.
- Commit: `git -c user.name="RAFI RAHARJA" commit`, path eksplisit. Balas pemilik dalam bahasa Indonesia, ringkas.
