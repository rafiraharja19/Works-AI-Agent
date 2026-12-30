# Rencana Menu `/` berikon dan chip perintah (38.1, 38.1b, 38.2)

> **Status: DISETUJUI pemilik 2026-12-24** (rencana dan mockup). Belum ada kode fitur. Mockup: [mockup-composer-slash-chip.html](mockup-composer-slash-chip.html).
> Memperluas 38.1 dan 38.2 di [rencana-fase-25-34.md](rencana-fase-25-34.md) (D5, KB-6); mockup ini menggantikan tab D5 di `mockup-fase-25-34.html`.

## 1. Audit `main` @ `84e88278`

Berkas: `apps/ui/src/components/chat-composer.tsx`, `composer-editor.tsx`, `chat-pane-content.tsx`.

1. Menu berupa daftar teks polos bertanda `/`: tanpa ikon, kelompok, atau batas tinggi.
2. Memilih perintah hanya menulis teks `/goal ` ke kolom.
3. **Bug:** seluruh isi kolom dipakai sebagai kata pencarian. Setelah `/goal fix tests` diketik, hasilnya kosong, tetapi kotak menu kosong tetap tampil.
4. Menu hanya terbuka bila `/` huruf pertama. Side chat tidak punya menu.
5. Satu perintah per pesan; semua teks sesudahnya menjadi argumen.
6. Skill terpasang tidak ada di menu, walau `GET /api/skills` tersedia.
7. Saat agen bekerja, teks berawalan `/` tidak bisa diantre.
8. `/bg` memulai percakapan baru (`services/agent/background.py`, `_default_start`) dan tidak menerima mode atau model chat asal.

**Orca** (`stablyai/orca` @ `81eec4b8`, dibaca dari kode): skill, bot, dan berkas menjadi pil ikon + nama yang tidak bisa diedit di dalam teks (`native-chat/composer/editor/NativeChatPromptPill.tsx`); Goal dan Plan menjadi chip di baris kontrol. Works mengikuti pil di dalam teks untuk semua perintah, sesuai gambar acuan pemilik (Antigravity).

## 2. Keputusan

| # | Keputusan | Status |
|---|---|---|
| CS-1 | 38.1 dan 38.2 dimajukan sebelum 37.11 | Disetujui 2026-12-24 |
| CS-2 | Semua perintah menjadi chip dan baru berjalan saat pesan dikirim | Disetujui 2026-12-24 |
| CS-3 | Jumlah chip tidak dibatasi selama fungsinya tidak tumpang tindih; aturannya di §3 | Disetujui 2026-12-24 |
| CS-4 | Gaya chip: ikon + nama dengan latar tipis. Pilihan "tanpa latar" ditolak | Disetujui 2026-12-24 |
| CS-5 | Nilai draf tetap teks biasa; chip hanya cara editor menggambarnya | Disetujui 2026-12-24 |
| CS-6 | Item KB-6 ("Add files", "Usage", "New document", "Schedule a task") tetap berlaku: kelompok "Works", membuka fiturnya langsung dan bukan chip karena bukan perintah. Tidak digambar di mockup baru | Tetap (KB-6, 2026-11-24) |

## 3. Aturan gabungan

| Kelompok | Perintah | Aturan |
|---|---|---|
| Mode | `/plan`, `/manual`, `/auto` | satu; yang baru mengganti; bisa dengan semua kecuali `/bg` |
| Model | `/model` + pilihan model | satu; bisa dengan semua kecuali `/bg` |
| Tugas utama | `/goal`, `/bg`, `/learn`, `/compact`, `/btw`, `/plugin:perintah` | satu, karena semuanya memakai teks pesan sebagai argumen; yang baru mengganti |
| Skill | skill aktif | banyak, di mana saja dalam teks; tidak dengan `/learn`, `/compact`, `/btw` karena teksnya bukan tugas untuk agen |

- Yang akan mengganti diberi catatan "Replaces goal"; yang tidak cocok tampil redup dengan alasannya dan tidak bisa dipilih.
- Urutan kirim: mode → model → tugas utama atau pesan. Bila satu langkah gagal, langkah berikutnya tidak jalan, isi kolom dikembalikan, dan pesan galat menyebut langkah yang sudah diterapkan.
- Hanya mode atau model tanpa teks: setelan diterapkan, tidak ada pesan terkirim.
- Argumen wajib: `goal`, `bg`, `learn`. Send nonaktif sampai diisi.
- `/goal clear` tetap berlaku.
- Tiga kalimat pembuka lama ("Create a reminder", "My personal reminders", "Explain something") tetap menyisipkan teks, di kelompok sendiri di akhir menu; tidak digambar di mockup.
- Full access tidak ditawarkan sebagai perintah, sama seperti sekarang.

## 4. Menu dan chip

