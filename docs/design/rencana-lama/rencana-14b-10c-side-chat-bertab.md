# Rencana perbaikan temuan irisan 14b.17b–17f

## Context
Lima sesi (17b–17f) selesai dan membuka PR 234–238; belum ada yang di-merge. Uji Electron nyata menemukan dua cacat primitif 17a (sudah diperbaiki di PR 235), satu bug fokus PromptDialog (sudah diperbaiki di PR 234), dan beberapa hal yang belum beres. Rencana ini hanya memuat yang **belum** diperbaiki. Setelah pemilik menyetujui, tiap butir dikirim ke sesi yang menemukannya lewat SendMessage. Tidak ada kode yang diubah sebelum itu.

Sesi: 17b = `local_1ca6b1f7…` (PR 236), 17c = `local_316c9c73…` (PR 238), 17d = `local_d38b7854…` (PR 235), 17e = `local_cf82df02…` (PR 237), 17f = `local_560b98d8…` (PR 234).

## P1 → sesi 17e (PR 237): kontras Switch tema gelap
**Temuan:** `components/ui/switch.tsx` memakai `bg-border-strong` (mati) dan `bg-primary` (nyala). Di tema gelap pada kartu `#2c2c2e`: trek mati ±1,85:1, trek nyala `#0066d6` ±2,57:1; WCAG 1.4.11 minta ≥ 3:1 untuk batas komponen. Komponen `Switch` sudah ada sebelum 17a; 17e hanya memperluas pemakaiannya dari 3 ke ±26 tempat.

**Perbaikan (diusulkan, masuk PR 237 sebagai commit terpisah, bukan PR baru):**
- Trek mati: `bg-emphasis` (`#8e8e93`, token `border-emphasis` yang memang "batas kontrol ≥ 3:1"; ±4,3:1 di atas `#2c2c2e`, ±3,3:1 di atas putih).
- Trek nyala: `bg-accent` (systemBlue `#007aff`/`#0a84ff`, ±3,9:1 di gelap, 4,0:1 di terang). Aturan §2.1 "aksen bukan isi tombol/teks" tidak berlaku: ini isi komponen non-teks yang diukur 1.4.11, bukan 1.4.3. Bulatan putih di atasnya ≥ 3:1.
- Tanpa token baru. Catat di `apple-design.md` §11 (satu baris: Switch memakai `emphasis` dan `accent` demi 1.4.11, tanggal, dasar WCAG).
- Tambahkan pasangan Switch (mati dan nyala, terang dan gelap, terhadap `background` dan `surface`) ke `apps/ui/src/design-tokens.test.ts`; mutasi tangan: kembalikan ke `border-strong`, tes harus merah.
- Ukur ulang di Electron (kanvas, normalisasi warna seperti uji kontras 14b.6); foto sebelum/sesudah.
- Alternatif bila pemilik lebih suka PR terpisah: cabang `fase-14b-17e2-kontras-switch` setelah 237 merge. Catat N14b-24/25 tetap di 14b.19.

## P2 → sesi 17e (PR 237): tujuh kegagalan Electron dan metode zoom
- Rinci 7 dari 128 yang gagal: apa saja, apakah semuanya kontras (P1) atau ada yang lain. Setelah P1, skenario harus 128/128 atau sisanya dijelaskan satu per satu.
- Zoom 150%: ganti CSS `zoom` dengan `Emulation.setDeviceMetricsOverride` seperti harness 17a/17b, supaya sama dengan irisan lain.
- "Klik label" di Catalog: tunggu dialog konfirmasi "Turn on" muncul lalu konfirmasi, jangan balapan waktu.
- Pane Browser tetap dilewati di Electron (menyalakan membuka jendela sungguhan), cukup vitest; tulis alasannya di PR (sudah) dan pastikan tesnya memeriksa `role=switch`, `aria-checked`, `disabled` saat busy.

