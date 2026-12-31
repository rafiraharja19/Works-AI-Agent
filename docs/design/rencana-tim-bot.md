# Rencana Tim Bot: profil bot per tim (revisi Fase 35)

- Status: **draf, menunggu persetujuan pemilik** (rencana + [mockup](mockup-tim-bot.html) + ADR Fase 35.0 di [docs/ARCHITECTURE.md §18](../ARCHITECTURE.md#18-adr-fase-350-bot-inti-dan-tim-bot), menunggu keputusan `O-35-1`–`O-35-6` sebelum `35.1 🔒`). `docs/PLAN.md` belum diubah.
- Tanggal: 2026-12-17 (Works Planner). Basis: Works `origin/main` `0d8638d9`; Orca `stablyai/orca` HEAD 2026-12-17, dibaca lewat `gh api`.
- Kode produk tidak disentuh.

## 1. Latar

Rencana Fase 35 ([rencana-fase-27-36.md](rencana-fase-27-36.md) §Fase 35) memakai satu daftar Bot datar: accordion Bots di `apps/ui/src/components/app-sidebar.tsx` dan mockup `mockup-works-unified.html` (`BOTS=[...]`). Semua Bot dipakai untuk semua pekerjaan.

Pemilik ingin Bot dikelompokkan per **tim**. Contoh:

| Tim | Bot |
|---|---|
| Video Creation | Pembuat narasi, Pembuat video, Auditor |
| Coding | UI, Backend, Audit |

Tiap tim punya setelan sendiri (profil, foto, deskripsi, nama, dan lainnya), bisa ditampilkan di AppSidebar, berjalan bersamaan dengan tim lain, mengingat layout terakhir, dan memberi tanda bila butuh tinjauan saat pemilik sedang di tim lain.

## 2. Pembanding Orca

| Orca | Berkas | Dipakai di Works |
|---|---|---|
| **Bot group**: ruang obrolan, anggota = referensi bot yang sudah ada, `replyMode` bot/all/mentions, thread, home sendiri, `sidebarOrder` | `src/shared/bots/bot-group-record-schema.ts`, `bot-group-command-schemas.ts` | Pola ruang tim 35.10–35.11 |
| Sinyal sidebar `attention > unread > working` | `src/shared/bots/bot-collapsed-preview.ts` | Titik cahaya 35.5d |
| Opsi tampilan sidebar (`sortBy`, `hidePausedBots`, `hideSleepingBots`, `hidePoppedOutBots`) | `src/shared/bots/bot-sidebar-view.ts` | Pin/urutan tim 35.5 |
| Templat bot berbentuk paket (SOUL bibit, skill, jadwal mati, event ditawarkan), disalin sekali | `src/shared/bots/bot-templates.ts`, `bot-template-catalog/*` | Templat tim 35.8b |
| Bot baru menyapa dan menawarkan pengaturan di chat pertama | `bot-template-catalog/*` (`firstChat`) | Wawancara 35.6e |
| Bot mengusulkan bot lewat kartu Create | `orca bot create --offer` | Usulan bot 35.8c |

Orca **tidak** punya wadah konfigurasi per tim. Bagian itu dirancang khusus untuk Works.

## 3. Fakta Works yang berdampak

- Fase 35 belum dimulai, jadi tim bisa masuk skema sejak awal.
- Migrasi `0081` sudah terpakai (`0081_remote_device_can_approve.sql`; terakhir `0084_side_proposals.sql`). Nama `0081_bots` di rencana lama dinomori ulang menjadi `0085_bots_teams`.
- Layout tab Fase 33 disimpan di satu kunci, `works.workspaceLayout.v1` (`apps/ui/src/lib/workspace/persistence.ts:33`).
- Pillow tidak ada di `services/agent/requirements.txt`; pengolahan foto unggahan dilakukan di renderer (canvas).
- Dampak graphify: `prompt_builder.py` 74 koneksi, `app-sidebar.tsx` 44, `budget_guard.py` 23, `tool_registry.py` 15.

## 4. Keputusan pemilik (2026-12-17)

| # | Topik | Keputusan |
|---|---|---|
| TB-1 | Nama | **Tim Bot**. Tidak memakai "workspace", supaya tidak bentrok dengan workspace tab Fase 33 atau worktree |
| TB-2 | Kepemilikan | Bot milik **satu tim**; dipakai ulang lewat Duplikat atau Pindah |
| TB-3 | Memori | **Tiga lapis**: memori global Works (dibaca semua tim), catatan tim (bersama), MEMORY bot. Catatan tim lain tidak terbaca |
| TB-4 | Ruang tim | Ya, sebagai irisan menyusul (35.10–35.11, pola Orca Bot group) |
| TB-5 | Sidebar | *(direvisi 2026-12-17)* **Daftar Team di sidebar** mengikuti referensi pemilik: tiap baris berisi avatar, nama, waktu, pesan terakhir, dan titik belum dibaca. *(direvisi 2026-12-22)* Klik profil Team membuka Settings > Teams & bots dengan Team itu terpilih; panah di kanan nama membuka dan melipat daftar bot. Team tidak bisa diajak chat. Klik bot (Boss atau anggota) memindahkan ruang kerja ke Team-nya dan memulihkan layout terakhirnya. "New chat" selalu Works biasa. Hanya Team yang di-pin yang tampil |
| TB-6 | Lingkup ganti tim | Tim bawaan **"Umum"** untuk chat biasa dan bot lama. Ganti tim mengganti daftar bot, Recents, layout tab/split, dan setelan |
| TB-7 | Setelan per tim | Identitas dan mesin bawaan; izin, folder, dan whitelist; budget, notifikasi, dan kanal; templat tim. Bot mewarisi dan bisa menimpa |
| TB-8 | Penempatan | **Revisi Fase 35**, supaya skema bot tidak dimigrasi dua kali |
| TB-9 | Isi otomatis | Empat cara: dari deskripsi, katalog templat tim, wawancara di chat pertama, bot mengusulkan bot |
| TB-10 | Batas AI | AI boleh mengusulkan semua setelan termasuk izin dan folder; pemilik menyetujui sekali lewat Simpan. **Full access tidak pernah diisi AI** |
| TB-11 | Foto profil | Galeri 10 foto templat (dibuat pemilik sesuai §7) + unggah sendiri; cadangan inisial + warna gradasi; Works tidak membuat gambar. *(direvisi 2026-12-30)* 30 avatar transparan, tampil tanpa bingkai: [rencana-avatar-tanpa-bingkai.md](rencana-avatar-tanpa-bingkai.md) |
| TB-12 | Boss per Team | Tiap Team otomatis punya profil **Boss <nama Team>** sebagai orchestrator (paling atas di accordion, ikon mahkota). Pemilik tetap bisa chat langsung ke bot mana pun |
| TB-13 | Otonomi Boss | Mode **Full access**: Boss mengoper tugas ke anggota sepenuhnya otomatis. Mode **Auto**: oper tugas jalan sendiri, aksi berisiko tetap minta izin. Manual/Plan: tiap oper tugas minta izin |
| TB-14 | Boss lintas Team | Boss **tidak** boleh meminta bantuan Boss Team lain; kerja lintas Team selalu lewat pemilik |
| TB-15 | Foto bergerak | Foto profil bot dan Team boleh GIF, WebP animasi, MP4, atau WebM pendek; **selalu diputar**, kecuali Reduce motion aktif |

## 5. Masukan tambahan

1. **Tim "Umum" bawaan.** Tidak bisa dihapus. Bot dan chat lama masuk ke sini saat migrasi.
2. **Pewarisan global → tim → bot.** Tiap setelan diberi tanda "diwarisi dari tim" atau "ditimpa", dengan tombol Reset.
3. **Full access per tim.** Lencana Full access tampil di baris Team (keputusan 31d). Mode ini hanya dinyalakan pemilik dari desktop.
4. **Tim berjalan bersamaan.** Run, terminal, dan agen di tim yang tidak aktif tetap hidup. Pool kunci API tetap global. Budget tim adalah batas tambahan di atas budget global.
5. **Arsip/hapus tim.** Hanya setelah semua bot-nya dipindah atau diarsipkan. Riwayat chat tetap ada.
6. **Kanal remote.** Perintah `/tim <nama>` di Telegram/WhatsApp. Pesan masuk diarahkan ke tim kanal itu; bila tidak diatur, ke Umum.
7. **Pintasan.** `Ctrl+Alt+1..9` untuk ganti tim (bisa di-remap di Fase 36) + entri command palette.
8. **Jadwal, otomasi, webhook** dicatat dengan `team_id`.
9. **Menyusul (opsional):** pop-out tim ke jendela terpisah.

## 6. Isi otomatis profil dan konfigurasi

Keputusan TB-9: keempat cara dipakai. TB-10: AI boleh mengusulkan semua setelan, termasuk izin dan folder; pemilik menyetujui sekali lewat tombol Simpan; **Full access tidak pernah diisi AI**.

| Cara | Alur | Pengaman |
|---|---|---|
| Dari deskripsi (35.6d) | Pemilik menulis tujuan tim. Model murah (role routing 31b) menyusun JSON draf tim + N bot (nama, peran, SOUL, warna, foto, mesin, gaya, tool/skill/MCP, izin, folder). Layar tinjau bisa diedit per kolom, lalu Simpan | Validasi skema; tool/skill/MCP hanya yang terpasang; folder harus ada dan bukan berkas terproteksi; izin maksimal Auto |
| Katalog templat (35.8b) | Galeri paket tim + bot: SOUL bibit, skill, jadwal (mati), event yang ditawarkan di chat pertama | Disalin sekali; jadwal mati sampai pemilik menyalakannya |
| Wawancara chat pertama (35.6e) | Bot baru bertanya (peran, gaya, folder, alat), lalu `propose_bot_config` memunculkan kartu diff | Tidak tersimpan tanpa persetujuan |
| Bot mengusulkan bot (35.8c) | `propose_bot` memunculkan kartu Create dengan tim tujuan dan profil draf | Tidak dibuat sebelum pemilik menekan Create; batas usulan harian dihapus atas keputusan pemilik 2026-12-25 |

## 7. Foto profil (TB-11)

*(Direvisi 2026-12-30, 35.6g.)* Jumlah, area aman, latar, dan potongan bulat di bawah ini digantikan oleh [rencana-avatar-tanpa-bingkai.md](rencana-avatar-tanpa-bingkai.md).

Galeri **10 foto templat** dibuat pemilik di layanan AI lain, plus unggah foto sendiri. Cadangan saat tidak ada foto: inisial + warna gradasi. Works tidak membuat gambar.

| Butir | Spesifikasi |
|---|---|
| Jumlah | 10 foto, satu gaya seragam |
| Resolusi | 1024 × 1024 px, rasio 1:1 |
| Format kirim | PNG 8-bit sRGB, ≤ 2 MB per berkas |
| Hasil di repo | WebP 512×512 (≤ 80 KB) dan 128×128; dikonversi sekali saat dimasukkan ke repo |
| Area aman | Avatar tampil bulat: subjek di lingkaran tengah berdiameter ~80% (±820 px); sudut tanpa detail penting |
| Latar | Penuh, tidak transparan; terbaca di tema gelap dan terang |
| Keterbacaan | Jelas di 20 px: siluet sederhana, kontras tinggi |
| Larangan | Teks/huruf, watermark, logo/merek, wajah orang nyata, karakter milik pihak lain |
| Lisensi | Layanan AI yang dipakai mengizinkan hasilnya dipakai di aplikasi |
| Nama berkas | `bot-avatar-01-narator.png` … `bot-avatar-10-umum.png` |
| Usulan peran | 01 narator, 02 pembuat-video, 03 auditor, 04 desain-ui, 05 backend, 06 riset, 07 penulis, 08 analis-data, 09 asisten-jadwal, 10 umum |

`manifest.json` berisi `id`, berkas, label ID/EN, tag peran (dipakai 35.6d), dan warna dominan. Unggahan pemilik dipotong persegi dan di-encode ulang ke WebP 512 di renderer (canvas, EXIF hilang). Backend memeriksa magic bytes, ukuran, dan dimensi; SVG ditolak.

## 7b. Boss Team (TB-12 sampai TB-14)

- Dibuat otomatis bersama Team (termasuk Umum); nama, foto, dan Soul bisa diubah; tidak bisa dihapus selama Team ada.
- Pesan ke Boss dipecah menjadi tugas, dioper ke bot anggota Team itu saja, hasilnya dirangkum; keputusan penting diajukan ke pemilik sebagai Needs you.
- Chat langsung ke anggota tetap boleh (pola Orca). Boss melihat status anggota lewat Activity dan tidak menyela chat langsung.
- Di ruang tim (35.10–35.11) Boss menjawab bawaan; @nama untuk anggota tertentu.
- Otonomi mengikuti mode izin Boss (TB-13). Full access tidak pernah diisi oleh draf/templat (TB-10), jadi otonomi penuh hanya bila pemilik menyalakannya sendiri.
- Boss tidak bisa mengubah setelan anggota dan tidak bisa memanggil Boss lain (TB-14).
- Profil Boss dibuat di 35.3c; kemampuan oper tugas memakai coordinator dan `dispatch_bot` Fase 39 (irisan 39.5c). Sebelum 39 merge, Boss bekerja seperti bot biasa.

### Foto bergerak (TB-15)

- Format: GIF, WebP animasi, MP4 (H.264), WebM; tanpa suara; maks 5 detik, 512×512, 2 MB. Validasi magic bytes, ukuran, dimensi, dan durasi; SVG tetap ditolak.
- Frame pertama disimpan sebagai poster diam untuk Reduce motion dan bila berkas gagal diputar.
- Diputar selalu (keputusan pemilik), berhenti saat jendela Works tidak terlihat untuk menghemat CPU.
- Templat bergerak opsional dari pemilik: MP4/WebM 512×512, loop 2–4 detik, maks 1 MB, tanpa suara, plus PNG 1024×1024 sebagai poster.

## 7c. Keputusan suplemen mockup (2026-12-22)

Pemilik menyetujui K1–K14 di [mockup-tim-bot-suplemen.html](mockup-tim-bot-suplemen.html) sesuai rekomendasi:

- K1 (versi 3, disetujui 2026-12-22) Items = sidebar kanan yang hanya ada di chat Boss, berisi item semua bot di Team, dengan filter per bot; bisa ditutup, tombolnya menampilkan jumlah yang butuh pemilik. K2 (versi 3) satu daftar padat: Needs you, Working, Stale (terlipat), Done; di 720 px sidebar menutupi chat. K3 "stale after" per bot, bawaan 72 jam. K4 antrean FIFO, maks 10, bisa diubah/dihapus, ditahan bila gagal atau Stop.
- K5 satu baris = satu entri memori. K6 konflik per dokumen. K7 empat frekuensi look-around + Weekdays only, bawaan mati. K8 "Start chat" dan "Dismiss". K9 Undo hanya proses terakhir.
- K10 identitas pengirim persis (ID Telegram, nomor, alamat; Email perlu verifikasi). K11 pengirim di luar daftar diabaikan. K12 tiga notifikasi menyala, Mute per bot menang. K13 impor Orca pakai nama folder. K14 tombol Usage di kaki sidebar.

**Tool `bot_item` (35.5b, opsi A).** Satu tool baru khusus percakapan Bot, tanpa kartu izin: `create` (Working), `ask` (Needs you, pertanyaan + maks 4 pilihan), `done`, tautan `https`. Jawaban pemilik masuk sebagai pesan biasa ke percakapan asal lewat antrean yang sama. Bot, Team, dan percakapan diambil dari konteks run di server, bukan dari argumen model. Bot hanya bisa mengubah item miliknya sendiri. Field asing dan tautan selain https ditolak; panjang teks dan jumlah item terbuka per Bot dibatasi. Teks model dirender sebagai teks biasa. Tool tidak bisa menjawab Needs you atas nama pemilik dan tidak mengubah izin apa pun.

## 8. Irisan Fase 35 (revisi)

Urutan: `35.0 ⏸ → 35.1 🔒 → 35.2 🔒 → 35.3 🔒 → 35.3b 🔒 → 35.3c 🔒 → 35.4 🔒 → 35.4b ∥ 35.5 → 35.5d → 35.6 → 35.6f 🔒 → 35.6d 🔒 ∥ 35.6e 🔒 → 35.7 → (35.5b, 35.6b, 35.6c, 35.7b, 35.7c, 35.8, 35.8b) → 35.8c 🔒 → 35.9 → 35.10 ⏸ → 35.11 🔒` · Fase 39: 39.5b 🔒 → 39.5c 🔒

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 35.0 ⏸ | ADR Bot + Tim: skema `bot_teams`, `bot_team_docs`, `bots.team_id`, `conversations.team_id`, pewarisan, memori tiga lapis, layout per tim, sinyal lintas tim, penomoran migrasi | `docs/ARCHITECTURE.md` | Pemilik menyetujui ADR + mockup | — | S-m |
| 35.1 🔒 | Migrasi `0085_bots_teams` (atau nomor kosong berikutnya) (menggantikan `0081_bots`): tim, bot, dokumen, avatar store; isi tim Umum; backfill `team_id` | `store/migrations/0085_bots_teams.sql`, `store/bots.py`, `store/bot_teams.py` | Naik/turun; data lama masuk Umum | `test_migration_upgrade.py` | S-m |
| 35.2 🔒 | `bot_policy` dengan pewarisan global → tim → bot (izin, folder, whitelist, mesin, gaya, budget) | `bot_policy.py`, `chat_pipeline/` | Bot tidak bisa melebihi batas timnya | Test kebijakan, injeksi | S-h |
| 35.3 🔒 | API CRUD tim + bot, Duplikat/Pindah, ekspor/impor templat tim `.md`, impor `~/.orca/bots` ke tim yang dipilih | `routers/bots.py`, `routers/bot_teams.py` | CRUD dan impor berfungsi | Test API, path traversal | S-h |
| 35.3b 🔒 | Prompt bot memuat memori tiga lapis; catatan tim dikutip sebagai catatan (pola 31c) | `prompt_builder.py`, `memory_*.py` | Isolasi antar tim terbukti | Test: tim A tidak membaca catatan tim B | S-m |
| 35.3c 🔒 | Profil **Boss** per Team (TB-12–TB-14): dibuat otomatis bersama Team, tidak bisa dihapus, Soul bawaan orchestrator, tanda `is_boss`, tidak bisa mengubah anggota atau memanggil Boss lain | `store/bot_teams.py`, `routers/bot_teams.py`, `bot_policy.py` | Tiap Team (termasuk Umum) punya tepat satu Boss | Test: hapus Boss ditolak; Boss tidak bisa menyentuh Team lain | S-m |
| 35.4 🔒 | `bot_id` + `team_id` di jobs/webhooks/workflows/Inbox; budget per tim di `budget_guard`; bisu/jam tenang dan kanal per tim; `/tim` di kanal | store terkait, `routers/inbox.py`, `budget_guard.py`, gateway kanal | Pekerjaan tercatat per tim; budget tim menahan run | Test budget tim, routing kanal | S-h |
| 35.4b | Layout per tim: kunci `works.workspaceLayout.v1:<teamId>`; kunci lama dipindah ke Umum; ganti tim memulihkan layout tanpa mematikan tab latar | `lib/workspace/persistence.ts`, `lib/workspace/model.ts` | Grid pulih per tim; terminal tim lain tetap hidup | Vitest persistence + migrasi kunci | S-m |
| 35.5 | Daftar Team di sidebar (avatar, nama, waktu, pesan terakhir, titik belum dibaca; pin/unpin, urutan, rail 64px) + accordion bot di bawah Team; klik Team = ganti Team aktif dan layout | `components/app-sidebar.tsx`, `components/bots/team-list.tsx` *(baru)*  `components/app-sidebar.tsx`, `components/bots/team-switcher.tsx` *(baru)* | Sesuai mockup layar 1 | Vitest | S-m |
| 35.5d | Sinyal lintas tim: titik cahaya di avatar bot dan di avatar Team saat terlipat (`attention > unread > working`); toast "Tim X · Bot Y butuh tinjauan" + tombol Buka. *(revisi 2, 2026-12-17)* Worker tampil di bawah bot (lencana agent: Claude Code, Codex, Gemini CLI, Works; menit berjalan; menunggu izin = oranye), baris Team menampilkan jumlah yang bekerja, popover **Activity** berisi semua worker lintas tim dengan Stop/Approve tanpa pindah tim. Data worker dari store orkestrasi 39.1a; sebelum 39 merge hanya status bot yang tampil | `components/bots/*`, toast yang ada | Sesuai mockup layar 1 (Simulate) | Vitest event tim tidak aktif | S-m |
| 35.6 | `CreateTeamModal` + `CreateBotModal` (pilih tim) + `BotFirstScreen` | `components/bots/*` | Sesuai mockup layar 1 (tombol +) | Vitest | S-m |
| 35.6f 🔒 | Galeri foto profil (§7): 10 templat + manifest, pemilih foto, unggah + crop, encode ulang WebP di renderer; *(TB-15)* GIF/WebP animasi/MP4/WebM maks 5 detik, 2 MB, tanpa suara, dengan poster frame pertama | `apps/ui/src/assets/bot-avatars/*` *(baru)*, `components/bots/avatar-picker.tsx` *(baru)*, `routers/bots.py` | Sesuai mockup layar 7; SVG/berkas palsu ditolak | Vitest picker; test API magic bytes, ukuran | S-m |
| 35.6g *(baru 2026-12-30; merge PR #1228)* | **Avatar tanpa bingkai**: 30 avatar templat transparan (20 baru, 10 lama tanpa latar); bingkai gradasi hanya untuk inisial. Rincian: [rencana-avatar-tanpa-bingkai.md](rencana-avatar-tanpa-bingkai.md) | `apps/ui/src/assets/bot-avatars/*`, `components/bots/bot-avatar.tsx`, `components/bots/avatar-picker.tsx`, enam tempat pemakai | Sesuai [mockup](mockup-avatar-tanpa-bingkai.html); tidak ada bingkai saat gambar tampil | Vitest; uji interaksi 35.6f | S-m |
| 35.6h *(baru 2026-12-30)* | **Avatar bergerak**: 40 avatar animasi menggantikan 30 avatar templat; id lama dipetakan tanpa migrasi; gambar diam saat Reduce motion. Rincian: [rencana-avatar-tanpa-bingkai.md §8](rencana-avatar-tanpa-bingkai.md) | `scripts/build-bot-avatars.py`, `assets/bot-avatars/*`, `bot-avatar.tsx`, `avatar-picker.tsx` | Sesuai §8 | Vitest, pytest terfokus, Electron | S-m |
| 35.6d 🔒 | Isi dari deskripsi: `POST /bot-teams/draft`, JSON tervalidasi, layar tinjau + Simpan sekali; foto dipilih sesuai tag peran | `routers/bot_teams.py`, `bot_team_drafter.py` *(baru)*, `components/bots/team-draft-review.tsx` *(baru)* | Sesuai mockup layar 4; Full access tidak pernah muncul | Test draf: tool tak terpasang ditolak, izin > Auto diturunkan, folder terproteksi ditolak | S-h |
| 35.6e 🔒 | Wawancara chat pertama: kickoff bot baru + tool `propose_bot_config` → kartu diff | `bot_kickoff.py` *(baru)*, `tool_registry.py`, kartu chat | Sesuai mockup layar 6 | Test: tanpa persetujuan tidak ada perubahan | S-m |
| 35.7 | Settings > Tim & Bot: halaman tim (identitas, bawaan, izin, folder, budget, notifikasi, kanal, templat) + tab bot dengan tanda diwarisi/ditimpa + Reset | `components/settings/bots-section.tsx`, `team-section.tsx` *(baru)* | Sesuai mockup layar 2–3. Keputusan pemilik: Settings hanya menawarkan Manual/Plan/Auto (nilai `full_access` yang sudah ada tetap tampil dan bisa diturunkan); kontrol menyalakan Full access masuk Fase 31d | Vitest | S-m |
| 35.8b *(diperluas)* | Katalog templat tim + bot berbentuk paket; disalin sekali | `bot_templates/` *(baru)*, `components/bots/template-gallery.tsx` *(baru)* | Sesuai mockup layar 5 | Test salin sekali; jadwal mati | S-m |
| 35.8c 🔒 | Bot mengusulkan bot: tool `propose_bot` → kartu Create (batas usulan harian dihapus atas keputusan pemilik 2026-12-25) | `tool_registry.py`, kartu chat, `routers/bots.py` | Sesuai mockup layar 6 | Test: tanpa klik Create tidak ada bot | S-m |
| 35.9 | Audit fase `securitymaxxing:llm`: pewarisan, isolasi memori, Full access per tim, draf AI, `propose_*` | dokumen | — | — | S-m |
| 35.10 ⏸ | ADR ruang tim (Orca Bot group: `replyMode` bot/all/mentions, thread, batas oper Bot↔Bot selaras Fase 39) | `docs/ARCHITECTURE.md` | Pemilik menyetujui | — | S-m |
| 35.11 🔒 | Ruang tim: satu chat tim, balasan sesuai `replyMode`, Stop per bot | `routers/bot_teams.py`, `components/bots/team-room.tsx` *(baru)* | Narator → video → auditor saling oper di satu ruang | Test replyMode, Stop | S-h |
| 39.5c 🔒 *(Fase 39)* | **Boss = coordinator Team** memakai 39.2b dan `dispatch_bot` 39.5b: oper tugas hanya ke anggota Team sendiri; Full access = otomatis penuh, Auto = aksi berisiko minta izin, Manual/Plan = tiap oper minta izin; tanpa Boss↔Boss *(2026-12-31: tugas menjadi chat tugas di Bot penerima, berjalan dengan kebijakan Bot itu; rincian di [rencana-fase-25-34.md](rencana-fase-25-34.md) 39.5b, 39.5c, 39.5d)* *(2026-12-26, Fase 31e: format tugas dan laporan bersama. [rencana-agent-context.md](rencana-agent-context.md))* | `orchestration/`, `bot_policy.py` | Boss memecah dan mengoper tugas sesuai mode | Test per mode izin; panggilan ke Team lain ditolak | S-h |

### 8.1 Pecahan 35.7b (keputusan pemilik 2026-12-22)

Susunan (keputusan pemilik 2026-12-23): halaman Bot satu halaman panjang tanpa tab. Notifications adalah kartu di halaman itu; bagian Automation (35.6c) nanti juga kartu, bukan tab.

| Irisan | Isi | Status |
|---|---|---|
| 35.7b | Notifikasi per Bot: bisukan, perlu izin atau jawaban, tugas selesai, tugas gagal; semua menyala secara bawaan; bisu dan jam tenang Team tetap berlaku | Dikerjakan |
| 35.7c | Akses tamu per Bot lewat kanal (*Who can ask*) | **Menunggu ADR**; belum dimulai |
| 35.7d 🔒 *(baru 2026-12-25)* | **Ingatan bot**: `memory_save` dan peninjau belajar otomatis punya tujuan (memori bot, catatan Team, memori Works), dengan pilihan Automatically, Ask me first, atau No *(2026-12-26, Fase 31e: mengikuti 31e.9b dan 31e.9c. [rencana-agent-context.md](rencana-agent-context.md))* | Rincian RA-11 di [rencana-roles-agen.md](rencana-roles-agen.md); bisa dikerjakan sekarang |

Temuan yang mendasari pemecahan:

- Daftar global (`telegram_allowed_ids`, `whatsapp_allowed_numbers`, `email_allowed_senders`) adalah identitas pemilik dengan hak penuh: menyetujui kartu izin, `/mode auto`, `/tim`; pairing menambah ke daftar itu. Daftar ini dan perilakunya tidak diubah.
- Percakapan kanal hanya membawa `team_id`; `bot_id` kosong. Pesan kanal tidak pernah masuk ke Bot mana pun dan berjalan dengan kebijakan global.
- Verifikasi pengirim email sudah ada: `email_gateway.authenticated()` menuntut `Authentication-Results` teratas dari `mx.google.com` dengan `dkim=pass` dan `dmarc=pass` yang selaras dengan domain pengirim, ditambah satu header `From`.

Rancangan tamu yang diusulkan untuk ADR (belum disetujui):

- Orang di `who_can_ask` sebuah Bot diterima sebagai **tamu** hanya untuk Bot itu: percakapan terpisah ber-`bot_id` dengan kebijakan Bot.
- Tamu tidak punya perintah garis miring, tidak bisa menyetujui kartu (kartu menunggu di desktop), dan tidak memakai Auto.
- Isi pesan tamu ditandai tidak tepercaya. Memori pemilik, Team, dan Bot tidak masuk prompt; chat pemilik tidak terbaca.
- Satu identitas per kanal hanya pada satu Bot aktif. Daftar diubah hanya oleh pemilik di desktop; nomor dan alamat dinormalkan; identitas tidak masuk log biasa.
- Daftar yang sudah tersimpan tidak boleh aktif tanpa konfirmasi ulang pemilik.
- Ini **memperluas** permukaan masuk dibanding sekarang, berlawanan dengan syarat "daftar per Bot hanya mempersempit"; karena itu perlu ADR.

Tempelan audit 35.5b, 35.6b, 35.6c, 35.7b, dan 35.8 tetap ada, tetapi kini berlingkup per tim; nilai bawaannya diambil dari tim.

## 9. Invarian keamanan

- Bot tidak pernah melebihi batas tim. Tim tidak pernah melebihi batas global, kecuali Full access yang dinyalakan pemilik dari desktop (31d).
- Isi otomatis dan `propose_*` tidak pernah menyalakan Full access, tidak pernah membuat bot, dan tidak pernah mengubah setelan tanpa klik pemilik.
- Catatan tim dikutip sebagai catatan, bukan instruksi. Tim lain tidak terbaca.
- Foto unggahan diproses ulang (WebP, tanpa metadata); SVG ditolak.

## 10. Langkah berikut

1. Pemilik meninjau draf ini dan [mockup-tim-bot.html](mockup-tim-bot.html). Tempelan audit 35.5b/35.6b/35.6c/35.7b: [mockup-tim-bot-suplemen.html](mockup-tim-bot-suplemen.html) (menunggu persetujuan).
2. Setelah disetujui: ubah `docs/PLAN.md` baris 35, tabel Fase 35 di [rencana-fase-27-36.md](rencana-fase-27-36.md), dan urutan di [rencana-fase-25-34.md](rencana-fase-25-34.md).
3. Pemilik membuat 10 foto sesuai §7; 35.6f boleh mulai dengan placeholder.
