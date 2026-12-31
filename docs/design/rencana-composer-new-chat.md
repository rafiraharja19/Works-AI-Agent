# Rencana: composer New chat dengan project, plugin, dan skill (38.2m–38.2p)

Status: **disetujui pemilik 2026-12-30** (mockup dan semua usulan §4); kode belum dikerjakan. Mockup: [mockup-composer-new-chat.html](mockup-composer-new-chat.html).

## 1. Permintaan pemilik (2026-12-30)

Ubah bentuk composer di New chat sesuai gambar acuan, lalu tambahkan pemilih project, pemilih plugin, dan pemilih skill.

## 2. Audit (`origin/main` @ `305629af5`)

### Frontend

| Bagian | Keadaan sekarang |
|---|---|
| `chat-landing-state.tsx` | New chat berisi sapaan, `ChatComposer variant="landing"`, dan empat contoh |
| `chat-composer.tsx` | Radius 16 px. Saat kosong dan tidak fokus, composer melipat menjadi satu baris 44 px |
| Mode dan model | Sudah bisa dipilih sebelum percakapan ada; disimpan sebagai `pendingMode` dan `pendingModel` per pane di `chat-store.ts` |
| Folder kerja | Hanya bisa diganti lewat kartu Environment, setelah percakapan ada. **Tidak ada pilihan di New chat** |
| Skill | Hanya di halaman Skills & tools. Tidak bisa dipilih di composer |
| Plugin | Hanya perintah `/plugin:perintah` di menu `/` |
| Chip di dalam teks | Belum ada. Sudah disetujui sebagai 38.1, 38.1b, dan 38.2, belum dikerjakan |

### Backend

| Bagian | Keadaan sekarang |
|---|---|
| Project | Tidak ada tabel project. Padanannya `conversations.work_folder` (migrasi `0070`): dipakai untuk jalur relatif, izin berkas, info Git, dan folder mesin CLI |
| Folder bawaan | Bila tidak dipilih, `get_work_folder` memakai folder izin baca-tulis **pertama**. Pengguna tidak diberi tahu folder mana |
| Keamanan folder | Folder di luar izin butuh dialog Windows. Buktinya terikat pada id percakapan, sedangkan New chat belum punya id |
| Pesan pertama | `POST /api/chat/stream` membuat percakapan dan langsung menjalankan giliran. Tidak ada kolom folder, jadi folder tidak bisa dipasang sebelum giliran pertama |
| Skill | Model melihat daftar skill, lalu memuat sendiri lewat `use_skill`. Tidak ada cara memaksa skill tertentu selain menyebutnya di teks |
| Plugin | Paket berisi skill, connector, perintah, dan hook. Aktif untuk semua chat; tidak ada pilihan per chat |
| Mesin CLI (Claude Code dan lainnya) | Works MCP sesi (37.4, sudah merge) memberi 13 tool Works, termasuk `use_skill`. **Belum ada:** connector dari plugin (`mcp_call` masih `RESERVED`, bagian 37.5) dan skrip skill (`run_skill_script` masih `UNLISTED`). Mesin CLI sendiri belum didaftarkan di aplikasi |
| Web remote | `GET /api/skills` boleh. Folder kerja dan plugin tidak ada di `remote_access.ALLOWED` |

**Kesimpulan:** project bisa dibangun di atas `work_folder` tanpa tabel baru. Skill dan plugin bergantung pada chip 38.2, jadi dikerjakan setelahnya.

## 3. Desain

**Bentuk composer (semua chat):** radius 28 px, kolom ketik di atas, lalu baris kontrol: `+`, mode, model, mikrofon bulat, dan Send bulat 36 px. Nama mode tetap Manual, Plan, Auto, Full access. Di New chat composer selalu terbuka; di percakapan perilaku melipat dan lebar 38.2i tetap.

**Baris pilihan (hanya New chat):** menempel di bawah composer dan sedikit lebih sempit, berisi Select project, Plugins, Skills, dan This computer di kanan. Hilang setelah pesan pertama. Sesudahnya project tampil di kartu Environment; skill dan plugin dipilih lewat menu `/`.

| Pemilih | Isi menu | Hasil |
|---|---|---|
| **Select project** | Folder yang terakhir dipakai, pencarian, Choose folder…, No project | Satu folder. Tombol menampilkan namanya |
| **Plugins** | Plugin terpasang dengan logo dan isinya, Manage plugins | Chip di dalam teks; boleh lebih dari satu |
| **Skills** | Skill terpasang dengan deskripsi, Manage skills | Chip di dalam teks; boleh lebih dari satu |

- Menu terbuka ke bawah supaya teks yang diketik tidak tertutup. Isi New chat digeser sedikit ke atas untuk memberi ruang.
- Memilih butir yang sudah tercentang akan melepasnya.
- Yang tidak bisa dipakai tampil redup beserta alasannya: folder hilang, plugin belum masuk, skill berubah di luar persetujuan.
- Daftar kosong menjelaskan kegunaannya dan memberi langkah pertama.
- "This computer" hanya keterangan. Di web remote tulisannya menjadi nama komputer.

| Keadaan | Project | Plugins | Skills |
|---|---|---|---|
| Biasa | ya | ya | ya |
| Agen eksternal dengan Works MCP | ya | ya, setelah 37.5 | ya |
| Agen tanpa tool Works | ya | redup | ya, isi skill dikirim bersama pesan |
| Incognito | redup | ya | ya |
| Side chat (composernya belum punya menu) | mengikuti chat utama | ya | ya |
| Web remote | redup | redup | ya |
| Layar pertama Bot | tanpa baris pilihan; Bot punya folder dan skill sendiri | | |

