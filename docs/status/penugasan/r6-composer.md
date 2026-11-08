# R6: composer seragam dan token lebar chat

- Nama sesi: `r6-composer`
- Id sesi: `local_c8ff4b77-0753-4a02-9dd6-7339bd0c5ba4`
- Dimulai: 2026-11-05T05:42:13.074Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / high
- Konteks: fresh
- Branch: `claude/fase-14b-r6-composer-ed8d5a`
- PR: [#264](https://github.com/rafiraharja19/Works-AI-Agent/pull/264) (MERGED)
- Aktivitas terakhir: 2026-11-05T06:13:51.298Z
- Diarsipkan: tidak

## Brief

Kerjakan irisan **R6**. Cabang `fase-14b-r6-composer`, dari `origin/main` terbaru.

1. **N14b-43:** satu token CSS `--chat-column-width` di `styles.css`, dipakai oleh kolom pesan, dock, goal bar, todo bar, composer chat, dan prosa. Hapus `max-w-3xl` dan `max-w-[768px]` yang tersebar di berkas chat. Composer landing dibiarkan.
2. **N14b-47/55:**
   - Hapus `chat-side-composer.tsx`. Side chat memakai `ChatComposer variant="side"` dengan perilaku yang sama: Enter, daftar bernomor, lampiran.
   - Fitur yang tidak relevan untuk side chat disembunyikan lewat prop yang sudah ada, bukan lewat opsi baru, bila memungkinkan.
   - Ukuran teks sama di keduanya.
   - Bubble side chat 80% dengan ukuran teks yang sama dengan bubble utama.
   - Pada split kiri dan kanan, padding wrapper disamakan sehingga tepi atas dan tepi bawah kedua composer sejajar, selisih ≤ 1 px.
3. **N14b-51:** `pending-model.ts` membaca dan menulis `sessionStorage`, dibungkus try/catch. Pilihan bertahan saat halaman dimuat ulang sebelum pesan dikirim, dan dihapus setelah dipakai.
4. **N14b-54:** tombol kontrol composer (kelas sendiri di `chat-composer.tsx`) memakai perilaku hover yang sama dengan `Button`/`IconButton`. Pakai komponen yang ada bila memungkinkan.

Batas:
- Berkas composer, side chat, layout side chat, dock, goal bar, todo bar, `routes/chat.tsx` (kelas lebar saja), `styles.css` (token), `pending-model.ts`, dan tes.
- Jangan ubah perilaku kunci composer (PR 253) atau `DockHint` (R-dock).

Gerbang (kriteria selesai):
- `chat-width-gate.test.tsx`: tidak ada `max-w-3xl` atau `max-w-[768px]` di berkas chat; `chat-side-composer.tsx` tidak ada; bubble side 80%.
- Tes `pending-model` untuk sessionStorage.
- Skenario Electron (perluas `composer-interaksi.mjs` dan `side-chat-interaksi.mjs`): split kiri dan kanan, selisih tepi atas dan bawah ≤ 1 px; perilaku composer side sama. Terang dan gelap, lebar 1280 dan 1600, `WORKS_DATA_DIR` sementara, port acak, emulasi fokus. Semua langkah lama tetap lulus, kecuali kegagalan lama "Send to main chat" yang tercatat di `R11.md`.
- `ui-sweep --scope dock,dock-question` 0 kegagalan.
- `cd apps/ui && npm run typecheck && npm run lint && npm test`.

Penutup:
- Laporan `docs/status/komparasi/R6.md` (format §3.5), dengan screenshot sebelum dan sesudah.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit` (path eksplisit), lalu push.
- Buka PR ke main (`--body-file`), tunggu CI, laporkan, lalu berhenti. Jangan merge.
- Bila terlalu besar, berhenti dan minta main chat memecahnya.
- Jangan sentuh DB nyata, `D:\VSCode\TaskuBuddyWebDevelopment`, atau Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Revisi audit 14b mengikuti rencana yang disetujui pemilik: `docs/design/rencana-revisi-audit-14b.md` di main. Baca irisan R6, "Aturan setiap brief", dan "Verifikasi". R6 adalah irisan revisi terakhir. Irisan lain (R0, R1, R4a-d, R5, R7, R8, R-dock, R11) sudah merge.

Keputusan pemilik:
- **N14b-43:** satu token lebar untuk semua kolom chat. Composer landing **tidak** termasuk; itu milik 14b.3.
- **N14b-47/55:** composer utama dan side chat sama ukuran dan desain. `SideComposer` diganti `ChatComposer variant="side"`. Bubble 80% di keduanya, ukuran teks sama. Pada mode split kiri/kanan, tepi atas dan tepi bawah kedua composer sejajar; hanya lebarnya yang berbeda.
- **N14b-51:** pilihan model awal disimpan di `sessionStorage`.
- **N14b-54:** hover tombol kontrol composer disamakan dengan `Button`.

Laporan sumber: `docs/status/komparasi/14b-10a.md`, `14b-10a-R.md`, `14b-10e.md`.

Peta saat ini (cek ulang di main):
- Pesan `max-w-3xl` (`routes/chat.tsx` sekitar 600); dock, goal bar, dan todo bar `max-w-3xl`; composer chat `max-w-[768px]`, landing `max-w-2xl`; prosa `--chat-content-width: min(72ch, 800px)` (`styles.css:775`).
- Bubble utama `max-w-[80%] text-body` (`chat-markdown.tsx` sekitar 496); bubble side chat `max-w-[88%] text-footnote` (`chat-side-chat.tsx` sekitar 250).
- `SideComposer` di `chat-side-composer.tsx`. Wrapper composer utama `px-4 pb-4 pt-2`, side `px-3 pb-3 pt-1`.
- `lib/pending-model.ts` adalah store modul.

Aturan repo ada di `CLAUDE.md` dan `docs/PLAN.md`. Jawab dalam Bahasa Indonesia.