## P3 → sesi 17b (PR 236): kandidat tak teruji dan waktu
- Tool hooks: cari pane tempat `tool-hooks-card` tampil (bukan pane yang difoto). Bila dapat dijangkau, tambahkan ke harness Electron (buka, nyala/mati, `role=switch`); bila tidak, tulis di PR alasan pastinya dan pertahankan vitest.
- Satu kegagalan waktu pada sakelar berbasis server (132/133 saat CPU sibuk): ganti jeda tetap dengan menunggu `aria-checked` berubah (batas 5 detik).
- Setelah PR 235 merge: rebase, jalankan ulang vitest dan skenario 17b untuk memastikan perbaikan fokus `ui/select.tsx` tidak mengubah hasil.

## P4 → sesi 17d (PR 235): jaring pengaman primitif
- Pastikan ada tes unit untuk cacat fokus (daftar `Select` tidak merebut fokus saat induk render ulang berkali-kali), bukan hanya skenario Electron; bila belum, tambahkan di `controls-17a.test.tsx` atau `chat-controls-17d.test.tsx`, dengan mutasi tangan (kembalikan ref callback, tes merah).
- Tambahkan satu baris di `rencana-14b-17-adopsi-kontrol.md` §7 (risiko): "primitif yang dipakai di blok yang sering render ulang (streaming) harus diuji dengan render ulang berulang". Cabang dokumen rencana ada di `fase-14b-audit-komparasi`; baris itu saya yang tulis di sana, bukan sesi 17d.

## P5 → saya (bukan sesi): CI, urutan merge, infrastruktur
1. **PR 234 CI merah** bukan dari perubahannya (UI saja): suite backend offline macet sampai watchdog 20 menit di `test_resume_guard.py` baris 394 (`setUp`), plus bentrok port 10048. Jalankan ulang (`gh run rerun --failed`) setelah antrean runner kosong; bila macet lagi di tempat yang sama, buka butir terpisah untuk Fase 21 (bukan di PR UI).
2. **Urutan merge** (tiap merge hanya dengan izin dan CI hijau): 235 (memperbaiki `ui/select.tsx` yang dipakai irisan lain) → 234 → 236 → 238 → 237. Setiap PR berikutnya rebase ke `main`; konflik di `docs/status/fase-14b.md` (baris tambahan dekat 17a) diselesaikan dengan menyimpan semua baris. Saya minta sesi terkait merebase satu per satu setelah pendahulunya merge.
3. **Kegagalan `test-prism-language-map` (PR 237, 238):** `prismjs` tidak ada di `node_modules` worktree bersarang. Tunggu CI (di checkout utama modul ada); bila CI merah di tes itu, selidiki sebagai masalah nyata.
4. **Disk C: penuh** sempat mengganggu 17d. Setelah semua PR merge, bersihkan worktree 14b.17 yang sudah selesai (butuh izin Anda; tidak dilakukan otomatis) dan folder data uji sisa.

## P6 → setelah semua merge: 17g
Buat sesi 17g (gerbang: hapus `NativeSelect`, `controls-gate.test.tsx`, perluas `raw-buttons.test.tsx`, aturan ESLint, dokumen, koreksi laporan 14b-6) dari `main`. Jangan dimulai sebelum 234–238 merge karena gerbang akan merah atas pemakaian yang belum dipindah.

## Tidak dikerjakan
- Butir N14b-24 (kontras tautan inline gelap) dan N14b-25 (panah scrollbar) tetap di 14b.19.
- 17f dan 17c: tidak ada perbaikan baru; hanya menunggu CI dan urutan merge.

## Verifikasi setelah perbaikan
- PR 237: `npm run typecheck && lint && test && build` di `apps/ui`, `design-tokens.test.ts` hijau, Electron 128/128 terang+gelap pada 100%, 125%, zoom 150% (metrik perangkat).
- PR 236 dan 235: vitest + skenario Electron masing-masing hijau setelah rebase.
- CI hijau di kelima PR sebelum izin merge diminta.
