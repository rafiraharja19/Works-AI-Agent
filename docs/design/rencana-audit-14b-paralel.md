# Brief audit retroaktif 14b paralel (sisa urutan 11–21, §3.6)

## Context
Gerbang §3.6 `docs/design/rencana-14b.md` menahan sub-fase sesudah 9f sampai semua sub-fase yang sudah selesai diaudit. Laporan sudah ada untuk urutan 1–10 dan 9f. Sisa: 14b.qf, 10a, S2-7, 10b, 10c, 10a-R, 10e, 14b.9 PR 1/9b-2, 9a, 9c, 9d, 9e. Audit hanya membaca kode dan menulis laporan per berkas, jadi bisa paralel per kelompok area.

Keputusan pemilik (2026-11-04):
- Sesi menulis semua laporan kelompoknya berurutan, push tiap laporan, **berhenti sekali di akhir kelompok**.
- Dua cabang audit **disatukan dulu**, lalu tiap kelompok bercabang dari hasilnya.

## Langkah 0 (berurutan, sebelum kelompok): satukan cabang audit
**Sesi:** Haiku, effort medium, konteks fresh, worktree baru.

Brief:
- Buat cabang `fase-14b-audit-gabung` dari `origin/fase-14b-audit-komparasi-2` (1b918b0).
- Merge `origin/fase-14b-audit-komparasi` (04f08cf) dengan merge commit. Merge base: e6c743d. Lima commit cabang pertama yang belum ada di cabang -2: cf62ca2, 1507b88, 3d47e79, deb12d6, 04f08cf (koreksi 14b.6: 16 berkas dan 32 pemakaian; N14b-24/25 diganti menjadi N14b-35/36).
- Konflik di `docs/status/komparasi/14b-6.md` dan dokumen rencana 14b.17: ambil versi cabang pertama untuk koreksi 14b.6 dan isi lain dari -2. Bila ragu, berhenti dan tanya.
- Merge `origin/main` (9dcb3b8) agar CI berjalan di cloud.
- Periksa: `git grep -n "N14b-24\|N14b-25"` di `14b-6.md` tidak lagi memakai nomor lama untuk temuan kontras atau scrollbar.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit`, push cabang, **tanpa PR**, lalu berhenti dan laporkan SHA.

Selesai bila cabang ter-push, memuat kedua cabang dan `main`, dan konfliknya dijelaskan.

## Aturan bersama untuk kelompok A, B, dan C (masuk ke setiap brief)
- Bercabang dari `origin/fase-14b-audit-gabung` (7542f48, sudah memuat kedua cabang audit dan `main` 441b534), lalu merge `origin/main` terbaru sebelum memotret (§3.5 butir 3).
- Format laporan mengikuti §3.5 butir 1–6 `rencana-14b.md`. Contoh struktur: `docs/status/komparasi/14b-16.md` dan `9f.md`.
- Laporan di `docs/status/komparasi/<sub-fase>.md`, screenshot di `docs/status/uji-14b/<sub-fase>/`.
- Baca hanya bagian rencana sub-fase itu, diff PR-nya (`gh pr diff <n>`), bagian mockup yang relevan (`mockup-14b.html`), dan `docs/design/apple-design.md` bila perlu.
- **Nomor temuan dicadangkan per kelompok** agar tidak bentrok: A = N14b-40 s.d. 59, B = N14b-60 s.d. 79, C = N14b-80 s.d. 99. Nomor terakhir yang terpakai adalah N14b-36.
- **Jangan mengubah `docs/status/fase-14b.md`.** Baris status ditulis sekali lewat PR dokumen setelah semua kelompok selesai.
- **Hanya membaca kode.** Bila menemukan cacat, catat sebagai temuan; jangan memperbaikinya.
- Uji Electron nyata, terang dan gelap, lebar 1280 (aturan pemilik: uji interaksi tiap phase, tanpa cincin fokus). Pakai harness CDP di `apps/desktop/test/`. Skenario yang ada dipakai ulang lebih dulu: A `composer-interaksi.mjs`, B `side-chat-interaksi.mjs`, C `activity-interaksi.mjs`. Harness sudah memakai `WORKS_DATA_DIR` sementara dan port debug acak (`WORKS_DEBUG_PORT`, 19000–19899). Skrip uji baru wajib meniru pola itu. Wajib `Emulation.setFocusEmulationEnabled` karena ada sesi paralel.
- Data: `WORKS_DATA_DIR` sementara (`mktemp -d`), seed sendiri, jangan sentuh DB nyata. Laporan mencatat SHA, waktu build, dan seed.
- Commit dan push setiap laporan selesai (tahan putus). Perbarui `docs/status/audit-14b-<kelompok>.md` di setiap batas sub-fase.
- Sub-fase dalam kelompok dikerjakan sesuai urutan nomor §3.6.
- Di akhir kelompok: buka satu PR draf ke `main` berisi laporan kelompok, kirim notifikasi, lalu berhenti. Jangan merge.
- **Tes dan CI berjalan paralel (permintaan pemilik 2026-11-04):**
  - Bila baris non-visual butuh bukti tes, jalankan suite backend (`run_offline_tests.py`, dengan `WORKS_DATA_DIR` sementara) dan suite UI (`npm run typecheck`, `lint`, `test`) bersamaan di latar, bukan berurutan.
  - PR kelompok yang hanya berisi `docs/**` tidak memicu CI (`paths-ignore` di `.github/workflows/ci.yml`). Bila PR menyentuh berkas lain, periksa CI ketiga PR kelompok bersamaan, bukan satu per satu.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP.
- Bila beban ternyata terlalu besar (mis. satu sub-fase lebih dari 60 baris rencana), berhenti dan minta main chat memecahnya.

## Kelompok A: composer dan pesan
**Sesi:** Sonnet high (uji Electron, lima sub-fase). Cabang `fase-14b-audit-a`.

| Urutan | Sub-fase | PR | Fokus |
|---|---|---|---|
| 11 | 14b.qf Kontras dan Esc | #210 | Perbaikan cepat kontras dan tombol Esc |
| 12 | 14b.10a Composer dan pesan | #212 | Bubble, aksi hover, pemilih model |
| 13 | S2-7 Riwayat kosong | #213 | Keadaan kosong riwayat |
| 16 | 14b.10a-R Revisi composer | #217 | Composer dua lapis, mode di baris kontrol, model awal, tile lampiran |
| 17 | 14b.10e Penyederhanaan | #218 | Tanpa toast sukses, tanpa glow/outline, tile persegi, latar dan composer side chat |

Catatan:
- 10a-R dan 10e merevisi 10a. Laporan 10a mencatat keadaan `main` sekarang dan menandai baris yang kemudian diubah 10a-R/10e ("diganti di #217").
- Kontras qf perlu diukur ulang terhadap token 14b.6 dan 14b.17e.
- Laporan 10e bagian side chat cukup merujuk kelompok B dan tidak mengaudit tab.

## Kelompok B: blok konten dan side chat
**Sesi:** Sonnet high. Cabang `fase-14b-audit-b`.

| Urutan | Sub-fase | PR | Fokus |
|---|---|---|---|
| 14 | 14b.10b Blok konten | #214 | `ChatBlock`, tabel, chart, WebAppFrame |
| 15 | 14b.10c Side chat bertab | #215, #216 | Tab, 4 posisi, Fill/Split, mengapung, strip aktivitas |

Catatan:
- 10c terdiri dari dua PR. Buat satu laporan `14b-10c.md`, dengan kolom PR per baris.
- WebAppFrame punya tinjauan keamanan sendiri (`docs/status/tinjauan-keamanan-14b-10b-webapp.md`). Rujuk, jangan ulangi.
- Uji 4 posisi dan keadaan mengapung pada lebar 1280 dan juga 1488–1712. Rentang itu adalah rentang crash #185 lama (ChatExplainGutter), jadi catat bila masih terjadi.

## Kelompok C: activity stream
**Sesi:** Sonnet high. Cabang `fase-14b-audit-c`.

| Urutan | Sub-fase | PR | Fokus |
|---|---|---|---|
| 18 | 14b.9 PR 1 dan 9b-2 | #219, #220 | `ActivityGroup`, header stream, kartu lama dihapus |
| 19 | 9a | #221 | Sambung ulang, `task_status`, muat ulang |
| 20 | 9c | #222 | Baris subagen dan tugas latar |
| 21 | 9d | #223 | Spinner Recents, titik waiting, Context/Changes hidup |
| 22 | 9e | #224 | (lihat baris 9e di §3.6 dan rencana 14b.9) |

Catatan:
- Acuan perilaku: §14 dan kontrak K12 `apple-design.md`.
- Laporan 9f sudah ada; jangan ditulis ulang. Bila ada temuan yang beririsan, rujuk 9f.
- 9a butuh skenario putus dan sambung ulang stream. Catat bila hanya bisa diuji lewat tes, bukan Electron.

## Urutan eksekusi
1. Langkah 0 (Haiku). Tunggu SHA.
2. A, B, dan C dimulai bersamaan, masing-masing satu sesi worktree fresh.
3. Setelah ketiganya berhenti di PR draf: main chat merangkum temuan (N14b-40 s.d. 99) untuk pemilik. Satu PR dokumen menulis baris status di `fase-14b.md`.
4. Pemilik meninjau laporan sesuai urutan nomor 11 s.d. 22 dan mengisi kolom "Koreksi pemilik". Revisi menjadi sesi terpisah.

## Verifikasi oleh main chat
- Tiap laporan: semua baris tabel rencana sub-fase itu muncul (bandingkan jumlah baris), tidak ada baris tanpa status, dan SHA yang dipotret sudah memuat `main` terbaru.
- Nomor N14b berada di rentang kelompoknya.
- `fase-14b.md` tidak tersentuh di PR kelompok.
- Pemeriksaan acak dua screenshot per kelompok: terang dan gelap ada, dan fase sebelumnya ikut tampil.
