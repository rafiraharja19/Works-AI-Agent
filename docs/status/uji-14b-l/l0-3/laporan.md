# Laporan 14b-L L0.3: mockup halaman Knowledge dan Tasks

Seksi baru `halaman` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi). Tanpa kode aplikasi. Render: Google Chrome headless (bukan Electron), 1100 px lebar, terang + gelap; PNG dipotong setinggi isi (minimum 640 px). Satu grup `.ctl` dengan 13 tombol, satu per keadaan. Mengikuti keputusan yang sudah dibangun di Works: skala teks halaman P12 (label/isi 14, deskripsi/metadata 13, badge 12), tombol 30/13 (P19), input 32/14 (P20), judul kelompok 15/600 teks utama + catatan muted di luar kartu (P13, P23), kartu grouped (P24: terang = kartu putih di atas latar abu, gelap = kartu lebih terang dari latar), aksi form rata kanan dengan Batal di kiri (P21), isi 768 px, segmented varian `pane` di toolbar. Gambar mengikuti **rencana L0.3** (Knowledge = Memory + Skills & tools; Tasks 4 segmen); beda dengan Works sekarang dicatat di bawah.

## Keadaan dan berkas (sufiks `-light.png` / `-dark.png`)
| # | Keadaan | Berkas |
|---|---|---|
| 1 | Knowledge › Skills & tools › **Installed**: ListToolbar (input Search, tombol filter "Kind", tombol urut "Sort", hitungan "14 of 14" 12 px), baris ikon + nama + pill jenis (Skill/Tool/Plugin/MCP server) + satu baris deskripsi + pemakaian + toggle; tool bawaan terkunci; MCP "Needs sign-in" dengan tombol Sign in | `01-installed` |
| 1b | Menu filter terbuka (Kind: semua/Skills/Tools/Plugins/MCP servers; Status: Enabled only/Needs attention) | `02-installed-menu` |
| 2 | **Catalog**: ListToolbar + chip jenis berhitungan + chip "Works on Windows"; **satu baris per item** (ikon, nama, pill jenis, deskripsi satu baris, status Not installed/Queued/Installed, tombol Install, chevron detail) | `03-catalog` |
| 2b | Catalog dengan satu baris terbuka: URL sumber, path + SHA (mono), lisensi, tier, platform, empat pemeriksaan mesin, View source / Install; catatan "Install only queues" | `04-catalog-detail` |
| 3 | **Waiting**: kartu persetujuan (Approve / View code / Reject; Review / Not now), catatan "juga muncul di Inbox"; kelompok Recent | `05-waiting` |
| 4 | **Sources**: Recommended list, GitHub, folder lokal, "Add source…"; kelompok Manifest folder (Change folder…, Sync now, auto-approve, Revoke) | `06-sources` |
| 5 | **Knowledge › Memory**: kartu "Add a memory" terlipat (tombol "Add…"); "Saved memories" dengan ListToolbar (cari + Type + hitungan) | `07-memory` |
| 5b | Memory dengan form "Add…" terbuka (FormRow selebar kartu, Type/Importance satu `Row`, Cancel/Save memory rata kanan) | `08-memory-add` |
| 6 | **Tasks › Scheduled**: segmented 4 segmen (Scheduled, Reminders, Workflows, Activity), kartu job seperti Works | `09-tasks-scheduled` |
| 6b | **Reminders**: "New reminder" terlipat (Add…), daftar Open dengan lingkaran centang, prioritas | `10-tasks-reminders` |
| 7 | **Workflows**: daftar + editor langkah berupa kolom (Tool/Skill/Ask me first/Send to), pegangan seret, "Add step" (pola `inbox`; tanpa JSON) | `11-tasks-workflows` |
| 7b | **Activity**: ListToolbar + chip All/Chats/Jobs/Subagents/Coding agents; Waiting for you di atas, spinner, Failed | `12-tasks-activity` |
| 8 | **Audit log** dengan Developer mode hidup: segmen kelima + tag "Dev"; log append-only mono | `13-tasks-audit` |

