# Fase 30.8 langkah 1 — mockup Margin Explain (C3)

Branch `fase-30-8-margin-explain-mockup`. Hanya mockup HTML + screenshot + dokumen; tanpa perubahan `apps/ui`, `services`, atau skema. Langkah 2 (fitur) ⏸ menunggu persetujuan pemilik atas mockup ini.

## Selesai
- `docs/design/mockup-margin-explain.html` (mockup sisipan, penanda di kepala berkas). Buka dengan `?state=<id>&theme=light|dark&w=720|1280|1920` (+ `&shot=1` tanpa bingkai).
- Keadaan: `margin`, `hover`, `stack`, `long`, `copied`, `pinned`, `rail`, `side`, `off`, `menu-on`, `menu-off` x terang/gelap x 720/1280/1920 = 66 PNG di `docs/design/screenshots/fase-30-8-margin-explain/<keadaan>-<tema>-<lebar>.png` (Chrome headless; konsol bersih, 0 galat).
- Baris 30.8 di `docs/PLAN.md` (mockup diajukan) dan satu baris di `docs/design/mockup-acuan.md`.

## Perilaku nyata yang dibaca (dasar fallback)
- `chat-explain-markers.tsx`: frasa `anchorQuote`/`quote` digaris-bawahi lewat CSS Highlight API (`::highlight(explain-note)`, titik, `--accent-link`); klik frasa membuka popover 300 px (`CardShell`): judul semibold, `ExplainRichText`, pager versi, "Explained by Works · umur", tombol Explain again dan Delete note. Marker `IconButton` 28 terlihat hanya bila frasa tidak ketemu; selain itu `sr-only` (jalur keyboard). Label jenis di kode: `Why`, `Fun fact`, `Code breakdown`, `Context` (Inggris, bukan "Alasan").
- `explain-rich-text.tsx`: hanya `**tebal**`, `*miring*`, kode, rumus; prop `clamp` (`line-clamp-4`) ada tetapi belum dipakai siapa pun.
- Menu `⋯` = `conversation-menu.tsx` (`ConversationMenu`), bukan `chat-toolbar-actions.tsx`; sudah ada pola baris `menuitemcheckbox` + Switch (Keep computer awake). Komentar kode: "12 butir tetap di menu utama", jadi baris baru = butir ke-13.
- Pin untuk catatan Explain TIDAK ada di kode (`ExplainNote` tanpa field `pinned`; backend tidak menyimpannya). `pinned` yang ada hanya di `ActiveQuestion` dan Pin kartu pertanyaan sudah dihapus (14b.16).
- Riwayat penting: `works-design.md` A11 (2026-11-02) menghapus gutter Explain karena crash React #185 (umpan balik layout di lebar 1488–1712 px) dan K3 melarang kolom chat bergeser. Mockup ini memakai kartu absolut di luar alur yang posisinya dihitung sekali per frame dari posisi frasa saja; tidak ada state yang bergantung pada geometri kartu. Langkah 2 wajib punya tes untuk lebar 1488–1712 px.

## Aturan yang tergambar
- Mode kartu margin hanya bila: sakelar On DAN SessionRail tertutup DAN Side Chat/SidePanel tertutup DAN lebar area chat >= 1256 px (kolom 680 + 2 x (16 + 32 garis + 248 kartu)). Selain itu marker/popover yang sudah ada.
- Penumpukan: urut menurut posisi frasa; `top = max(yFrasa - 22, bawahKartuSebelumnya + 8)`; garis penunjuk menjadi siku (horizontal, vertikal, horizontal) bila kartu bergeser; kartu tidak pernah saling menimpa.
- Catatan panjang: tinggi kartu dibatasi 260 px, isi digulir di dalam kartu.
- Copy: ikon berganti centang 1,5 detik + tooltip "Copied" (tanpa toast).
- Tanpa CSS/token baru: semua warna dari variabel token; radius 12 (kartu), Button/IconButton 24, Switch size sm 28x16 (menu).

## Keputusan untuk pemilik
Tiap butir: pilihan (Recommended) lebih dulu. Jawab per nomor.
1. Pin menyimpan ke mana? (Recommended) Bendera `pinned` pada catatan di backend (kolom + PATCH; efek: ikon terisi dan marker catatan itu selalu terlihat di mode fallback). Lainnya: hanya klien (localStorage per percakapan, tidak ikut ekspor); atau Pin tanpa efek tersimpan (hanya sesi). Perilaku Pin belum ada di kode, ini pertanyaan terbuka, bukan fitur yang sudah ada.
2. Urutan tombol header kartu: (Recommended) Copy lalu Pin (sama dengan foto). Alternatif: Pin lalu Copy.
3. Ikon lampu: (Recommended) `Lightbulb` dari lucide-react, sudah dipakai `KIND_ICON.reason`; jenis lain tetap ikonnya (`Sparkles` dst.). Alternatif: satu ikon lampu untuk semua jenis.
4. Label kategori: (Recommended) Inggris sesuai kontrak (`Why`, `Fun fact`, `Code breakdown`, `Context`). Alternatif: "Alasan" seperti foto (melanggar aturan teks UI Inggris).
5. Aksi Explain again / Delete note / pager versi di kartu margin: (Recommended) tampil di baris bawah kartu hanya saat hover/fokus (state `hover`). Alternatif: tidak ada di kartu, hanya lewat popover saat marker diklik.
6. Kartu bisa diseret? (Recommended) Tidak (posisi mengikuti paragraf, bebas umpan balik layout). Alternatif: bisa diseret (risiko seperti gutter lama).
7. Ambang lebar: (Recommended) 1256 px lebar area chat (tetap, tanpa query kontainer). Alternatif: ambang lebih rendah dengan kartu 220 px.
8. Catatan panjang: (Recommended) tinggi maksimum 260 px dengan gulir di dalam kartu. Alternatif: dipotong 4 baris (`clamp`) + "Show more" membuka popover.
9. Feedback Copy: (Recommended) ikon centang + tooltip "Copied". Alternatif: toast global `notify`.
10. Posisi baris "Margin Explain" di menu `⋯`: (Recommended) di grup sakelar setelah "Keep computer awake" (butir ke-13; komentar "12 butir" diperbarui). Alternatif: di Settings saja, tanpa item menu (menyimpang dari C3).
11. Default sakelar: (Recommended) On, disimpan per perangkat (bukan per percakapan). Alternatif: Off secara bawaan; per percakapan.
12. Catatan ikut ekspor percakapan? (Recommended) Tidak diubah di 30.8 (perilaku ekspor sekarang tetap). Alternatif: ikut ekspor sebagai catatan kaki.
13. Garis penunjuk sebagai siku saat bergeser: (Recommended) ya (siku tiga segmen). Alternatif: garis lurus miring.

## Verifikasi
- Konsol tanpa galat di 66 pembukaan (Chrome headless `--enable-logging`).
- Vitest/typecheck tidak dijalankan (tidak menyentuh `apps/ui`); CI harus hijau.
- Menunggu persetujuan screenshot pemilik sebelum merge dan sebelum langkah 2.
