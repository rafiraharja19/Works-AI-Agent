# Mode jawaban dalam bubble (38.2x), tindak lanjut PR #1268

- Status: ditahan (batas 3 compact tercapai; menunggu koordinator)
- Diperbarui: 2026-12-30 (Orca task_e218134a9af3, dispatch ctx_d69975c4eeb4, Claude Sonnet 5.6)
- Branch / worktree: `jawaban-bubble` di `D:/Works-AI-Agent/kartu-berkas-rahasia`
- Langkah terakhir selesai: PR #1268 di 32e0d986a, ci-ok hijau, CLEAN; `origin/main` sudah tergabung; diagnosis awal butir 2
- Langkah berikutnya: enam butir di bawah, belum ada kode yang diubah
- Menunggu: koordinator memecah atau menugaskan ulang sisa pekerjaan
- Rencana disetujui: baris 38.2x di [rencana-fase-25-34.md](../design/rencana-fase-25-34.md), [mockup-jawaban-bubble.html](../design/mockup-jawaban-bubble.html)
- Bahan: `apps/desktop/test/38-2x-jawaban-bubble-interaksi.mjs`, `apps/desktop/test/38-2x-seed.py`, `docs/design/screenshots/jawaban-bubble/`
- Aturan khusus alur: JANGAN merge; `node_modules` adalah junction, jangan ditulis dan jangan `npm install`; satu Electron pada satu waktu

## Catatan

### Permintaan koordinator (task_e218134a9af3) dan keadaannya

1. **Settings › Appearance: contoh bubble menempel ke tepi kartu (0 px), baris lain menjorok 20 px.** Belum dikerjakan. Tempatnya `AnswersExample` di `apps/ui/src/components/settings/appearance-section.tsx` (kelas pembungkus `space-y-3 border-t border-border py-4`, tanpa padding datar). Samakan dengan padding `Row` dari `components/kit`, lalu ukur di harness (`PARTS=settings`).
2. **Garis samar mendatar di bubble gelap pada sambungan antarblok.** Terbukti, belum diperbaiki. Pada `mixed-bubble-dark-1280.png` (768 x 1991), kolom x=500: warna bubble (38,38,38) turun menjadi (34,34,34) di y=305 dan (35,35,35) di y=415, setinggi 1 px. Dugaan sebab: latar tiap blok berdampingan pada tinggi pecahan piksel. Arah perbaikan: tumpuk potongan teks yang bersebelahan 1 px, atau `box-shadow: 0 -1px 0 var(--bg-elev-2)` pada potongan yang bukan awal bubble (warnanya pejal, jadi tumpukan tidak terlihat). Uji pada `--force-device-scale-factor` 1, 1.25, dan 1.5, juga saat digulir.
3. **Garis kiri kutipan menyentuh tepi bawah bubble; `hr` di awal bubble terakhir menempel di tepi atas.** Belum dikerjakan. Di `apps/ui/src/styles.css`, `& > blockquote::before` memakai `bottom: 0`, jadi perlu jarak bawah 0.75rem saat kutipan menjadi potongan terakhir. Untuk `hr`, satu pilihan: keluarkan `hr` dari bubble (masuk daftar "di luar bubble", aturan `& > hr` dihapus). Bila dipakai, perbarui selektor `free` di `geometry()` pada harness dan tes `chat-answer-bubble.test.tsx`, lalu laporkan keputusan itu.
4. **Uji di mode Bubble dan bubble pengguna `#d4d4d4`, laporkan per butir.** Belum ada yang diuji:
   - Ctrl+F dan sorotannya. Chat desktop tidak punya UI cari (dicek lewat grep); hanya tab peramban dalam aplikasi yang punya (`apps/desktop/src/browser-tab.mjs`, `findInPage`). Ctrl+F asli berlaku di web remote.
   - Penanda pesan 38.2h (`components/chat-message-rail.tsx`).
   - Pin as chapter (`chat-actions.tsx`, tombol "Pin as chapter" / "Unpin chapter").
   - Baca nyaring (tombol "Read answer aloud").
   - Ekspor chat: hasil harus tidak berubah.
   - Web remote, bila bisa dijalankan lokal.
5. **Diagram kosong di gambar pada kedua mode.** Belum diperiksa. Jalankan soal yang sama (percakapan `mixed` dari seed) di `main`. Bila sama, tulis sebagai temuan beserta langkah ulang dan jangan diperbaiki di sini; bila tidak, perbaiki.
6. **Gabung `origin/main`, ulang Electron, ambil ulang gambar yang terpengaruh, push, tunggu ci-ok hijau dan CLEAN, `worker_done`.** `origin/main` sudah tergabung saat tugas dimulai; sisanya belum.

### Cara menjalankan harness

```
PARTS=static,settings,side,live,extra,perf node apps/desktop/test/38-2x-jawaban-bubble-interaksi.mjs "$TEMP/jawaban-bubble/frames"
```

Selektor tombol kartu izin memuat nomor ("1 Allow"). Gambar tinggi penuh diambil lewat semua penggulir yang berisi `[id^=msg-]`. Gambar dan Electron yang ada di PR diambil sebelum penggabungan 38.2w dan 38.2y.
