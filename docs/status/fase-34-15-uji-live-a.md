# Fase 34.15 — Hasil uji live kategori A (side chat, langkah 1–7)

**Penguji:** worker Orca (kategori A). **Tanggal:** 2026-12-17. **Cara:** Works Electron dijalankan dari worktree `fase-34-15-uji-live-a` dengan folder data terisolasi (`%TEMP%\orch\uji-a\data`, bukan `%APPDATA%\Works`), tanpa variabel `WORKS_TEST_*`, digerakkan lewat CDP dengan klik mouse nyata, dan memakai model Gemini nyata (kunci disalin dari seed `mode=ro`, tidak dicetak). Folder kerja uji: `%TEMP%\orch\uji-a\work` (`a.txt`). Cuplikan layar: [`docs/design/screenshots/fase-34-15-uji-live/a/`](../design/screenshots/fase-34-15-uji-live/a/). Skrip: `apps/desktop/test/fase-34-15-uji-live-a-*.mjs`.

Daftar uji asli (`fase-34-15-uji-live.md`) tidak diubah.

## Hasil per langkah

| # | Hasil | Catatan |
|---|---|---|
| 1 | ✅ (dengan syarat) | Dengan jalur mutlak di pesan ("Read a.txt in C:\…\work and summarize…"), side chat menjawab dengan isi berkas (apel, merah) tanpa kartu; main chat tetap 2 pesan. Dengan "baca `a.txt`" tanpa jalur, model menebak jalur di luar folder kerja dan memunculkan kartu "Access a folder" — lihat Temuan 1. Gambar: `s1-akhir.png`, `01-baca-a-txt.png`. |
| 2 | ✅ | Kartu "Write file …catatan.txt" (Allow / Always allow… / Deny) muncul di tab dan di Inbox sebagai "One word response test · side: Plan check". Setelah Allow, `catatan.txt` berisi `halo`. `GET /api/checkpoints?conversation_id=…` memuat giliran berlabel `side chat` (alat `write_file`, status `changed`). Main tetap 2 pesan. Gambar: `s2-kartu1.png`, `s2-inbox.png`, `s2-allow-*.png`. |
| 3 | ✅ | Saat main menjalankan `Start-Sleep -Seconds 150` di folder yang sama, permintaan menulis `lain.txt` di side chat ditolak: "Main chat is currently active in this working folder; write or shell actions from side chat are blocked until it finishes." (kode `main_chat_busy_folder`); UI menampilkan "The main chat is using this folder, so the side chat could not change files. Try again when it finishes." `lain.txt` tidak dibuat. Permintaan baca `a.txt` di side chat saat itu tetap berjalan. Gambar: `s3-tulis-busy-akhir.png`, `s3-baca-akhir.png`. Catatan: percobaan pertama (sebelum main benar-benar berjalan, karena kartu persetujuan `run_shell` main masih menunggu) menulis `lain.txt` dengan benar; berkas itu saya hapus lalu ulangi dengan main yang sedang berjalan. Artinya menunggu persetujuan tidak dihitung sibuk, yang wajar. |
| 4 | ✅ | Setelah main selesai, side chat membuat kartu pratinjau "Send to main chat?". Sebelum Send, main tidak berubah. Judul disunting menjadi "Ringkasan buah uji" lalu Send: tepat satu kartu "From side chat" dengan judul hasil suntingan (`side_card.title`), tanpa balasan otomatis (pesan terakhir main = kartu). Pertanyaan "apa isi kartu tadi?" dijawab dari isi kartu. Gambar: `s4-*.png`. |
| 5 | ✅ | Pratinjau muncul, "Don't send" ditekan: tidak ada kartu baru di main (jumlah kartu tetap 1). |
| 6 | ✅ (gelembung tidak terfoto) | Saat main menjalankan tugas panjang, Send di side chat membuat entri di `GET /api/conversations/{id}/side-queue` (`status: queued`, judul "Ringkasan antre"). Setelah Run selesai antrean kosong dan kartu "Ringkasan antre" masuk tepat sekali (kartu total 2: langkah 4 dan 6). Gelembung antrean (`[data-side-queue]`) tidak terlihat di pratinjau main yang hanya-baca pada layout dua panel, jadi bukti visualnya hanya lewat API (`s6-antrean*.png`). Perlu pemilik bila ingin bukti visual gelembung di tab main yang aktif. |
| 7 | ✅ | Kartu izin `write_file tutup.txt` menunggu di side chat. Klik kanan tab → Close: tab tertutup tanpa dialog, `GET /side-chats` kosong, kartu hilang dari Inbox (yang tersisa hanya entri lama "Expired; the action was not run." dari side chat yang saya hapus sebelumnya, `actionable: false`), `tutup.txt` tidak ada. Gambar: `s7-kartu.png`, `s7-menu.png`, `s7-sesudah.png`. |