## Beda dengan Works sekarang (`apps/ui`)
1. **Skills & tools sebagai satu halaman:** Works punya Knowledge › Skills, Knowledge › Catalog, Developer › Tools, Settings › Plugins & skills. Rencana menyatukannya (L4.4). Gambar mengikuti rencana; tab Works "Skills", "Catalog" dan "Tools" menjadi Installed / Catalog, "Queued" menjadi Waiting.
2. **Knowledge:** Works punya 4 tab (Memory, Skills, Catalog, Search). Rencana: 2 segmen (Memory, Skills & tools); tab Search dihapus (Search ada di dialog Search).
3. **Memory:** Works menaruh "Find memories" sebagai kartu terpisah dengan tombol Search. Mockup: satu ListToolbar yang menyaring langsung. Form "Add a memory" di Works terbuka lewat tombol Close/Open; mockup tetap terlipat sampai "Add…" ditekan.
4. **Catalog:** Works memakai kartu tinggi per item (pill skill/tier/MIT/Windows di baris, URL + SHA di baris sendiri) dan memuat kartu "Your manifest folder" di atas daftar. Mockup: satu baris per item, URL/SHA/tier/lisensi hanya di detail; kartu manifest pindah ke tab Sources.
5. **Tasks:** Works 6 segmen (ditambah Notifications, Audit log). Rencana: 4 segmen; Notifications dihapus (isinya masuk Inbox › Updates, preferensi di Settings › Notifications); Audit log hanya di Developer mode.
6. **Workflows:** Works mengedit langkah sebagai JSON mentah ("Steps (JSON)"). Mockup: editor langkah berbentuk kolom (butuh model data/serialisasi baru di L4).
7. **Activity:** Works punya filter berupa tombol; mockup memakai ListToolbar + chip dan hitungan.
8. Skala/ukuran, judul kelompok, kartu, dan tombol/input sama dengan Works (P12–P24).

## Keputusan pemilik (2026-11-15)
Semua jawaban = opsi (a)/rekomendasi. Gambar tidak berubah.
1. Skills & tools = segmen kedua di Knowledge (Memory | Skills & tools), tab dalam Installed/Catalog/Waiting/Sources.
2. Notifications dihapus dari Tasks; hasil job masuk Inbox › Updates. Audit log tetap hanya di Developer mode.
3. Tab Search Knowledge dihapus; pakai dialog Search.
4. Baris Catalog satu baris; detail saat dibuka.
5. Folder manifest + auto-approve di tab Sources.
6. Editor langkah Workflows berbentuk kolom. **Catatan L4:** butuh perubahan penyimpanan (model data/serialisasi langkah, bukan JSON mentah).
7. Filter (Kind) dan urut (Sort) tombol terpisah.

## Belum/Tidak dicek
- Interaksi nyata di Electron; ukuran jendela selain 1100 px (lebar 1280/1712 tidak digambar); kontras diukur hanya secara visual.
- Rumah mockup (`mockup-14b.html` penuh dengan semua iframe) tidak dirender utuh di headless; hanya halaman mandiri tiap keadaan (isi iframe identik dengan `srcdoc`, diperiksa lewat unescape).
- Gerak (animasi buka/tutup detail Catalog, seret langkah workflow, hover) tidak direkam; hanya keadaan akhir. Menu urut (Sort) dan hasil filter tidak digambar terpisah.
- Keadaan kosong dan galat tiap tab (Installed kosong, Catalog gagal sinkron, Reminders kosong) tidak digambar; dibahas L0.4 (EmptyState).
- Seksi lama `inbox` (baris 2640-an) tidak diubah; seksi `halaman` menggantikannya sebagai acuan untuk Skills & tools, Activity, Workflows.
- Ikon Tabler hanya untuk mockup; padanan Lucide dipilih saat implementasi (apple-design §7).
- `scripts/mockup-spec.mjs` tidak dijalankan (L0.8).
