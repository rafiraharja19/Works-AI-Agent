# Fase 25b.8: Kartu aksi (mockup komponen chat #17)

- Status: selesai di branch, menunggu CI dan merge
- Diperbarui: 2026-12-02
- Branch / worktree: `fase-25b-8-kartu-aksi` / `D:\Works-AI-Agent\fase-25b-8-kartu-aksi`
- Langkah terakhir selesai: komponen disamakan dengan mockup tab `action`; vitest 6 berkas 170 tes lulus (termasuk `design-tokens`, `controls-gate`, `primary-buttons`, a11y 14-5-a); typecheck bersih; lint 0 galat (58 peringatan); uji Electron `25b-8-kartu-aksi-interaksi.mjs` 39/39; `kontrol-chat-interaksi.mjs` 36/36.
- Langkah berikutnya: PR, `ci-ok`, lalu merge oleh main chat dengan izin pemilik.
- Menunggu: main chat (merge; dua catatan "perlu dikonfirmasi" di bawah)
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` baris 25b.8
- Aturan khusus alur: hanya `chat-artifact-action.tsx`, tesnya, uji Electron, dan berkas status ini; `styles.css` milik 25b.6; tanpa perubahan backend atau data artifact.

## Perubahan

- Bingkai `ChatBlock` (`bg-card`), kepala "Proposed changes" + "N actions", satu operasi satu baris bergaris: badge jenis (Delete = `bad`), ringkasan 14, Edit plain berwarna tautan.
- Kaki: "Reject all" secondary + "Approve all" primary. Approve all terkunci selama ada baris yang disunting.
- Menyunting: input `border-emphasis` radius 8, kategori `SegmentedControl`, lalu Reject, Approve, Done editing sebaris dengan kategori.
- Selesai: status per baris (✓ Created / ✓ Updated / Cancelled / detail galat).
- Data yang dikirim ke backend sama: `payload_override` hanya pada approve; konfirmasi hapus tetap ada, juga bila Approve all hanya menyisakan satu operasi hapus.

## Keputusan di dalam irisan (rencana atau mockup tidak mengatur)

1. "No category" tetap menjadi pilihan segmented agar kategori masih bisa dikosongkan.
2. "Due date" tetap ada (mockup tidak menggambarkannya), di bawah Detail, lebar 224 px.
3. Detail tetap `textarea` agar teks banyak baris tidak hilang.
4. Operasi complete/delete yang diterapkan menampilkan "✓ Applied" (rencana hanya menyebut Created/Updated).
5. Edit tampil di semua baris tertunda, termasuk complete/delete, agar satu operasi tetap bisa disetujui atau ditolak sendiri.
6. Segmented memakai `*:flex-auto` lokal: di bawah 768 px item dipaksa sama lebar sehingga "No category" menimpa "Personal".

## Perlu dikonfirmasi main chat

- Subjudul mockup "Work · due Friday" tidak ditambahkan: tidak disebut baris rencana, teks UI tidak diubah, format tanggal belum ditentukan.
- Ringkasan operasi tetap membungkus, tidak dipotong elipsis seperti `.ab .r .l b` di mockup, karena pengguna menyetujui isi teks itu.

## Selisih dengan mockup

Angka lengkap: `komparasi/bukti/fase-25b-8/hasil-25b-8.json`.

Dari komponen/token bersama, diputuskan pemilik 2026-12-02: pertahankan app.

1. `Button` sm: tinggi 28 (mockup 26,8), 12/600 (mockup 13/400); warna isi dan garis secondary, primary, plain mengikuti komponen; target sentuh 40 di bawah 768 px.
2. `Badge`: 12/600 (mockup 11/400), tinggi 20,8 (19,9), warna `bad` dari token; badge yang lebih lebar menggeser isi 7 px.
3. `SegmentedControl`: item tinggi 24 (26,8), 11 px (13), padding 8 (12), radius 4 (6), item aktif 400 (600), item lain abu.
4. Token line-height ringkasan 21 (20,3); status selesai 12 px (13, tanpa token 13).
5. `ChatBlock`: ikon lucide, bukan glyph ✎; kepala 41 + garis 0,8 (mockup 41,8).

Bukan dari komponen bersama:

6. Latar kartu `bg-card` (mockup `--bg`): keputusan 25b.0 untuk kartu aksi.
7. Baris sunting punya Reject + Approve di samping Done editing (baris rencana) dan Due date; di 720 px tombol turun ke baris di bawah segmented.
8. Jarak label ke input terukur 0 (mockup 4) karena app memakai padding pada label; tampilannya sama.