## 4. Arti pilihan

| # | Usulan | Status |
|---|---|---|
| NC-1 | Project = folder kerja. Tidak ada tabel atau halaman project baru | disetujui 2026-12-30 |
| NC-2 | Skill dan plugin berlaku untuk **pesan itu saja**, sama seperti chip skill di 38.1b | disetujui 2026-12-30 |
| NC-3 | Memilih plugin membuat skill dan connector-nya siap dipakai sejak awal. Plugin lain tidak dimatikan | disetujui 2026-12-30 |
| NC-4 | Choose folder… menambahkan folder ke daftar izin (Settings › Access) dengan satu dialog Windows, jadi bisa dipilih lagi di chat lain. Semua chat bisa mengubah isi folder itu sampai izinnya dicabut | disetujui 2026-12-30 |
| NC-6 | Agen eksternal memakai skill dan plugin Works yang sama, di samping bawaan agen itu. Pemilih hanya menampilkan milik Works | arahan pemilik 2026-12-30 |
| NC-7 | "This computer" ditampilkan sebagai keterangan | disetujui 2026-12-30 |
| NC-5 | Memilih apa pun **tidak menambah izin tindakan**: mode, kartu izin, dan persetujuan connector tetap berlaku | disetujui 2026-12-30 |

## 5. Backend yang berubah

1. `POST /api/chat/stream` menerima `work_folder`, hanya saat percakapan baru. Server memeriksanya dengan `check_work_folder_path` dan `folder_gate`; folder di luar izin ditolak sebelum percakapan dibuat. Folder dipasang sebelum giliran pertama.
2. `GET /api/work-folders/recent`: gabungan `work_folder` percakapan (tanpa duplikat, terbaru dulu) dan folder izin baca-tulis, dengan tanda folder hilang. Paling banyak 20. Hanya desktop.
3. `plugins` menyusul pola `skills` di 38.1b: nama saja, diperiksa di server, paling banyak 3 plugin dan 5 skill per pesan. Pilihan hanya diterima dari pesan pemilik, bukan dari email, webhook, atau jadwal.

4. **Agen eksternal:** isi skill pilihan disisipkan server ke giliran mesin CLI, jadi tidak bergantung pada agen memanggil `use_skill`. Plugin pilihan menambah skill-nya dengan cara yang sama; connector-nya lewat Works MCP setelah 37.5, dengan kartu izin Works.

Galat memakai kode yang sudah ada bila sesuai; teks yang diketik tidak hilang bila folder ditolak.

## 6. Irisan

Project bisa dikerjakan sekarang: `38.2n 🔒 → 38.2m`. Plugin dan skill menunggu chip: `38.1 → 38.1b 🔒 → 38.2 → 38.2o 🔒 → 38.2p`. Untuk agen eksternal, connector plugin juga menunggu 37.5; sampai saat itu plugin yang berisi connector redup dengan alasannya di mode agen.

| Irisan | Isi | Berkas utama | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|---|
| 38.2n 🔒 | **Folder untuk chat baru**: §5 no. 1 dan 2 | `routers/chat_stream.py`, `store/chat_data.py`, `folder_gate.py`, `routers/conversations.py` | Giliran pertama berjalan di folder pilihan; folder di luar izin ditolak | pytest: junction, UNC, folder hilang, incognito, remote; tinjauan keamanan | S-m |
| 38.2m | **Bentuk composer dan pemilih project** | `chat-composer.tsx`, `chat-landing-state.tsx`, `composer-project-picker.tsx` *(baru)*, `chat-store.ts` (`pendingWorkFolder`), `styles.css` | Sesuai mockup; tombol Plugins dan Skills belum tampil | Vitest; Electron terang dan gelap, 1280 dan 720 px | S-m |
| 38.2o 🔒 | **Plugin pilihan sebagai data**: §5 no. 3 | `routers/chat_stream.py`, `capabilities.py`, `agent_context/`, `plugin_store.py` | Skill dan connector plugin siap di giliran itu; izin tidak berubah | pytest, tinjauan keamanan | S-m |
| 38.2p | **Pemilih Plugins dan Skills** memakai daftar dan chip 38.2; chip plugin juga ada di menu `/` | `composer-item-picker.tsx` *(baru)*, `composer-commands.ts` | Sesuai mockup | Vitest; Electron | S-m |

38.2m mengubah berkas yang sama dengan 38.2 dan 37.11, jadi tidak dikerjakan bersamaan. Pemilih folder yang tadinya bagian dari 37.11 dipenuhi oleh 38.2m.

`works-design.md` sudah mencatat di log keputusan: radius composer 28 px (sekarang 16 dan 20 px di dua tempat), New chat yang selalu terbuka, dan baris pilihan.

## 7. Batas pemeriksaan

- Mockup: uji interaksi jsdom 34 lulus, 0 gagal; dilihat di Chrome pada 1280 px gelap dan 720 px terang; kontras teks redup minimal 5:1.
- Belum diperiksa di aplikasi Works. Project, plugin, dan skill di mockup adalah contoh.
- Pengaruh plugin pilihan terhadap jumlah token belum diukur; diukur di 38.2o.
