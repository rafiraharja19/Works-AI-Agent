# Fase 34.15, uji live kategori F (langkah 29 dan 30, rilis 1.13.1)

Diuji pada 2026-12-17 oleh worker Orca, di Electron Works dev yang dijalankan dari worktree ini. Data terisolasi (`%TEMP%/works-uji-f-data`, bukan `%APPDATA%\Works`), `NO_PROXY=127.0.0.1,localhost`, tanpa variabel `WORKS_TEST_*`. Model nyata Gemini (`gemini-3.1-flash-lite`, kunci disalin read-only dari DB pemilik dan tidak pernah dicetak atau dicatat). Interaksi lewat CDP dengan event mouse nyata (`apps/desktop/test/fase-34-15-uji-f-drive.mjs`, peluncur `fase-34-15-uji-f-launch.mjs`).

Folder kerja: `apps/desktop/test/out/kerja-f` (di-gitignore). Berkas uji dibuat oleh agen sungguhan lewat chat: `analysis.ipynb` dan `app.py` lewat `write_file`, `data.csv` (301 baris x 62 kolom, termasuk sel `Smith, J`, `said "hi"` dan 60 sel `=1+1`) serta `tone.wav` lewat tool shell. Semuanya muncul sebagai kartu `[data-file-result]` di chat, lalu dibuka dari kartu itu.

## Hasil

