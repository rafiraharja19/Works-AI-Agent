# Fase 30.8b — UI Margin Explain

Branch `fase-30-8b-margin-ui`. Mengikuti mockup `docs/design/mockup-margin-explain.html` (PR #917). Backend 30.8a (PR #918, field `pinned` dan `PATCH /api/messages/{message_id}/explain-notes/{note_id}`) sudah merge; kontrak cocok dengan klien Pin.

## Selesai
- `lib/margin-explain.ts`: aturan tampil, pilihan per perangkat (`works.marginExplain`, default On), aturan tumpuk.
- `components/chat-explain-margin.tsx`: kartu di lapisan absolut di dalam scroller (bukan di kolom). Posisi dihitung dalam satu layout effect dari rect frasa/marker dan ditulis langsung ke `style`/SVG; tanpa setState dari geometri (menghindari React #185 gutter lama).
- Header kartu: ikon + label Inggris, Copy (centang + tooltip "Copied" 1,5 dtk), Pin (ikon terisi). Isi: judul, teks, baris aksi (Explain again / Delete / pager) saat hover/fokus.
- Sakelar "Margin Explain" di menu ⋯ setelah "Keep computer awake" (butir ke-13).
- Klien Pin `pinExplainNote`; respons dibaca sebagai `{note}` atau note langsung (asumsi; sesuaikan bila 30.8a berbeda). `pinned` opsional/false bila server tidak mengirim.
- Fallback: marker/popover lama; catatan ber-Pin selalu punya marker terlihat.

## Aturan tampil
Kartu hanya bila: sakelar On, SessionRail tertutup, Side Chat/SidePanel tertutup, lebar area chat >= 1256 px, DAN hanya satu chat tampil di layar (`visibleChatCount() === 1`). Mekanisme split belum ada di kode (Fase 33), jadi fungsi itu mengembalikan 1; fase split wajib menyambungkannya. Keadaan "window lain terbuka" tergambar di mockup (fallback).

## Penyimpangan dari mockup
- Baris aksi kartu menyimpan ruangnya (`opacity-0`, muncul saat hover/fokus), bukan `display:none`, agar tinggi kartu tetap dan tumpukan tidak bergeser saat hover.

## Verifikasi
- Electron (`apps/desktop/test/30-8b-margin-interaksi.mjs`), terang + gelap x 720/1280/1488/1600/1712/1920: kartu 4 di >= 1600 (area >= 1256), fallback + popover di 720/1280/1488 (area < 1256 karena rel terbuka), 0 tumpang tindih, tinggi maks 260, 0 gulir horizontal, konsol 0 galat, resize bolak-balik (6 putaran 1712/1488/720/1600) 0 galat.
- Copy: teks tersalin, centang + "Copied", kembali setelah 1,5 dtk. Pin: 1 panggilan PATCH (fetch dipalsukan; backend 30.8a belum ada), ikon "Unpin note". Sakelar Off -> fallback, tersimpan `off`; On -> kartu kembali.
- Screenshot: `docs/design/screenshots/fase-30-8b-margin-ui/`. Menunggu persetujuan pemilik.