- `/` membuka menu di awal pesan, setelah spasi, atau setelah chip. URL dan path tidak membukanya. Kata pencarian hanya teks antara `/` dan kursor.
- Kelompok: Commands, Mode & model, Works (CS-6), Skills, Plugins. Kartu ramping (permintaan pemilik 2026-12-30): lebar maksimal 640 px, rata kiri dengan composer, selebar composer bila lebih sempit; selebar composer juga bila baris project menempel di bawahnya (New chat, pil saran disembunyikan selama menu membuka ke bawah); baris 30 px (40 px di bawah 768 px, mengikuti aturan target sentuh `[data-chat-page] button`): ikon 14 px, nama tebal 13 px, deskripsi satu baris 12 px yang mengalah agar alasan baris redup utuh. Tinggi daftar maksimal 264 px lalu bergulir. Menu di atas komposer bila muat; bila tidak, di sisi yang ruangnya lebih besar, dengan daftar dibatasi setinggi ruang itu. Hasil kosong: "No command matches".
- `↑` `↓` berpindah dan melewati yang redup, `Enter` atau `Tab` memilih, `Esc` menutup. Bila semua baris redup, `Enter` dan `Tab` tidak melakukan apa-apa.
- `/model` membuka daftar model di menu yang sama; baris model memakai `ProviderLogo`.
- Chip: ikon + nama, satu kesatuan, terhapus sekali `Backspace` atau `Delete`, dilewati sekali panah. Mengetik `/goal` + spasi langsung menjadi chip. Teks tersembunyi untuk pembaca layar: "Command: goal".
- Chip mode, model, dan tugas selalu di depan; chip skill di posisi kursor.
- Placeholder mengikuti tugas utama, misalnya "What should be finished?".
- Pesan terkirim menampilkan chip tugas dan skill di gelembung; perubahan mode dan model menjadi baris kecil di transkrip.

| Perintah | Ikon lucide |
|---|---|
| goal, bg, learn, compact, btw | `Target`, `Layers`, `Lightbulb`, `Minimize2`, `MessagesSquare` |
| plan, manual, auto | `ListOrdered`, `Hand`, `Zap` (sama dengan `chat-mode-picker.tsx`) |
| model, skill, plugin | `Cpu`, `Package`, `Plug` |

## 5. Irisan

Urutan: `38.1 → 38.1b 🔒 → 38.2`, sebelum 37.11; 38.3 tidak berubah. Perintah agen ACP (catatan 2026-12-10 di 38.1) menyusul setelah 37.6a dan masuk sebagai kelompok baru di daftar yang sama.

| Irisan | Isi | Berkas utama | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|---|
| 38.1 *(direvisi)* | Satu daftar perintah (nama, ikon, deskripsi, kelompok, argumen, aturan §3), pengurai teks menjadi token, perbaikan bug §1 no. 3. Parser `/goal`, `/bg`, dan lainnya dipakai ulang | `lib/composer-commands.ts` *(baru)*, `chat-composer.tsx` | Tidak ada perintah hilang; kotak kosong tidak muncul lagi | Vitest pengurai, filter, aturan gabungan | S-m |
| 38.1b 🔒 *(baru)* | Skill pilihan dikirim sebagai data `skills`, bukan teks, di chat, goal, dan bg. Hanya skill aktif dan tidak `tampered`; tidak menambah izin; batas jumlah; perilaku `disable-model-invocation` diputuskan di sini | `services/agent/routers/chat_stream.py`, `background.py`, rute goal, penyusun prompt | Skill pilihan dimuat di giliran itu; skill nonaktif ditolak | pytest, tinjauan keamanan | S-m |
| 38.2 *(direvisi)* | Menu berikon, chip di editor, gabungan, urutan kirim, chip di pesan terkirim, catatan di `works-design.md` | `composer-editor.tsx`, `chat-composer.tsx`, `chat-pane-content.tsx` | Sesuai mockup | Vitest (caret, undo, IME, tempel, salin), Electron terang + gelap, 1280 dan 720 | S-h |

38.2 dipecah tiga supaya tiap PR kecil (2026-12-30):

- **38.2a:** editor menggambar chip (`composer-editor.tsx`). Tinggi chip 20 px, bukan 24 px mockup (permintaan pemilik 2026-12-30).
- **38.2b1:** menu `/` berikon dan berkelompok, menu tertutup setelah perintah jadi chip, skill sebagai chip dan terkirim lewat `skills`.
- **38.2b2:** gabungan mode + model + tugas dalam satu pesan, catatan "Replaces …", urutan kirim, daftar model di menu `/`, placeholder per tugas. Selesai 2026-12-31 (branch `gabungan-perintah`, menunggu persetujuan gambar); rincian di [status](../status/composer-slash-chip.md).
- **38.2c:** chip di pesan terkirim dan baris perubahan mode/model.

Keputusan pemilik 2026-12-30: chip 20 px; alat (tools) satu per satu tidak muncul di menu `/`, cukup skill dan plugin. Pemilih Plugins & Skills di composer adalah 38.2o/38.2p, bukan 38.2b.

## 6. Risiko dan batas

- **Editor** adalah `contentEditable` buatan sendiri dengan offset teks. Chip harus dihitung sebagai teks sumbernya (`/goal `) supaya kursor, urungkan, dan daftar otomatis tetap tepat. Ini bagian paling berisiko; 38.2 memulai dari tes editor.
- **37.11** mengubah composer sesudahnya dan harus memakai daftar perintah yang sama.
- **Web remote:** perintah yang rutenya tidak ada di `remote_access.ALLOWED` disembunyikan.
- **Pesan terkirim:** perintah plugin sekarang mengirim prompt hasil perluasan. Menampilkan chip-nya setelah muat ulang butuh penyimpanan teks asal; 38.2 menilai jalurnya di awal.
- Mode dan model untuk tugas latar, menu di side chat, dan antrean pesan ber-chip saat agen bekerja tidak termasuk.