| Langkah | Hasil | Catatan |
|---|---|---|
| 29a. Buka `.ipynb` dari folder kerja | ✅ | Tampil sebagai penampil notebook (`[data-notebook-preview]`: sel markdown, sel kode bernomor `[1]`, output stream, error `ZeroDivisionError: division by zero`), bukan teks mentah. Tanpa scroll horizontal. Bukti: `f/nb-dark.png`, `f/light-notebook.png`. |
| 29b. Notebook dengan HTML/JS berbahaya tidak dieksekusi | ✅ | Notebook memuat `<script>window.__pwned=1</script>` di markdown serta output `text/html` (img onerror dan script), `image/svg+xml` (onload) dan `application/javascript`. Hasil: `typeof window.__pwned === "undefined"`; 3 output tersembunyi dengan teks "HTML output not shown for safety." (2x) dan "Widget / JavaScript output not shown."; di dalam dialog 0 elemen `script`, `iframe`, `[onerror]`, `[onload]`. Markdown `<script>` tampil sebagai teks biasa. Dicek di tema gelap dan terang. |
| 29c. Buka `.csv`, tampil sebagai tabel | ✅ | `[data-table-preview]`, bukan `<pre>`. Sel `Smith, J` (koma di dalam tanda kutip) utuh di satu kolom, `said "hi"` utuh. Bukti: `f/csv-dark.png`. |
| 29d. CSV besar dipotong | ✅ | 200 baris dan 50 kolom ditampilkan dari 301 baris dan 62 kolom. Catatan di bawah tabel: "Showing the first 200 of 301 rows and 50 of 62 columns. Cells are plain text; formulas are never evaluated." Sel `=1+1` tampil sebagai teks. Tanpa scroll horizontal halaman. |
| 30a. Add to chat dari header pratinjau berkas (notebook, CSV) | ✅ | Klik "Add to chat" di header: chip `analysis.ipynb` dan `data.csv` muncul di composer (`[data-attachment-kind]`), toast "Added to chat.". Jumlah pesan di DB tetap sama (cek lewat `GET /api/conversations/{id}/messages`), jadi tidak ada yang terkirim sebelum Send. |
| 30b. Add to chat dari media | ✅ | Pratinjau `tone.wav` (pemutar audio) dibuka, "Add to chat" menambah chip `tone.wav`, pesan tidak bertambah. Bukti: `f/wav-dark.png`, `f/code-chips-dark.png` (kelima chip di composer). |
| 30c. Pilih teks kode, klik kanan, Add to chat | ✅ | Drag mouse memilih baris di `app.py`, menu klik kanan menampilkan "Add to chat" dan "Copy", chip `app.py-lines-5-8.md` muncul, pesan tidak bertambah. Lihat catatan kecil 1 di bawah. |
| 30d. Pilih teks terminal, klik kanan, Add to chat | ❌ lalu ✅ setelah perbaikan | Di build 1.13.1: tab terminal terbuka di folder kerja (`kerja-f`), perintah `echo TERM_SELECT_MARK_12345` dijalankan, teks dipilih dengan drag mouse (sorotan tampak), klik kanan: **Copy** dan **Add to chat** disabled (`data-disabled`). Setelah "Select all" dari menu yang sama dan klik kanan lagi, keduanya tetap disabled walau seluruh layar terseleksi. Bukti: `f/term-ctx-disabled-before-fix.png`, `f/term-selectall-still-disabled.png`. Setelah perbaikan (PR #1016): keduanya aktif, chip `Terminal-output-1-lines.md` muncul di composer, jumlah pesan tetap. Bukti: `f/term-ctx-fixed.png`, `f/term-chip-dark.png`. |

## Temuan ❌ dan akar masalah

**Terminal: Copy dan Add to chat tidak pernah aktif (fungsional, bukan keamanan).** `apps/ui/src/components/terminal-tab-pane.tsx` memakai `disabled={!session.term.hasSelection()}` pada kedua item menu. Nilai itu dibaca hanya saat komponen dirender, sementara seleksi xterm bukan state React. Tanpa render ulang (tidak ada output baru), item tetap disabled. Dampak: teks terminal tidak bisa ditambahkan ke chat atau disalin lewat menu klik kanan (pintasan keyboard salin tidak terpengaruh). Tes lama (`add-to-chat-sources.test.tsx`) memakai `hasSelection: () => true` tetap sehingga tidak menangkapnya. Perbaikan kecil: lacak seleksi lewat `term.onSelectionChange` dengan state, ditambah tes yang meniru seleksi yang muncul setelah render. PR terpisah: #1016 (cabang `fix-terminal-selection-menu`).

Tidak ada temuan keamanan: HTML/JS notebook tidak dieksekusi sama sekali, formula CSV tidak dievaluasi.

## Catatan kecil (tidak diubah)

1. Label chip kode `app.py-lines-5-8.md`: seleksi dimulai di ujung baris 5 (teks yang terpilih diawali newline) dan sorotan hanya baris 6 sampai 8, tetapi labelnya memuat baris 5. Kosmetik.
2. Menekan "Add to chat" dua kali untuk berkas yang sama menambah dua chip identik (`analysis.ipynb` dua kali). Mungkin disengaja, tidak ada de-duplikasi.
3. `Input.insertText` salah sasaran: saat tab chat masih aktif, teks yang saya ketik untuk terminal terkirim sebagai pesan chat. Itu kesalahan skrip uji, bukan bug aplikasi.

## Cara berkas uji dibuat, dan hal yang tidak diuji

- `gemini-3.5-flash-lite` mengabaikan tool (mengeluarkan blok `calc`), jadi dipakai `gemini-3.1-flash-lite`.
- Mode Manual menolak `write_file` dengan `Failed (permission_denied)`; dipakai mode Auto dan aturan izin per folder (`...\kerja-f\*`).
- Model sempat mencoba menulis `C:\Users\user\app.py` (path relatif dipetakan ke home). Saya klik **Deny**; berkas itu tidak ada. Tidak ada penulisan di luar folder uji.
- Tidak diuji: Add to chat dari media gambar/video (hanya audio), lebar jendela 720 px, CSV di tema terang, sumber "Add to chat" dari pratinjau di dalam panel samping (hanya dialog pratinjau).
- Slot Electron `slot1` diambil dan sudah dilepas; Electron milik saya sudah ditutup lewat PID sendiri.
