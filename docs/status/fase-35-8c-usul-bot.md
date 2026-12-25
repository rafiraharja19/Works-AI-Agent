# Status 35.8c: Bot mengusulkan Bot baru 🔒

Serah terima 2026-12-25: sesi worker berhenti setelah 2 kali compact. PR #1151 terbuka, JANGAN merge.

## Sudah selesai

- Backend, kartu chat, uji terfokus, PR #1151.
- Teks "Never Full access" dihapus (`b5b2211e9`); tes Vitest merah dulu, lalu hijau.
- `origin/main` sudah digabung tanpa konflik. Sesudahnya: typecheck exit 0; Vitest `design-tokens`, `primary-buttons`, `components/bots` 273 lulus; `npm run build` exit 0.

## Belum dikerjakan: revisi pemilik (pesan `msg_43c24129c1e5`)

1. **Hapus batas usulan harian** (tes dulu, merah):
   - `services/agent/bot_kickoff.py`: `DAILY_NEW_BOT_LIMIT`, hitungan di `propose_new_bot`, galat `daily_limit`, `ordinal`/`daily_limit` di payload dan `_new_bot_view`, kalimat "Limit: ..." di deskripsi `PROPOSE_BOT`.
   - `services/agent/test_bot_propose.py`: `DailyLimitTests` dan asersi `ordinal`/`daily_limit`.
   - `apps/ui/src/components/bots/bot-proposals.tsx` + `.test.tsx`: tipe, fixture, teks "1 of 3 suggestions today".
   - Catat "dihapus atas keputusan pemilik 2026-12-25" di `docs/ARCHITECTURE.md:1374`, `docs/design/rencana-tim-bot.md:82` dan `:153`, `docs/design/rencana-fase-27-36.md:218`, `services/agent/docs/tools-and-permissions.md:421`.
   - Pengaman lain tetap (nama kembar ditolak, hanya chat desktop, hanya klik Create). Tanpa batas pengganti.
2. **Rancang ulang `NewBotCard`** (K3, `works-design.md` §3 dan §4.1; bila beda, works-design menang):
   - Kepala satu baris: avatar kecil, nama Bot baru (judul 15/600, paling menonjol), label Team. Di bawahnya "Suggested by Narrator · fact checking". Tanpa ikon plus, `propose_bot`, judul "suggests a new bot", baris Role.
   - Isi: deskripsi; label "Instructions", maksimal 3 baris, "Show all" bila lebih panjang; potongan harus jelas dan seluruh teks terbaca sebelum Create.
   - Kaki satu baris: keterangan izin kiri, "Not now" + "Create bot" kanan; boleh turun baris di 720.
   - Kepala/kaki `10px 14px`, garis penuh 1px, `rounded-card`, `bg-chat-surface`, jenis 12 muted. Maksimal 3 ukuran teks, 2 bobot, kontras AA. Lebar mengikuti teks jawaban. Sesudah dijawab: 1 sampai 2 baris.
   - `ConfigCard` tidak dirancang ulang.
3. **Bukti:** tinggi kartu sebelum dan sesudah (contoh sama), screenshot terang/gelap 1280 dan 720 (instruksi pendek, panjang tertutup, terbuka, dibuat, ditolak, kedaluwarsa), satu gambar perbandingan lama/baru, daftar periksa works-design §13 butir 1 sampai 21 di PR, lalu `ci-ok` dan laporkan SHA.

## Skrip Electron

`apps/desktop/test/35-8c-usul-bot-interaksi.mjs` sudah ditulis untuk desain baru: mencatat `heights` di `hasil.json` dan membutuhkan `data-soul` pada elemen instruksi. Screenshot di `docs/design/screenshots/35-8c-usul-bot/` masih desain lama.

Tinggi "sebelum" belum terukur. Ukur dulu, sebelum mengubah komponen: `node apps/desktop/test/35-8c-usul-bot-interaksi.mjs <folder-sementara>`. Pada kartu lama beberapa cek memang gagal; yang dipakai hanya `heights`. Perbaikan null-safe `soulCut` belum dijalankan ulang.

## Catatan worktree

`node_modules` di root adalah junction ke `D:\Works-AI-Agent\fase-34-19b-tampilan-asli\node_modules`. Jangan menulis ke dalamnya.

## Untuk pemilik

- Tombol "Edit first" (mockup layar 6) tidak dibuat, supaya yang dibuat persis yang tampil.
- Giliran bertaint lemah (lampiran, hasil alat) masih bisa mengusulkan; tetap perlu klik pemilik.