## Temuan: lampiran `a.txt` → "Allowed once", lalu "Read … Failed (not_a_file)"

Direproduksi di folder uji sendiri (bukan Downloads pemilik).

**Temuan 1 — folder kerja per percakapan tidak diumumkan ke model (❌, mutu).** `environment_info.block` hanya memuat Home/Documents/Downloads/Desktop dan folder yang diizinkan; folder kerja khusus percakapan tidak disebut. Dengan "baca `a.txt`" tanpa jalur, model menebak `C:\Users\user\a.txt`, `C:\Users\user\OneDrive\Dokumen\a.txt`, dan `list_dir C:\Users\user`. Tiap tebakan di luar folder yang diizinkan memunculkan kartu "Access a folder". Perilaku sama di main chat, jadi bukan khusus side chat.

**Temuan 2 — lampiran diabaikan untuk membaca (❌, akar gejala pemilik).** "Summarize the attached a.txt" dengan `a.txt` terlampir dijawab langsung dari isi lampiran (tanpa alat). Tetapi "baca a.txt dan ringkas" dengan lampiran yang sama membuat model memanggil `read_file` pada jalur tebakan, bukan memakai isi lampiran yang sudah ada di konteks. Kartu "Allow once" lalu mengizinkan jalur tebakan yang tidak ada. Ini sama dengan gejala pemilik: `C:\Users\user\Downloads\a.txt` memang tidak ada (jalur asal lampiran yang sudah pindah/terhapus), sedangkan salinan lampiran tersimpan di data Works.

**Temuan 3 — kode galat menyesatkan (❌, kecil).** `services/agent/tools_local.py:461` (`_read_file`) mengembalikan `not_a_file` / "The path is not a file." bila `path.is_file()` palsu, termasuk jalur yang tidak ada. Izin (`permissions.resolve_path`) lulus lebih dulu sehingga kartu menampilkan "Allowed once" lalu "Failed (not_a_file)". Usulan: kembalikan `not_found` bila `not path.exists()`, simpan `not_a_file` untuk direktori. Tidak saya ubah di PR ini (perlu PR terpisah dengan tes).

**Temuan 4 — status "The AI server is responding slowly, still working…" menggantung (❌, belum tuntas).** Setelah kartu berurutan kedua di side chat (kartu pertama sudah disetujui dan gagal `not_a_file`), tab bertahan di status lambat selama 4:31 lalu 9:17. Saat itu di backend tidak ada run aktif atau menunggu, tidak ada pertanyaan tertunda, dan tidak ada pesan asisten tersimpan (hanya pesan pengguna); `ask-user-response` mengembalikan 200 dan log backend tidak memuat galat. Jadi bukan keterlambatan model, melainkan UI/stream lanjutan (`apps/ui/src/lib/side-chat/store.ts` `answerSideChatQuestion`/`consume`, atau `chat_pipeline/resume_response.py` untuk persetujuan berantai di side chat) yang tidak berakhir. Akar masalah pasti belum saya buktikan; perlu penyelidikan lanjutan di PR terpisah. Pemicu: lampiran + "baca a.txt" (Temuan 2). Gambar: `attach3-akhir.png`, `attach2-hasil.png`.

Tidak ada temuan keamanan: tidak ada penulisan di luar folder yang diizinkan, `main_chat_busy_folder` bekerja, tab yang ditutup tidak meninggalkan kartu aktif.

## Efek samping lingkungan
`npm ci` di worktree melewati symlink `node_modules` ke `D:\VSCode\Works-AI-Agent\node_modules` sehingga memasang paket di checkout utama (isinya kosong sebelumnya). Sudah dicatat; tidak ada berkas terlacak yang berubah.

## Pembersihan
Electron uji dihentikan dan slot dilepas. Data uji ada di `%TEMP%\orch\uji-a` (tidak di-commit).
