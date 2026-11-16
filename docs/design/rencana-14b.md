> Salinan di repo (14b.1, 2026-11-02) dari rencana yang disetujui pemilik. **Berkas ini sumber tunggal 14b**: perubahan rencana dicatat di tabel §8 berkas ini, bukan di folder rencana lokal pemilik. Jalur Windows di bawah (folder `.claude\plans` dan `audit-ui-ux-alat`) menunjuk alat kerja lokal; bahan yang relevan sudah ada di `docs/design/`. Tautan berkas rencana lain memakai nama aslinya (`audit-ui-ux-2026-10-31.md` = [audit-ui-ux.md](audit-ui-ux.md), `audit-ui-ux-2-2026-10-31.md` = [audit-ui-ux-2.md](audit-ui-ux-2.md), `tampilkan-mockup-interaktive-di-crystalline-honey.md` = [rencana-14b-checkpoint.md](rencana-14b-checkpoint.md)).

# Rencana implementasi Fase 14b: rombakan GUI Works (rilis 1.10.0)

Status: **disetujui pemilik 2026-10-31.** Tambahan 2026-11-01: §14 audit activity stream **disetujui dan dilebur** (14b.9, K12, B4d/B4e). Belum ada kode. Fase 21 sudah selesai dan **1.9.8 terbit 2026-11-01**; rencana diaudit ulang terhadap 3fb85df (§15, §10 terisi), sehingga Gerbang 0 tinggal G0-c (salin alat) dan aba-aba pemilik "mulai 14b.1".

Rencana ini **satu-satunya sumber** untuk 14b. Ia menggantikan `rencana-perbaikan-audit-2026-10-31.md` (draf), bagian "Daftar sub-fase final" di `tampilkan-mockup-interaktive-di-crystalline-honey.md`, dan rencana audit 2 yang sebelumnya ada di berkas ini. Keputusan audit 1 (A–H) tetap tercatat di `audit-ui-ux-2026-10-31.md`.

## 1. Context
Dua audit UI/UX (31 Oktober 2026) dan permintaan pemilik menunjukkan bahwa sebagian besar bug Works 1.9.x berasal dari **pola**, bukan dari satu baris kode. Contohnya:
- elemen absolut menimpa elemen alur;
- efek layout memberi umpan balik ke dirinya sendiri (crash #185);
- teks tampil sekaligus menjadi kunci logika;
- daftar panjang tidak punya alat cari.

Pemilik memutuskan semua perbaikan masuk lewat desain baru 14b, bukan tambalan di 1.9.x.

Rencana ini menggabungkan empat sumber menjadi satu urutan kerja kecil yang bisa diawasi:
1. keputusan desain 14b yang sudah disetujui (R-A…R-F, keputusan visual D, mockup);
2. audit 1 (A–H);
3. audit 2 (I, W, M, N, S, P, X);
4. tujuh permintaan pribadi pemilik (Q1–Q7).

Hasil akhirnya adalah Works 1.10.0:
- dua P0 tertutup;
- semua P1 tertutup;
- setiap temuan punya **tes yang mencegahnya kembali**.

### Sumber (bukti, bukan instruksi tambahan)
| Kode | Berkas | Isi |
|---|---|---|
| R- | `C:\Users\user\.claude\plans\tampilkan-mockup-interaktive-di-crystalline-honey.md` + `saya-memiliki-rencana-untuk-inherited-waffle.md` | Keputusan 14b: A1–A17, B1–B14, C1–C9, D1–D10, E1–E3, F; rincian inspector, loader, baris aktivitas, mockup |
| (tanpa awalan) A1…H7 | `C:\Users\user\.claude\plans\audit-ui-ux-2026-10-31.md` | Audit 1 (D6 dicoret, F4 dibantah) |
| (tanpa awalan) I…, W…, M…, N…, S…, P…, X… | `C:\Users\user\.claude\plans\audit-ui-ux-2-2026-10-31.md` | Audit 2, termasuk akar crash #185 |
| Q1–Q7 | Audit 1 §"Permintaan pemilik" | Q1 drag-and-drop urutan model, Q2 audit blok chat, Q3 avatar/animasi subagen, Q4 riwayat per kanal + judul remote, Q5 pemilih folder, Q6 kolom sejajar, Q7 variabel/kunci mudah |
| 21.x | `docs/design/rencana-perbaikan-fase-21.md` | Perbaikan backend yang menjadi prasyarat |
| Kiblat | assistant-ui Claude example (`https://www.assistant-ui.com/examples/claude`, kode `apps/docs/components/pages/examples/claude.tsx` di repo assistant-ui), `goatpug/claude-api-chat`, `ezetech/anthropic-gui`, reflex claude-chatbot-clone | Patokan pola dan tampilan Claude.ai (hanya rujukan; library-nya tidak dipakai, merek tidak ditiru). Lihat §6a |

Kode ID: audit 1 dan audit 2 ditulis tanpa awalan (polanya tidak bertabrakan). Butir rencana 14b memakai awalan **R-**. Permintaan pemilik memakai **Q**.

## 2. Aturan kerja (berlaku untuk semua sub-fase; tidak diulang di bawah)
1. **Peran:**
   - **Sonnet** mengimplementasi.
   - **Opus** mengerjakan Gerbang 0 (§4), tinjauan kode per sub-fase, dan perubahan rencana.
2. **Cabang:**
   - Satu sub-fase = satu cabang `fase-14b-<id>-<slug>` dari `origin/main` terbaru = satu PR. Satu irisan = satu commit.
   - Selalu di **worktree terpisah**. Checkout `D:\VSCode\Works-AI-Agent` dipakai sesi lain: jangan pindah branch, commit, atau membuat berkas di sana.
   - Venv backend di worktree: lihat memori `release-build-gotchas`.
3. **Commit dan PR:**
   - Commit memakai `git -c user.name="RAFI RAHARJA" commit`.
   - PR, CI hijau, lalu merge commit sesuai izin tetap D2, **setelah pemilik menyetujui tinjauan sub-fase** (§3.3).
   - Dilarang push ke `main`, force push, atau menghapus tag.
4. **Data:**
   - DB nyata (`%APPDATA%\Works`) tidak pernah dibuka.
   - Skrip dan tes memakai `WORKS_DATA_DIR` sementara. Pratinjau memakai `.preview-data` atau data dir buatan `seed_ui_audit.py`.
   - Jangan mengimpor `main` tanpa `WORKS_DATA_DIR` (memori `never-touch-live-db-from-scripts`).
   - Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan Supabase MCP.
5. **Bahasa dan desain:**
   - Teks UI dalam bahasa Inggris. Dokumen dan komentar proyek dalam bahasa Indonesia. File Python memakai newline LF.
   - UI mengikuti `docs/design/apple-design.md` versi 14b.1.
6. **Dependensi dibekukan** (PLAN §3.3). Tidak ada paket npm atau pip baru. Font serif dibundel sebagai aset lokal. Komponen baru dibangun di atas Radix yang sudah ada (dialog, popover, dropdown-menu, radio-group, tooltip).
7. **Dokumentasi di commit yang sama** (PLAN §0.4): rute baru masuk `api-endpoints.md` + `test_route_inventory`, migrasi masuk `database.md`, modul masuk `code-map.md`. Nomor migrasi = nomor berikutnya saat itu (jangan menulis angka tetap; Fase 21 memakai 0061 dan seterusnya).
8. **Lokasi kode:** rencana ini menyebut berkas, bukan nomor baris. **Grep ulang sebelum mengedit**, karena kode bergeser setelah Fase 21.
9. **Notifikasi:** kirim PushNotification setiap sub-fase selesai, saat butuh keputusan, atau saat terhenti.
10. **Kerja tahan putus:** perbarui `docs/status/fase-14b.md` di setiap akhir sub-fase (langkah terakhir, langkah berikutnya, menunggu apa).

## 3. Siklus kerja dan gerbang (didefinisikan sekali)

### 3.1 Siklus satu irisan
1. Grep ulang lokasi yang disebut irisan. Bila kenyataan berbeda dari rencana, ikuti §7 (kontrol perubahan) sebelum menulis kode.
2. **Tes merah dulu:**
   - Tulis tes yang gagal di kode sekarang dan membuktikan masalahnya.
   - Untuk temuan yang punya angka terukur (I6.2, I7.1, M6.1, I9.1, S7.1, P3.2, dan lain-lain), tes atau skenario sapuan harus memakai angka itu.
   - **Pembagian alat uji:**
     - Klaim layout, ukuran, posisi, tinggi, sejajar, dan uji hit **hanya** dibuktikan oleh `ui-sweep` (Chromium nyata).
     - jsdom selalu mengembalikan rect 0, jadi **dilarang** menulis assert rect di vitest.
     - Vitest hanya memeriksa struktur dan semantik: `<pre>` ada, `id` yang dikirim, ARIA, pemetaan payload, dan perilaku keyboard.
3. Implementasi minimal yang membuat tes hijau.
4. **Gerbang irisan** (semua yang relevan dengan berkas yang disentuh):
   - `cd apps/ui && npm run typecheck && npm run lint && npm test`
   - `cd apps/desktop && npm test` (bila `apps/desktop` tersentuh)
   - `cd services/agent && WORKS_DATA_DIR=<folder sementara> .venv/Scripts/python.exe run_offline_tests.py`, harus 0 gagal (bila backend atau dokumen tersentuh; suite ini juga menjalankan `test_docs_sync` dan `test_route_inventory`)
5. Commit satu irisan, dengan pesan menyebut ID yang ditutup.
6. **Aturan gagal:**
   - Irisan berikutnya tidak dimulai sebelum gerbang irisan hijau.
   - Galat diperbaiki di irisan yang sama.
   - Setelah 3 percobaan gagal, atau bila perbaikan butuh mengubah rencana: BERHENTI, tulis status, kirim PushNotification.

### 3.2 Gerbang sub-fase (sebelum PR dibuka untuk tinjauan)
1. Semua gerbang irisan hijau di ujung cabang.
2. `cd apps/ui && npm run build`, lalu `cd apps/desktop && npm run test:ui-sweep` (alat dari 14b.T). Sapuan adalah **gerbang lokal**: CI hijau tidak dianggap sebagai lulus sapuan.

   | Tingkat | Kapan | Cakupan | Target durasi |
   |---|---|---|---|
   | Cepat (`--tier quick`) | Setiap sub-fase UI (boleh juga per irisan) | Lebar 600/720/1024/1280, band 1488–1712 langkah 40, 1920/2400; dark; skala 1; skenario yang tersentuh | ≤ 10 menit |
   | Penuh (`--tier full`) | 14b.5, 14b.16, 14b.4, 14b.R | Lebar 600–2400 langkah 40; light dan dark; skala 1 dan 1,25; `--fullscreen`; semua skenario | ≤ 2 jam (jalan di latar) |

   Syarat lulus:
   - nol kegagalan baru;
   - entri `ui-sweep-known.json` milik sub-fase ini sudah dihapus.
3. `npm run test:e2e` di `apps/desktop` bila shell, chat, atau Electron tersentuh.
4. Screenshot light/dark × 720/1280/1920 lewat `test:ui-sweep -- --shots`. Lampirkan ke PR.
5. **Uji manual Electron** yang tercantum di sub-fase itu. Hasilnya ditulis di deskripsi PR (lulus, gagal, atau tidak bisa diuji beserta alasannya).
6. Checklist `apple-design.md` §10 pada komponen yang berubah.
7. Tinjauan Opus: `code-review` medium. Ditambah tinjauan keamanan untuk 14b.B2 (gateway), 14b.10b (iframe web-app), dan 14b.14 (IPC dialog).
8. Perbarui baris 14b di `docs/PLAN.md`, kolom status di matriks cakupan `docs/design/rencana-14b.md` (§9), dan `docs/status/fase-14b.md`.

9. **Laporan komparasi Plan/Mockup vs Works (wajib mulai 14b.9 irisan 9f; format di §3.5).** Ditulis sebelum PR dibuka dan dilampirkan ke PR.

### 3.3 Akhir sub-fase
- PR dibuka.
- PushNotification berisi ringkasan dan tautan screenshot.
- **BERHENTI:** pemilik meninjau.
- Setelah disetujui: CI hijau, merge (D2), hapus cabang lokal, lalu sub-fase berikutnya.

### 3.5 Laporan komparasi Plan/Mockup vs Works (wajib mulai 14b.9 irisan 9f; keputusan pemilik 2026-11-03)
Tujuan: pemilik bisa langsung mengoreksi dan merevisi tanpa menebak apa yang dikerjakan. Alasan: bar mode composer terlewat di 14b.16a karena hanya status "selesai" yang dilaporkan, bukan perbandingan baris-per-baris dengan rencana; dan tangkapan layar kadang tidak memuat fase sebelumnya.

**Berkas:** `docs/status/komparasi/<sub-fase>.md` (satu per sub-fase atau PR irisan), screenshot di `docs/status/uji-14b/<sub-fase>/`. Tautan laporan ditaruh di deskripsi PR dan di `docs/status/fase-14b.md`.

**Aturan isi:**
1. **Setiap baris tabel rencana sub-fase itu muncul sebagai satu baris laporan**, termasuk yang tidak dikerjakan (status ❌ dan alasannya). Dilarang melewati baris. Janji di mockup (`mockup-14b.html`) yang relevan ikut dibuat baris sendiri.
2. **Bukti visual berdampingan:** untuk baris yang berubah di layar, ambil screenshot Works (terang dan gelap, lebar 1280) dan, bila ada mockup, render bagian mockup yang sama dan tampilkan bersebelahan. Penjelasan satu kalimat menyebut apa yang sama dan apa yang beda. Baris non-visual (backend, perilaku) diganti bukti tes/log.
3. **Screenshot jujur:** sebelum memotret, cabang sudah memuat `origin/main` terbaru (fase sebelumnya ikut tampil) dan `apps/ui` sudah di-build ulang. Laporan mencatat SHA commit yang dipotret, waktu build, dan data seed yang dipakai. Screenshot yang tidak memuat fase sebelumnya dianggap tidak sah.
4. Pemisahan yang tegas: **Sesuai rencana**, **Beda dari rencana (disengaja, dengan alasan)**, **Belum/tidak dikerjakan**, dan **Tambahan di luar rencana**. Tidak ada baris tanpa status.
5. **Temuan terbuka** dan hal yang **tidak teruji** (beserta alasan) ditulis di bagian tersendiri; temuan baru diberi ID `N14b-<n>`.
6. Kolom **Koreksi pemilik** dikosongkan agar pemilik mengisi langsung; sesi revisi memakai kolom itu sebagai daftar kerja.

**Templat:**

```
# Komparasi <sub-fase> · <tanggal>
Commit dipotret: <sha> · dibangun: <waktu> · seed: <nama> · cabang memuat origin/main <sha> ya/tidak

| # | ID / irisan | Rencana atau mockup menjanjikan | Hasil di Works (penjelasan) | Bukti (SS terang / gelap / tes) | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | 9f-1 | ... | ... | [terang](...) [gelap](...) | ✅ / ◐ / ❌ / ➕ | |

## Beda dari rencana (disengaja)
## Belum dikerjakan
## Tambahan di luar rencana
## Temuan terbuka (N14b-n)
## Tidak teruji dan alasannya
```

### 3.6 Gerbang audit pemilik setelah 14b.9f (keputusan pemilik 2026-11-03)
> **Penutupan gerbang (pemilik 2026-11-06):** audit pemilik dijalankan lewat demo pasca-audit; revisinya adalah [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md). Gerbang tertutup setelah P11 rencana itu lulus dan revisi tambahan L-G (bila ada) di [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) selesai.
Urutan: (1) kerjakan **14b.9 irisan 9f** dengan laporan komparasi (§3.5); (2) **BERHENTI**: pemilik mengaudit semua sub-fase yang sudah selesai, dari yang paling awal sampai kembali ke 9f; (3) pemilik menjawab temuan dan memberi koreksi, revisi dikerjakan; (4) baru sub-fase sesudah 9f dikerjakan.

Gerbang dibuka setelah irisan G0–G3 (`rencana-gerbang-3-6.md`) merge; mockup adalah sumber kebenaran desain (pemilik 2026-11-06).

| Urutan audit | Sub-fase | PR | Yang diaudit pemilik |
|---|---|---|---|
| 1 | 14b.1 Dokumen dan aturan | #199 | Aturan kerja, kontrak K1–K12 di `apple-design.md`, mockup |
| 2 | 14b.T Alat uji UI | #200 | Alat `ui-sweep` dan skenario |
| 3 | 14b.B1 Kanal asal dan judul | #201 | Filter kanal di Recents, judul percakapan |
| 4 | 14b.B2 Kontrak kartu dan teks | #202 | Kartu persetujuan dan pertanyaan |
| 5 | 14b.B3 Data dan endpoint baru | #203 | Developer mode, pengaturan baru |
| 6 | 14b.B4 Frame stream | #204 | Frame stream di UI |
| 7 | 14b.6 Token, tipografi, kontrol dasar | #205 | Warna, font, Button, Switch, Select |
| 8 | 14b.2 Shell dan sidebar gabungan | #206 | Sidebar tiga keadaan, logo W, Starred, grup kanal, Search |
| 9 | 14b.5 Session rail dan Explain | #207 | Rail kanan, popover Explain |
| 10 | 14b.16 Dock bawah dan QuestionCard | #209 | Dock, antrean, kartu pertanyaan inline |
| 11 | 14b.qf Kontras dan Esc | #210 | Perbaikan cepat kontras dan tombol Esc |
| 12 | 14b.10a Composer dan pesan | #212 | Bubble, aksi hover, pemilih model |
| 13 | S2-7 Riwayat kosong | #213 | Keadaan kosong riwayat |
| 14 | 14b.10b Blok konten | #214 | `ChatBlock`, tabel, chart, WebAppFrame |
| 15 | 14b.10c Side chat bertab (PR 1 + perbaikan + revisi) | #215, #216 | Tab, 4 posisi, Fill/Split, mengapung, strip aktivitas |
| 16 | 14b.10a-R Revisi composer | #217 | Composer dua lapis, mode di baris kontrol, model awal, tile lampiran |
| 17 | 14b.10e Penyederhanaan | #218 | Tanpa toast sukses, tanpa glow/outline, tile persegi, latar dan composer side chat |
| 18 | 14b.9 Activity stream: PR 1 dan 9b-2 | #219, #220 | `ActivityGroup`, header stream, kartu lama dihapus |
| 19 | 14b.9 irisan 9a | #221 | Sambung ulang, `task_status`, muat ulang |
| 20 | 14b.9 irisan 9c | #222 | Baris subagen dan tugas latar |
| 21 | 14b.9 irisan 9d | #223 | Spinner Recents, titik waiting, Context/Changes hidup |
| 22 | 14b.9 irisan 9e | #224 | Ringkasan giliran, footer perubahan, nomor retry |
| 23 | 14b.9 irisan 9f | (PR baru) | Dengan laporan komparasi §3.5 |

Sub-fase 1–22 dikerjakan sebelum aturan §3.5 ada, jadi belum punya laporan komparasi. **Atas permintaan pemilik**, laporan retroaktif (hanya baca, tanpa mengubah kode) dibuat per sub-fase sebelum atau selama audit; tanpa permintaan, pemilik mengaudit langsung di aplikasi dengan rencana sub-fase itu sebagai pembanding. Sub-fase yang belum selesai dan menunggu arahan (10c PR 2 dan 3, 10d) tidak ikut audit ini.

### 3.4 Aturan siap rilis
Setiap sub-fase yang di-merge meninggalkan `main` dalam keadaan bisa dirilis:
- Tidak ada permukaan yang dihapus tanpa pengganti di PR yang sama.
- Perubahan backend tetap kompatibel dengan UI yang masih ada di `main`.
- Kartu tertunda yang tersimpan dari versi lama tetap bisa dijawab.

## 4. Gerbang 0: masuk setelah Fase 21 selesai (Opus, tanpa kode)
**Syarat:** `docs/PLAN.md` baris Fase 21 menyatakan perbaikan 21.1–21.7 ☑ dan rilisnya terbit.

| Irisan | Isi | Selesai bila |
|---|---|---|
| G0-a | `git fetch`, catat SHA `origin/main`. Diff sejak `54ea008` untuk berkas acuan:<br>- **UI:** `chat-ask-user-question.tsx`, `chat-explain-gutter.tsx`, `lib/explain-gutter.ts`, `routes/chat.tsx`, `components/kit.tsx`, `lib/api.ts`, `settings/subagents-section.tsx`, `settings/access-section.tsx`<br>- **Backend:** `tools_*.py` (termasuk pemindaian ulang string Indonesia; 21.3 mungkin sudah menutup sebagian B2d), `run_status.py`, `telegram_gateway.py`, `whatsapp_gateway.py`, `chat_pipeline/helpers.py`, `chat_pipeline/finalize.py`, `chat_pipeline/stream_response.py`, `subagents.py`, `explain_notes.py`, `routers/side_chat.py`, daftar `store/migrations/` | Tabel "Status @<sha>" ditulis di §10: setiap P0/P1 berstatus *masih ada* atau *sudah tertutup oleh 21.x* |
| G0-b | Catat hasil Fase 21 yang dipakai 14b:<br>- B-F1 (subagen dan kartu);<br>- C-F10 (Telegram "Setujui sesi ini");<br>- AB-04-05 (model judul ke registry, menyentuh G3);<br>- 21.1 #3 `messages.origin` (provenance, **bukan** kanal asal);<br>- AB-03-11 (`ask_user_question` per kanal);<br>- nomor migrasi berikutnya;<br>- nomor rilis terakhir | Daftar ditulis di §10 |
| G0-c | Tulis ulang irisan yang terdampak (§7), lalu salin skrip alat dari `C:\Users\user\.claude\plans\audit-ui-ux-alat\` (lihat §11) | Log perubahan §8 terisi. PushNotification. **BERHENTI** sampai pemilik memberi aba-aba "mulai 14b.1" |

## 5. Urutan kerja
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Urutan untuk sub-fase sesudah 9f, termasuk Fase 14c, ada di sana; tabel di bawah hanya jejak; jangan dipakai sebagai instruksi.
Nomor sub-fase tetap (dipakai di audit, memori, dan status). Kolom "Langkah" adalah urutan pengerjaan.

Kolom "Butuh" hanya memuat ketergantungan nyata. Urutan pengerjaan tetap mengikuti kolom Langkah.

| Langkah | Sub-fase | Nama | Butuh | Menutup P0/P1 |
|---|---|---|---|---|
| 1 | 14b.1 | Dokumen dan aturan (hanya dokumen) | G0 | — |
| 2 | 14b.T | Alat uji UI | 14b.1 | (membuktikan semua P0/P1 terdeteksi) |
| 3 | 14b.B1 | Backend: kanal asal dan judul | 14b.1 | G1, G3 |
| 4 | 14b.B2 | Backend: kontrak kartu dan teks | 14b.1 | (dasar I6.2) |
| 5 | 14b.B3 | Backend: data dan endpoint baru | 14b.1 | — |
| 6 | 14b.B4 | Backend: frame stream | 14b.B2 (kode galat) | — |
| 7 | 14b.6 | Token, tipografi, kontrol dasar | 14b.1 | F5, S7.2/C3.2 |
| 8 | 14b.2 | Shell dan sidebar gabungan | 14b.6, 14b.B1 | — |
| 9 | 14b.5 | Inspector melayang, Explain popover | 14b.2, 14b.B3 | **I9.1 (P0)**, M6.1, I9.2 |
| 10 | 14b.16 | Dock bawah chat dan QuestionCard | 14b.5, 14b.B2 | **I6.2 (P0)**, I7.1, I6.1, I6.3 |
| 11 | 14b.10a | Composer dan pesan | 14b.16, 14b.B3, 14b.B4 | — |
| 12 | 14b.10b | Blok konten (`ChatBlock`) | 14b.10a | — |
| 13 | 14b.10c | Side chat bertab dan Chapters | 14b.10a, 14b.B3 | — |
| 13a | 14b.10e | Penyederhanaan tampilan chat (revisi pemilik, menunggu arahan) | 14b.10a-R, 14b.10c | — |
| 14 | 14b.9 | Agentic activity stream | 14b.10a, 14b.B4, 14b.B3g | — |
| 15 | 14b.3 | Landing dan onboarding | 14b.10a | — |
| 16 | 14b.4 | Settings modal dan penataan pane | 14b.6, 14b.B3 | — |
| 17 | 14b.13 | Pencarian dan filter | 14b.4 | S7.1, S7.3, P3.2, D1, D2 |
| 18 | 14b.14 | Settings yang mudah | 14b.13 | C0.1, C2.1/S6.1, C2.2/S6.2 |
| 19 | 14b.11 | Skills & tools, Inbox, Knowledge, Tasks | 14b.13, 14b.B2 | — |
| 20 | 14b.15 | Identitas dan kartu subagen | 14b.9, 14b.5, 14b.4 | — |
| 21 | 14b.12 | State, galat, notifikasi | semua di atas | — |
| 22 | 14b.7 | Loader logo dan splash | 14b.12 | — |
| 23 | 14b.8 | Motion dan kinerja | 14b.7 | — |
| 24 | 14b.R | Rilis 1.10.0 | 14b.8 | gerbang akhir |
| — | 14b.20 | Folder kerja per percakapan (**TERTAHAN**: keputusan arsitektur pemilik; tidak masuk urutan sebelum diputuskan) | 14b.14 (14a), 14b.4 (4d) | — |

**Alasan urutan:**
- Backend dikunci dulu (keinginan pemilik: fiksasi backend sebelum frontend).
- Lalu token, karena hampir semua komponen memakainya.
- Lalu dua sub-fase P0 secepatnya (14b.5, 14b.16).
- Setelah itu chat, Settings, halaman, lalu polish.
- 14b.15 tidak lagi menunggu B-F1, karena Fase 21 sudah selesai.

## 6. Kontrak desain K1–K11 (aturan + komponen + tes; ditulis ke `apple-design.md` di 14b.1)
Sub-fase yang membangun komponen wajib menulis tesnya. Sub-fase sesudahnya wajib memakai komponen itu dan tidak boleh membuat varian sendiri.

| K | Nama | Aturan inti | Komponen | Tes wajib |
|---|---|---|---|---|
| K1 | Dock bawah chat | Pola `ViewportFooter` Claude: dock adalah footer **sticky** di dalam area gulir, selebar kolom pesan, dengan gradasi pudar di belakangnya. Isinya berurutan dari atas: tombol bulat panah-bawah "jump to latest" di tengah tepi atas dock, strip pemberitahuan (maksimal satu), chip "Works is waiting for your answer ↑" (hanya bila kartu aktif berada di luar layar; klik = gulir + fokus ke kartu), baris goal/todo ringkas, dan composer. **Tanpa slot kartu** (revisi pemilik 2026-11-01: kartu inline, K2). Tidak ada `position:absolute` yang menimpa elemen alur | `ChatDock` | Uji hit di tinggi viewport 500/600/800/1080 untuk keadaan: landing, percakapan, kartu aktif di layar, kartu aktif di luar layar (chip), goal+todo aktif |
| K2 | `QuestionCard` | Pola widget pertanyaan Claude.ai, **inline di kolom chat** (revisi pemilik 2026-11-01, §14.2b, mockup `works_inline_question_card_mockup`):<br>- dirender di dalam segmen pesan asisten pemiliknya (`botMessageId`), setelah narasi/grup aktivitas yang mendahului; ikut menggulir; saat muncul digulir ke tampilan;<br>- **tuan rumah setelah muat ulang** (audit ulang §15): selama jeda belum ada baris asisten di DB; `withRestoredQuestion` (`chat-store.ts:531-581`) sudah membuat bubble bot sementara (`uid()`, `streamStatus: "awaiting_input"`) setelah pesan pengguna terakhir. Kartu inline dirender di bubble itu, dan bubble diisi `partial_text` dari B4e. Bila pertanyaan sudah dijawab dari Telegram/WhatsApp, status percakapan bukan `awaiting_input` sehingga tidak ada bubble maupun kartu (`chat-store.ts:543`); jejak "Answered" datang dari pesan hasil resume;<br>- tanpa batas tinggi kartu dan tanpa gulir bersarang; hanya blok detail ≤ 320 px; footer keputusan di bawah detail di dalam kartu;<br>- banyak pertanyaan: "1 of N" + Back/Next/Submit; konfirmasi 2 opsi `kind: question` = dua tombol mendatar dengan `Ctrl ⏎` (AS-57), selain itu baris bernomor. **Kartu izin (`kind: approval`) selalu baris bernomor**, berapa pun opsinya: probe §15 menunjukkan izin 2 opsi (`coding_agent`, `execute_code`, tulis Google, browser) dan 3 opsi (`run_shell`, `write_file`, `outside_access`, MCP umum) untuk jenis kartu yang sama, sehingga tata letak tidak boleh bergantung pada tool; `options[].tone` (AS-50); "Other…" sebagai opsi terakhir bila jawaban bebas diizinkan (AS-54);<br>- keadaan Sending / Failed to send · Retry (AS-52); setelah dijawab ciut **di tempat** menjadi "Answered · … · Show"; Expired dan Cancelled (AS-53) menetap di posisinya;<br>- tanpa Pin;<br>- judul `headline` satu baris, isi `body` 400;<br>- detail `code`/`diff`/`command`/`path` lewat `CodeBlock`/`DiffView`;<br>- jenis kartu dari `kind`, bukan teks header;<br>- opsi berupa baris daftar dengan lencana nomor di kiri (angka 1–N langsung memilih);<br>- izin hanya **Allow once / Allow for this chat / Deny**, tanpa Skip; pertanyaan biasa tetap punya Skip;<br>- mengetik di composer saat kartu terbuka: untuk pertanyaan = jawaban bebas ("Other"); untuk izin = Deny + pesan "what to do instead";<br>- fokus ke opsi pertama (kecuali composer sedang diketik); roving tabindex | `QuestionCard`, `PlanCard` | **Sapuan:** isi 500 baris tetap di dalam blok detail ≤ 320 px, tombol keputusan lolos uji hit setelah kartu digulir ke tampilan. **Vitest:** kartu dirender di pesan `botMessageId`; ciut di tempat setelah dijawab; kode berindentasi dalam `<pre>`; label diganti, `id` yang dikirim tetap; payload lama dirender dan bisa dijawab |
| K3 | Panel melayang | Session rail (dulu "inspector"; toggle Hide/Show session rail), side chat, dan panel berkas **tidak** memindahkan atau mempersempit kolom chat lewat `transform`. Area gulir diberi `padding-right` selebar panel. Kolom chat tidak pernah `left < 0` atau `right > viewport`. Gutter Explain dihapus dan diganti popover pada teks | `Inspector`, `InspectorCard` | Sapuan lebar 600–2400 px (langkah 40) dengan Explain, panel buka/tutup, dan kartu buka/tutup: nol galat, kolom di dalam viewport |
| K4 | Ketahanan render | Fitur sekunder dibungkus `FeatureBoundary` ("This part could not be shown"). Root route punya `errorComponent`/`notFoundComponent`. Dilarang efek tanpa dependensi yang memanggil `setState` dengan nilai turunan layout. Ukuran dibaca dari `offsetLeft/offsetWidth`, bukan rect bertransform. Pengukuran ulang dibatasi satu kali per `requestAnimationFrame` | `FeatureBoundary`, `NotFoundPage` | Anak yang melempar galat tidak menjatuhkan halaman. Lint `react-hooks/exhaustive-deps` = error |
| K5 | `ChatBlock` | Pola artifact Claude:<br>- satu bingkai: ikon jenis + judul, lalu jenis sebagai teks sekunder sentence case ("Chart", "Interactive app") **sekali**, tanpa label kapital; aksi muncul di kanan saat hover;<br>- blok besar/interaktif (web-app, dokumen, kode panjang, diagram) tampil sebagai pratinjau ringkas + "Open" ke panel artifact (sheet inspector);<br>- widget data tampil inline; blok panjang (tabel > 12 baris, resep, opsi) dilipat dengan "Show more" (bukan gulir bersarang);<br>- berat huruf 400/600; tabel `callout` 13 px;<br>- gambar menjaga rasio (maksimum tinggi 320 px);<br>- web-app: "From <source>", batas waktu muat, baris izin;<br>- tema Mermaid hanya memakai token terdefinisi | `ChatBlock`, `WebAppFrame` | Snapshot setiap jenis artifact dengan data kosong/panjang/lebar. Tidak ada `font-weight` 500/700 |
| K6 | Teks tampil dibuat klien | Backend mengirim `kind`/`code`/`id` + data. Teks tampil Inggris dibuat klien. Satu peta deskripsi tool. Item Activity dibangun dari `kind` + `summary` | peta `lib/tool-descriptions.ts` | Pemindai string Indonesia di jalur tampil, termasuk hasil API yang ditampilkan. `web_search` berdeskripsi sama di semua layar |
| K7 | Daftar panjang | Pola halaman Chats/Projects Claude.ai: daftar > 10 item memakai `ListToolbar` (kotak "Search …" selebar daftar, menu filter/urut di kanan, teks hitungan abu "12 of 143"). Pola izin tool connector Claude.ai: satu `ToolList` dengan grup terlipat per sumber, lalu subgrup "Read-only tools" / "Write tools", kontrol per grup dan per tool, nama tanpa awalan server, tanpa deretan lencana | `ListToolbar`, `ToolList` | Cari/filter 143 item. Pemilih 113 tool ≤ 60% viewport. Nama 120 karakter terpotong dengan tooltip |
| K8 | Kontrol formulir | `Checkbox` `items-start`. `Select`/`Combobox` bertoken (pengganti `<select>`). `Switch`. `VariableRow`. `PathPicker` (IPC terbatas). `PromptDialog` (pengganti `window.prompt`). Satu pola reorder (drag + keyboard). `errorFrom` mengurai 422 `detail[]` | komponen di `components/ui/` | **Sapuan:** input satu baris sejajar (selisih ≤ 1 px) dan checkbox sejajar baris pertama. Lint melarang `window.prompt/alert/confirm` dan `<select>` mentah. Galat 422 menyebut nama kolom |
| K9 | Status dan galat | `describeError` memetakan `code` ke "apa yang terjadi + apa yang bisa dilakukan". Galat aksi = toast dengan aksi. Galat muat = inline. Galat chat = kotak galat kecil di bawah jawaban (pola `MessagePrimitive.Error`: teks maksimal 3 baris) + Retry. Galat kolom formulir = teks kecil di bawah input. `Toaster` mengikuti tema aplikasi | `describeError`, `Toaster` | Setiap `code` API yang dikenal punya pesan. Toast light/dark memakai token |
| K10 | Token dan lint | Lint **error** untuk: hex/rgb di komponen (daftar pengecualian terdaftar), `text-[…]`, `rounded-[…]`, `z-[…]`, `<button>` mentah di luar `components/ui`. Tiga radius: kontrol 8, kartu 12, composer/bubble 16. Skala z-index bertoken. Ikon kontrol 32 px. Target klik ≥ 24 px | token `styles.css` | `design-tokens.test.ts`: setiap `var(--…)` terdefinisi dan kontras ≥ 4.5:1. `eslint-rules.test.ts` |
| K12 | Agentic activity stream | Aturan stream di 14b.9 (grup, label kerja, buka/tutup, durasi, kartu per `kind`, jejak keputusan, ringkasan giliran). Satu set komponen `components/activity/*`; layar lain (Activity di Tasks, kartu subagen) memakai kartu yang sama | `ActivityGroup`, kartu per `kind` | Vitest pengelompokan dan label; sapuan skenario `activity-stream` |
| K11 | Gerbang uji 14b | Sapuan lebar (K3), uji hit dock (K1), sapuan konsol, pemeriksa a11y bawaan, dan uji manual Electron wajib. **Kait uji wajib:** `data-chat-column`, `data-question-card`, `data-options`, `data-dock`, `data-hit` (setiap kontrol dock, pemilih mode, Attach, aksi pesan, tombol keputusan kartu), `data-page-scroll`. Komponen pengganti wajib membawa kait yang sama. Sapuan **gagal** bila selektor yang diwajibkan skenario cocok 0 elemen | alat 14b.T | Lihat §3.1 dan §3.2 |

## 6a. Kiblat Claude.ai untuk usulan yang belum direvisi pemilik
**Aturan:**
1. Bagian yang **diusulkan atau direvisi pemilik** tidak diubah. Ini mencakup:
   - R-A…R-F;
   - keputusan visual D (serif, kirim 32 px, bubble abu, aksi hover, pill AI dihapus);
   - bagian E (side chat, Chapters, like/dislike dihapus, mockup v3);
   - bagian F (kartu subagen);
   - Settings modal, Developer mode, Inbox/Knowledge/Tasks;
   - inspector melayang, yang **sejak revisi pemilik 2026-10-31 bernama "Session rail"** dan punya tombol Hide/Show session rail. Di seluruh rencana ini, "inspector" berarti Session rail; semua teks UI memakai nama "Session rail";
   - loader W 3D;
   - Q1–Q7 sebagai kebutuhan;
   - grup kanal G2.
2. **Usulan Opus yang belum direvisi pemilik** (temuan audit dan kontrak K) wajib mengikuti pola perilaku dan tampilan Claude.ai.
3. Usulan **tanpa padanan** di Claude.ai (mis. Search settings, pembuat aturan, reorder) memakai bahasa visual Claude:
   - permukaan tenang, sedikit lencana;
   - teks sekunder abu, tanpa huruf kapital atau monospace untuk label;
   - satu aksi utama;
   - aksi sekunder muncul saat hover/fokus;
   - kontrol ikon 32 px `rounded-md`.

**Penyesuaian yang diterapkan** (sudah tertulis di K dan irisan terkait):

| Usulan | Pola Claude.ai yang dipakai | Di |
|---|---|---|
| Dock bawah chat | Footer sticky di area gulir dengan gradasi; tombol bulat "jump to latest" di tengah atas composer | K1, 16a |
| Kartu pertanyaan/izin | Widget inline di giliran asisten (revisi pemilik 2026-11-01); opsi bernomor; Allow once / Allow for this chat / Deny; mengetik di composer = jawaban bebas atau Deny + arahan | K2, 16b–16d |
| Strip pemberitahuan | Satu strip tipis menempel di atas composer, bukan banner bertumpuk di atas thread | 10a-6 |
| Blok konten | Kartu artifact (judul + jenis sekunder) dengan "Open" ke panel; "Show more" untuk blok panjang; tanpa gulir bersarang | K5, 10b |
| Galat di chat | Kotak galat kecil di bawah jawaban + Retry | K9, 10a-5 |
| Daftar panjang | "Search …" + menu urut/filter + hitungan, seperti halaman Chats | K7, 13a |
| Daftar tool | Grup Read-only / Write per sumber dengan kontrol per grup, seperti izin connector | K7, 13b |
| Variabel env server | Dialog "Configure" per server dengan satu kolom berlabel per variabel terdeklarasi (input rahasia), seperti custom connector | K8, 14b |
| Kunci API | Daftar nama + nilai tersamar ("…abcd") + menu ⋯, seperti halaman API keys | 14c |
| Simpan Settings | Toggle/pilihan tersimpan otomatis (toast Undo bila bisa dibatalkan); tombol Save hanya untuk teks panjang | 14f |
| Riwayat | Bagian "Starred" di atas Recents (pin lama tampil sebagai Starred); menu ⋯ baris: Star, Rename, Archive, Delete | 2b |
| Percakapan kosong | Percakapan baru belum dibuat di DB sebelum pesan pertama | B1e |
| Pemilih model | Dropdown: nama + deskripsi satu baris + tanda centang, lalu "More models" | 10a-2 |
| Pesan pengguna | Aksi Edit dan Copy muncul saat hover di bawah bubble | 10a-4 |
| Input suara | Ikon suara menggantikan tombol kirim saat composer kosong (bila tersedia) | 10a-6 |

Keputusan radius D3 (8/12/16) menggantikan aturan lama 6/10/12. Audit 2 mencatat bingkai artifact sudah seragam di 10 px; nilai itu dipindahkan ke 12.

## 7. Rincian sub-fase
Format setiap irisan: **ID yang ditutup | perubahan | berkas utama | tes | selesai bila.** "Baca" = dokumen yang wajib dibaca sebelum mulai, selain §2–§6 rencana ini.

### 14b.1 Dokumen dan aturan (hanya dokumen)
Baca: semua sumber di §1.

| Irisan | ID | Perubahan | Berkas | Selesai bila |
|---|---|---|---|---|
| 1a | — | Salin ke repo:<br>- rencana ini → `docs/design/rencana-14b.md`;<br>- audit 1 → `docs/design/audit-ui-ux.md`;<br>- audit 2 → `docs/design/audit-ui-ux-2.md`;<br>- acuan kartu keputusan `C:\Users\user\Downloads\decision-card.md` → `docs/design/decision-card.md` (salinan juga di `C:\Users\user\.claude\plans\audit-ui-ux-alat\`);
- acuan stream `C:\Users\user\Downloads\agentic-activity-stream.md` → `docs/design/agentic-activity-stream.md` (bila berkas Downloads hilang, pakai salinan di `C:\Users\user\.claude\plans\audit-ui-ux-alat\`);<br>- foto → `docs/design/audit-ui-ux-foto/`.<br>Perbarui `docs/design/rencana-14b-checkpoint.md` dari rencana crystalline-honey (keputusan A–F, D, E, F) | `docs/design/*` | Sesi berikut tidak butuh `C:\Users\user\.claude\plans` |
| 1b | — | `docs/PLAN.md`:<br>- baris 14b (status, urutan §5, **Baca**);<br>- bagian 14b berisi tabel sub-fase yang menunjuk `rencana-14b.md`;<br>- catatan crash #185 yang diketahui, beserta cara menghindarinya (lebar di luar 1488–1712 px atau lipat sidebar) sampai 1.10.0 | `docs/PLAN.md` | `test_docs_sync` hijau |
| 1c | semua K | `apple-design.md`:<br>- §2: token, tiga radius, skala z, serif jawaban, ukuran baris aktivitas, scrollbar tipis global, konstanta motion;<br>- §3/§3.1: sidebar gabungan dan rail, inspector melayang, Settings modal, peta halaman (Inbox, Knowledge = Memory + Skills & tools, Tasks), Developer mode;<br>- §4: komponen K1–K9;<br>- §5: tabel shortcut;<br>- §6: K4 dan K9;<br>- §7: tabel ikon;<br>- §9: teks tampil dibuat klien;<br>- §10: K11;<br>- §11: keputusan baru (Explain jadi popover, Skip dihapus, tanpa hotfix #185, radius 8/12/16) | `docs/design/apple-design.md` | Setiap K1–K11 punya aturan yang bisa diperiksa |
| 1d | R-mockup | `docs/design/mockup-14b.html`:<br>- buat ulang 9 mockup final dari HTML yang sudah diekstrak ke `C:\Users\user\.claude\plans\audit-ui-ux-alat\mockup\` (§11), dengan token Works dan keputusan D;<br>- tambah mockup baru: dock (mode + chip waiting + composer), `QuestionCard` inline enam keadaan dari `C:\Users\user\.claude\plans\audit-ui-ux-alat\mockup\works_inline_question_card_mockup.html` (termasuk persetujuan berisi kode), inspector/panel berkas melayang, popover Explain, sidebar dengan grup kanal;<br>- mockup activity stream lima keadaan (Selesai, Berjalan, Menunggu izin, Dihentikan, Menyambung ulang) dari `C:\Users\user\.claude\plans\audit-ui-ux-alat\mockup\works_agentic_activity_stream_mockup.html`.<br>Bila jsonl sudah tidak ada, susun dari deskripsi rencana dan catat di §8 | `docs/design/mockup-14b.html` | Terbuka di browser tanpa galat. Light dan dark |
| 1e | — | Status kerja: `docs/status/fase-14b.md` (berjalan) dan `docs/status/audit-ui-ux.md` (selesai, menunjuk `rencana-14b.md`) | `docs/status/*` | — |

Uji manual: tidak ada. **BERHENTI** untuk tinjauan pemilik (titik henti wajib).

### 14b.T Alat uji UI
Baca: `apps/desktop/test/e2e.mjs`, `apps/desktop/test/cdp.mjs`. Skrip sumber dari §11.

| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| Ta | K11 | `seed_ui_audit.py` menggabungkan `seed_preview`, `seed_askuser` (10 varian), `seed_widgets`, `seed_w35`, `seed_long` (300 pesan), `seed_i9` (catatan Explain + kartu berkode), dan `readd_pending`. Ditambah percakapan per kanal, katalog ±143 item, dan skenario `activity-stream` (giliran dengan 12 tool campuran: shell gagal `exit 1`, read, edit, search, MCP, memori, preferensi, izin terjawab, baris latar).<br>Wajib `--data-dir`. Menolak jalur di bawah `%APPDATA%\Works`. Assert `db.db_path()` berada di data dir. Idempoten | `services/agent/scripts/manual/seed_ui_audit.py` *(baru)* | `tests/test_seed_ui_audit.py` (data dir sementara: jumlah percakapan per skenario; jalur `APPDATA` ditolak) | Tes hijau |
| Tb | K11 | Server MCP palsu: 100 tool, nama panjang, env terdeklarasi (`GOOGLE_OAUTH_CLIENT_ID`/`_SECRET`). Seed mendaftarkan dan menyetujuinya | `services/agent/scripts/manual/fake_mcp_server.py` *(baru)* | Tercakup tes Ta (server terdaftar, 113 tool terlihat di API) | — |
| Tc | K11 | Atribut uji minimal di UI sekarang, tanpa perubahan visual:<br>- `data-chat-column`;<br>- `data-question-card`;<br>- `data-hit` pada kontrol dock, mode bar, Attach, dan aksi pesan;<br>- `data-page-scroll` | `routes/chat.tsx`, `chat-composer.tsx`, `chat-mode-bar.tsx`, `chat-ask-user-question.tsx`, `chat-actions.tsx` | vitest yang ada tetap hijau | — |
| Td | K11 | Sapuan Electron lewat CDP (pola start dari `e2e.mjs`, data dir sementara + seed):<br>- matriks skenario × lebar 600–2400/40 × light/dark × skala 1 dan 1,25, ditambah `--fullscreen`;<br>- mencatat: galat/peringatan konsol dan `exceptionThrown`, "Maximum update depth", rect kolom chat terhadap viewport, uji hit 5 titik per `[data-hit]`, rasio tinggi `[data-question-card]`, tinggi area isi `[data-question-card] [data-options]`, gulir mendatar halaman, tinggi halaman, a11y dasar (tombol/tautan tanpa nama, input tanpa label, id ganda, `img` tanpa `alt`, jumlah `h1`);<br>- keluaran JSON di `test/out/` (gitignore);<br>- `--shots` untuk screenshot `Page.captureScreenshot`;<br>- `--scope` memilih skenario | `apps/desktop/test/ui-sweep.mjs`, `ui-sweep-scenarios.mjs` *(baru)*; skrip `test:ui-sweep` di `package.json` | Skenario mandiri `smoke` lulus | — |
| Te | K11 | **Bukti merah:** jalankan sapuan di `main`, lalu tulis `ui-sweep-known.json` berisi kegagalan beserta ID dan sub-fase penutupnya | `apps/desktop/test/ui-sweep-known.json` *(baru)* | Sapuan keluar 0 bila hanya ada kegagalan yang dikenal; ≠ 0 bila ada yang baru | Sapuan mereproduksi:<br>- **I9.1**: crash di 1536/1600/1700, normal di 1400/1760/1920;<br>- **I7.1**: 0/5 titik per segmen;<br>- **I6.2**: area opsi 0 px;<br>- **M6.1**: kolom x < 0 saat panel Files terbuka di 1280;<br>- **S7.1**: ≥ 80 nama tool meluap;<br>- **P3.2**: Catalog > 20.000 px |
| Tf | — | Cara pakai di `apps/desktop/README.md` dan `services/agent/scripts/manual/README.md` | dokumen | `test_docs_sync` | — |

Uji manual: jalankan `--fullscreen` sekali di layar nyata.

### 14b.B1 Backend: kanal asal dan judul
Baca: `channels.py`, `store/remote.py`, `chat_pipeline/helpers.py`, hasil G0-b.

| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| B1a | G1, Q4 | Migrasi 0063 `conversations.origin_channel TEXT NOT NULL DEFAULT 'desktop'`, nilai dari `channels.py:21-28` (`desktop`, `web-remote`, `telegram`, `whatsapp`, `email`, `scheduler`, `webhook`). Isi ulang dari `agent_tasks.channel` giliran pertama, lalu dari peta JSON `app_settings`: `telegram_conversations` (`store/remote.py:282`), `email_conversations` (`:315`), `whatsapp_conversations` (`store/whatsapp.py:14`). Jangan memakai `messages.origin` (itu provenance) | migrasi baru, `services/agent/docs/database.md` (bukan `schema.sql`, yang baseline v1) | `test_migration_upgrade` + kasus isi ulang per kanal | Percakapan lama terklasifikasi benar |
| B1b | G1 | Nilai diisi saat percakapan dibuat oleh kanal, penjadwal, atau webhook. Fork dari desktop = `desktop` | `channels.py`, `store/remote.py`, pembuat percakapan job | Kanal palsu (`:memory:`) membuat percakapan berlabel benar | — |
| B1c | G1 | API daftar percakapan memuat `origin_channel` dan filter `?channel=`. Tipe di `lib/conversations.ts` (hanya tipe) | `routers/conversations.py`, `api-endpoints.md` | Tes router + `test_route_inventory` | — |
| B1d | G3, B4, Q4 | Judul lewat role router dengan cadangan. Sekarang `helpers.py:168-207` memakai model hardcode `gemini-3.5-flash-lite` dengan `fallback_models=[]`, prompt Indonesia, gagal = judul null tanpa coba ulang (AB-04-05 tidak menyentuhnya). Prompt mengikuti bahasa pengguna. Keluaran ditolak bila kosong, berupa permintaan maaf, atau terlalu panjang. Cadangan: remote "{Channel} · {sender} · {date}"; desktop 6 kata pertama pesan | `chat_pipeline/helpers.py` | Provider palsu: gagal → cadangan; pesan Inggris → judul Inggris; teks maaf ditolak; semua kanal mendapat judul | Tidak ada percakapan baru tanpa judul |
| B1e | B4 | **Sebagian sudah benar (probe §15):** UI tidak memanggil `createConversation`; percakapan dibuat di pesan pertama, dan GET `…/model`, `…/pending-question`, `…/todo`, `…/mode` untuk id baru mengembalikan 404 tanpa membuat baris. Sisa kerja: daftar percakapan menyembunyikan baris lama tanpa pesan (data 1.9.x); `POST /api/conversations` tetap ada untuk API. Tidak ada penghapusan otomatis | `routers/conversations.py` (daftar) | Kirim pertama → 1 baris; New chat tanpa kirim → 0 baris; baris lama kosong tersembunyi | — |

### 14b.B2 Backend: kontrak kartu dan teks (K2, K6)
Baca: `tools_local.py` (`request_approval`, `approval_choice`), `run_status.py`, `tools_ask_user_question.py`, kedua gateway, `chat-sse.ts` (konsumen).

| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| B2a | I0.3, I0.4, I6.4, I6.5, X1.2, AS-10, AS-28 | Payload pertanyaan tertunda: `{kind: "question"\|"approval"\|"plan", summary, detail?: {type: "code"\|"diff"\|"command"\|"path"\|"text", language?, text}, options: [{id, label, description?}]}`. Persetujuan memakai `id` ∈ `approve`, `approve_session`, `deny`. Persetujuan juga membawa `tool` (nama tool), `target` (perintah/jalur/URL), `reason` (satu kalimat), dan `expires_at` (dari timeout kebijakan; `null` untuk pertanyaan biasa).<br>**Fakta @3fb85df:** semua field itu sudah ada di state privat `approval={tool,args,tier,summary,preview,asked_at}` (`tools_local.py:721`) tetapi tidak dikirim; `expires_at` = `asked_at + approval_timeout_minutes` (bawaan 10, `approval_policy.py:29-32`). Jenis kartu sekarang dikenali dari `header == "Persetujuan"` (`run_status.py:23,125`, `whatsapp_gateway.py:377`); kartu Plan memakai header `"Plan"` (`tools_plan.py`). Preview kode digabung ke teks `question`, dan `item["diff"]` hanya hidup di frame SSE: **pemuatan ulang mode tree** lewat `public_pending_question` (`pending_tool_calls.py:44-105`) membuang `diff` dan memotong `question` di 4.000 karakter (diuji: 5.536 → 3.996 karakter, `diff` hilang; jalur lama `…/pending-tool-call` menyimpan utuh) (temuan baru N14b-1, ditutup di sini: `detail` dan `diff` ikut disimpan dan dikembalikan utuh, batas sendiri untuk `detail.text`).<br>Field lama (`header`, `question`, label) **tidak diubah** di irisan ini; label baru berbahasa Inggris masuk di B2c bersama gateway, agar tes gateway tetap hijau di setiap irisan.<br>`run_status` memeriksa `kind` | `tools_local.py`, `run_status.py`, `tools_ask_user_question.py`, `pending_tool_calls.py` | Mengganti teks header atau label tidak mengubah status atau keputusan | — |
| B2b | I6.4, I6.6 | (Fakta, probe §15: `approval_choice` hanya mencocokkan teks persis `"Setujui"`/`"Setujui sesi ini"`; `["Allow once"]` → `deny`. UI mengirim `{question, selected: [label…], other_text}`, `chat-ask-user-question.tsx:94-101`.) `approval_choice` menerima `id` **atau** label lama (ID/EN). Kosong tetap = deny (UI baru tidak lagi mengirim kosong). Kartu tersimpan dari versi lama tetap bisa dilanjutkan | `tools_local.py`, `chat_pipeline/resume_response.py` | Tabel kasus `id`/label lama/kosong. `validate_resumable_state` dengan checkpoint lama | — |
| B2c | I6.4, X1.2 | Telegram: sekarang `callback_data = "a:{pending_id}:{index}"` dipetakan ke label (`telegram_gateway.py:676,703-713`); ganti pemetaan index → `id`. WhatsApp (sudah balasan angka `1-4`, TTL 120 s, 2 opsi sejak 21.8): angka dipetakan ke `id`, saring literal "Setujui sesi ini" (`whatsapp_gateway.py:383`) dan cari literal "Tolak" (`:402`) diganti `id`, deteksi `header == "Persetujuan"` (`:377`) diganti `kind`. Label dan teks persetujuan lama diganti Inggris dalam commit yang sama | `telegram_gateway.py`, `whatsapp_gateway.py`, `tools_local.py` | Tes gateway yang ada diperbarui + kasus `id` | Kedua kanal mengirim `id` |
| B2d | X1.1 | **Bentuk tetap** `{"error": code, "message": message}` (`tools_local.py:313-314`; semua `_error` sudah punya `code`). Sisa kerja: ±85 dari ±225 pesan masih Indonesia — `tools_local.py` 44, `tool_runtime.py` 14, `tools_skills.py` 12, `tools_schedule.py` 5, `tools_browser.py` 3, `tools_memory.py` 3, `tools_coding_agent.py` 2, `tools_send.py` 2 — ditambah teks penolakan di `gemini_client.py` (`tool_unavailable`, `deferred`). Pesan untuk model boleh Inggris; UI menampilkan dari `code` (K6) | `tools_*.py`, `tool_runtime.py`, `gemini_client.py` | Perluas gerbang bahasa `test_api_errors.py:16,75-84` (sekarang hanya `routers/*.py`) ke `tools_*.py` dan `tool_runtime.py` | — |
| B2e | C3.3, S7.4, S12.2 | Nama tool sudah satu sumber (`tool_registry.py:22-62`, dipakai `subagents.catalog()`), tetapi deskripsi ganda: `tools_catalog.BUILTIN_DESCRIPTIONS` (Inggris, 13 entri) vs `subagents.STATIC_TOOLS` (Indonesia, `subagents.py:46-59`), dan alasan terkunci Indonesia. Satukan ke satu peta Inggris; MCP: "MCP tool from {server}" dan "MCP tool" bila `server` kosong (sekarang "Tool MCP dari server ?", `subagents.py:91`) | `subagents.py`, `routers/tools_catalog.py` | `web_search` berdeskripsi sama di kedua endpoint. `server` kosong tidak menghasilkan "?" | — |
| B2g | AS-55 | Validasi jawaban di backend: `id` opsi harus ada di kartu (sekarang label asing diterima, dan untuk izin diam-diam = tolak); jawaban bebas ditolak bila tidak diizinkan; `other_text` ≤ 2.000 karakter (sekarang `AskUserQuestionAnswer` tanpa `max_length`, `schemas.py:239-242`). ~~Jawaban kedua~~ sudah idempoten sejak 21.7-9 (receipt + `pending_action_results`); cukup tes regresi | `pending_tool_calls.py`, `chat_pipeline/resume_response.py`, router jawaban | Tabel kasus: `id` asing, teks terlalu panjang, jawaban ganda | — |
| B2h | AS-56 | Pedoman kapan bertanya di deskripsi tool `ask_user_question` dan prompt sistem (tanya hanya bila sulit dibatalkan atau > 1 jalur wajar dan tidak bisa diambil dari konteks; jangan tanya yang bisa dicari; aksi tidak dijalankan sebelum dijawab; Not now/Cancel = tidak dijalankan + jelaskan langkah berikutnya). Opsi aksi destruktif diberi `tone: danger` | `tools_ask_user_question.py`, prompt sistem | Tes snapshot deskripsi tool | — |
| B2f | P5.1, P5.2 | Item `GET /api/activity` sudah membawa `source`, `reason`, `title`, `summary` (≤ 160 karakter) (`run_status.py:53-66`). Sisa kerja: `summary` item `pending` diambil dari teks kartu (bisa berisi kode/Indonesia) → ringkasan satu baris Inggris dari `kind` + `tool` + `target` B2a; tambah `kind` turunan (`approval`/`question`/`plan`) | `routers/activity.py`, sumber item | Item persetujuan berisi kode → ringkasan satu baris | — |

### 14b.B3 Backend: data dan endpoint baru
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| B3a | R-A5 | `GET /api/conversations/{id}/context` → `{used_tokens, limit_tokens, model}`. Batas konteks dari katalog model; tidak dikenal → `null` | router baru di `routers/conversations.py`, katalog model | `:memory:` + provider palsu; inventaris rute |
| B3b | R-E1 | Side chat banyak per percakapan: migrasi dari pin tunggal ke daftar berurutan (pin lama menjadi tab pertama). `GET/POST /api/conversations/{id}/side-chats`, `PATCH/DELETE …/side-chats/{sid}`. Endpoint lama tetap jalan sampai 14b.10c | `side_chat.py`, `routers/side_chat.py`, migrasi | Migrasi pin → tab; CRUD; endpoint lama tetap lulus |
| B3c | R-E2 | Tabel `conversation_chapters(message_id, title, created_at)`. `PUT/DELETE /api/messages/{id}/chapter`. Daftar chapter di payload percakapan; cabang tidak aktif disembunyikan | `store/chat_data.py`, router, migrasi | CRUD; cabang tidak aktif |
| B3d | R-C6, R-B13, AS-30 | `app_settings`: `developer_mode` (bawaan false), `auto_mode_warning_ack`, dan `tool_activity_view` (`collapsed` bawaan / `expanded`) | `routers/…settings`, `store` | Baca/tulis; nilai bawaan |
| B3e | R-F, C3.5 | `subagent_profiles.icon` + `tint` (5 token semantik), diisi untuk profil bawaan (researcher, coder, reviewer, writer, lainnya), plus field API | migrasi, `store/subagents.py`, `routers/subagents.py` | Nilai bawaan; validasi daftar ikon/tint |
| B3f | W5.4, F9 | Artifact web-app membawa `source: {type: plugin\|skill\|model, name}` | pembuat artifact web-app (grep `web-app`) | Artifact dari plugin palsu membawa `source` |
| B3g | R-A6, AS-26 | Pemakaian per pesan `{input_tokens, output_tokens, cost, model, fallback_from?}` di payload pesan. **Fakta:** `model_usage` hanya agregat harian (PK day+provider+model, tanpa `message_id`/`task_id`), dan token per giliran hanya ada di `telemetry.turn_tokens()` (log). Jadi angka diambil dari telemetri giliran saat finalize dan disimpan di kolom baru `messages` (migrasi), bukan di-join dari `model_usage`. Pesan juga menyimpan `duration_ms`, `final_status` (`done`/`stopped`/`failed`/`timeout`), dan `error_code?` | `store/usage*`, payload pesan, migrasi `messages` | Pesan dengan usage → field terisi; giliran gagal/berhenti → `final_status` benar setelah muat ulang |

### 14b.B4 Backend: frame stream
Baca: rencana inherited-waffle bagian 14b.9 dan bagian F crystalline-honey.

| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| B4a | R-A1, R-A12, F7, AS-1, AS-6, AS-15, AS-16, AS-17 | Frame SSE `tool_activity` `{id, name, kind, server?, summary, input_summary, target?, status, duration_ms, exit_code?, result_preview ≤ 2 KB, shell_output_id?, stats?: {lines_added, lines_removed}, error_code?}` per tool call dan result.<br>`kind` ∈ `shell`, `read`, `edit`, `write`, `search`, `fetch`, `mcp`, `browser`, `memory`, `preference`, `other`. (Koreksi audit ulang: `memory_saved` **tidak** bisa dikirim dalam stream, karena sejak 21.7-7 `learning_turn.schedule` menjalankan tinjauan belajar dan `memory_extract.extract_and_store` di thread latar setelah giliran, `learning_turn.py:38-77`. Semua pembelajaran otomatis lewat B4f.) Langkah memori (stage `rag` + `memory_used`) dan preferensi tersimpan dikirim sebagai `kind: memory`/`preference`. Giliran `auto_run` menandai frame dengan `auto: true`.<br>Redaksi rahasia memakai yang sudah ada. Disimpan bersama pesan agar muat ulang identik. Segmen protokol v2.<br>**Fakta @3fb85df (probe §15):** hanya ada satu loop agen untuk semua provider (`gemini_client.generate_agentic_stream`); ia memancarkan `("__tool_call__", name)` **tanpa argumen dan tanpa id** (`gemini_client.py:998`) dan `("__tool_result__", name, response)` (`:1029`). `finalize._accept_nonprogress_item` membuang semuanya kecuali `tool_web_search`/`auto_run` dan `tool_trace` `(name, ok)`. Maka B4a juga: tuple diperluas menjadi `("__tool_call__", name, args, call_id)` (konsumen lama hanya membaca `item[1]`, tetap kompatibel), waktu mulai/selesai dicatat di loop, dan panggilan yang dijeda untuk izin memancarkan status `waiting_approval`. Panggilan yang tidak pernah dikirim (render-only diagram, `tool_unavailable`) tidak menghasilkan kartu. `shell_output_id` diambil dari `output_id` hasil `run_shell` (output > 8.000 karakter, `routers/shell_output.py`) | `gemini_client.py`, `chat_pipeline/finalize.py`, penyimpanan pesan | Provider palsu read/write/shell/MCP: urutan frame, potongan, redaksi, `exit_code`, `stats` edit, muat ulang identik |
| B4b | R-F, F6 | (Fakta: belum ada event per langkah, kolom `subagent_run_id`, maupun stop per run; subagen hanya berhenti lewat `cancel_event` induk, `subagents.py:463`, `run_manager.py:212`; yang ada hanya `GET /api/subagents/runs?parent_task_id=`. Subagen memakai loop agen yang sama, jadi event langkah bisa memakai tuple B4a.) Event per langkah subagen (`agent_events.subagent_run_id`) dan status run. Frame `subagent_activity`. `GET /api/subagents/runs/{id}/events`. `POST …/runs/{id}/stop` (`cancel_event` per run) | `subagents.py`, `run_manager.py`, router | 2 subagen paralel: urutan event; stop satu tidak menghentikan yang lain; redaksi |
| B4c | R-A7 | (Fakta: tidak ada adapter yang meminta thought; Gemini hanya mengembalikan `thought_signature`, `providers/gemini.py:30,63`. Perlu perubahan di adapter `providers/gemini.py` **dan** jalur bagian thought di `gemini_client.py`; irisan terbesar B4.) Reasoning: minta thought dari Gemini (`include_thoughts`, model 2.5 ke atas). Penyedia lain tidak diminta (keputusan pemilik 2026-11-04: janji thinking Anthropic dihapus; adapter Anthropic hanya membaca `thinking_delta` bila ada). Frame `reasoning` disimpan bersama pesan. Provider tanpa dukungan → tidak ada frame | `providers/*`, `finalize.py` | Provider palsu dengan/tanpa thought |
| B4d | AS-13, AS-12 | (Fakta: UI sekarang polling `GET …/todo` 2 s, `…/goal` 1,5 s, `…/mode` 2 s selama streaming; goal punya fase `working`/`waiting`/`judging`/`continue`/`done`/`stopped`/`paused`, dan juri berjalan di executor **setelah** stream ditutup, jadi `goal_update` fase judging/continue harus lewat event log run atau tetap polling ringan saat stream sudah tutup.) Frame `todo_update {items}` saat tool todo berubah dan `goal_update {phase, step, max_steps, reason}` saat goal berubah. Frame `background_update {id, title, status}` untuk `/bg` dan `delegate` latar dalam percakapan ini. Endpoint lama tetap (UI lama masih polling sampai 16a) | `tools_todo.py`, modul goal, `background.py`, `run_manager.py` | Urutan frame; endpoint lama tetap lulus |
| B4e | AS-24, AS-27 | Diverifikasi @3fb85df (probe §15):<br>- ~~`run_manager` menandai `response_error` sebagai `failed`~~ **sudah** (21.6-8);<br>- jalur resume masih selalu mengirim `error` (`resume_response.py:352,407`) → kirim `response_error` di v2;<br>- frame akhir resume v1 tidak membawa `memory_used`/`created_at` (`resume_response.py:297-309`) → samakan dengan jalur utama;<br>- Stop/timeout (900 s, `AGENT_TASK_MAX_SECONDS`) dan galat model tidak menyimpan teks parsial (probe: hanya pesan pengguna yang di-insert) → simpan parsial ke `messages` dengan `final_status` `stopped`/`timeout`/`failed`;<br>- jeda pertanyaan: teks sebelum jeda hanya hidup di `resumable_state.contents`; resume memakai finalizer baru sehingga pesan tersimpan hanya berisi teks setelah resume → gabungkan teks sebelum jeda ke pesan akhir, dan `GET …/pending-question` mengembalikannya sebagai `partial_text` | `chat_pipeline/resume_response.py`, `run_manager.py`, `stream_response.py`, `pending_tool_calls.py` | v2 gagal → run `failed`; Stop → pesan parsial tersimpan; pertanyaan tertunda → teks parsial kembali |
| B4f | AS-49 | `learning_proposals.message_id` (migrasi; tabel sekarang tanpa kolom itu, `0027_learning_proposals.sql`) diisi `learning_turn.schedule` dari `message_id` asisten. Ekstraksi `memory_extract` (sumber `extraction`) juga dicatat sebagai baris `learned` lewat tautan yang sama (simpan `memory_id`). Hanya giliran `origin = owner` yang dipelajari (`learning_turn.py:25,33-35`), jadi giliran kanal tak tepercaya tidak pernah punya baris. Payload percakapan memuat `learned: [{proposal_id, kind: memory\|skill, memory_id?, summary, status}]` per pesan asisten. Bila event log run masih terbuka saat tinjauan selesai, kirim juga frame `learning_update`. Jalur `learning_habits` tidak diberi `message_id` (tampil di Knowledge, 4d). Incognito dan side chat tidak menghasilkan apa pun | `learning.py`, `chat_pipeline/stream_response.py`, payload percakapan, migrasi | Provider palsu: `learned` muncul setelah muat ulang; frame `learning_update` saat run masih terbuka; incognito → kosong |

**N14b-19 DITUTUP tanpa pekerjaan kode (pemilik, 2026-11-04: hapus janji "Anthropic" dari rencana B4c):** reasoning hanya diminta dari Gemini. `providers/anthropic.py` tidak meminta `thinking`, jadi bila Claude dipakai sebagai penyedia, kartu reasoning tidak muncul; itu perilaku yang disengaja dan diterima, bukan celah. Bila kelak diminta, kerjakan sebagai sub-fase baru (kirim `thinking` dengan anggaran token pada model yang mendukung; blok thinking beserta `signature` harus dikirim ulang di giliran tool use). Sumber: `docs/status/komparasi/14b-B4.md` (baris 13).

### 14b.6 Token, tipografi, kontrol dasar (K10, sebagian K8)
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 6a | R-D3, R-D6, F5, R-E (scrollbar), D-serif | Di `styles.css`:<br>- token radius 8/12/16 dan skala z;<br>- definisikan atau hapus variabel tak terdefinisi (`--fg-dim`, `--glow`, `composer-muted`); `lineColor` Mermaid ke token yang ada;<br>- Source Serif 4 (aset lokal + lisensi OFL) untuk jawaban;<br>- durasi transisi bawaan ke token;<br>- scrollbar tipis global (8 px, thumb 4 px, tanpa panah);<br>- hapus CSS mati `.cursor`, `.typewriter-cursor`, `.marquee`, `.reveal`, `.theme-anim`, `pulse-dot` | `apps/ui/src/styles.css`, `chat-artifact-diagram.tsx`, `apps/ui/public/fonts/` | **Perluas** `design-tokens.test.ts` yang sudah ada (paritas light/dark, kontras 4.5:1/3:1): setiap `var(--x)` di `src` terdefinisi (sekarang `--fg-dim`/`--glow` dipakai di `styles.css:463,578,615` dan `chat-artifact-diagram.tsx:161` tanpa definisi); token radius sekarang xs2/sm4/md6/lg10/xl12/2xl16 (`styles.css:48-53`) diganti 8/12/16 dan sisa `border-radius` px mentah di CSS dihapus; setiap `themeVariables` Mermaid merujuk token yang ada | Sapuan skenario diagram: garis penghubung punya stroke terlihat (F5) |
| 6b | A1, A4, R-D1, W1.1, W4.1, R-B7 | Migrasi `text-xs`/`text-sm` ke token tipografi. `font-bold` → 600. Monospace hanya untuk kode/jalur. Ukuran em di bar kode → token | komponen `apps/ui/src/**` | Lint `text-[…]` error; tes tidak ada 500/700 | — |
| 6c | C3.2, S7.2, C4.3, S2.1, M3.2, M3.3, H3, R-D2, R-D10, A8, X1.3 | Primitif:<br>- `Button` (ukuran baru), `IconButton` 32 px, target ≥ 24 px;<br>- `Switch` *(baru)*;<br>- `Select` dan `Combobox` di atas Radix Popover + listbox *(baru)*;<br>- `Checkbox` `items-start`;<br>- `Badge` berprioritas (satu status utama, sisanya teks);<br>- `PromptDialog` *(baru)* | `components/ui/*`, `components/kit.tsx` | Vitest per primitif (keyboard, ARIA). Sapuan: checkbox sejajar baris pertama | Entri S7.2 di `ui-sweep-known` hilang |
| 6d | A2, A3, A5, R-D3, R-D10, X5.1, X5.2 | Permukaan:<br>- `bg-card`/`bg-secondary`/`bg-muted` → token `surface`;<br>- shadow hanya token;<br>- overlay memakai `--shadow-popover/window` dan token `overlay`;<br>- `bg-white` diberi varian gelap;<br>- hex mentah dihapus (pengecualian terdaftar: ikon berkas, tema diagram);<br>- `z-[…]` → skala z | komponen | Lint hex/`rounded-[…]`/`z-[…]` error | — |
| 6e | F8, F8.1, R-B10, I9.3 | Semua `<button>` mentah di luar `components/ui` → `Button`/`IconButton`, termasuk `.btn-primary/.btn-secondary` (lalu kelasnya dihapus). Lint jadi **error**: `<button>` mentah, `window.prompt/alert/confirm`, `<select>` mentah, `react-hooks/exhaustive-deps`. Berkas yang dihapus di sub-fase berikutnya (`chat-explain-gutter.tsx`, `setup-page.tsx`) masuk daftar pengecualian sementara dengan sub-fase penghapusnya | `eslint.config.js`, komponen | Perluas `eslint-rules.test.ts` dan `components/raw-buttons.test.tsx` yang sudah ada. Fakta: `<button>` mentah sekarang hanya warn (`eslint.config.js:82-93`); belum ada aturan `window.prompt`/`<select>` (`<select>` dipakai di chat-calc, chat-calc-tools, chat-branch-controls, chat-artifact-action, knowledge/memory-tab) dan belum ada aturan hex | `npm run lint` 0 error |
| 6f | R-D5, R-ikon §7, X2.2, R-B11 | Tabel ikon §7 diterapkan; `size-3` dihapus. Lapisan `i18n.tsx` dihapus: `t()` diratakan menjadi string Inggris (**selesai di 14b.18 / L8.8, 2026-11-16**) | komponen, `lib/i18n.tsx` (hapus) | `no-indonesian-strings.test.ts` diperluas ke semua `src` | — |
| 6g | E4 | Placeholder memakai contoh nyata tanpa "e.g." | komponen | pemindai sederhana | — |

Uji manual: zoom 150% dan skala Windows 125% (X7), light dan dark.

### 14b.2 Shell dan sidebar gabungan
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 2a | R-B1, B1, B3, R-D7 | `app-shell` tiga keadaan `expanded \| rail \| hidden`. Sidebar gabungan: logo W, New chat (berlabel), Search, Inbox (badge), Knowledge, Tasks, Recents, Settings di bawah. Kolom `ChatHistorySidebar` dihapus. Tinggi header disejajarkan | `lib/app-shell.tsx`, `app-sidebar.tsx`, `routes/chat.tsx`, `chat-history-sidebar.tsx` (dilebur) | `app-sidebar.test.tsx`, `pages.test.tsx` | — |
| 2b | A7, B5, B7 | Bagian "Starred" di atas Recents (data pin lama). Menu ⋯ baris (muncul saat hover): Star, Rename, Archive, Delete. Titik status hanya untuk generating/awaiting/unread. Label grup sentence case dengan Inter. Archived dan Incognito pindah ke menu New chat | `app-sidebar.tsx`, `conversation-status-dot.tsx` | Tes baris dan menu | — |
| 2c | G2, G4, Q4 | Grup kanal (Desktop, WhatsApp, Telegram, Email, Scheduler/Webhook bila ada): judul, ikon (Monitor, Mail, SVG merek sendiri untuk WhatsApp/Telegram), hitungan, lipat diingat (`localStorage` try/catch), garis pemisah, Today/Yesterday di dalam grup. Filter cepat "All · Desktop · WhatsApp · Telegram · Email" | `app-sidebar.tsx`, `lib/conversations.ts`, ikon baru `components/icons/` | Pengelompokan dari `origin_channel`; lipat; filter | — |
| 2d | B6, N7.1, R-C5 | Satu modal Search (percakapan + memori), kotak cari sidebar dihapus, `aria-modal`, Esc | `chat-history-search-modal.tsx` | Esc dengan event keyboard (`user-event`/`fireEvent.keyDown` di dialog) | — |
| 2e | N3.1, R-Ctrl | (`app-menu.mjs` sudah ada: ubah, bukan buat.) Satu registri shortcut: Ctrl+N, Ctrl+1…4, Ctrl+, , Ctrl+\ (siklus expanded/rail), Ctrl+K. Dialog bantuan dan menu Electron membaca registri | `lib/desktop-commands.ts`, `use-shortcut`, `shortcut-help-dialog.tsx`, `apps/desktop/src/app-menu.mjs` | Tes: tabel §5 `apple-design.md` = registri | — |
| 2f | N5.1 | Padding toolbar tidak bergantung pada `env(titlebar-area-*)` tanpa cadangan (sudah ada cadangan `0px`/`100vw` di `styles.css:363`; irisan ini hanya verifikasi di sapuan `--fullscreen`, ubah bila gagal) | `styles.css`, `apps/desktop/src/theme.mjs` | Sapuan `--fullscreen` | — |
| 2g | R-D7 | Breakpoint overlay sidebar ±900 px; fokus overlay memakai `useModalPanelFocus` | `lib/app-shell.tsx` | Sapuan 600–1000 | — |

Uji manual: N1/N2 (rail, menu ⋯: arsip, hapus, rename), fullscreen dan restore pada skala 100% dan 125%, UI remote web (X10).

**Catatan terbuka dari audit 14b.2 (pemilik 2026-11-04; belum dikerjakan; dikerjakan main chat sebagai tindak lanjut 14b.2):**
- **N14b-24 (samakan sidebar dengan mockup).** Sidebar mengikuti `docs/design/mockup-14b.html` (`#sidebar` dan `#sidebar-kanal`): (1) logo "W" di header sidebar menggantikan teks "Works"; (2) tombol New chat berikon "+" (bukan pensil `SquarePen` dan chevron); (3) kepadatan mockup: baris navigasi 34 px, baris riwayat 30 px dengan teks 13 px, label grup 11 px, lebar 240 px expanded dan 56 px rail (sekarang baris riwayat ±44 px); (4) filter kanal tetap terbaca dan tidak membungkus berlebihan (S2-1/S2-3). Periksa selisih dengan tangkapan sebelum/sesudah di Electron nyata, terang dan gelap, rail dan expanded. Perbarui `apple-design.md` bila ukuran baku berubah.
- **N14b-25 (ikon kanal buatan sendiri).** Buat `components/icons/` dengan SVG buatan sendiri untuk **WhatsApp** dan **Telegram** (gambar sederhana, bukan logo resmi yang disalin; konsisten dengan ukuran `icon-sm`, `currentColor`, `aria-hidden`), dan pakai di `ChannelIcon` (`sidebar-recents.tsx`) serta tempat lain yang menampilkan kanal (mis. Settings › Remote, Inbox) bila ada. Tes: setiap ikon dirender dengan ukuran token dan mewarisi warna teks; gerbang ikon tidak mengizinkan `MessageCircle` dan `Send` mewakili kanal.
- **N14b-26 (menu Electron dari registri).** `apps/desktop/src/app-menu.mjs` kini menulis akselerator sebagai teks tetap dan hanya memuat Cycle Sidebar, New Chat, Settings, Close Window. Perbaiki: bangun menu dari registri `lib/desktop-commands.ts` (satu sumber), termasuk Search (Ctrl+K) dan Go to Chat/Inbox/Knowledge/Tasks (Ctrl+1…4); `registerAccelerator: false` dipertahankan bila renderer yang menangani. Tes: setiap perintah registri yang bertanda menu muncul dengan akselerator yang sama; menambah perintah di registri tanpa menu membuat tes merah (mutasi tangan).
- **Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06):** N14b-24 dan N14b-25 → irisan G1; N14b-26 → irisan G2 (`rencana-gerbang-3-6.md`); N14b-36 (panah scrollbar) → diuji ulang di G1 di Electron nyata.
- **Uji nyata yang ditambahkan ke sub-fase ini:** Electron nyata (bukan hanya tes komponen) untuk sidebar tiga keadaan, grup kanal, modal Search, dan menu Electron; sapuan `ui-sweep.mjs --fullscreen`; skala Windows 125%; lebar 600–1000 px (overlay ±900 px dan fokusnya); UI remote web (X10); tinggi header yang sejajar dan padding toolbar (2f). Hasil dilaporkan di `docs/status/` dengan tangkapan layar terang dan gelap.
Sumber: `docs/status/komparasi/14b-2.md` (baris 3, 12, 18, 19).

### 14b.5 Inspector melayang, Explain popover, FeatureBoundary (K3, K4 dasar)
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 5a | **I9.1**, R-C8 | Hapus `ChatExplainGutter`, `lib/explain-gutter.ts`, dan transform `translateX(-shift)` di kolom chat. Catatan Explain menjadi penanda pada teks dan popover (pakai ulang `ai-explain-popover.tsx`, `explain-notes-api.ts`). Format backend tetap | `chat-explain-gutter.tsx` (hapus), `routes/chat.tsx`, `ai-explain-popover.tsx` | vitest popover. Skenario sapuan `chat-explain` | **Entri I9.1 hilang:** nol galat di 600–2400 px, termasuk 1536/1600/1700 dan `--fullscreen` skala 1,25 |
| 5b | I9.2, N4.1 (dasar) | `FeatureBoundary` membungkus diagram, chart, web-app, artifact, popover Explain, dan kartu inspector. Root route memakai `errorComponent` + `notFoundComponent` (halaman Works sederhana) | `components/feature-boundary.tsx` *(baru)*, `routes/__root.tsx` | Anak yang melempar galat tidak menjatuhkan thread | — |
| 5c | **M6.1**, P6.1, R-B2, **revisi pemilik 2026-10-31** | Inspector diberi nama **Session rail** (pola Claude):<br>- komponen `SessionRail`/`SessionRailCard`;<br>- melayang di kanan atas; area gulir diberi `padding-right` selebar rail.<br>Tombol toggle adalah ikon **pertama** di bilah ikon kanan atas:<br>- tooltip dan `aria-label` "Hide session rail" / "Show session rail";<br>- `aria-pressed`, dengan latar aktif saat rail tampil.<br>Bilah ikon diurutkan: toggle Session rail, Globe, Folder, Export, ⋯.<br>Kartu: header label + chevron (▾ terbuka, ▸ tertutup) + ringkasan abu di kanan. Rail tertutup bawaan, pilihan diingat. Panel berkas tiga varian di `chat.tsx` dihapus: overlay absolut lebar (`:871`, `centerPadding` `:566-569,819`), drawer sedang `w-[44rem]` (`:981`), layar penuh mobile `z-[60]` (`:1071`), beserta `PanelRightOpen` dan breakpoint panel. Sidebar riwayat absolut (`:835`) dilebur di 2a | `components/inspector/*` *(baru)*, `routes/chat.tsx`, `app-toolbar.tsx`, `chat-files-panel.tsx` (hapus sebagai kolom) | Skenario `files-open` di 720–1920 | **Entri M6.1 hilang:** kolom chat di dalam viewport; Attach/Copy/Regenerate lolos uji hit |
| 5d | R-A5 | `InspectorCard`, lalu kartu Environment, Context (bar warna token, Compact), dan Connectors (Sign in) | `components/inspector/*` | Ambang warna Context; kartu kosong disembunyikan | — |
| 5e | R-A13, P6.2, AS-8 | Kartu Changes (memindahkan `ChatFileChanges`), Background tasks (stop memanggil cancel), dan Files (pratinjau sebagai sheet). Sheet pratinjau berkas punya API `openFilePreview(path)` yang dipakai chip jalur di kartu aktivitas (9b) dan kartu hasil berkas (10b-5). Judul seksi sentence case | `components/inspector/*`, `chat-file-preview-panel.tsx`, `chat-artifact-panel.tsx` | `chat-file-changes.test.tsx` dipindah; stop memanggil cancel | — |
| 5f | R-A17, R-C9 | Kartu Sources (jawaban terpilih, sorotan sitasi dua arah). Accordion sumber di bawah jawaban dihapus | `components/inspector/sources-card.tsx`, `chat-web-source-panel.tsx`, `chat-message-item.tsx` | Pergantian jawaban; sorotan; tautan `noopener`; disembunyikan tanpa sumber | — |
| 5g | R-A15, R-E (menu), AS-31 | Menu ⋯ toolbar: Background tasks, Plan, Keep computer awake, Set goal, Archive, Fork, Rename, Reading mode, Collapse all / Expand all (aktivitas; berfungsi setelah 9b). Side chat dan Chapters ditambahkan di 14b.10c | `app-toolbar.tsx` | Tes menu | — |

**N14b-28 SELESAI (pemilik 2026-11-04, audit 14b.5):** menu ⋯ toolbar memuat "Collapse all activity" dan "Expand all activity" (`conversation-menu.tsx`, dinonaktifkan bila tidak ada aktivitas). Perintah dikeluarkan lewat `lib/activity-collapse.ts` (nomor urut + mode, tanpa state per grup di luar komponen); `ActivityGroup` dan tiap `ActivityRow` mendengarkan dan menyetel pilihan manualnya, termasuk grup yang sedang berjalan; grup yang muncul sesudah perintah memakai aturan buka-tutup biasa. Tes: `activity-collapse.test` (2), `activity-group.test` (+2), `conversation-menu.test` (+2); mutasi tangan (pendengar grup dicabut) membuat dua tes merah. Belum diuji di Electron nyata.

**Catatan terbuka N14b-17 (pemilik, 2026-11-04; belum dikerjakan, tindak lanjut kartu Context 5d):** kartu **Context** di Session rail membedakan dan memisahkan dua angka yang kini bercampur: ukuran **percakapan** dari `/context` (`used_tokens`, hanya teks pesan; di uji nyata 11) dan **`input_tokens` giliran terakhir** dari pemakaian per pesan (B3g; di uji nyata 13.292, termasuk prompt sistem, alat, dan konteks). Kartu memuat lebih banyak keterangan: label tiap angka, `output_tokens`, biaya (aturan "$0" N14b-16), model dan model cadangan (`fallback_from`), durasi, dan batas konteks. Memakai kolom pemakaian yang sudah ada di payload `active-path` (PR 228); kerjakan bersama 14b.9 (data pemakaian) supaya satu format angka dipakai di kartu dan stream. Sumber: `docs/status/komparasi/14b-B3.md` (N14b-17).

**Catatan terbuka dari audit 14b.5 (pemilik 2026-11-04; rencana rinci: [rencana-14b-5-tindak-lanjut.md](rencana-14b-5-tindak-lanjut.md)):**
- **N14b-27 (terbukti dengan uji):** kartu Session rail tidak dibungkus `FeatureBoundary`; galat satu kartu menjatuhkan thread dan kartu lain. Perbaikan: `SessionRail` membungkus tiap anak dengan `FeatureBoundary` dan `resetKey` per percakapan, perilaku sama dengan 5b. Belum dikerjakan.
- **N14b-28:** Collapse all / Expand all aktivitas di menu ⋯ dikerjakan di PR 233.
- **N14b-29 (diputuskan pemilik: pakai usulan):** ikon bilah kanan atas Globe (buka dan fokus kartu Sources), Folder (kartu Files), Export (dialog ekspor percakapan), urutan toggle, Globe, Folder, Export, ⋯. Belum dikerjakan.

Uji manual: lebar 1488–1712 px dengan percakapan ber-Explain di Electron nyata; fullscreen skala 125%.

### 14b.16 Dock bawah chat dan QuestionCard (K1, K2)
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 16a | **I7.1**, I7.2, I6.3, R-B9, R-D4, AS-13, AS-25, AS-32 | `ChatDock` (K1): footer sticky di area gulir, tombol bulat jump-to-latest di tengah atas, strip pemberitahuan (termasuk "Reconnecting…" dari 9a), chip "Works is waiting for your answer ↑" (bila kartu aktif di luar layar), baris goal/todo ringkas, composer (tidak lagi absolut) dengan gradasi pudar. Todo dan goal dibaca dari frame B4d (polling dihapus). **Antrean pesan:** saat agen bekerja composer tetap aktif (placeholder "Queue a message for after this turn"); pesan tampil sebagai chip "Queued" yang bisa dihapus dan terkirim otomatis setelah giliran selesai (hanya sisi klien). Mode Manual/Plan/Auto pindah ke pemilih di bilah composer. Padding gulir dari tinggi dock terukur (ResizeObserver + rAF, K4). Render kartu di luar daftar pesan (`activeQuestion && …` di `routes/chat.tsx`), `ChatQuestionAnswerSummary`, Pin (`pinActiveQuestion`, `pinned`) dan prop `awaitingAnswer` composer dihapus | `components/chat-dock.tsx` *(baru)*, `routes/chat.tsx`, `chat-mode-bar.tsx`, `chat-goal-bar.tsx`, `chat-todo-progress.tsx`, `chat-composer.tsx` | Uji hit dock (K1) di 500/600/800/1080 | **Entri I7.1 hilang** |
| 16b | **I6.2**, I6.1, I0.1, I0.2, I5.1, I6.6, R-A16, F3, AS-9, AS-10, AS-28, AS-50, AS-52, AS-53, AS-57 | **Inline (K2):** `QuestionCard` dirender oleh `chat-segment-list.tsx` di pesan `botMessageId`, ciut di tempat setelah dijawab (menggantikan baris jejak yang disisipkan), Expired/Cancelled menetap; keadaan Sending dan "Couldn't send your answer · Retry"; konfirmasi 2 opsi sebagai dua tombol mendatar, `tone` danger memakai token. `QuestionCard` membaca `kind`/`detail`/`options[].id` (B2a). Kartu izin: judul dari `tool` ("Run command"), `target` di `CodeBlock`, `reason` satu baris, hitung mundur "Expires in 9:42" dari `expires_at`, lalu keadaan "Expired — the command was not run". Setelah dijawab, kartu menjadi baris jejak di posisi kronologisnya dalam stream ("Allowed once · `target`", "Denied", "Answered: …"), menggantikan ringkasan yang ditempel setelah pesan. Satu wadah gulir, footer sticky, ≤ 40% viewport, detail lewat `CodeBlock`/`DiffView`. Varian single/multi/ranking/teks/multi-langkah (pertahankan perilaku I3.1, I4.1). Ranking tetap memakai Move up/Move down sampai 14d menggantinya dengan pola reorder bersama; drag-and-drop tidak dibuat di sini. `PlanCard`: langkah bernomor, berkas/perintah, risiko, 4 keputusan di footer. Persetujuan tanpa Skip. **Payload lama** dirender sebagai teks `pre-wrap` di wadah gulir, dengan opsi dari label. Kait uji K11 dipasang | `components/question-card/*` *(baru)*, `chat-ask-user-question.tsx` (diganti) | Vitest: `<pre>` berindentasi; label diganti → `id` sama; payload lama. Sapuan: 10 varian seed + isi 500 baris | **Entri I6.2 hilang:** semua tombol keputusan lolos uji hit di 10 varian seed; tinggi kartu ≤ 40% |
| 16c | I1.1, I1.2, I10, AS-51 | Fokus ke opsi pertama saat muncul (kecuali composer sedang diketik), lencana nomor di setiap opsi (angka 1–N memilih), roving tabindex, panah, Enter. **Ctrl+Enter** = opsi utama / Next / Submit, lencana `Ctrl ⏎`, `aria-keyshortcuts`; `role="group"` + `aria-labelledby` ke pertanyaan | `question-card/*` | Tes keyboard | — |
| 16d | I7.3, AS-54 | Kartu digulir ke tampilan saat muncul; chip waiting di dock menggulir kembali ke kartu (Pin dihapus). Opsi "Other…" memindahkan fokus ke composer. Composer saat kartu terbuka: placeholder "Type your own answer" (pertanyaan) atau "Tell Works what to do instead" (izin, mengirim Deny + pesan). Skip/× hanya untuk pertanyaan biasa | `question-card/*`, `chat-composer.tsx` | Tes jawaban bebas; izin → `deny` + pesan terkirim | — |
| 16e | A5, R-B14 | Hapus sisa `shadow-lg`/`border-emphasis` kartu lama. Lencana `kind` monospace di `chat-artifact-action.tsx` dirapikan | `chat-artifact-action.tsx` | Snapshot | — |

Uji manual: kartu persetujuan berisi kode di Electron 1280×800 dan fullscreen 125%; jawab dari Telegram lalu lihat di desktop (I8).

### 14b.10a Composer dan pesan
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 10a-1 | R-D4, M3.4, D-kirim, AS-22 | Composer `rounded-2xl`, latar putih/permukaan, border tipis tanpa shadow. Attach di kiri; pemilih model dan kirim/stop 32 px `rounded-md` di kanan. Stop hanya di composer (dan Esc). Satu token lebar konten. Satu gaya input | `chat-composer.tsx`, `composer-editor.tsx`, `styles.css` | `chat-composer-*.test.tsx` |
| 10a-2 | R-A4 | Pemilih model per percakapan (`/conversations/{id}/model`): dropdown nama + deskripsi satu baris + centang, lalu "More models" (pola referensi) | `chat-composer.tsx` | `chat-composer-model.test.tsx` |
| 10a-3 | D-bubble, D-serif, D-pill | Bubble pengguna `surface-2` `rounded-2xl` tanpa ekor, maksimum 80%. Jawaban memakai serif dengan leading 1,65. `ai-label.tsx` dan pill AI dihapus | `chat-user-message.tsx`, `chat-bot-response.tsx`, `ai-label.tsx` (hapus) | Snapshot |
| 10a-4 | M3.1, M3.5, R-E3, M1, AS-29 | Spinner retry/TTS memakai `motion-safe`. Pesan pengguna: Edit dan Copy muncul saat hover di bawah bubble. Aksi jawaban muncul saat hover/fokus (jawaban terakhir selalu tampil): Copy, Retry, Pin as chapter (10c), Read aloud (⋯), versi/cabang, biaya (tooltip dari B3g). **Like/dislike dihapus total:** UI, `lib/ai-feedback.ts`, endpoint `/api/messages/{id}/feedback`, `store/chat_data.get_feedback`, migrasi drop tabel/kolom, opsi `--feedback` di `evaluation/telemetry_report.py`, inventaris rute, dokumen API | `chat-actions.tsx`, backend terkait | Aksi tersembunyi dan terlihat; tes backend endpoint hilang; `test_route_inventory` |
| 10a-5 | R-A7, R-A3, AS-5, AS-23 | Sebelum token pertama: "Thinking…" (tiga titik berdenyut). Reasoning: "Thinking…" saat berjalan, lalu "Thought for Ns" terlipat (frame B4c). Kursor 2 px berkedip di ujung teks yang sedang ditulis, hilang saat giliran selesai; statis saat reduced motion. Status tugas berhenti/gagal/terputus/**timeout** ("Took longer than 15 min") sebagai kotak galat kecil di bawah jawaban + Retry (K9, `task_status`, `final_status` B3g) | `chat-segment-list.tsx`, `chat-sse.ts`, `chat-stream-status.tsx` | Tes SSE + render; reduced motion; setiap `final_status` setelah muat ulang |
| 10a-6 | R-B12, R-B13, B7, R-D7 | Input suara: ikon suara menggantikan tombol kirim saat composer kosong; diuji di Electron dan disembunyikan bila tidak tersedia. Peringatan Auto disimpan di `app_settings` (B3d). Incognito di composer. Pemberitahuan (setup, fork, archive, tree-stale, unanswered) menjadi satu strip berprioritas di atas composer dalam dock | `chat-composer.tsx`, `routes/chat.tsx` | Tes banner berprioritas |

Uji manual: M1 (edit pesan panjang, lampiran), M2 (markdown tabel lebar, URL panjang), M4 (cabang/versi), M5 (follow-up chips, TOC), M8 (stop, galat model, reconnect), input suara.

### 14b.10a-R Revisi composer ala Claude.ai (pemilik 2026-11-03; rujukan: foto dan keputusan pemilik, lihat [komparasi/14b-10a-R.md](../status/komparasi/14b-10a-R.md); `chat-composer-spec.md` tidak ada, N14b-52) — SELESAI di PR composer
Menjawab pertanyaan pemilik: bar mode di atas composer **terlewat di 14b.16a** (rencana menulis "pemilih di bilah composer", tetapi `ChatModeBar` tetap dipasang di `routes/chat.tsx`). Keputusan pemilik: Enter selalu mengirim (Shift+Enter melanjutkan nomor); baris kontrol sama di halaman awal dan chat berjalan; tanpa tingkat usaha; lampiran menurut jenis file (gambar = thumbnail, lainnya = chip, X per item).
| Irisan | Perubahan | Berkas |
|---|---|---|
| R-1 | Composer dua lapis: area tulis di atas, baris kontrol di bawah (`+`, mikrofon, pemilih model, pemilih mode, kirim `ArrowUp`/stop). Mikrofon berdiri sendiri (mencabut aturan 10a-6). Ikon ↵ dekoratif bila ada teks. Fokus otomatis dan kembali setelah kirim (kecuali `pointer: coarse`) | `chat-composer.tsx` |
| R-2 | `ChatModeBar` diganti `ChatModePicker` (dropdown label + hint + centang) di baris kontrol; bar di atas composer dihapus | `chat-mode-picker.tsx`, `routes/chat.tsx` |
| R-3 | Model dipilih sebelum pesan pertama: `lib/pending-model.ts` + field form `model` pada `POST /api/chat/stream` (hanya percakapan baru, divalidasi `is_selectable`, audit `conversation:model`); `GET /api/models` mengembalikan `selectable` | `stream_response.py`, `chat_stream.py`, `providers.py`, `model-picker.tsx`, `chat-sse.ts` |
| R-4 | Tile lampiran menurut jenis (digantikan seluruhnya oleh 10e-4) | `chat-attachment-tile.tsx` |
Tidak dikerjakan: hanging indent (editor teks polos satu blok), mode fokus, dropdown mikrofon. Bukti: tes vitest (`chat-composer-layout`, `chat-mode-picker`, `chat-attachment-tile`, `model-picker`, `chat-sse`), tes backend `InitialModelTests`, sapuan `composer-landing` dan `composer-chat`, uji Electron `test/composer-interaksi.mjs` (48/48 pada beberapa putaran; langkah menu Radix lewat CDP masih kadang acak waktunya, bukan perilaku aplikasi).

### 14b.10b Blok konten (K5, Q2)
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 10b-1 | F1, W7.1, A2 | `ChatBlock` (K5: ikon + judul + jenis sekunder, aksi hover, isi, footer; mode pratinjau + "Open" ke panel artifact) dan `chat-artifact-frame/block/card` disatukan ke dalamnya | `components/chat-block.tsx` *(baru)* | Snapshot |
| 10b-2 | F2, W1.2, W1.3, W2.1 | Data dan pilihan memakai `ChatBlock`:<br>- table: `callout` 13, gulir mendatar, > 12 baris dilipat dengan "Show more";<br>- chart: legenda dilipat bila > 8;<br>- kpi, comparison, progress, status, quiz, calc, recipe/options dengan "Show more", carousel, featured | `chat-artifact-*.tsx` | Data ekstrem (seed widgets) |
| 10b-3 | W3.1, F5 (bingkai) | Media dan kode: image (rasio, maksimum 320), gallery, lightbox, audio, document, office, code, diff, diagram (bingkai tunggal) | `chat-artifact-*`, `chat-code-block.tsx`, `chat-artifact-diagram.tsx` | Snapshot; skenario `w3` |
| 10b-4 | W5.1–W5.4, F9 | `WebAppFrame`: "From <source>" (B3f), batas waktu muat → galat + Retry / Open in panel, baris izin "This app can suggest messages · Allow", satu radius dan border, sandbox tetap | `chat-artifact-webapp.tsx` | Batas waktu (timer palsu); izin; `source` |
| 10b-5 | AS-11 | Kartu hasil berkas untuk berkas yang dibuat/diekspor agen: ikon jenis, nama, jenis · ukuran, Preview (sheet Session rail), Show in folder (Electron; disembunyikan di remote) | `components/chat-file-result.tsx` *(baru)* | Render; Show in folder hanya di Electron |

Uji manual: gambar lazy dan gambar rusak (W3.2), iframe web-app (galat skrip, tinggi 1800, lebar 2400) di Electron.

### 14b.10c Side chat bertab dan Chapters (R-E1, R-E2; revisi pemilik 2026-11-03, foto di `docs/design/foto-side-chat/`)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
Konsep (pola Side Tab Claude.ai): tab seperti tab browser; tiap tab menyimpan konteks percakapan **sebelum tab dibuka** dan tidak memengaruhi main chat kecuali pengguna mengirimnya ("Send to main chat"). Tata letak: kiri, kanan (bawaan), atas, bawah (semuanya bisa diubah ukurannya), Fill (menutupi main chat), Split, mengapung di dalam Works, dan jendela OS terpisah (satu tab per jendela, hanya Electron). Pembagian PR: PR 1 = 10c-0..4 + 10c-7; PR 2 = 10c-5 (BERHENTI: tinjauan keamanan IPC); PR 3 = 10c-6.

| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 10c-0 | R-E1 | Foto dan dokumen: salin foto, tulis ulang bagian ini, perbarui `apple-design.md` dan status | `docs/design/*`, `docs/status/fase-14b.md` | `test_docs_sync` |
| 10c-1 | R-E1 | Model dan store bertab: banyak tab per percakapan, tiap tab punya stream sendiri (dua tab mengalir bersamaan), `anchorMessageId` dibekukan saat tab dibuka, simpan otomatis lewat `/side-chats` (POST lalu PATCH), pasangan pengalihan tidak disimpan, × + Undo, pindah percakapan membatalkan stream. Pin dan dialog replace/leave dihapus | `lib/side-chat/model.ts`, `store.ts`, `api.ts` | vitest: stream paralel, anchor tetap, urutan POST/PATCH, Undo, pindah percakapan |
| 10c-2 | R-E1 | Panel dan strip tab (tablist, judul terpotong + ×, +, tombol perluas, tutup panel), header "Reads … · nothing here is added to it", Copy dan Send to main chat (prefill, tidak terkirim). Pintu masuk: menu ⋯ dan Ctrl+; ; `/btw` tetap; tombol di aksi jawaban dihapus; Ctrl+W tutup tab; Esc ke composer. Backend: endpoint `/side-chat` tunggal dihapus (+ inventaris, dokumen API); `REDIRECT_TEXT` jadi Inggris | `chat-side-chat.tsx`, `conversation-menu.tsx`, `chat-actions.tsx`, `desktop-commands.ts`, `app-menu.mjs`, `routers/side_chat.py`, `side_chat.py` | vitest panel dan keyboard; tes backend; `test_route_inventory` |
| 10c-3 | R-E1 | Posisi kiri/kanan/atas/bawah, ubah ukuran (seret dan keyboard), Fill dan Split, menu tata letak seperti Foto 6, pilihan diingat. Kolom chat menyempit lewat flex (tanpa `transform`, K3) | `components/side-chat-layout.tsx` *(baru)*, `side-chat-layout-menu.tsx` *(baru)* | vitest menu dan keyboard; sapuan `side-chat-open` |
| 10c-4 | R-E1 | Mode mengapung di dalam Works: seret, ubah ukuran dari semua sisi dan sudut, tetap di dalam area | `side-chat-layout.tsx` | sapuan |
| 10c-5 | R-E1 | **PR 2.** Jendela OS (Foto 5): IPC `side-chat:open-window`, `set-on-top`, `send-to-main`; rute `side-chat-window`; tab kembali ke panel saat jendela ditutup. Tinjauan keamanan IPC wajib | `apps/desktop/src/main.mjs`, `preload.cjs`, `routes/side-chat-window.tsx` | `units.test.mjs`, `e2e.mjs` |
| 10c-6 | R-E2 | **PR 3.** Aksi Pin as chapter, pembatas chapter (judul bawaan, klik dua kali untuk ganti nama), daftar Chapters (menciut jadi tombol "Chapters · N" bila kolom < 860 px), menu ⋯ › Chapters, ekspor memakai chapter sebagai heading | `chat-actions.tsx`, `chat-response-toc.tsx`, `lib/chat-export.ts` | Ciut < 860; ekspor |
| 10c-7 | R-E v3 | Scrollbar tipis untuk main pane dan panel masing-masing; skenario sapuan `side-chat-open` (4 posisi, Fill, mengapung) | `styles.css`, `ui-sweep-scenarios.mjs`, `seed_ui_audit.py` | sapuan |

Uji manual: M10 (side chat, reading mode, ekspor, arsip); mengapung dan jendela OS di Electron nyata.

**Ikuti keputusan revisi R-x, jangan buat ulang (10c PR 2):** jendela side chat memakai `ChatComposer variant="side"` hasil R6.

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.10c PR 3 (10c-6)**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 46 hover | 10a-4: "Aksi jawaban saat hover/fokus (jawaban terakhir selalu tampil)". 10c: aksi jawaban dan timestamp hanya tampil saat hover atau fokus. | 46 "hover-only", berbeda dari aturan 10a-4 "jawaban terakhir selalu tampil". Isi persis (termasuk jawaban terakhir) perlu konfirmasi pemilik. | Hover dan fokus untuk semua jawaban; jawaban terakhir tetap tampil bila perangkat tanpa hover (`pointer: coarse`). Mengikuti kode yang sudah merge. |  |
| Menu ⋯ | 10a-4: "Read aloud (⋯)". 10c-6: "menu ⋯ › Chapters". | Menu ⋯ berisi Read aloud (46) dan Chapters (10c-6) sekaligus. | Satu menu ⋯ per jawaban dengan keduanya; tanpa menu kedua. |  |
| Pin as chapter | 10c-6: aksi Pin as chapter di `chat-actions.tsx`; N14b-46: belum ada di aksi jawaban. | Dikerjakan di PR 3 bersama menu ⋯. | Tombol di baris aksi, ikut aturan hover 46. |  |
| 46 + N14b-12 + N14b-16 + 92 (satu keputusan biaya dan ringkasan) | 10a-4: tooltip biaya B3g. N14b-12: `TurnSummary` menampilkan token, biaya, durasi. N14b-16: "$0" dan tooltip "Price not set for this model" bila `cost_usd` NULL. | 92: "cukup Worked for 4.2s" (label grup tidak diulang bila grup ada). Tidak dikerjakan di gelombang revisi; `TurnSummary` tidak disentuh. Diputuskan sekali di sini. | "Worked for Ns" saja bila grup aktivitas ada (menghapus label ganda); token dan biaya (termasuk "$0" dan tooltip harga) di tooltip aksi jawaban (46). Durasi memakai angka backend (R4a/R4d). |  |

### 14b.10e Penyederhanaan tampilan chat (revisi pemilik 2026-11-03, 6 butir) — DIKERJAKAN (PR `fase-14b-10e-penyederhanaan`)
Dikerjakan sesudah PR composer (#217) di-merge, atas arahan pemilik, dalam satu PR. Catatan pelaksanaan: (a) pemanggil `useAction` di luar Settings memakai `useAction({ quiet: true })` (argumen pesan sukses lama diabaikan); `kit.tsx` dan `components/settings/*` adalah satu-satunya pemakai `sonner` langsung selain `notify`; (b) slash command `/model`, `/goal`, `/learn`, `/bg` tanpa argumen dan `/compact` yang sibuk/kosong kini tanpa umpan balik toast (info dihapus sesuai O1), tinjau bila terasa senyap; (c) PDF memakai ikon ekstensi (render halaman 1 belum dikerjakan); (d) composer side chat tanpa mikrofon, pemilih model/mode, dan perintah slash; (e) regresi ditemukan dan diperbaiki: composer yang fokus otomatis (10a-R) memblokir Ctrl+; Ctrl+Shift+O/A karena shortcut tidak `allowInInput`.

**Keputusan pemilik (2026-11-03, dijawab):**
| # | Pertanyaan | Keputusan |
|---|---|---|
| O1 | Toast galat | Hanya sukses, info, dan loading dihapus. Galat tetap muncul dan **menampilkan kode error** (`code` dari respons, mis. `Gagal menyimpan (E_QUOTA)`) |
| O2 | Toast dengan tombol aksi (Undo) | Tetap ada |
| O3 | Indikator fokus keyboard | **Dihapus.** Tidak ada outline maupun cahaya pada fokus di semua komponen. Khusus tombol: efek *pop up* saat hover (naik/membesar sedikit) menggantikan sorotan. Risiko tercatat: fokus keyboard tidak lagi terlihat (WCAG 2.4.7) dan mode kontras tinggi OS (`forced-colors`) memakai outline sistem; keputusan pemilik, dicatat untuk rilis |

| Irisan | Butir pemilik | Audit | Perubahan | Berkas | Tes |
|---|---|---|---|---|---|
| 10e-1 | 1. Hapus "Works can make mistakes. Check important information" | Tiga kunci: `bot.composerFallible` (baris kontrol composer, `chat-composer.tsx`), `bot.landingLimitFallible` (`chat-landing-state.tsx:78`), `bot.explainFallible` (popover Explain) | Hapus ketiga kunci dari `i18n.tsx` (EN dan ID), elemen `data-composer-disclaimer`, dan ruang tengah baris kontrol (jadi `flex-1` kosong). Cari sisa teks "can make mistakes" / "dapat keliru" di seluruh `apps/` dan `docs/` | `i18n.tsx`, `chat-composer.tsx`, `chat-landing-state.tsx`, `chat-explain-popover.tsx` | Tes tidak ada teks itu di landing, chat, Explain; sapuan |
| 10e-2 | 2. Hapus keterangan toast di seluruh Works kecuali Settings (Foto 2) | 103 pemanggilan `sonner` di 30 berkas: 64 `error`, 24 `success`, 10 `info`, 2 `loading`, 3 `toast()` polos (satu berisi Undo). Terbanyak: `routes/chat.tsx` (29), `lib/chat-store.ts` (11), `chat-actions.tsx` (5). `<Toaster>` di `routes/__root.tsx` | Pembungkus tunggal `lib/notify.ts` (`notify.error/undo`) menggantikan impor `sonner` langsung; ESLint melarang impor `sonner` di luar `notify.ts` dan `components/settings/*`. Hapus toast sukses/info/loading dan konfirmasi (mis. "Mode: Manual.", "Copied"): umpan balik diganti keadaan yang sudah terlihat (label tombol berubah, ikon centang 1,5 s di tempat). `notify.error` wajib memuat kode error (`ApiError.code`; bila tidak ada, status HTTP) dan semua 64 pemanggilan `toast.error` dipindah ke sana. Undo tetap (O1/O2). `Toaster` hanya dipasang untuk Settings (atau dibiarkan tanpa sumber lain) | `lib/notify.ts` *(baru)*, 30 berkas pemanggil, `eslint.config`, `__root.tsx`, `rencana-14b` K9 | Tes per pemanggil yang berubah; tes `notify` (tidak ada toast sukses); ESLint merah bila impor `sonner` baru; sapuan tidak ada `[data-sonner-toast]` setelah aksi |
| 10e-3 | 3. Hapus cahaya highlight di semua komponen | Token `--accent-glow` (`styles.css:182/238`, terang dan gelap) dipakai `.input-field:focus` (`:695-698`); aturan fokus composer `:622-624`; `:focus-visible` global (`:727`) dan varian kontras (`:732-748`); `.ask-surface` (`:460-462`); `conv-lamp` reduced-motion memakai `box-shadow` halo (`:553-560`, bukan cahaya fokus, diganti border); 19 pemakaian `shadow-`, 66 `ring`, 8 `backdrop-blur`; `ring-accent/40` di `chat-artifact-quiz`, `ring-1 ring-accent` di `sources-card` | Hapus `--accent-glow`, semua `box-shadow` berkabut pada fokus/hover/aktif, dan **semua outline fokus** (`:focus-visible` global, `.focus-quiet`, `focus-visible:ring-*`, aturan `contrast="more"`; O3). Komponen `Button` (dan `UnstyledButton` bertombol): hover = *pop up* (`translateY(-1px) scale(1.03)` + bayangan tipis struktural, 120 ms; dimatikan oleh `prefers-reduced-motion`), active = kembali ke skala 1. Bayangan struktural (`shadow-popover` pada menu) dipertahankan karena memisahkan lapisan, bukan cahaya; `backdrop-blur` dibiarkan kecuali dipakai sebagai halo. Daftar akhir komponen disusun dari sapuan sebelum/sesudah | `styles.css`, komponen `ui/*`, `chat-composer.tsx`, `chat-artifact-quiz.tsx`, `sources-card.tsx` | Tes CSS: tidak ada `--accent-glow` dan tidak ada `box-shadow` pada `:focus`; sapuan `smoke`/`dock` terang+gelap; tes tidak ada outline/ring fokus; Button hover pop up (tes kelas) dan statis saat reduced motion; Electron terang+gelap |
| 10e-4 | 4. Tile lampiran seragam persegi: isi file bila bisa, ikon jenis bila tidak (Foto 2) | `ComposerAttachmentTile` (`chat-attachment-tile.tsx`): gambar 112×80 `object-cover` dan chip 224×56 (dua bentuk). Lampiran di pesan terkirim memakai komponen lain (`chat-user-message.tsx`) | Satu komponen `AttachmentTile` persegi tetap (mis. 72×72, `rounded-lg`) dipakai di composer dan pesan. Isi: gambar = foto `object-cover`; PDF = render halaman 1 (pdf.js sudah dipakai di viewer, bila tersedia, kalau tidak ikon); teks/kode/markdown/CSV = 4–6 baris awal sebagai pratinjau mini (baca ≤ 2 KB dengan `FileReader`); lainnya = ikon jenis ekstensi + singkatan (PDF, DOCX, XLSX, ZIP…) ber-warna per keluarga. Nama file sebagai tooltip dan `aria-label`; X per item muncul saat hover/fokus, status kompres/galat sebagai lencana di pojok | `chat-attachment-tile.tsx`, `chat-user-message.tsx`, `lib/files/preview.ts` *(baru)* | vitest: gambar/PDF/teks/biner → bentuk dan ukuran sama; pratinjau teks dipotong; galat baca → ikon; Electron: lampirkan 4 jenis dan bandingkan ukuran |
| 10e-5 | 5. Latar side chat = main chat | `chat-side-chat.tsx:84` dan `side-chat-layout.tsx:180` memakai `bg-surface`; main chat `routes/chat.tsx:756` memakai `bg-background`. Beda warna terlihat terang dan gelap | Ganti ke `bg-background` pada panel, wadah tata letak, dan mode mengapung; pemisah/border tetap. Header strip tab memakai `bg-background` juga (tab aktif `bg-surface-2` tetap) | `chat-side-chat.tsx`, `side-chat-layout.tsx` | Tes kelas; sapuan `side-chat-open` (warna latar main = panel, terang+gelap) |
| 10e-6 | 6. Composer side chat sama dengan main chat (selain lebar) | Side chat memakai `textarea` sendiri (`chat-side-chat.tsx:240-268`: `rounded-2xl`, `text-callout`, tanpa baris kontrol, lampiran chip kecil) | Pakai `ChatComposer` yang sama dengan varian `side`: area tulis di atas, baris kontrol (`+`, mikrofon, kirim/stop), `ComposerEditor`, Enter/Shift+Enter, daftar bernomor, fokus, tile lampiran 10e-4, ukuran huruf `--chat-body-size`. Tanpa pemilih mode (side chat tidak mengubah mode main chat) dan model mengikuti tab; lebar mengikuti panel lewat container query yang sudah ada | `chat-composer.tsx` (prop `variant="side"`), `chat-side-chat.tsx` | vitest: perilaku sama (Enter, Shift+Enter, lampiran) di side; sapuan `side-chat-open` tinggi/lebar composer sama dengan main (± lebar); Electron `side-chat-interaksi.mjs` diperbarui |

Urutan: 10e-1 → 10e-4 → 10e-5 → 10e-6 (satu PR "composer & lampiran & side chat"), lalu 10e-3 dan 10e-2 (PR lintas aplikasi, setelah jawaban O1–O3). Risiko: 10e-2 menyentuh 30 berkas dan jalur galat (uji regresi per pemanggil); 10e-3 menyentuh gaya global (sapuan terang+gelap wajib). Bukti keberhasilan tiap irisan: Electron nyata terang+gelap dengan tangkapan layar sebelum/sesudah.

### 14b.10d WebAppFrame berjalan di Electron (N14b-2, K5) — BERHENTI: tinjauan keamanan
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
Baca: [tinjauan-keamanan-14b-10b-webapp.md](../status/tinjauan-keamanan-14b-10b-webapp.md), `apps/desktop/src/csp.mjs`, pola `sandboxFrame` / `/python-frame.html`. Butuh: 14b.10b di-merge.

| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 10d-1 | N14b-2 | Tes merah dulu: e2e Electron membuktikan iframe web-app menjalankan skrip inline (pesan balik terkirim). Lalu dokumen iframe terpisah `app://works/webapp-frame.html` dengan CSP sendiri: `script-src 'unsafe-inline'`, `connect-src 'none'`, `img-src data: blob:`, `form-action 'none'`, `frame-ancestors 'self'`. HTML artifact dikirim lewat `postMessage` dan ditulis ke dokumen; tetap `sandbox="allow-scripts"` tanpa `allow-same-origin`. CSP aplikasi utama tidak berubah | `apps/desktop/src/csp.mjs`, protokol `app://`, `chat-artifact-webapp.tsx`, `apps/desktop/test/e2e.mjs`, `units.test.mjs` | e2e: skrip jalan, tinggi dilaporkan, akses ke induk/jaringan/navigasi atas tetap gagal; unit: CSP dokumen utama tanpa `unsafe-inline` | Widget interaktif di Electron; tinjauan keamanan ulang lulus |
| 10d-2 | N14b-2 | Cek jalur remote web (CSP dari FastAPI) dan samakan perilakunya | `services/agent` (header CSP), UI | tes header | Perilaku sama di Electron dan remote |

Uji manual: widget interaktif (kalkulator, kuis) di Electron terang dan gelap; widget berisi `fetch` ke luar tetap gagal.

### 14b.9 Agentic activity stream (§14, mockup `works_agentic_activity_stream_mockup`)
**Status PR 1 (branch `fase-14b-9-activity-stream`):** 9a sebagian (frame `tool_activity` dikenali, di-upsert per `id`, disimpan di `ChatMessage.toolActivity`, dipulihkan dari `tool_activity` baris riwayat; Stop menandai yang berjalan `cancelled` = 9g) dan 9b inti (`components/activity/*`: `ActivityGroup`, kartu Shell/Read/Edit/Search/Mcp/Generic, kartu galat, (×N), buka-tutup 600 ms, durasi ≥ 1 s, label kerja progresif/lampau, i18n `act.*`). **Belum:** 9a `task_status`/`reconnecting`/sambung ulang saat muat ulang; 9b grup terpisah oleh narasi (backend belum memberi urutan sisip, jadi satu grup per jawaban di atas teks) dan penghapusan `ChatActivityStrip`; 9c–9f. Uji: `npm run test:activity-interaksi` (Electron, stream terkendali, terang+gelap).
**Status irisan 9a (SELESAI di PR `fase-14b-9a-sambung-ulang`, tanpa perubahan backend):** `chat-sse.ts` mengenali `todo_update`, `goal_update`, `background_update`, dan `task_status`; `lib/activity/run-state.ts` (baru) mengurai ketiga frame keadaan ke `ChatMessage.todos`/`goal`/`background` (upsert per `id`) dan memetakan `task_status` ke pesan: `cancelled` → `cancelled` (+ kartu berjalan jadi `cancelled`), `budget_exceeded`/`interrupted` → `interrupted` dengan catatan server, `failed` → `failed` (teks parsial dipertahankan, tanpa parsial pesan menjadi galat); status tak dikenal diabaikan seperti sebelumnya. `consumeSse` mendapat `onReconnecting`: `true` setelah stream putus tanpa frame penutup (sebelum backoff), `false` begitu frame berikutnya tiba atau penyambungan berhenti; `ChatMessage.reconnecting` tampil sebagai "Reconnecting…" di `ActivityStreamHeader` (strip dock 16a menyusul memakai bendera yang sama). Muat ulang halaman: `loadConversation` memanggil `findLiveChatTask` (`GET /api/tasks?conversation_id=`, `kind:"chat"` dan `status:"running"`) lalu `streamTaskEvents(after=0)` ke bubble bot baru lewat `runResumeStream` (kini menerima `source`); hanya bila pesan terakhir adalah pesan pengguna, supaya jawaban yang sudah tersimpan tidak digandakan. Tidak mencakup run incognito/side chat (tidak ada di `/api/tasks` per percakapan). Segmen v2 di `lib/chat-segments.ts` tidak berubah (sudah ditangani). **Belum:** rendering todo/goal/background (9c, 9d, 16a), grup terpisah narasi, 9c–9f. Uji: `chat-sse.test.ts`, `chat-store-reattach.test.ts`, `run-state.test.ts`, `activity-stream-header.test.tsx`; Electron `test:activity-interaksi` 30/30 terang+gelap (skenario putus → Reconnecting… → `?after=1` → pulih → `task_status`); muat ulang menyambung ke run hidup diuji di jsdom (store), bukan di Electron.
**Status irisan 9c (SELESAI di PR `fase-14b-9c-subagen-latar`, tanpa perubahan backend):** frame `subagent_activity` dikenali (`run-state.ts`: `parseSubagentActivity`, `upsertSubagent`; `ChatMessage.subagents`) dan `components/activity/delegation-rows.tsx` merender di bawah aktivitas tool: baris "Started N subagents" (garis pohon, anak baris per subagen dengan profil, token, dan tanda gagal; terbuka selama ada yang berjalan) serta baris latar "Running in background · judul" → "Finished in background · Open result" (ke `#/inbox`), gagal/dihentikan/perlu persetujuan sebagai teks. Status akhir tugas latar tidak datang lewat frame (hanya `running` saat mulai), jadi baris mengikuti `GET /api/background` (kunci query sama dengan kartu Background tasks, polling 4 dtk selama ada yang berjalan). **Batas yang diketahui:** `subagents` dan `background` hanya hidup di sesi (tidak disimpan di baris pesan), jadi setelah muat ulang baris ini hilang; tautan ke kartu subagen menunggu 15b; menyimpan keduanya perlu perubahan backend dan belum direncanakan. Uji: `delegation-rows.test.tsx`, `run-state.test.ts`, `chat-store-reattach.test.ts`; Electron `test:activity-interaksi` 34/34 terang+gelap.
**Status irisan 9d (SELESAI di PR `fase-14b-9d-status-sidebar`, tanpa perubahan backend):** Recents memakai spinner (`ConversationStatusDot`, `data-conv-spinner`) untuk percakapan yang bekerja dan titik biru berkedip untuk yang menunggu jawaban (titik hijau tetap = belum dibaca); kartu Context dan Changes di Session rail menyegarkan data tiap 5 dtk selama giliran berjalan (`refetchInterval`, bukan hanya saat selesai). Header "Working… m:ss" / "Waiting for you" sudah selesai di 9b-2. Uji: `sidebar-recents.test.tsx`, `session-cards.test.tsx`; sapuan quick 0 baru. **Belum diuji di Electron:** spinner di Recents (data seed tidak punya percakapan berstatus generating dan backend tanpa provider AI tidak bisa membuatnya); hanya jsdom.
**Status irisan 9e (SELESAI di PR `fase-14b-9e-ringkasan-giliran`, tanpa perubahan backend):** di bawah jawaban final: `TurnSummary` ("Worked for 1m 12s · Ran 4 commands, Edited a file +4 −1 · 1 failed"; durasi dari `durationMs`, atau jumlah durasi tool bila riwayat dimuat ulang; tidak tampil tanpa tool atau saat ada yang berjalan) dan, hanya di jawaban terakhir, footer `ChatFileChanges variant="footer"` ("Changed N files · View changes · Roll back"): checkpoint terbaru yang dibuat sesudah pesan pengguna yang memulai giliran (toleransi 2 dtk), hanya berkas berstatus `changed`; View changes membuka dialog File changes yang ada, Roll back memakai konfirmasi dan alur restore yang sama. Header stream menampilkan "AI server is busy, retrying (attempt N)…" dari `attempt` frame `status` stage `retrying`. **Penyimpangan dari rencana:** "(2/3)" tidak dipakai karena backend memakai jendela waktu (`AI_GEMINI_PATIENT_WINDOW_SECONDS`), bukan jumlah percobaan tetap; jadi hanya nomor percobaan. Footer tidak tampil di side chat. Uji: `turn-summary.test.tsx`, `chat-file-changes-footer.test.tsx`; Electron `test:activity-interaksi` 38/38 (checkpoint dipalsukan di halaman).
**Status irisan 9f (SELESAI di PR `fase-14b-9f-baris-khas`, tanpa perubahan backend; laporan komparasi [docs/status/komparasi/9f.md](../status/komparasi/9f.md) sesuai §3.5):** `LearningRows` (preferensi "Saved preference: … · Undo" dari frame `preference_saved`, toast lama dihapus; hasil belajar otomatis "Remembered … · Undo" / "Suggested a skill … · Review" / "Learned N things · Review", ditarik ulang lewat `active-path` 3 kali jeda 2/4/8 dtk dan dibaca saat riwayat dimuat), baris "Recalled N memories · Open Knowledge" dari `memory_search`, lencana "Auto" pada grup, tanda "Plan" pada giliran yang sedang berjalan, dan `GoalDivider`. Perbaikan terkait 9c: `refreshTreeMessages` tidak lagi menghapus keadaan sesi. Beda dan temuan (N14b-3…7) ada di laporan komparasi.
**Revisi pemilik 2026-11-03 (irisan 9b-2, SELESAI di PR `fase-14b-9b2-hapus-strip`: `ChatActivityStrip`, tombol Cancel, `onCancel` di `ChatMessageItem`, dan 18 kunci `bot.stage*` dihapus; diganti `ActivityStreamHeader` "Working… m:ss" / "Waiting for you" / pesan server lambat dan retry; Retry jawaban gagal dipertahankan):** kartu "Composing answer 3s ⌄ · Cancel" (`ChatActivityStrip`) dan tombol Cancel/Retry pada stream lama dihapus **penuh** di main chat dan side chat; aktivitas bot hanya tampil lewat stream agentic baru (grup `ActivityGroup`; keadaan "Working… 0:23" / "Waiting for you" menjadi header stream, irisan 9d). Stop tetap di composer (dan Esc). Yang perlu dipastikan sebelum mengerjakan: apakah "retry" berarti tombol Retry pada jawaban gagal/terputus (`chat-stream-status`) atau hanya tombol di kartu lama (kartu lama tidak punya Retry); bawaan: hanya kartu dan Cancel dihapus, Retry jawaban gagal tetap karena itu satu-satunya jalan ulang.
**Catatan terbuka N14b-12 (pemilik, 2026-11-04; belum dikerjakan, milik sub-fase ini):** data pemakaian per pesan dari 14b.B3g (`input_tokens`, `output_tokens`, `cost_usd`, `fallback_from`, `duration_ms`, `final_status`, `error_code` di baris `messages`; sudah ada di payload pesan tetapi belum dibaca UI mana pun) harus **ditampilkan di dua tempat**: (1) **Chat Stream Agentic Activity di Main Chat** (ringkasan giliran `TurnSummary` dan/atau detail jawaban: token, biaya, durasi, model cadangan, status akhir), dan (2) **kartu Subagents di Session rail** beserta baris subagen di stream (pemakaian per subagen/giliran). Diputuskan saat irisan dikerjakan: letak tepatnya, format angka (token, USD, detik), dan perilaku saat `NULL` (pesan lama atau tidak dilaporkan: disembunyikan). Sumber: laporan komparasi `docs/status/komparasi/14b-B3.md` baris 13.
**Catatan terbuka N14b-16 (pemilik, 2026-11-04; belum dikerjakan, milik sub-fase ini):** biaya per giliran tetap tampil di Chat Stream Agentic Activity walau model belum diberi harga: bila `cost_usd` NULL (model tanpa harga di `provider_models`), tampilkan **"$0"** dengan keterangan bahwa model itu belum diberi harga (mis. tooltip "Price not set for this model"), sehingga baris ringkasan giliran (`TurnSummary`) dan rincian pemakaian selalu punya angka biaya; pemakaian yang tidak dilaporkan sama sekali (token NULL, pesan lama) tetap disembunyikan. Digabung dengan catatan N14b-12 di atas.
**Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06), N14b-6 dan N14b-7:** redaksi ringkasan giliran dan footer, serta letak pembatas goal (akhir giliran, sebelum composer), **ikuti mockup** (`docs/design/mockup-14b.html`, mockup activity stream). Dikerjakan di irisan G3 (`rencana-gerbang-3-6.md`), bukan di 9f.
Baca: §14 rencana ini, `C:\Users\user\Downloads\agentic-activity-stream.md` (disalin ke `docs/design/agentic-activity-stream.md` di 14b.1), mockup activity stream di `mockup-14b.html`.

**Aturan stream (ditulis ke `apple-design.md` §4 di 14b.1 sebagai K12):**
- Narasi asisten selalu terbuka dan memutus grup.
- Tool call berurutan tanpa teks di antaranya membentuk satu grup. Label grup berupa kalimat kerja: progresif saat berjalan ("Searching the web…"), lampau saat selesai ("Searched the web", "Ran 3 commands", "Edited 2 files +4 −1").
- Izin dan pertanyaan tidak pernah masuk grup.
- Status grup diturunkan dari anggotanya: ada yang berjalan → berjalan; ada error → "· N failed".
- Item berjalan terbuka; selesai OK tertutup ±600 ms kemudian; error tetap terbuka.
- Durasi tampil bila ≥ 1 s: penghitung naik saat berjalan, tetap setelah selesai.
- Ikon garis per jenis (tabel ikon §7); tanpa emoji atau kaomoji.

| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 9a | R-A1, AS-23, AS-25 | (Fakta: `task_status` sekarang hanya ada di `TERMINAL_FRAME_TYPES`, `chat-sse.ts:275`, tanpa handler; "interrupted" adalah `task_status` dengan `status:"interrupted"`, bukan frame sendiri; sambung ulang `MAX_RESUMES = 6`, backoff 400 ms × n, tanpa keadaan terlihat, `chat-sse.ts:278-364`; `GET /api/tasks?conversation_id=` sudah ada, `routers/tasks.py:31-34`, tetapi tidak memuat run incognito/side chat.) `chat-sse.ts`/`chat-store.ts` menangani `tool_activity`, `todo_update`, `goal_update`, `background_update`, dan `task_status` (cancelled/budget_exceeded/interrupted/failed → status pesan). Segmen v2 di `lib/chat-segments.ts`. Sambung ulang: setelah percobaan pertama gagal, status `reconnecting` (strip "Reconnecting…" di dock, 16a); pulih → hilang. Muat ulang halaman mencari run hidup lewat `GET /api/tasks?conversation_id=` lalu menyambung dengan `after=0` | `lib/chat-sse.ts`, `lib/chat-store.ts`, `lib/chat-segments.ts` | `chat-sse.test.ts`: setiap frame; putus → `reconnecting` → pulih; muat ulang menyambung ke run hidup |
| 9b | R-A1, R-A12, F7, X1.1, AS-1–AS-4, AS-7, AS-14, AS-21 | `components/activity/*`:<br>- `ActivityGroup` (header chevron + label kerja + ringkasan status + durasi);<br>- kartu per `kind`: `ShellCard` (`$ perintah`, output mono 12 baris + "Show all N lines" lewat `/api/shell-output`, `exit N` merah), `ReadCard` (jalur · rentang), `EditCard` (`ChatDiffView` + `+N −N`), `SearchCard` (query + judul · domain), `McpCard` (server · tool, input JSON terlipat, output), `GenericToolCard` (cadangan);<br>- kartu error: tepi kiri merah, pesan dari `error_code` (K6);<br>- baris identik berurutan digabung "(×N)";<br>- aturan buka/tutup dan durasi sesuai aturan stream;<br>- `aria-expanded` di header, status sebagai teks, hanya perubahan status yang diumumkan.<br>`ChatActivityStrip` dan tombol Cancel-nya dihapus; stage internal (routing/context/saving/outlining) tidak tampil | `components/activity/*` *(baru)*, `chat-segment-list.tsx`, `chat-activity-strip.tsx` (hapus) | Vitest: pengelompokan (teks memutus grup, izin berdiri sendiri), label progresif/lampau, (×N), error tetap terbuka, durasi < 1 s tersembunyi, muat ulang riwayat identik. Sapuan skenario `activity-stream`: kartu tidak meluap di 600–2400 |
| 9c | R-A2, F6, AS-12 | Baris delegasi "Started N subagents" (anak baris per subagen, garis pohon). Baris latar "Running in background · <judul>" → "Finished in background · Open result" (ke Inbox) dari `background_update`. Tautan ke kartu subagen ditambahkan di 15b | `components/activity/*` | Render `subagent_activity` dan `background_update` |
| 9d | R-mockup, AS-9 | Spinner di Recents untuk percakapan berjalan; titik "waiting" untuk percakapan yang menunggu jawaban. Header stream: "Working… 0:23" saat berjalan, "Waiting for you" saat kartu terbuka. Context/Changes Session rail ikut hidup | `app-sidebar.tsx`, `components/activity/*`, `inspector/*` | Tes status |
| 9e | AS-6, AS-19, AS-20 | (Roll back memakai endpoint yang ada: `GET /api/checkpoints?conversation_id=`, `GET /api/checkpoints/{id}/diff`, `POST /api/checkpoints/restore {checkpoint_ids[]}`.) Di bawah jawaban terakhir giliran:<br>- ringkasan giliran "Worked for 1m 12s · edited 1 file +4 −1 · read 3 files · ran 4 commands" (dari frame tersimpan + `duration_ms` B3g);<br>- footer "Changed N files · View changes · Roll back" (checkpoint yang ada; Roll back dengan konfirmasi);<br>- header stream menampilkan "Provider busy — retrying (2/3)" dari stage `retrying` | `components/activity/turn-summary.tsx` *(baru)*, `chat-bot-response.tsx` | Ringkasan dari frame; tanpa tool → tidak tampil; Roll back memanggil restore |
| 9f | AS-15, AS-16, AS-17, AS-18, AS-49 | Baris khas Works di stream:<br>- "Recalled N memories" (`kind: memory`, buka ke Knowledge);<br>- pembelajaran otomatis di bawah jawaban (`learned` B4f; muncul beberapa detik setelah giliran lewat `learning_update` atau saat percakapan dimuat ulang): "Remembered: … · Undo" (Undo menghapus/mengarsipkan memori lewat endpoint memori yang ada; grep dulu), "Suggested a skill: … · Review" (ke Inbox), digabung "Learned N things · Review" bila lebih dari satu;<br>- "Saved preference: … · Undo" (`kind: preference`; toast lama dihapus);<br>- lencana "Auto" pada grup yang jalan tanpa izin (`auto: true`) dan tanda "Plan" pada giliran mode Plan;<br>- pembatas tipis antar giliran otomatis "Goal · step 3/30 · continue: <alasan>" dari `goal_update` | `components/activity/*` | Render setiap baris; Undo memanggil endpoint preferensi<br>**9f-2 (susulan, log §8 2026-11-02):** hasil belajar tiba setelah giliran, jadi klien menarik ulang `learned` lewat `active-path` setelah frame akhir (3 percobaan, jeda 2/4/8 s) selain menerima `learning_update` bila ada. |
| 9g | AS-40 (sementara) | Kartu yang berjalan saat Stop menjadi `cancelled` (abu) dengan teks "Stopped — a running command may still finish" sampai pembatalan proses nyata dibuat (kategori 4, setelah 1.10.0) | `components/activity/*` | Stop → kartu `cancelled` + teks |

### 14b.3 Landing dan onboarding
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 3a | R-B8, R-D7 | Sapaan di tengah, composer di tengah lalu turun saat pesan pertama (layout 250 ms), chip saran `h-8 rounded-lg`. Kartu "Can help/Limits" dan catatan monospace dihapus | `chat-landing-state.tsx`, `chat-suggestions.tsx` | Snapshot; reduced motion |
| 3b | R-C1, P7.1 | Wizard `/setup`, `setup-page.tsx`, dan `lib/setup-flag.ts` dihapus. `SetupBanner` di landing membuka Settings › Models & keys. `index.tsx` selalu ke `/chat` | `routes/setup.tsx` (hapus), `setup-banner.tsx`, `routes/index.tsx` | Tanpa kunci → banner tampil |
| 3c | P7.2 | `#/pair`: keadaan kosong berisi langkah ("Open Settings › Remote on your computer") dan tombol kembali | `routes/pair.tsx` | Render tanpa tautan |

**Ikuti keputusan revisi R-x, jangan buat ulang (3a):** composer landing memakai `ChatComposer` hasil R6; token lebar diputuskan di tabel ini.

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.3**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 43 vs 3a | 3a: "Sapaan di tengah, composer di tengah lalu turun saat pesan pertama (layout 250 ms)". Terukur: composer landing 672 px, chat 768 px. | Satu token lebar `--chat-column-width` dikerjakan R6, kecuali landing; landing diputuskan di 14b.3. | Landing memakai `--chat-column-width`; hanya posisi vertikal yang beranimasi, jadi tidak ada lompatan lebar saat composer turun. |  |
| `SetupBanner` vs 3b | 3b: "`SetupBanner` di landing membuka Settings › Models & keys". | Desain kartu 45 (satu kartu untuk semua peringatan, tabel 14b.12) berlaku untuk banner ini. | `SetupBanner` memakai kartu peringatan yang sama; tombol membuka Settings › Models & keys. |  |
| (temuan R0) urutan 3b vs 12 | 14b.3 adalah langkah 15; 14b.12 (kartu 45) langkah 21 (§5). | Tidak dinyatakan. | 3b membuat kartu peringatan generik dari token yang ada; 14b.12 memakainya ulang. Bila tidak, 3b memakai gaya sementara dan 12 yang mengganti. |  |

### 14b.4 Settings modal dan penataan pane
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 4a | B1, B2, H7, S15, X4.2 | Modal besar di atas chat. `/settings?section=` tetap sebagai deep link; tutup → kembali; tidak untuk remote browser. Daftar pane di kiri; di < 900 px menjadi daftar → detail (bukan strip tab mendatar). Isi memakai lebar modal. Header kartu memakai `h2/h3` | `routes/settings.tsx`, `components/ui/dialog.tsx` | `settings-panes.test.tsx`; buka/tutup/Esc/fokus kembali; sapuan 720 per pane |
| 4b | R-B3 | Pane baru Automations (Webhooks, Proactive checks, Tool hooks). Learning dan Memory curator ke Personal. Token budget ke Usage. Judul ganda di Desktop diperbaiki. Coding-agent runs dipindah di 11e | `components/settings/*` | Urutan pane |
| 4c | R-C6 | Toggle Developer mode (B3d) menyembunyikan pane Developer, kartu kompresi, token/commit di Diagnostics, dan Tasks › Audit log | `settings/*`, `routes/tasks.tsx` | Mati → tersembunyi |
| 4d | R-A8, R-A9, AS-49 | Access: toggle akses luar folder (`/api/outside-access`). Personal: "What Works remembers" dengan Undo; memori dari tinjauan kebiasaan berlabel sumber "From your habits" | `access-section.tsx`, `personal-section.tsx` | Tes |
| 4e | R-F, C3.5 | Subagents: pemilih ikon dan tint profil (B3e) | `subagents-section.tsx` | Tes |
| 4f | R-C7, N4.2 | Alias `?section=keys` dan `mod+shift+o` dihapus. Section tak dikenal → pane pertama dengan URL dinormalkan | `routes/settings.tsx` | Tes |
| 4g | R-B4, R-B5 | Kapabilitas model berupa daftar terstruktur (bukan JSON). ID mentah (`model_id`, `provider_id`, `env:` ref, ID MCP/subagen/plugin, `worktree_id`) → nama ramah; ID hanya di detail | `providers-section.tsx`, `usage-section.tsx` | Tes |
| 4h | AS-30 | Settings › Chat: "Tool activity" **Collapsed** (bawaan) / **Expanded**, tersimpan di `app_settings`. Expanded = grup dan kartu selesai tetap terbuka | pane Chat/Personal, `components/activity/*` | Pilihan memengaruhi keadaan awal grup |

Uji manual: pane Remote dan Desktop (hanya ada di Electron), 720 px per pane.

**Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06), N14b-29 bagian Export:** tombol Export di bilah kanan atas membuka dialog ekspor percakapan (sub-fase ini). Globe dan Folder bukan di sini, melainkan 14b.20.

**Ikuti keputusan revisi R-x, jangan buat ulang (4h):** Collapsed/Expanded mengatur keadaan awal item accordion hasil R4b.

### 14b.13 Pencarian dan filter (K7)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 13a | D-umum | `ListToolbar` (K7: "Search …" selebar daftar, menu filter/urut, hitungan abu) | `components/ui/list-toolbar.tsx` *(baru)* | Tes komponen | — |
| 13b | **S7.1**, **S7.3**, C3.1, C3.4, D1, S12.1, S12.2, S7.4, C4.4 | `ToolList` (K7, pola izin connector): grup per sumber terlipat, subgrup Read-only / Write, nama tanpa awalan, `truncate` + tooltip, tanpa deretan lencana, kontrol per grup (pilih semua / izin), "3 of 113 selected", tinggi ≤ 60%, deskripsi dari peta `lib/tool-descriptions.ts`. Dipakai di pemilih tool dan SkillPicker Subagents, serta Developer › Tools | `components/tool-list.tsx` *(baru)*, `subagents-section.tsx`, `developer-section.tsx` | Nama 120 karakter; cari/filter; tinggi | **Entri S7.1 dan S7.3 hilang** |
| 13c | **P3.2**, D2 | Catalog: baris ringkas satu baris; URL/SHA hanya di detail; cari + filter jenis/status/kategori/sumber | `knowledge/*catalog*` | 143 item | **Entri P3.2 hilang:** halaman < 3 viewport |
| 13d | C2.3, S6.3, D3, A8 | Server MCP: daftar ringkas (nama, titik status, satu lencana) + detail di sheet; filter Connected / Needs sign-in / Error / Pending | `access-section.tsx` | Tes | — |
| 13e | D4, D7, D8 | Cari/filter di Skills, Plugins, aturan Approvals, Browser sites, Vault, Webhooks, Tool hooks (bila > 10 baris), dan Tasks (Jobs/Workflows/Reminders dengan status) | komponen terkait | Tes per daftar | — |
| 13f | D9 | "Search settings" di atas daftar pane: indeks label pane/kartu/opsi, melompat lalu menyorot | `routes/settings.tsx`, `lib/settings-index.ts` *(baru)* | Tes indeks | — |

### 14b.14 Settings yang mudah (K8)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 14a | **C0.1**, S6.4, S12.3, C2.5, Q5 | IPC `dialog.showOpenDialog` yang dibatasi (folder/berkas, hanya mengembalikan jalur pilihan pengguna) + `PathPicker` (cadangan input teks di web/remote). Dipakai di Access, Plugins, Skills, Developer, izin folder job, dan impor agent | `apps/desktop/src/preload.cjs`, `main.mjs`, `components/ui/path-picker.tsx` *(baru)* | `units.test.mjs` (IPC menolak argumen bebas); vitest | Tinjauan keamanan lulus |
| 14b | **C2.1/S6.1**, **C2.2/S6.2**, Q6, Q7 | Pola custom connector Claude.ai: tombol "Configure" per server membuka dialog dengan satu kolom berlabel per variabel terdeklarasi (input rahasia, status Set/Missing, Remove). "Add variable…" terlipat di "Advanced". Tombol disembunyikan bila server tidak butuh env. Kolom dialog memakai `VariableRow` (label di atas input, hint di bawah) | `access-section.tsx`, `mcp-env-editor` | `mcp-env-editor.test.tsx`; sapuan rect (selisih ≤ 1 px) | Entri S6.1/S6.2 hilang |
| 14c | C4.1, Q7 | Daftar kunci (nama, nilai tersamar "…abcd", menu ⋯ Replace/Remove) dengan "Add key…" (tempel → secret); ref `env:` hanya di Developer mode | `providers-section.tsx`, `keys-section.tsx` | `providers-keys.test.tsx` | — |
| 14d | C1.1, C1.2, C1.3, C1.4, D5, I3.1, Q1 | Pola reorder bersama (drag + keyboard: Space ambil, panah pindah, Space lepas) dengan simpan otomatis + toast Undo; dipakai urutan model dan ranking `QuestionCard`. `Combobox` tambah model + filter Free/Paid/Vision. Baris model ringkas; "No price set" bisa ditindaklanjuti; "Order by cost" pindah ke ⋯ | `components/ui/reorder-list.tsx` *(baru)*, `providers-section.tsx`, `question-card/*` | Tes keyboard dnd; Undo | — |
| 14e | C4.2 | Pembuat aturan bergaya daftar izin Claude: baris aturan dengan pilihan Allow / Ask / Deny dan "Command starts with / contains / exactly", pratinjau kecocokan; regex hanya di mode lanjutan. Untuk aturan persetujuan dan pola shell job | `approvals-section.tsx`, `tasks/job-permissions.tsx` | Aturan → regex benar; pratinjau | — |
| 14f | C0.3, H1, H2, H4 | Toggle dan pilihan tersimpan otomatis dengan toast (Undo bila bisa dibatalkan). Tombol Save hanya untuk teks panjang; untuk itu ada penanda belum disimpan dan penjaga saat meninggalkan pane/modal. Tombol primary nonaktif disertai alasan | `lib/use-dirty.ts` *(baru)*, pane terkait | Tes dirty/guard/Undo | — |
| 14g | C0.2, C0.4, C2.4, X1.3 | Navigasi dalam pane/kartu terlipat untuk pane panjang, hint tidak diulang, lencana Read only netral, `PromptDialog` menggantikan `window.prompt` di Subagents (**sudah terpenuhi** lewat "Duplicate profile", terbukti di Electron nyata oleh 14b.17f; jangan dikerjakan dua kali) | pane terkait | Tes | — |

### 14b.11 Skills & tools, Inbox, Knowledge, Tasks
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 11a | R-C3, R-A10, C4.4 | Halaman Skills & tools (tab Installed / Catalog / Waiting / Sources) menggantikan Developer › Tools, Knowledge › Skills, Settings › Plugins & skills, dan Knowledge › Catalog. Memakai `ToolList`/`ListToolbar` | `routes/knowledge.tsx`, `components/knowledge/*` | Tes halaman |
| 11b | R-C2 | Form tambah MCP hanya di satu tempat (Connectors) | `developer-section.tsx`, `access-section.tsx` | Tes |
| 11c | R-C4, R-A11, P1.1, P1.2 | Inbox satu-satunya tempat keputusan: Notifications digabung, ringkasan supervisor + permintaan skill, aksi baris Approve / Deny / Answer (pakai `id` B2), gulir selebar penuh, bagian kosong memakai `EmptyState` | `inbox-page.tsx`, `lib/inbox-api.ts` | Aksi langsung per jenis item |
| 11d | E1, E3, R-C5 | Knowledge = Memory + Skills & tools (tab Search dihapus; ada di modal 14b.2). Form tambah terlipat "Add…" | `routes/knowledge.tsx`, `memory-tab.tsx` | Tes |
| 11e | E2, P3.1, R-A14, R-B4, P4.1, P5.1, P5.2 | Tasks: Scheduled, Reminders, Workflows, Activity (≤ 5 segmen; Audit log di Developer mode). Activity memuat run subagen dan agent coding, item dari `kind` + `summary`, detail kode di dialog. Editor langkah workflow dan detail audit terstruktur | `routes/tasks.tsx`, `components/tasks/*` | Tes |

Uji manual: P2 Memory berisi data (ratusan memori), P4 Workflows dengan editor langkah berisi data.

**Ikuti keputusan revisi R-x, jangan buat ulang (11e):** Tasks › Activity memakai kartu aktivitas hasil R4b.

### 14b.15 Identitas dan kartu subagen (R-F, Q3)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 15a | R-F, F6 | Kartu subagen di inspector:<br>- satu kartu per run berjalan, berisi avatar ikon/tint, status + durasi, dan stop (B4b);<br>- "Step N of max", log stream (mono 11, maksimum ±150 px);<br>- Open in Tasks, Copy log;<br>- run yang selesai digabung ke "Subagents · N finished" | `components/inspector/subagent-card.tsx` *(baru)* | Dua run paralel; stop satu; gabungan selesai |
| 15b | F6 | Baris delegasi di chat (9c) menyorot dan membuka kartu yang sesuai | `chat-tool-activity.tsx` | Tes tautan |
| 15c | C3.5, Q3 | Avatar profil di Activity dan Settings; animasi "bekerja" (mati saat reduced motion) | `components/subagent-avatar.tsx` *(baru)* | Reduced motion |

**Catatan terbuka N14b-14 (pemilik, 2026-11-04; belum dikerjakan, milik sub-fase ini):** setiap profil subagen punya identitas visual yang bisa diatur pemilik, seperti foto profil. (1) **Semua profil diberi ikon dan tint**, bukan hanya `peneliti` dan `peringkas`: dari 30 profil bawaan di data nyata, 28 jatuh ke `bot`/`neutral` setelah migrasi 0064; beri pemetaan bawaan per profil (migrasi atau `ensure_defaults`) sesuai perannya. (2) **Pilihan ikon di Settings › Subagents**, di dialog **New profile** dan **Edit profile**: pemilih ikon berisi **50 ikon** yang bisa dipilih dan dipasang, ditambah pemilih tint (lima token semantik). Perluas daftar ikon yang divalidasi backend (`store/subagents.py`, kini hanya beberapa nama; satu sumber daftar untuk backend dan UI) dan field `icon`/`tint` di API yang sudah ada. (3) **Ikon dan tint muncul di kartu subagen di Session rail** (15a) serta di Activity dan Settings (15c, `SubagentAvatar`) dan di baris delegasi chat. Diputuskan saat dikerjakan: 50 nama ikon (disarankan set ikon garis yang sudah dipakai app), bawaan untuk profil buatan pemilik (`bot`/`neutral`), dan tes tiap ikon terpilih tampil sebagai avatar yang sama di semua tempat. Sumber: laporan komparasi `docs/status/komparasi/14b-B3.md` (temuan N14b-14).

**Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06), N14b-5:** subagen, tugas latar, todos, goal, dan preferensi tersimpan yang hilang setelah muat ulang halaman dipindah ke sub-fase ini. Butuh backend (data sesi dimuat dari server, bukan keadaan klien). Sumber: `docs/status/komparasi/9f.md` baris 44, `9c.md` baris 20.

**Ikuti keputusan revisi R-x, jangan buat ulang (15b):** baris delegasi mengikuti struktur baris accordion hasil R4b.

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.15**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 88 | 9c: ikon status dan grup `Network`; §7: `Bot` untuk subagen, `Layers` untuk tugas latar. 15c: avatar ikon dan tint per profil; N14b-14: 50 ikon. | "Ikon robot, ikuti §7" (88). Dipindah ke 14b.15. | `SubagentAvatar` (15c) menggantikan `Bot` per profil; `Bot` hanya cadangan untuk profil tanpa ikon; `Layers` untuk tugas latar tetap seperti §7. Satu sumber ikon, tanpa kerja ulang di R4b. |  |
| 87 | 15a: kartu Subagen di rail (satu per run). 15b: "Baris delegasi di chat (9c) menyorot dan membuka kartu yang sesuai". 9c: frame hanya `run_id`, `profile`, `status`, `tokens`. | Dipindah ke 14b.15 untuk dibandingkan dengan 15a dan 15b. Isi keputusan 87 tidak tertulis rinci di rencana revisi (perlu konfirmasi pemilik). | Judul tugas ditampilkan di kartu rail (15a); baris delegasi memuat profil dan tautan ke kartu (15b). "Profil · tugas" di baris menunggu field `task` pada frame `subagent_activity` (perubahan backend kecil, butuh persetujuan). |  |

### 14b.12 State, galat, notifikasi (K4 lengkap, K9)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 12a | X2.1, R-B6 | `describeError` memetakan `code` ke pesan. Toast `/learn`, `/goal`, `/bg` tidak meneruskan `error.message` mentah | `components/kit.tsx` atau `lib/errors.ts` | Setiap `code` dikenal |
| 12b | X2.3 | `errorFrom` mengurai 422 `detail[]` per kolom | `lib/api.ts` | Respons 422 |
| 12c | X3.1, R-D9 | `Toaster` mengikuti tema aplikasi dan token; durasi; pola Undo; aturan penempatan galat (K9) | `routes/__root.tsx` | Light/dark |
| 12d | N4.1, N4.3, I9.2 | `NotFoundPage` (ikon, satu kalimat, Go to Chat); `errorComponent` per route; percakapan tak dikenal → landing dan parameter `c` dibersihkan | `routes/*` | Rute dan percakapan tak dikenal |
| 12e | R-D8 | Skeleton (riwayat, membuka percakapan), satu `Spinner`, `EmptyState` di permukaan chat, banner global "backend offline", favicon cadangan, placeholder artifact hilang | komponen terkait | `states.test.tsx` |
| 12f | R-D9 | Satu jalur notifikasi OS lewat Electron (Web Notification di `chat-notifications.ts` dihapus); badge taskbar jumlah Inbox | `lib/chat-notifications.ts`, `apps/desktop/src/notifications.mjs`, `waiting-count.mjs` | `units.test.mjs` |

**Ikuti keputusan revisi R-x, jangan buat ulang (12e):** skeleton dan `EmptyState` di permukaan chat mengikuti struktur R4b dan R5; kartu peringatan diturunkan dari `ChatStreamStatus`.

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.12**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 45 vs K9 | K9: "Galat aksi = toast dengan aksi; galat muat = inline; galat chat = kotak kecil di bawah jawaban (teks ≤ 3 baris) + Retry; galat kolom = teks kecil di bawah input". 12e: banner global "backend offline". | Satu kartu untuk semua peringatan (45); K9 membedakan kotak di bawah jawaban, toast, dan banner offline 12e. Dipindah ke 14b.12. | Satu komponen kartu peringatan (diturunkan dari `ChatStreamStatus`) dengan tiga penempatan K9 (kotak di bawah jawaban, toast, banner offline) memakai tampilan yang sama. Pembedaan tempat K9 tidak dibuang, jadi tes K9 tidak berubah. |  |
| 45 (Auto) | 10a-6 R-B13/B7: "Peringatan Auto disimpan di `app_settings` (B3d)"; kode masih `localStorage` (`works.auto-mode-warned`). | Peringatan Auto pindah ke `app_settings`. | Baca nilai `localStorage` sekali, tulis ke `app_settings` lewat endpoint B3d yang ada, lalu hapus kuncinya. Tanpa migrasi DB baru. |  |
| 61 vs 12e | 12e: "placeholder artifact hilang" (K5: gambar menjaga rasio, keadaan hilang). | Gambar gagal dibiarkan seperti sekarang oleh R5; keadaan gagal dan artifact hilang milik 12e. | Satu komponen keadaan gagal (ikon + kalimat) untuk artifact hilang dan gambar gagal, dipakai R5 dan 12e. |  |
| 84 vs 12a | 12a: "`describeError` memetakan `code` ke pesan". | Judul kotak galat mengikuti penyebab (bukan selalu "Connection lost"); dikerjakan bersama `describeError`. | Tambah kode `budget_exceeded` dan `interrupted` ke peta `describeError`; judul dan saran diambil dari peta yang sama dengan toast. |  |
| 56 vs 12c | 12c: "`Toaster` mengikuti tema aplikasi dan token; durasi; pola Undo; aturan penempatan galat (K9)". 10e: toast sukses/info/loading dihapus. | Perintah slash tanpa argumen dan `/compact` sibuk tidak boleh senyap; kebijakan toast diputuskan di 12c; pakai `DockHint` dari R-dock. | Umpan balik di tempat lewat `DockHint` (bukan toast), jadi aturan 10e "tanpa toast sukses/info" tetap utuh. |  |
| 83 (`describeError`) | 12a: `describeError` memetakan `code`; K6: teks tampil dibuat klien dari satu peta. | Bagian klik dan foldable baris galat dikerjakan R4b; isi kalimat galat milik 12a. | R4b memanggil `describeError` bila ada dan jatuh ke kode mentah sampai 12a merge; satu titik panggil, tanpa teks ganda. |  |
| 44 (timeout) | 10a-5: status timeout "Took longer than 15 min" sebagai kotak galat + Retry. | Pesan timeout pindah ke 14b.12, satu keluarga dengan 84 dan K9. ("Thinking…", "Thought for Ns", kursor 2 px tetap di R4c.) | Tambah kode timeout ke peta `describeError` dan tampilkan di kotak galat chat K9 dengan Retry. |  |
| 86 vs 12e | 9a/K1: "Reconnecting…" sebagai strip di dock. 12e: banner global "backend offline". | "Reconnecting…" menjadi baris aktivitas di kolom chat, setelah jawaban sebelumnya (R4d). | Dua sinyal dipisah: baris aktivitas hanya untuk stream giliran yang putus; banner offline hanya bila backend tak terjangkau di luar giliran. Tidak tampil bersamaan. |  |
| (temuan R0) K1 vs `DockHint` vs kartu 45 | K1: "maksimal satu strip pemberitahuan" di dock. | R-dock membuat `DockHint` (pil "Waiting for you"); 45 meminta satu kartu peringatan; 56 memakai `DockHint`. | `DockHint` menjadi strip tunggal K1 untuk pemberitahuan ringan; kartu 45 hanya untuk peringatan yang butuh tindakan. K1 diperbarui bila disetujui. |  |

### 14b.7 Loader logo dan splash (H5)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | Perubahan | Berkas | Tes |
|---|---|---|---|
| 7a | `logo-loader.tsx`: path W dari `apps/desktop/assets/icon.svg` (konstanta + tes kesamaan), `rotateY` + lompat + bayangan, `role="status"`, reduced motion → pulse. Hanya untuk muat halaman penuh | `components/ui/logo-loader.tsx` *(baru)* | `motion.test.ts` (pengecualian loader), `states.test.tsx` |
| 7b | Splash Electron: SVG inline + keyframe, reduced motion, warna mengikuti tema, CSP aman, fade ke UI tanpa kilatan | `apps/desktop/src/theme.mjs`, `csp.mjs` | `units.test.mjs` `splashHtml` |

Uji manual: build `win-unpacked`, splash tanpa kilatan, rekaman loader untuk pemilik.

### 14b.8 Motion dan kinerja
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | ID | Perubahan | Berkas | Tes |
|---|---|---|---|---|
| 8a | A6, R-D6 | `lib/motion.ts` (konstanta 150/250 ms, `--ease-standard`, spring tanpa overshoot); semua framer memakainya | `lib/motion.ts` *(baru)*, komponen | `motion.test.ts` memeriksa framer |
| 8b | R-motion | Sidebar expand/rail, modal Settings, inspector, kartu, pesan masuk, composer landing; semua menghormati `useReducedMotion`. `transition-all` tetap 0 | komponen | `rg transition-all` = 0 |
| 8c | M7.1, M7.2 | Virtualisasi thread dengan tinggi terukur/perkiraan per jenis pesan | `chat-message-viewport.tsx`, `chat-segment-list.tsx` | Skenario `long-300`: < 5.000 node DOM |

Uji manual: kinerja gulir 300 pesan di build produksi Electron (frame, long task).

**Ikuti keputusan revisi R-x, jangan buat ulang (8c):** virtualisasi mengikuti R4b, R4c, dan R4d (activity stream accordion per aksi, reasoning, baris status); tinggi item accordion terukur ikut dihitung.

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.8**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 90 vs 8a/8b | 8a: konstanta di `lib/motion.ts` (150/250 ms, `--ease-standard`, spring tanpa overshoot). 8b: semua menghormati `useReducedMotion`; `transition-all` tetap 0. | Animasi pudar bergelombang pada judul percakapan saat dimintai input (90); kontras titik waiting diukur lebih dulu di R11. | Tambah konstanta durasi dan easing animasi pudar di `lib/motion.ts`; `motion-safe`; reduced motion = penanda statis tanpa animasi. |  |

### 14b.R Rilis 1.10.0
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
| Irisan | Isi | Selesai bila |
|---|---|---|
| R-a | Sapuan penuh `--scope all` (semua lebar, tema, skala, `--fullscreen`) | `ui-sweep-known.json` kosong |
| R-b | Ulang semua uji manual Electron (daftar gabungan §3.2 butir 5 dari setiap sub-fase) | Semua lulus atau tercatat sebagai tindak lanjut yang disetujui pemilik |
| R-c | Versi, CHANGELOG, prosedur PLAN §7.2, penerbitan (izin tetap R2, memori `r2-publish-permission`) | Rilis terbit |
| R-d | Status audit (semua ID → DIPERBAIKI + PR), memori proyek, `docs/status/fase-14b.md` selesai | — |

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.R**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 57 vs R-a | R-a: "Sapuan penuh `--scope all` (semua lebar, tema, skala, `--fullscreen`)"; selesai bila `ui-sweep-known.json` kosong. | Sapuan bukti 10e-3 (smoke/dock terang+gelap) belum terdokumentasi (57). | R-a menyimpan keluaran sapuan sebagai bukti rilis di `docs/status/komparasi/bukti/`; satu berkas mencakup 57. |  |

**Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06):** N14b-8 (tiga bukti merah M6.1, S7.1, P3.2 belum direproduksi; sumber `komparasi/14b-T.md` baris 54) dan N14b-9 (seed tanpa katalog ±143 item; sumber `komparasi/14b-T.md` baris 55) dipindah ke sub-fase ini: tambah reproduksi merah-lalu-hijau atau tutup dengan alasan tertulis, dan tambah katalog ke seed.

### 14b.17 Adopsi kontrol Works (N14b-21) — SELESAI (PR 232, 234–238, 244)
Rencana rinci: [rencana-14b-17-adopsi-kontrol.md](rencana-14b-17-adopsi-kontrol.md). Primitif `Switch`, `Select`/`Combobox`, `BadgeList` dari 14b.6 belum dipakai; 16 berkas dengan 32 `NativeSelect`, kotak centang, input tanggal/jam/berkas bawaan diganti dalam satu sub-fase (keputusan pemilik 2026-11-04).
| Irisan | Isi |
|---|---|
| 17a | Primitif tambahan: `Checkbox` bergaya Works, `DateTimeField`/`TimeField`, `FilePickButton`, penyesuaian `Select`/`Combobox` |
| 17b | Settings (7 berkas) dan pilih berkas Subagents |
| 17c | Knowledge dan Tasks (4 berkas) beserta tanggal/jam/kotak centang |
| 17d | Chat dan setup (5 berkas); `setup-page.tsx` bila masih ada |
| 17e | Toggle nyala/mati `Checkbox` menjadi `SwitchRow` (keputusan pemilik 2026-11-04; PR 237) |
| 17f | Uji interaksi `PromptDialog` (T6-7): Duplicate profile, Rename conversation, Set a goal (PR 234) |
| 17g | Gerbang: hapus `NativeSelect`, `controls-gate.test.tsx` (Checkbox hanya di 7 berkas pengecualian), perluasan `raw-buttons.test.tsx`, aturan ESLint, skenario sapuan `kontrol-seragam`, dokumen |

**Status (2026-11-04): 17a–17g selesai; N14b-21 ditutup di 17g.** Hitungan awal "16 berkas, 32 `NativeSelect`" dikoreksi: itu jumlah berkas/pemakaian untuk pemilih saja; seluruh adopsi (select, checkbox, tanggal/jam, berkas, Switch) menyentuh lebih banyak berkas, dan hasil akhirnya dijaga gerbang, bukan angka.

### 14b.18 Perataan lapisan i18n (N14b-22, janji 6f)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
**Selesai 2026-11-16 (L8.5-L8.8, PR 633-640 dan L8.8; cabang integrasi `fase-14b-l8-integrasi`):** `lib/i18n.tsx` terhapus, tidak ada `useI18n`/`t(`/`TranslationKey`/`translate` di `apps/ui/src`, gerbang lint `works/no-i18n-layer`, potret teks sebelum = sesudah (`docs/design/potret-teks/`). N14b-22 ditutup. Laporan: `docs/status/uji-14b-l/l8-5` sampai `l8-8`.

Rencana rinci: [rencana-14b-18-perataan-i18n.md](rencana-14b-18-perataan-i18n.md). `lib/i18n.tsx` (874 baris, 738 panggilan `t()` di 84 berkas) dihapus; teks Inggris ditulis langsung. Tampilan harus identik, dibuktikan potret teks sebelum dan sesudah. **Dikerjakan paling akhir**, setelah 14b.17 dan sub-fase UI lain merge, supaya tidak bentrok.
| Irisan | Isi |
|---|---|
| 18a | Persiapan: skrip potret teks, hapus kunci mati, inventaris kasus tangan |
| 18b | Codemod kasus aman, lima PR per kelompok folder |
| 18c | Kasus tangan: kunci template/data, `roleLabel`, `lang` |
| 18d | Hapus lapisan, gerbang lint dan tes, bandingkan potret teks |

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.18**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 94 vs 18b | 18b: "Codemod kasus aman, lima PR per kelompok folder"; tujuan: teks Inggris ditulis langsung, tampilan identik. | Teks Roll back dan restore (`chat-file-changes.tsx`) ditulis langsung Inggris (94); dipindah ke 14b.18. | Tidak perlu kerja: setelah lapisan i18n dihapus, string itu sudah selaras. 18a hanya memastikan ia ikut potret teks sebelum dan sesudah. |  |

### 14b.19 Kebersihan token desain (N14b-23)
> **Ditutup 2026-11-16 (L8.4):** 19a/19b selesai sebelumnya; 19c L8.1 (PR 627); 19e L8.2 (PR 631); 19d (penutup dokumen) L8.4. N14b-23 selesai; N14b-35 selesai di L8.3 (PR 628).
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
Rencana rinci: [rencana-14b-19-kebersihan-token.md](rencana-14b-19-kebersihan-token.md). Kelas `text-composer-muted` dipakai tetapi tokennya tidak ada (teks pendukung composer tidak redup); 22 pemakaian `z-<angka>` di 16 berkas di luar skala z; pesan lint radius dan komentar font basi; alat ukur kontras dari warna yang dirender (T6-8).
| Irisan | Isi |
|---|---|
| 19a | `--color-composer-muted` dan pemeriksa token |
| 19b | Ganti angka z dengan skala, tes dan lint |
| 19c | Pesan lint radius, komentar font |
| 19e | Skenario sapuan `kontras-render` (T6-8) |
| 19d | Penutup dokumen dan koreksi laporan 14b.6 |

**Ikuti keputusan revisi R-x, jangan buat ulang (19a):** token `composer-muted` diterapkan pada `ChatComposer` yang sudah digabung oleh R6.

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.19**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 40 vs 19a | 19a: "`--color-composer-muted` dan pemeriksa token". | Tes yang membandingkan daftar `--text-*` di `styles.css` dengan daftar ukuran di `lib/utils.ts` (40). Dipindah ke 14b.19. | Satu pemeriksa token 19a dengan dua pemeriksaan: token yang dipakai terdefinisi, dan daftar ukuran `utils.ts` sama dengan `--text-*`. |  |

**Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06), N14b-35:** tautan markdown di chat tema gelap (`#0066D6` di atas `#1C1C1E`, kontras 3,14:1) memakai token `accent-link` (`styles.css`), bukan `text-primary`. Dipindah ke sub-fase ini.

### 14b.20 Folder kerja per percakapan — TERTAHAN (menunggu keputusan arsitektur pemilik)
> **Diganti oleh [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (pemilik 2026-11-06).** Isi di bawah hanya jejak; jangan dipakai sebagai instruksi.
Sub-fase baru dari revisi audit 2026-11-04 (ditulis R0). Tidak dikerjakan sebelum pemilik memutuskan arsitektur dan migrasi. Lingkup yang diminta: toolbar chat mendapat **Globe** (browser agen), **Terminal** (terminal OS yang `cd` ke folder kerja percakapan), dan **Folder** (file manager kecil). R8 hanya menyiapkan tempat kosong yang rapi di `chat-toolbar-actions.tsx`; urutan: Session Rail · Side chat · ⋯.
| Irisan | Isi |
|---|---|
| 20a | Keputusan arsitektur dan migrasi (pemilik): di mana folder kerja per percakapan disimpan, hubungan dengan `permissions.resolve_cwd` |
| 20b | Folder: file manager kecil di toolbar |
| 20c | Terminal OS di folder kerja |
| 20d | Globe: browser agen |

**Tabel komparasi revisi audit (ditulis R0, 2026-11-05): 14b.20**
Sumber keputusan: [rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md) dan laporan di `docs/status/komparasi/`. Kolom "Keputusan akhir" dikosongkan; diputuskan pemilik saat giliran sub-fase ini tiba, dengan keadaan kode terbaru. Baris bertanda "(temuan R0)" ditambahkan oleh irisan R0.

| ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir |
|---|---|---|---|---|
| 67 Folder vs 14a | 14a: "IPC `dialog.showOpenDialog` yang dibatasi ... + `PathPicker`" (hanya mengembalikan jalur pilihan pengguna). | Folder kerja per percakapan dengan file manager kecil di toolbar. | Memakai IPC dan `PathPicker` 14a, tanpa dialog kedua; file manager hanya membaca di bawah folder kerja. |  |
| 67 Folder/Terminal vs 4d | 4d: "Access: toggle akses luar folder (`/api/outside-access`)"; `permissions.resolve_cwd`. | Terminal OS dengan `cd` ke folder kerja; aturan akses luar folder harus konsisten. | Satu aturan `permissions.resolve_cwd` untuk agen, Terminal, dan Folder; toggle 4d berlaku sama di ketiganya. Arsitektur diputuskan pemilik. |  |
| 67 Globe | Tidak ada sub-fase browser agen di rencana. `apple-design.md` §3.2 lama: "urutan ikon: toggle, Globe, Folder, Export, ⋯". | Globe = browser agen di toolbar; menyusul lewat sub-fase ini. | Tunda sampai 20a; R8 tidak menaruh ikon Globe lebih dulu. |  |
| (temuan R0) ID 67 | Laporan `14b-10c.md`: N14b-67 = entri Side chat di menu aplikasi OS (`app-menu.mjs`, `desktop-commands.ts`). | Rencana revisi memakai "67" untuk urutan toolbar (R8) dan Globe/Terminal/Folder, bukan untuk menu OS. | Konfirmasi pemilik: apakah entri menu OS Side chat tetap dikerjakan (R8 atau 10c PR 3) atau gugur. Sampai itu, entri menu OS belum punya pemilik irisan. |  |
| (O2) Output | Rencana O2: kartu Output menampilkan nama dan jalur berkas buatan agen, tanpa tombol buka. | Pemilik: tanpa tombol buka, ditunda ke 14b.20. | Membuka berkas dari kartu Output (IPC desktop atau endpoint baca). |  |

**Tujuan temuan pindahan (gerbang §3.6, pemilik 2026-11-06), N14b-29 bagian Globe dan Folder:** ikon Globe (browser agen) dan Folder (file manager kecil) di bilah kanan atas dipindah ke sub-fase ini (20b Folder, 20d Globe), sesuai keputusan 67. Tetap menunggu 20a.

## 8. Kontrol perubahan (rencana tetap fleksibel)
1. **Temuan baru** di tengah jalan:
   - diberi ID baru (`N14b-<n>`);
   - dicatat di log di bawah;
   - masuk ke sub-fase yang **belum dimulai** dan paling cocok, atau ke sub-fase baru bila tidak ada yang cocok.
2. **Koreksi saat PR berjalan** menjadi irisan baru di PR yang sama (bukan menulis ulang commit).
3. **Perubahan atas pekerjaan yang sudah di-merge** menjadi irisan di sub-fase relevan berikutnya. PR yang sudah merged tidak dibuka ulang.
4. **Kenyataan kode berbeda dari rencana** (grep ulang): bila lokasi atau bentuknya berubah tetapi tujuan sama, sesuaikan dan catat. Bila tujuan atau dampak berubah, BERHENTI dan minta keputusan.
5. Setiap perubahan dicatat di tabel log ini (yang disalin ke `docs/design/rencana-14b.md`) dan di baris 14b `docs/PLAN.md`. Opus yang mengubah rencana. Sonnet mengusulkan lewat status dan PushNotification.

| Tanggal | ID/irisan | Perubahan | Alasan | Disetujui |
|---|---|---|---|---|
| 2026-10-31 | — | Rencana dibuat | — | disetujui |
| 2026-10-31 | §6a, K1/K2/K5/K7/K8/K9, 2b, 10a, 10b, 13, 14b/c/e/f, B1e | Usulan Opus yang belum direvisi disesuaikan ke pola Claude.ai | Permintaan pemilik: kiblat Claude.ai | disetujui |
| 2026-10-31 | 5c, §6a, K3, 1c/1d | Inspector diganti nama menjadi **Session rail**, dengan tombol toggle Hide/Show di posisi pertama bilah ikon kanan atas. 14b.1 memakai nama ini di `apple-design.md` dan mockup | Revisi pemilik (tangkapan layar Claude) | disetujui pemilik |
| 2026-11-01 | §14, K12, B2a, B3d, B3g, B4a, B4d *(baru)*, B4e *(baru)*, 5e, 5g, 9a–9g, 10a-1/4/5, 10b-5 *(baru)*, 4h *(baru)*, 16a, 16b, 1a, 1d, Ta | Audit agentic activity stream (Claude.ai + Hermes + khas Works) dilebur. 14b.9 berganti nama "Agentic activity stream". Kategori 4 dikerjakan setelah 1.10.0 | Permintaan pemilik | disetujui pemilik |
| 2026-11-01 | AS-49, B4a, B4f *(baru)*, 9f, 4d, §14.2a | Pembelajaran otomatis tampil di stream (ekstraksi per giliran + tinjauan setelah giliran); tinjauan kebiasaan di Knowledge | Pertanyaan pemilik lewat sesi lain | disetujui pemilik |
| 2026-11-01 | §14.2b, K1, K2, §6a, B2a, B2g/B2h *(baru)*, 16a–16d, 1a, 1d | Kartu Keputusan (acuan `decision-card.md`, AS-50–57). **Kartu pertanyaan pindah dari atas composer ke dalam kolom chat (inline)**, ciut di tempat setelah dijawab; Pin dihapus; chip "waiting for your answer" di dock; konfirmasi 2 opsi = tombol mendatar + Ctrl ⏎ | Revisi pemilik + mockup `works_inline_question_card_mockup` | disetujui pemilik |
| 2026-11-01 | §10, §15, B1a, B1d, B1e, B2a–B2g, B3g, B4a–B4f, AS-49, 5c, 6a, 6e, 9a, 9e | Audit ulang terhadap 1.9.8 (3fb85df): koreksi fakta per lapisan dengan bukti kode dan probe; N14b-1 (kartu dimuat ulang kehilangan `diff`, teks dipotong 4.000) masuk B2a; `memory_saved` dibatalkan; B1e dan B2f/B2g diperkecil; fitur 1.9.8 yang wajib dipertahankan dicatat; kartu izin selalu baris bernomor; tuan rumah kartu setelah muat ulang = bubble sementara | Permintaan pemilik setelah rilis 1.9.8 | disetujui pemilik |
| 2026-11-03 | N14b-2, 14b.10d *(baru)* | Skrip inline widget web-app diblokir CSP induk di Electron (diuji, fail-closed). Perbaikan menjadi sub-fase tersendiri 14b.10d (dokumen iframe terpisah ber-CSP sendiri, pola `python-frame.html`); CSP aplikasi **tidak** dilonggarkan | Tinjauan keamanan 14b.10b ([tinjauan-keamanan-14b-10b-webapp.md](../status/tinjauan-keamanan-14b-10b-webapp.md)) | disetujui pemilik |
| 2026-11-03 | 14b.10c | Side chat mengikuti Side Tab Claude.ai: tab seperti browser, konteks dibekukan saat tab dibuka, 4 posisi + Fill/Split + mengapung + jendela OS (satu tab per jendela); pin penyimpanan dihapus (semua tab tersimpan otomatis); dipecah 3 PR | Revisi pemilik (6 foto) | disetujui pemilik |
| 2026-11-03 | 10a-R *(baru)*, 16a | Composer ala Claude.ai: dua lapis, mode pindah ke baris kontrol (terlewat di 16a), model awal dipilih di landing, tile lampiran per jenis. Enter selalu mengirim; tanpa tingkat usaha | Revisi pemilik (spec `chat-composer-spec.md`) | disetujui pemilik |
| 2026-11-03 | 14b.9 9b-2 *(baru)* | Hapus kartu aktivitas lama (`ChatActivityStrip` + Cancel) di main chat dan side chat; stream agentic jadi satu-satunya tampilan aktivitas bot | Revisi pemilik (Foto 13) | disetujui pemilik; selesai
| 2026-11-03 | 14b.9 9a | Irisan 9a dikerjakan penuh di sisi klien: frame keadaan giliran, `task_status`, status `reconnecting` terlihat, dan muat ulang menyambung ke run chat hidup. Tidak ada perubahan backend | Permintaan pemilik ("Lanjutkan 9a dahulu") | disetujui pemilik; selesai
| 2026-11-03 | 14b.9 9c | Baris delegasi dan tugas latar di stream; status akhir tugas latar dibaca dari `GET /api/background`, dan data tidak dipersistenkan (hilang setelah muat ulang) | Permintaan pemilik ("Mulai dari 14b.9") | disetujui pemilik; selesai
| 2026-11-03 | 14b.9 9d | Spinner menggantikan titik hijau berkedip untuk percakapan yang bekerja; kartu Context/Changes polling 5 dtk saat giliran berjalan | Permintaan pemilik ("Merge lalu 9d") | disetujui pemilik; selesai
| 2026-11-03 | 14b.9 9e | "Provider busy — retrying (2/3)" menjadi "(attempt N)" karena backend tidak punya jumlah percobaan tetap; footer perubahan memakai checkpoint terbaru sesudah pesan pengguna | Permintaan pemilik ("lanjut ke 9e") | disetujui pemilik; selesai
| 2026-11-03 | 14b.9 9f | Recalled dikenali lewat nama tool `memory_search` (bukan `kind: memory`); tanda Plan hanya giliran berjalan; `learning_update` tidak dibaca (backend tidak mengirim) | Permintaan pemilik ("lanjut ke 9f") | disetujui pemilik; selesai, menunggu audit §3.6
| 2026-11-03 | 10e *(baru)*, 10a-R R-4, 12c | 6 revisi: hapus kalimat "can make mistakes", hapus toast (kecuali Settings), hapus cahaya highlight, tile lampiran persegi seragam dengan pratinjau isi, latar dan composer side chat = main chat. Dipetakan ke sub-fase 14b.10e; O1–O3 dijawab pemilik (galat tetap dengan kode error, Undo tetap, fokus/outline/cahaya dihapus, tombol hover pop up) | Revisi pemilik (Foto 11–12 + pesan tambahan) | rencana disetujui pemilik (O1–O3 dijawab); pelaksanaan menunggu arahan |
| 2026-11-02 | 9a, 9f, B4f (irisan susulan **9f-2**) | `learning_update` tidak dikirim sebagai frame: tinjauan belajar jalan di thread latar setelah stream ditutup, jadi `learned` (B4f) baru ada setelah giliran. Opsi A dipilih pemilik: setelah frame akhir (`done`/`response_done`) klien memanggil `GET /api/conversations/{id}/active-path` dan memperbarui `learned` pesan asisten itu, diulang paling banyak 3 kali (jeda 2 s, 4 s, 8 s) sampai ada hasil atau habis; berhenti bila percakapan berganti. Frame `learning_update` tetap diterima bila run kebetulan masih terbuka. Tanpa perubahan backend. Tes: `chat-store`/`chat-sse` dengan pengatur waktu palsu (hasil muncul pada percobaan ke-2; tanpa hasil → berhenti setelah 3 kali; ganti percakapan membatalkan). | Batasan B4f yang dicatat di PR 14b.B4 | disetujui pemilik |
| 2026-11-04 | B4f, B4d, B4e (tindak lanjut audit B4) | (1) Frame `learning_update` kini dikirim backend: `learning_turn.update_frame` menunggu thread belajar paling lama 6 dtk di ekor stream (stream utama dan resume), lalu mengirim `{message_id, items}` dalam bentuk `learned` active-path (giliran tanpa hasil tidak mengirim frame, supaya urutan frame biasa tidak berubah); klien menempelkannya ke pesan final (baris belajar di Agentic Activity) dan menghentikan polling 9f-2, yang tetap jadi cadangan bila frame tidak datang. Menggantikan keputusan 2026-11-02 "tanpa perubahan backend". (2) N14b-18: frame `goal_update` fase `judging` memang dikirim saat stream ditutup; hasil hakim (continue/done/stopped) hanya lewat polling `GET …/goal` di `ChatGoalBar`, tetapi pembatas goal di pesan macet di `judging`; kini `syncGoalPhase` menyamakannya. (3) N14b-19 dilewati, dicatat terbuka di B4c. (4) N14b-20: tes regresi `partial_text` (`test_partial_text_pause.py`). | Koreksi pemilik atas `komparasi/14b-B4.md` | disetujui pemilik; selesai
| 2026-11-04 | N14b-40..94 (revisi audit 14b) | Pemilik memutuskan semua temuan audit retroaktif urutan 11–22. Revisi atas sub-fase selesai dibagi ke irisan R0–R11 ([rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md)); butir yang menyentuh sub-fase belum berjalan dipindah ke tabel komparasi di 14b.12, 14b.3, 10c PR 3, 14b.15, 14b.8, 14b.19, 14b.R, 14b.18, dan sub-fase baru 14b.20 (tertahan); 53 ditutup. R0 menulis tabel, baris "ikuti keputusan revisi", dan koreksi N14b-52 | Gerbang §3.6 langkah (3) | disetujui pemilik (2026-11-04) |
| 2026-11-06 | Gerbang 3.6 G0 (`rencana-gerbang-3-6.md`), inventaris N14b-1..39 | Tujuan tertulis untuk setiap temuan yang menggantung: N14b-3 ditutup tanpa kode; N14b-5 → 14b.15; N14b-8/9 → 14b.R; N14b-35 → 14b.19; N14b-29 Export → 14b.4, Globe/Folder → 14b.20; N14b-24/25 → G1, N14b-26 → G2, N14b-6/7 → G3 (ikut mockup), N14b-36 diuji ulang di G1. Gerbang §3.6 dibuka setelah G0–G3 merge | Keputusan pemilik 2026-11-06 | disetujui pemilik |

## 9. Keputusan yang ikut disetujui bersama rencana ini
1. Sub-fase baru:
   - 14b.T (alat uji);
   - 14b.B1–B4 (backend lebih dulu);
   - 14b.13 (pencarian), 14b.14 (Settings mudah), 14b.15 (subagen), 14b.16 (dock + kartu);
   - 14b.10 dipecah menjadi 10a/10b/10c.
2. Urutan §5. Nomor sub-fase tetap; urutan mengikuti kolom Langkah.
3. **Skip dihapus** dari kartu izin. Labelnya "Allow once / Allow for this chat / Deny" (pola Claude), dan mengetik di composer = Deny + arahan. Payload memakai `kind`/`id`, kompatibel dua arah. Gateway Telegram dan WhatsApp diubah (label kanal mengikuti teks yang sama).
4. Patch 1.9.9 (G1/G3) **tidak lagi terpisah**: menjadi 14b.B1. Bila pemilik ingin, B1 boleh dirilis lebih awal sebagai patch setelah merge.
5. Kartu subagen di inspector pindah dari 14b.5 ke 14b.15. Virtualisasi thread (M7.1) masuk 14b.8.
6. **Percakapan kosong** mengikuti Claude.ai: tidak dibuat sebelum pesan pertama, dan yang lama disembunyikan (B1e). Tidak ada penghapusan otomatis.
10. Usulan Opus yang belum direvisi pemilik mengikuti pola Claude.ai (§6a). Bagian yang diusulkan atau direvisi pemilik tidak berubah.
7. Radius 8/12/16 (keputusan D3) menggantikan aturan 6/10/12.
8. Merge bertahap ke `main` dengan aturan siap rilis (§3.4) dan berhenti untuk tinjauan pemilik di setiap sub-fase.
9. Pemeriksa a11y memakai skrip bawaan sapuan (axe tidak dipasang karena dependensi dibekukan).
11. **Activity stream (2026-11-01):** 14b.9 mengikuti §14 dan K12. Kategori 3 mengikuti rekomendasi Opus (AS-30–32 ditambah, AS-33–37 tidak). Kategori 4 (AS-38–44) dikerjakan setelah 1.10.0. Kategori 5 tidak dikerjakan.

## 10. Status @3fb85df (v1.9.8, diisi 2026-11-01 oleh audit ulang §15)
Sumber: `origin/main` 3fb85df = worktree `wt-21-7-9` (tree identik). 168 commit sejak 54ea008; hanya 4 yang menyentuh `apps/ui`/`apps/desktop` (aaf1edc, 2996af8, 112e496, 9e66b11), semuanya kecil (toast TTS terpotong, `/compact` sibuk, level belajar Standard/Thorough, satu baris WhatsApp). **Tidak ada yang menyentuh** `chat-explain-gutter.tsx`, `lib/explain-gutter.ts`, `chat-ask-user-question.tsx`, `chat-composer.tsx`; `routes/chat.tsx` hanya mendapat satu baris toast.

| P0/P1 | Status | Dasar |
|---|---|---|
| I9.1 crash #185 (gutter Explain) | **masih ada** | kode identik dengan saat reproduksi 2026-10-31; `translateX(-explainShift)` di `chat.tsx:641-647` |
| I6.2 tombol kartu 0 px | **masih ada** | kartu `max-h-[min(calc(100vh-11rem),42rem)]` + isi Plan `max-h-[45vh]` bersarang (`chat-ask-user-question.tsx:159,196,206`) tidak berubah |
| I7.1 hit-test dock | **masih ada** | Mode/Goal/Todo bar ditumpuk di atas composer, tombol jump `absolute bottom-24` (`chat.tsx:705-736`) |
| M6.1 kolom keluar viewport | **masih ada** | panel berkas = overlay absolut + `translateX` kolom; kode tidak berubah |
| S7.1, S7.3, P3.2, C0.1, C2.1/S6.1, C2.2/S6.2 | **masih ada** | pane terkait tidak tersentuh 4 commit di atas |
| G1 asal kanal | **masih ada** | `conversations` tanpa kolom kanal; pemetaan remote di JSON `app_settings` |
| G3 judul | **masih ada** | model judul di-hardcode, prompt Indonesia, gagal = null tanpa cadangan |

Hasil Fase 21 yang dipakai 14b (G0-b):
- **Migrasi berikutnya: 0063** (terakhir `0062_pending_action_results`). `store/schema.sql` adalah baseline v1 dan **tidak** diperbarui per migrasi; dokumentasi migrasi di `services/agent/docs/database.md`.
- **Rilis terakhir 1.9.8** (tag `v1.9.8`). 14b tetap 1.10.0.
- **21.6-8 / C-F16:** `run_manager` sudah menandai `response_error` sebagai `failed` (run_manager.py:184-188).
- **21.7-9 / 0062:** jawaban ganda dan aksi ganda sudah idempoten (receipt + `pending_action_results`), lease resume 300 s dengan heartbeat.
- **21.8:** WhatsApp memakai balasan angka `1-4`, TTL 120 s, dua opsi, shell selalu lewat kartu per aksi.
- **21.1 #3 / 0061 `messages.origin`:** `owner` / `channel_untrusted` / `tool`; provenance untuk pembelajaran, **bukan** kanal asal.
- **21.7-7 `learning_turn.py`:** tinjauan belajar **dan** ekstraksi memori kini berjalan di thread latar setelah giliran (tidak lagi di-`await` di stream).
- **AB-04-05 tidak menyentuh model judul** (hanya key-pool, kuota, urutan fallback), jadi B1d tetap pekerjaan penuh.
- **AB-03-11** hanya pedoman prompt; Telegram menampilkan pertanyaan single-select sebagai tombol, sisanya "needs the desktop app".

## 11. Persiapan segera setelah rencana disetujui (sebelum Fase 21 selesai)
1. Salin semua skrip scratchpad sesi ini ke `C:\Users\user\.claude\plans\audit-ui-ux-alat\`, karena folder Temp bisa terhapus:
   - `seed_*.py`, `readd_pending.py`, `fake_mcp.py`, `probe_g3_*.py`, `frag_*.md`.
2. Ekstrak HTML mockup yang disetujui dari jsonl sesi `e04163c8-…` dan `90bfd4f5-…` (skrip di rencana crystalline-honey, Python `-I`) ke `C:\Users\user\.claude\plans\audit-ui-ux-alat\mockup\`. Transkrip lama bisa terpangkas otomatis sebelum Fase 21 selesai.
3. Perbarui memori `fase-14b-chatbot-redesign` dan `audit-ui-ux-2-crash-185`:
   - rencana ini menjadi sumber tunggal;
   - urutan §5;
   - mulai setelah Fase 21.
4. Tidak ada perubahan repo. 14b.1 menunggu Gerbang 0 dan aba-aba pemilik.

## 12. Matriks cakupan (setiap ID punya tempat)
Kolom status diisi saat sub-fase selesai (☐ → ☑ + PR).

**Audit 1:**

| Kelompok | ID → irisan |
|---|---|
| A | A1 6b · A2 6a/6d · A3 6d · A4 6b · A5 6d/16e · A6 8a · A7 2b · A8 6c/13d |
| B | B1 2a/4a · B2 4a · B3 2a · B4 B1d/B1e · B5 2b · B6 2d · B7 2b/10a-6 |
| C | C0.1 14a · C0.2 14g · C0.3 14f · C0.4 14g · C1.1 14d · C1.2 14d · C1.3 14d · C1.4 14d · C2.1 14b · C2.2 14b · C2.3 13d · C2.4 14g · C2.5 14a/14f · C3.1 13b · C3.2 6c · C3.3 B2e · C3.4 13b · C3.5 B3e/4e/15c · C4.1 14c · C4.2 14e · C4.3 6c · C4.4 13b/11a |
| D | D1 13b · D2 13c · D3 13d · D4 13e · D5 14d · ~~D6~~ dicoret · D7 13e · D8 13e · D9 13f |
| E | E1 11d · E2 11e · E3 11d · E4 6g |
| F | F1 10b-1 · F2 10b-2 · F3 16b · ~~F4~~ dibantah · F5 6a/10b-3 · F6 B4b/9c/15 · F7 B4a/9b · F8 6e · F9 B3f/10b-4 |
| G, H | G1 B1a–c · G2 2c · G3 B1d · G4 2c · H1 14f · H2 14f · H3 6c · H4 14f · H5 7 · H6 selesai (sapuan light menjaga) · H7 4a |

**Audit 2:**

| Kelompok | ID → irisan |
|---|---|
| I | I0.1 16b · I0.2 16b · I0.3 B2a/16b · I0.4 B2a · I1.1 16c · I1.2 16c · I3.1 pertahankan/14d · I4.1 pertahankan · I5.1 16b · I6.1 16b · **I6.2 16b** · I6.3 16a/16b · I6.4 B2a–c/16b · I6.5 B2a/16b · I6.6 B2b/16b · I7.1 16a · I7.2 16a · I7.3 16d · I8 uji manual 16 · **I9.1 5a** · I9.2 5b/12d · I9.3 6e/Td · I10 16c |
| W | W1.1 6b · W1.2 10b-2 · W1.3 10b-2 · W2.1 10b-2 · W3.1 10b-3 · W3.2 uji manual 10b · W4.1 6b · W5.1–W5.4 10b-4 (+B3f) · W7.1 10b-1 |
| M | M1, M2, M4, M5, M8 uji manual 10a · M3.1 10a-4 · M3.2 6c · M3.3 6c · M3.4 10a-1 · M3.5 10a-4 · M6.1 5c · M7.1 8c · M7.2 uji manual 8c · M9 16a · M10 uji manual 10c |
| N | N1/N2 uji manual 2 · N3.1 2e · N4.1 5b/12d · N4.2 4f · N4.3 12d · N5.1 2f · N6.1 pertahankan · N7.1 2d |
| S | S2.1 6c · S6.1 14b · S6.2 14b · S6.3 13d · S6.4 14a · S7.1 13b · S7.2 6c · S7.3 13b · S7.4 B2e/13b · S12.1 13b/11a · S12.2 B2e/13b · S12.3 14a · S15/H7 4a · Remote/Desktop uji manual 4 |
| P | P1.1 11c · P1.2 11c · P2 uji manual 11 · P3.1 11e · P3.2 13c · P4 uji manual 11 · P4.1 11e · P5.1 B2f/11e · P5.2 11e · P6.1 5c · P6.2 5e · P7.1 3b · P7.2 3c |
| X | X1.1 B2d/9b · X1.2 B2a · X1.3 6c/14g · X2.1 12a · X2.2 6f · X2.3 12b · X3.1 12c · X4.1 pertahankan (Td) · X4.2 4a · X5.1 6d · X5.2 6d · X6.1 pertahankan · X7 uji manual 6/R · X8 8c · X9 Td (setiap gerbang) · X10 uji manual 2/R · F8.1 6e |

**Rencana 14b (R-):**

| Kelompok | ID → irisan |
|---|---|
| A | A1 B4a/9a/9b · A2 9c · A3 10a-5 · A4 10a-2 · A5 B3a/5d · A6 B3g/10a-4 · A7 B4c/10a-5 · A8 4d · A9 4d · A10 11a · A11 11c · A12 B4a/9b · A13 5e · A14 11e · A15 5g · A16 16b · A17 5f |
| B | B1 2a · B2 5c · B3 4b · B4 4g/11e · B5 4g · B6 12a · B7 6b · B8 3a · B9 16a · B10 6e · B11 6f · B12 10a-6 · B13 B3d/10a-6 · B14 16e |
| C | C1 3b · C2 11b · C3 11a · C4 11c · C5 2d/11d · C6 B3d/4c · C7 4f · C8 5a · C9 5f |
| D | D1 6b · D2 6c/6e/10a-1 · D3 6a/6d · D4 16a/10a-1 · D5 6f · D6 6a/8a · D7 2a/3a/10a-6/11c · D8 12e · D9 12c/12f · D10 6c/6d · keputusan visual D (serif, kirim 32 px, bubble abu, aksi hover, pill AI dihapus) 6a/10a-1/10a-3/10a-4 |
| E, F, lain | E1 B3b/10c-1 · E2 B3c/10c-2 · E3 10a-4 · E v3 scrollbar 6a/10c-3 · F B3e/B4b/4e/15 · inspector (Environment … Sources) 5c–5f · loader 7 · motion 8 · ikon §7 6f · shortcut 2e · mockup 1d |

**Audit activity stream (§14):**

| Kategori | ID → irisan |
|---|---|
| 1. Ditambahkan | AS-1 B4a/9b · AS-2 9b · AS-3 9b · AS-4 9b · AS-5 10a-5 · AS-6 B4a/9e · AS-7 9b · AS-8 5e/9b · AS-9 16b/9d · AS-10 B2a/16b · AS-11 10b-5 · AS-12 B4d/9c · AS-13 B4d/16a · AS-14 9b · AS-15 B4a/9f · AS-16 B4a/9f · AS-17 B4a/9f · AS-18 B4d/9f · AS-19 9e · AS-20 B3g/9e · AS-49 B4a/B4f/9f/4d · AS-50 B2a/16b · AS-51 16c · AS-52 16b · AS-53 16b/9g · AS-54 16d · AS-55 B2g · AS-56 B2h · AS-57 K2/16b (kartu inline: K1/K2/16a–16d) |
| 2. Diubah | AS-21 9b · AS-22 10a-1 · AS-23 9a/10a-5 · AS-24 B4e · AS-25 9a/16a · AS-26 B3g · AS-27 B4e · AS-28 B2a/16b · AS-29 10a-4 |
| 3. Dipertimbangkan | AS-30 B3d/4h · AS-31 5g · AS-32 16a · AS-33…AS-37 ditolak (rekomendasi Opus) |
| 4. Setelah 1.10.0 | AS-38…AS-44 → calon fase lanjutan, dicatat di `docs/PLAN.md` saat 14b.R (AS-40 punya teks sementara di 9g) |
| 5. Tidak masuk | AS-45…AS-48 (arsitektur makro) |

**Permintaan pemilik:**

| ID | Permintaan | Irisan |
|---|---|---|
| Q1 | Drag-and-drop urutan model | 14d |
| Q2 | Audit blok chat | 10b |
| Q3 | Avatar dan animasi subagen | B3e, 4e, 15 |
| Q4 | Riwayat per kanal + judul remote | B1, 2c |
| Q5 | Pemilih folder | 14a |
| Q6 | Kolom sejajar | 14b |
| Q7 | Variabel/kunci mudah | 14b, 14c |

## 13. Verifikasi rencana ini
- Setiap P0/P1 di kedua audit punya irisan penutup dengan kriteria "selesai bila" yang terukur dan entri `ui-sweep-known.json` yang harus hilang.
- Setiap ID di §12 punya irisan, atau dinyatakan dicoret/dibantah/dipertahankan/uji manual.
- Setiap kontrak K1–K11 punya tes otomatis. Sisanya yang hanya bisa diuji di Electron dinyatakan sebagai uji manual wajib di sub-fase pemiliknya.
- Tidak ada langkah implementasi yang dimulai sebelum Gerbang 0 (Fase 21 selesai) dan aba-aba pemilik untuk 14b.1.

## 14. Audit agentic activity stream (2026-11-01) — DISETUJUI PEMILIK, sudah dilebur ke §5–§12 (lihat log §8)
Permintaan pemilik: stream aktivitas agen di chat harus berkarakter **Claude.ai** (acuan `C:\Users\user\Downloads\agentic-activity-stream.md` + tangkapan layar "Waited for CI / Confirmed CI / Merged PR"). Fungsi yang tidak ada di Claude.ai diambil dari **Hermes Agent** (`NousResearch/hermes-agent`). Ditambah tampilan **khas Works**.

Bagian ini **hanya laporan**. §5–§7 belum diubah. Setelah pemilik menyetujui per butir, butir yang lolos dilebur ke irisan §7, matriks §12, dan log §8.

### 14.1 Keadaan sekarang

**Works** (audit kode, read-only):
- **Tidak ada tampilan tool call di chat.**
  - Backend tidak mengirim frame per tool. Hanya ada `status` dengan stage `tool_web_search` dan `auto_run`.
  - Tool call dan hasilnya tidak disimpan bersama pesan, jadi muat ulang tidak bisa menampilkan langkah. Sudah direncanakan di B4a, 9a dan 9b, tetapi isinya masih sebatas baris.
- **Satu-satunya "apa yang sedang dikerjakan":**
  - `ChatActivityStrip`: label stage pipeline (routing, context, rag, saving…), penghitung detik dan tombol Cancel; setelah selesai menjadi "Done · Ns · n stages";
  - todo (polling 2 s) dan goal bar (polling 1,5 s);
  - kartu pertanyaan/izin dan kartu aksi artifact;
  - dialog Changes di toolbar.
- **Teks dan reasoning:** tidak ada kursor streaming, tidak ada indikator berpikir sebelum token pertama, tidak ada reasoning.
- **Event log per run sudah kuat:**
  - setiap event punya `seq`; klien bisa menyambung lewat `Last-Event-ID` atau `?after=`; keepalive 15 s;
  - replay dari DB selama 7 hari; frame `interrupted` setelah restart.
- **Kelemahan di sisi klien:**
  - Klien menyambung ulang diam-diam (6×) tanpa pemberitahuan.
  - Muat ulang halaman tidak menyambung ke run yang masih hidup.
  - Durasi, status akhir, galat, dan usage tidak disimpan per pesan.
  - Jawaban parsial saat Stop tidak disimpan.
- **Bug backend:**
  - `run_manager` hanya menandai gagal bila frame berawalan `{"type": "error"`. Akibatnya `response_error` (v2) tercatat `completed`.
  - Jalur resume mengirim `error`, jalur utama mengirim `response_error`.
  - Klien tidak menangani `task_status`.
- **Stop belum tentu menghentikan perintah shell:** `executor.py` tidak memeriksa `cancel_event`, jadi perintah shell mungkin terus berjalan (belum diverifikasi).
- **Kanal:** Telegram dan WhatsApp memakai protokol v1. Balasan dikirim sekaligus, `typing` hanya sekali (±5 s), tanpa progres.

**Claude.ai** (acuan .md):
- Narasi selalu terbuka. Grup terlipat diberi label kalimat kerja ("Waited for CI on PR 162").
- Kartu per jenis tool: Shell, Read, Edit dengan diff, Search/Fetch, MCP, Subagent, Error.
- Status running / ok / error / waiting, durasi, dan kursor streaming.
- Reasoning ditampilkan sebagai "Thought for Ns".
- Kartu izin/pertanyaan menghentikan agen, lalu menjadi ringkasan setelah dijawab.
- Ada task list, kartu file, status latar, dan bar aksi.
- Keadaan khusus: putus, dibatalkan, timeout, gagal.

**Hermes Agent** (repo `main`):
- Satu baris per tool: ikon, ringkasan argumen, durasi, `[exit 1]` bila gagal. Baris identik digabung "(×N)".
- Tingkat detail off / new / all / verbose.
- Baris ringkasan akhir giliran: "15.0s · edited 1 file +4 −0 · read 2 files · 8:27 AM".
- Perilaku mengetik saat agen bekerja: interrupt, queue, atau steer.
- Dock kerja berisi subagen, proses latar, goal, dan antrean, dengan Steer/Stop.
- Izin once / session / always / deny. Timeout ditandai "the command was NOT run".
- Heartbeat "⏳ Working — N min". Gelembung progres disunting di tempat pada kanal chat.
- Meter konteks/biaya, kaomoji dan skin.

### 14.2 Temuan per kategori
ID `AS-n`. Sumber: **C** = Claude.ai, **H** = Hermes, **W** = khas Works. "Masuk ke" = usulan sub-fase bila disetujui.

#### 1. Yang bisa ditambahkan
| ID | Tambahan | Sumber | Masuk ke |
|---|---|---|---|
| AS-1 | **Kartu tool per jenis** (pengganti baris polos 9b):<br>- Shell: `$ perintah`, output mono 12 baris + "Show all" (memakai `/api/shell-output`), `exit N` bila gagal;<br>- Read: jalur · rentang baris;<br>- Edit/Write: diff (`ChatDiffView`);<br>- Search/Fetch: query/URL + daftar judul · domain;<br>- MCP/lainnya: nama server · tool, input JSON terlipat, output teks;<br>- Error: tepi kiri merah, pesan dari `error_code` (K6).<br>Backend B4a ditambah `input_summary`, `target` (jalur/URL/perintah), `exit_code` | C, H | B4a, 9b |
| AS-2 | **Grup aktivitas** berlabel kalimat kerja, progresif saat berjalan dan lampau saat selesai ("Searching the web…" → "Searched the web", "Ran 3 commands", "Edited 2 files"), dengan chevron ▸/▾. Aturan grouper sesuai .md §10.5: teks asisten memutus grup; izin/pertanyaan berdiri sendiri; status grup diturunkan dari anggotanya | C | 9b |
| AS-3 | **Aturan buka/tutup:** item berjalan terbuka, selesai OK tertutup ±600 ms kemudian, error tetap terbuka, teks asisten selalu terbuka | C | 9b |
| AS-4 | **Durasi:** penghitung naik saat berjalan, durasi tetap setelah selesai, disembunyikan bila < 1 s; berlaku per kartu dan per grup | C, H | 9b |
| AS-5 | **Indikator awal dan kursor:** "Thinking…" (tiga titik berdenyut) sebelum token pertama; kursor 2 px berkedip di ujung teks yang sedang ditulis; hilang saat giliran selesai; statis saat reduced motion | C | 10a-5 |
| AS-6 | **Ringkasan akhir giliran** di bawah jawaban terakhir, menggantikan "Done · Ns · n stages": "Worked for 15s · edited 1 file +4 −0 · read 2 files · ran 3 commands". Data dari frame `tool_activity` | H | 9b |
| AS-7 | **Penggabungan baris identik berurutan** "(×N)" | H | 9b |
| AS-8 | **Salin per kartu** (perintah/output, "Copied" 1,5 s). **Chip jalur** membuka pratinjau berkas di sheet Session rail. Tautan di output dibuka di browser | C | 9b, 5e |
| AS-9 | **Jejak keputusan di stream:** kartu izin/pertanyaan yang sudah dijawab menjadi baris ringkas di posisi kronologisnya ("Allowed once · `npm test`", "Denied", "Answered: Option 2"). Saat menunggu: indikator "Waiting for you" di header stream dan titik status di Recents | C, H | 16b, 9d |
| AS-10 | **Kedaluwarsa izin terlihat:** hitung mundur sisa waktu (timeout kebijakan 10 menit) dan keadaan "Expired — the command was not run" | H | B2a (field `expires_at`), 16b |
| AS-11 | **Kartu hasil berkas:** berkas yang dibuat atau diekspor agen tampil dengan ikon jenis, nama, ukuran, Preview (sheet), dan Show in folder | C | 10b |
| AS-12 | **Baris status latar:** `/bg` dan `delegate` latar tampil di stream sebagai "Running in background" → "Finished in background · Open result" (ke Inbox), bukan sekadar toast | C, H | 9c |
| AS-13 | **Frame todo dan goal** menggantikan polling: `todo_update` dan `goal_update`. Task list hidup di dock (K1, baris goal/todo) | C, H | B4 (irisan baru B4d), 16a |
| AS-14 | **Pengumuman a11y:** hanya perubahan status yang diumumkan (`aria-live` polite), output tool tidak; header kartu/grup memakai `aria-expanded`; status juga ditulis sebagai teks, tidak hanya warna atau ikon | C | 9b |
| AS-15 *(W)* | **Baris memori:** "Recalled 3 memories" / "Searched your notes" (stage `rag` + `memory_used`), bisa dibuka ke Knowledge | W | 9b |
| AS-16 *(W)* | **Preferensi tersimpan** sebagai baris di stream ("Saved preference: … · Undo"), bukan hanya toast | W | 9b |
| AS-17 *(W)* | **Tanda mode per giliran:** "Ran without approval (Auto)" untuk `auto_run`; giliran dalam mode Plan diberi tanda kecil "Plan" | W | 9b |
| AS-18 *(W)* | **Langkah goal sebagai pembatas tipis** antar giliran otomatis: "Goal · step 3/30 · continue: <alasan juri>" | W | 9b, 16a |
| AS-19 *(W)* | **Footer perubahan berkas per giliran:** "Changed 2 files · View changes · Roll back" di bawah jawaban (memakai checkpoint yang sudah ada), selain kartu Changes di Session rail | W | 5e, 9b |
| AS-20 *(W)* | **Model dan cadangan:** "Provider busy — retrying (2/3)" di header stream. Tooltip biaya per pesan (B3g) menyebut model, dan model cadangan bila dipakai | W | 9b, 10a-4 |

#### 2. Yang perlu dirubah
| ID | Perubahan | Alasan | Masuk ke |
|---|---|---|---|
| AS-21 | `ChatActivityStrip` dihapus. Stage pipeline internal (routing/context/saving/outlining) tidak tampil sebagai baris; cukup header "Thinking…/Working…". Hanya stage yang bermakna bagi pengguna yang menjadi baris (AS-15, web search) | Claude tidak menampilkan tahap internal; strip lama hanya deretan label | 9b |
| AS-22 | Tombol Cancel di strip dihapus. Stop hanya di composer (dan Esc) | Pola Claude: satu tombol Stop | 9b, 10a-1 |
| AS-23 | Tangani `task_status` (`cancelled`, `budget_exceeded`, `interrupted`, `failed`). Tambah keadaan **timeout** ("Took longer than 15 min") dengan Retry. Kartu berjalan menjadi `cancelled` (abu) saat Stop | Klien sekarang mengabaikan frame ini | 10a-5, 9a |
| AS-24 | **Penyeragaman frame galat dan bug status run:** jalur resume juga mengirim `response_error` di v2. `run_manager` menandai `response_error` sebagai `failed`. Perlu dicek dulu di G0-a, karena mungkin sudah tertutup oleh Fase 21 | Bug: run gagal tercatat `completed` | B4 (irisan baru B4e) |
| AS-25 | **Sambung ulang terlihat:** strip "Reconnecting…" di dock setelah percobaan pertama gagal, lalu hilang setelah pulih. Muat ulang halaman menyambung ke run yang hidup lewat `GET /api/tasks?conversation_id=` | Sekarang diam-diam; setelah muat ulang, stream hilang padahal run masih berjalan | 9a |
| AS-26 | **Simpan per pesan:** `duration_ms`, status akhir (done/stopped/failed/timeout), dan ringkasan galat. Riwayat menampilkan "Stopped" atau "Failed" dengan benar setelah muat ulang | Sekarang selalu tampil sebagai final | B3g (diperluas) |
| AS-27 | **Jawaban parsial saat Stop disimpan** ke `messages` dengan status `stopped` (pola Claude: teks yang sudah keluar tetap ada). Pertanyaan tertunda yang dipulihkan juga membawa teks parsial sebelum jeda | Sekarang hilang setelah muat ulang | B4 (irisan baru B4e) |
| AS-28 | **Payload kartu izin** (B2a) ditambah `tool`, `target`, dan `reason` terpisah (.md §3.5), bukan teks bebas | Kartu bisa menampilkan "Run command · `rm -rf build` · why" secara konsisten | B2a, 16b |
| AS-29 | Spinner retry dan TTS di `chat-actions.tsx` diberi `motion-safe` | Celah reduced motion | 10a-4 |

#### 3. Yang perlu dipertimbangkan ditambah atau tidak
| ID | Usulan | Rekomendasi Opus |
|---|---|---|
| AS-30 | Preferensi tampilan tool: **Collapsed (bawaan) / Expanded** di Settings › Chat. Padanan .md "Ringkas/Detail" dan Hermes `/verbose` | **Tambah**, sebagai satu pilihan global saja (bukan per pesan). Masuk 14b.4 |
| AS-31 | "Collapse all / Expand all" di menu ⋯ percakapan | **Tambah** (murah). Masuk 5g |
| AS-32 | **Antre pesan saat agen bekerja** (Hermes queue): composer tetap bisa dipakai, pesan dikirim otomatis setelah giliran selesai, tampil sebagai chip "Queued" yang bisa dihapus | **Tambah** versi antrean di sisi klien saja; tidak perlu backend. Masuk 16a |
| AS-33 | Heartbeat "Still working — 3 min" untuk giliran > 60 s | Desktop: **tidak perlu**, penghitung AS-4 sudah cukup. Berguna untuk Telegram (lihat AS-38) |
| AS-34 | Sticky prompt (pesan pengguna yang sedang dikerjakan menempel di atas saat menggulir) | **Tidak**. Works sudah menyejajarkan pesan pengguna ke atas, ditambah Chapters/TOC |
| AS-35 | **Auto-follow ke bawah** saat streaming (.md §9) vs perilaku Works sekarang (pesan pengguna di atas, tanpa auto-follow, tombol jump-to-latest) | **Pertahankan Works**. Ini juga pola Claude.ai terbaru; .md hanya perkiraan |
| AS-36 | Kaomoji/emoji per tool, skin, persona (Hermes) | **Tidak**. Bertentangan dengan `apple-design.md` dan kiblat Claude yang tenang. Ikon garis per jenis tool sudah cukup (tabel ikon §7) |
| AS-37 | Meter konteks, biaya, dan tokens/s di status bar (Hermes) | **Tidak sebagai status bar.** Sudah ada kartu Context di Session rail dan tooltip biaya (B3g). Tokens/s hanya di Developer mode bila diinginkan |

#### 4. Yang tidak bisa dimasukkan ke 14b (memerlukan perubahan agak besar) — **diputuskan pemilik 2026-11-01: dikerjakan setelah 1.10.0**
| ID | Fitur | Mengapa besar |
|---|---|---|
| AS-38 | Progres di kanal Telegram/WhatsApp: gelembung progres yang disunting di tempat, `typing` diperbarui, tingkat detail per kanal (Hermes) | Gateway memakai protokol v1 yang menunggu balasan utuh. Perlu pindah ke streaming, edit pesan, dan batas laju per platform |
| AS-39 | Output tool mengalir baris demi baris (`tool_output` chunk) | `executor.py` menangkap output setelah proses selesai. Perlu pembacaan pipa bertahap, throttle 50 ms, dan batas frame |
| AS-40 | Stop yang benar-benar membunuh perintah shell dan subagen yang sedang berjalan | Executor dan worker thread tidak memeriksa `cancel_event`; perlu pembatalan proses dan pohon proses di Windows. **Catatan:** sampai fitur ini ada, kartu `cancelled` harus berbunyi "Stopped — a running command may still finish" agar tidak menyesatkan (teks ini masuk 9b) |
| AS-41 | Retry per langkah tool (tombol Retry di kartu error yang menjalankan ulang langkah yang sama) | Loop model tidak mendukung menjalankan ulang satu langkah. Retry tetap per giliran (sudah ada) |
| AS-42 | Steer (Hermes): menyisipkan arahan ke giliran yang sedang berjalan, setelah tool berikutnya | Perlu kanal masuk ke loop model yang sedang berjalan dan ke checkpoint |
| AS-43 | Biaya/usage per tool call | `model_usage` hanya agregat harian; perlu pencatatan per panggilan provider |
| AS-44 | Izin kedaluwarsa secara proaktif (pesan "not run" dikirim saat waktunya habis, bukan saat dijawab) | Pemeriksaan sekarang malas (lazy). Perlu penjadwal pembersih `pending_tool_calls`. Tampilan hitung mundur (AS-10) tetap bisa di 14b |

#### 5. Sama sekali tidak bisa masuk (masalah arsitektur makro)
| ID | Fitur | Alasan |
|---|---|---|
| AS-45 | Satu sesi dipantau langsung dari banyak permukaan sekaligus (CLI/TUI/Desktop/Telegram, Hermes) | Percakapan Works terikat ke satu kanal asal (`origin_channel`). Siaran langsung lintas kanal butuh bus event bersama di semua gateway |
| AS-46 | Agen tetap bekerja setelah aplikasi ditutup (gateway daemon Hermes) | Backend Works adalah sidecar Electron; menutup aplikasi menghentikan backend. Perlu layanan sistem terpisah |
| AS-47 | Event log sebagai satu-satunya sumber render (reducer replay penuh, .md §10/§12) | Works menyimpan hasil akhir per pesan (segmen) dan event log hanya 7 hari. Mengubah sumber kebenaran = merombak persistensi. Penggantinya: B4a menyimpan `tool_activity` bersama pesan, hasil di layar sama |
| AS-48 | Dashboard TUI di browser lewat PTY (Hermes) | Model aplikasi yang berbeda (terminal); tidak relevan untuk GUI desktop |

### 14.2a Usulan tambahan AS-49: pembelajaran otomatis di stream (2026-11-01) — DISETUJUI PEMILIK, sudah dilebur (B4a, B4f, 9f, 4d, §12, §8)
Asal: pertanyaan pemilik di sesi lain (`local_b283cd67…`), dicek ulang di kode (read-only, `fase-21-audit-backend-lanjut` @ 97badad).

**Keadaan sekarang.** Ada tiga jalur yang menyimpan memori otomatis (sumber `extraction`), dan tidak satu pun mengirim frame ke stream. UI hanya menampilkan `preference_saved` (toast + Undo) dan flag `memory_used`.

| Jalur | Di mana | Kapan selesai | Bisa tampil di stream? |
|---|---|---|---|
| Ekstraksi per giliran | `memory_extract.extract_and_store`. **Koreksi audit ulang @3fb85df:** tidak lagi di-`await`; dijalankan `learning_turn.schedule` di thread latar bersama tinjauan belajar (`learning_turn.py:38-77`) | Setelah stream ditutup | Tidak langsung; lewat B4f seperti jalur di bawah |
| Tinjauan belajar setelah giliran | `learning.review_after_turn` lewat `run_in_executor` (tidak ditunggu). Memori lolos disimpan otomatis + baris `learning_proposals` `approved`; skill hanya usulan `pending` | Setelah stream ditutup | Tidak langsung; lewat data tersimpan per percakapan |
| Tinjauan kebiasaan | `learning_habits.run` dari `main._habits_loop` (idle, tiap 30 menit) | Di luar percakapan mana pun | Tidak (tidak ada percakapan) |

**Usulan (sesuai kiblat Claude.ai: "Memory updated" kecil di bawah jawaban, bisa ditinjau/dibatalkan):**
- ~~**B4a:** `kind` baru `memory_saved`~~ (dibatalkan audit ulang: ekstraksi kini di thread latar; ikut B4f).
- **B4f *(baru)*:** `learning_proposals` diberi penanda giliran (`message_id`, migrasi). Payload percakapan memuat `learned: [{proposal_id, kind: memory|skill, memory_id?, summary, status}]` per pesan asisten. Jalur tinjauan setelah giliran mengisinya; bila run masih menyiarkan event log, kirim juga frame `learning_update` (bila tidak, muncul saat muat ulang/pemuatan berikutnya).
- **9f:** satu baris tipis di bawah jawaban, digabung bila lebih dari satu:
  - "Remembered: <ringkasan> · Undo" (memori; Undo menghapus/mengarsipkan memori lewat endpoint memori yang ada — grep dulu);
  - "Suggested a skill: <nama> · Review" (skill `pending`, membuka Inbox);
  - "Learned 3 things · Review" bila lebih dari satu, membuka daftar di Knowledge.
- **Jalur kebiasaan tidak masuk stream:** tampil di Knowledge › "What Works remembers" (4d, sudah ada Undo) dengan label sumber "From your habits", plus satu butir ringkasan di Inbox.
- **Uji:** provider palsu → ekstraksi menghasilkan frame `memory_saved`; tinjauan setelah giliran → `learned` muncul di payload setelah muat ulang; Undo menghapus memori; percakapan incognito/side chat tidak pernah menghasilkan baris.

Bila disetujui: masuk §12 kategori 1 (AS-49 → B4a/B4f/9f/4d), log §8, dan B4f ditambahkan ke tabel 14b.B4.

### 14.2b Usulan tambahan: Kartu Keputusan (2026-11-01) — DISETUJUI PEMILIK, sudah dilebur (K1, K2, B2g, B2h, 16a–16d, 1a, 1d, §12, §8)
Acuan pemilik: `C:\Users\user\Downloads\decision-card.md` (spesifikasi "Decision Card" dari screenshot Claude, sebagian bertanda perkiraan). Dicek terhadap rencana dan kode (`tools_ask_user_question.py` sudah membatasi opsi `maxItems: 4`; `pending_tool_calls.py` sudah menolak jawaban serentak dengan lease 409).

**Kesimpulan:** bisa dimasukkan, dan **bukan widget baru**. Kartu ini adalah `QuestionCard` (K2, 14b.16) yang sudah direncanakan. Sekitar dua pertiga isinya sudah tercakup; sisanya menjadi tambahan kecil di B2 dan 16b–16d.

**Sudah tercakup (tidak berubah):**
| Spesifikasi | Di rencana |
|---|---|
| Agen berhenti, menunggu, jawaban kembali sebagai hasil tool | `ask_user_question` + pending tool call (sudah ada) |
| `kind` confirm/choice/clarify | `kind` question/approval/plan (B2a); confirm = approval, choice/clarify = question |
| `id` per opsi, jawaban dicocokkan dengan `id` | B2a, B2b |
| 1–4 opsi, multi-pilihan dengan centang | sudah di backend; varian single/multi/ranking/teks dipertahankan (16b) |
| Keadaan aktif / terjawab / kedaluwarsa | 16b (hitung mundur + "Expired"), AS-9 (ringkasan setelah dijawab), AS-10 |
| Indikator "Menunggu Anda" | 9d ("Waiting for you"), titik di Recents |
| Fokus awal ke opsi pertama kecuali sedang mengetik; tombol asli; status sebagai teks | K2, 16c, AS-14 |
| Kartu bertahan bila pengguna pergi, bisa dijawab nanti; pulih setelah putus/muat ulang | pending question tersimpan + 9a (sambung ulang) + B4e |
| Kedaluwarsa = aksi tidak dijalankan | AS-10 ("the command was not run"); kedaluwarsa proaktif = AS-44 (setelah 1.10.0) |
| Animasi masuk/keluar, reduced motion | 14b.8 (token 150/250 ms) |

**Bisa ditambahkan (AS-50…AS-56):**
| ID | Tambahan | Masuk ke |
|---|---|---|
| AS-50 | `options[].tone` = `primary`/`danger`/`neutral`. Tombol bahaya memakai token `danger` (mis. "Delete branch"). Approval untuk aksi destruktif ditandai `danger` dari backend | B2a, 16b |
| AS-51 | **Ctrl+Enter** memicu opsi utama (`primary`, atau opsi pertama), dengan lencana kecil `Ctrl ⏎` di tombol itu dan `aria-keyshortcuts="Control+Enter"`. Angka 1–N tetap | 16c |
| AS-52 | Keadaan **Mengirim** (spinner kecil di opsi terpilih, teks tetap terbaca) dan **Gagal kirim** (strip kecil "Couldn't send your answer · Retry"). Tombol dikunci selama mengirim agar tidak terkirim dua kali | 16b |
| AS-53 | Keadaan **Cancelled**: bila giliran dihentikan saat kartu terbuka, kartu menjadi baris jejak "Cancelled" (bukan hilang) | 16b, 9g |
| AS-54 | Opsi **"Other…"** sebagai baris terakhir untuk pertanyaan yang mengizinkan jawaban bebas: memilihnya memindahkan fokus ke composer (placeholder "Type your own answer"). Tetap satu kotak input, tidak ada textarea kedua di kartu | 16d |
| AS-55 | **Validasi jawaban di backend:** `id` opsi harus ada di daftar, jawaban bebas ditolak bila tidak diizinkan, batas 2.000 karakter, jawaban kedua untuk kartu yang sama ditolak dengan kode stabil (`already_answered`), bukan hanya 409 lease | B2 (irisan baru **B2g**) |
| AS-56 | **Pedoman kapan bertanya** di deskripsi tool `ask_user_question` dan prompt sistem: tanya hanya bila langkah sulit dibatalkan atau ada > 1 jalur wajar **dan** jawabannya tidak bisa diambil dari konteks; jangan tanya hal yang bisa dicari sendiri; setelah bertanya, aksi tidak dijalankan sebelum dijawab; "Tunda/Batal" = tidak menjalankan dan menjelaskan langkah berikutnya | B2 (irisan baru **B2h**) |

**Perlu keputusan pemilik (satu butir):**
- **AS-57 Tata letak kartu konfirmasi** (**diputuskan pemilik 2026-11-01: campuran**; diperjelas audit ulang: "konfirmasi sederhana" = `kind: question` dengan 2 opsi; kartu izin selalu baris karena jumlah opsinya 2 atau 3 tergantung tool). Spesifikasi memakai dua tombol mendatar ("Merge  Ctrl ⏎" | "Tunda"). Rencana K2 sebelumnya memakai baris opsi bernomor untuk semua kartu. Keputusan: kartu dengan tepat 2 opsi dan `kind` confirm/approval sederhana → dua tombol mendatar (primer + sekunder, lencana `Ctrl ⏎`); 3–4 opsi, multi-pilihan, dan izin "Allow once / Allow for this chat / Deny" → tetap baris bernomor.

**Revisi pemilik 2026-11-01: kartu pindah ke dalam kolom chat (inline), bukan di dock.** Mockup: widget `works_inline_question_card_mockup` (sesi e213419e), dengan enam keadaan: Choice (2 pertanyaan), Confirm (2 opsi), Approval, Answered, Expired, Cancelled.

Temuan kode (read-only): `routes/chat.tsx` merender `ChatAskUserQuestion` **di luar** daftar pesan, di antara area gulir dan `ChatModeBar`/composer (`activeQuestion && <div … pb-24>`). Karena itu ia menempel di atas composer. Ringkasan jawaban (`ChatQuestionAnswerSummary`) ditempel setelah semua pesan. State `activeQuestion` sudah membawa `botMessageId`, jadi kartu bisa dirender di posisi pesan asistennya tanpa perubahan backend. Fitur Pin (`pinActiveQuestion`) ada hanya karena kartu menutupi composer.

Desain baru (pola Claude.ai: widget pertanyaan di dalam giliran asisten):
- **Lokasi:** kartu dirender di dalam segmen pesan asisten pemiliknya (`botMessageId`), tepat setelah narasi/grup aktivitas yang mendahuluinya, selebar kolom pesan. Ia ikut menggulir bersama percakapan.
- **Isi:** judul pertanyaan, label kecil sentence case di kiri atas ("Approach"), penanda "1 of 2" untuk banyak pertanyaan (Back / Next / Submit), opsi bernomor dengan deskripsi, "Other…" sebagai opsi terakhir bila jawaban bebas diizinkan. Konfirmasi 2 opsi = dua tombol mendatar dengan `Ctrl ⏎` (AS-57). Izin: judul tool, alasan, `target` di `CodeBlock`, hitung mundur, Allow once / Allow for this chat / Deny.
- **Tinggi:** tidak ada batas 40% viewport dan tidak ada gulir bersarang untuk kartu. Hanya blok detail (kode/diff) yang dibatasi (±320 px dengan gulir atau "Show more"). Footer keputusan selalu berada di bawah detail di dalam kartu.
- **Setelah dijawab:** kartu menciut **di tempat** menjadi satu baris "Answered · Approach: Split by report type · Show" (Show membuka ulang secara read-only). Keadaan Expired dan Cancelled juga menetap di posisinya. `ChatQuestionAnswerSummary` dihapus.
- **Dock (K1):** slot kartu dihapus. Selama ada kartu aktif yang berada di luar layar, dock menampilkan chip "Works is waiting for your answer ↑" yang menggulir ke kartu dan memfokusnya. Composer tetap aktif: placeholder "Type your own answer" (pertanyaan) atau "Tell Works what to do instead" (izin, mengirim Deny + pesan).
- **Pin dihapus** (`pinActiveQuestion`, prop `pinned`, `awaitingAnswer` composer), karena kartu tidak lagi menutupi composer. Menutup kartu (×) untuk pertanyaan biasa tetap ada sebagai Skip.
- **Fokus:** saat kartu muncul, kartu digulir ke tampilan dan fokus pindah ke opsi pertama, kecuali composer sedang diketik.

Dampak ke rencana bila disetujui:
| Bagian | Perubahan |
|---|---|
| K1 | Isi dock: tombol jump-to-latest, strip pemberitahuan, chip "waiting for your answer", goal/todo, composer. **Tanpa** slot kartu |
| K2 | Kartu inline di segmen pesan asisten. Tes sapuan "tinggi ≤ 40%" diganti: tombol keputusan lolos uji hit setelah digulir ke tampilan, detail ≤ 320 px, isi 500 baris tidak memanjangkan kartu melebihi detail + footer |
| 16a | Slot kartu dan Pin dihapus; chip waiting ditambahkan |
| 16b | `QuestionCard` dirender oleh `chat-segment-list.tsx` di posisi `botMessageId`; ciut di tempat (menggantikan baris jejak AS-9 yang disisipkan) |
| 16d | "Pin/lipat" diganti "gulir ke kartu + chip waiting" |
| 9d | "Waiting for you" di header stream tetap |
| I6.2 / I7.1 | Tetap ditutup di 14b.16: I6.2 oleh detail berbatas + footer di dalam kartu; I7.1 oleh dock tanpa elemen absolut |
| 1d | Mockup kartu inline menggantikan mockup "dock (mode + kartu + composer)" |

**Tidak diambil (bertentangan dengan aturan yang sudah disetujui):**
- Header kecil **huruf kapital** → tetap sentence case (§6a, `apple-design.md`).
- Warna hex di §4.3–4.4 → diganti token Works (K10); kontras ≥ 4.5:1 tetap diuji.
- Tombol 36 px dan lebar 680 px → ikut token kontrol dan lebar kolom Works (dock K1).
- Kartu dipicu dari tombol bar aksi (§6.4, perkiraan) → tidak perlu; Roll back sudah punya konfirmasi sendiri.
- "Tunda" dan label Indonesia → teks UI Inggris; kartu izin tetap tanpa Skip (keputusan pemilik).

**Bila disetujui:** spesifikasi disalin ke `docs/design/decision-card.md` di 14b.1 (1a); AS-50…AS-56 (+ AS-57 sesuai keputusan) masuk §12 kategori 1, log §8, B2g/B2h ke tabel 14b.B2, dan perluasan 16b–16d.

### 14.3a (lihat §15 untuk audit ulang terhadap v1.9.8)

### 14.3 Tidak diubah (keputusan pemilik tetap berlaku)
- Like/dislike tetap dihapus (.md menyebutnya hanya sebagai "perkiraan").
- Aksi **Pin** di .md = **Pin as chapter** (bagian E).
- Kartu izin tanpa Skip, dengan label Allow once / Allow for this chat / Deny. "Always" dari Hermes tidak ditambahkan; padanannya ada di aturan Approvals Settings (14e).
- Session rail, side chat, Chapters, serif jawaban, dan aksi hover tidak berubah.

### 14.4 Setelah disetujui (rencana peleburan, belum dikerjakan)
- AS-1…AS-20, AS-21…AS-29, dan butir 3 yang disetujui menjadi irisan baru atau perluasan di B2a, B3g, B4a, B4d *(baru)*, B4e *(baru)*, 5e, 5g, 9a–9d, 10a-1/4/5, 10b, 14b.4, 16a, dan 16b.
- Mockup baru di 14b.1 (1d): stream aktivitas dengan grup, kartu Shell/Edit/Search/MCP/error, ringkasan giliran, jejak keputusan, Reconnecting, dan Stopped.
- Skenario sapuan baru di 14b.T: `activity-stream` (seed giliran dengan 12 tool campuran, error, dan izin terjawab).
- Butir kategori 4 dicatat sebagai calon fase lanjutan di `docs/PLAN.md` saat 14b.R.

## 15. Audit ulang rencana terhadap Works 1.9.8 (2026-11-01, Opus) — DISETUJUI PEMILIK
Permintaan pemilik: setelah Fase 21 dan rilis 1.9.8, audit ulang rencana ini per lapisan terhadap arsitektur backend dan UI yang baru, dengan bukti dari kode **dan** pengujian, supaya revisi di tengah pengerjaan UI sekecil mungkin. Koreksi fakta sudah ditulis langsung ke irisan §7 dan ke §10; bagian ini mencatat bukti dan alasannya.

### 15.1 Metode
- **Sumber:** `origin/main` 3fb85df (tag `v1.9.8`), dibaca dari worktree `wt-21-7-9` (tree identik, tanpa perubahan lokal). Tidak ada berkas repo yang diubah.
- **Baca kode:** tiga audit paralel per lapisan (stream/pipeline; kartu, kanal, data, endpoint; frontend + alat uji + dokumen). Setiap klaim rencana diberi label VALID / BERUBAH / SUDAH DIKERJAKAN / SALAH dengan `file:line`.
- **Uji nyata** (skrip di scratchpad sesi, data dir sementara, DB `:memory:` atau DB sementara; DB nyata tidak dibuka):
  - `probe_frames.py`: `_stream_chat_response` dengan model palsu di protokol v1 dan v2 untuk tiga skenario (tool + teks, jeda pertanyaan, galat model); mencatat semua frame, panggilan status, dan baris yang di-insert.
  - `probe_cards.py`: `approval_question` untuk tool shell/tulis berisi kode, `approval_choice` untuk lima bentuk jawaban, dan GET endpoint per percakapan untuk id yang belum ada (TestClient, host 127.0.0.1).
  - Suite UI: `vitest run` di 1.9.8 → **79 berkas, 573 tes, semua lulus** (baseline gerbang 14b).
- **Lapisan UI:** P0/P1 (I9.1, I6.2, I7.1, M6.1) tidak diuji ulang di Electron karena berkas penyebabnya **tidak berubah** sejak reproduksi 2026-10-31 (§10). Bukti merah ulang tetap wajib di 14b.T irisan Te.
- `probe_reload.py`: GET dengan id uuid4, muat ulang kartu berisi kode + `diff` (jalur tree dan jalur lama), frame akhir resume v1/v2 sukses dan galat, jumlah opsi kartu izin untuk 9 jalur tool.
- Skrip probe disalin ke `C:\Users\user\.claude\plans\audit-ui-ux-alat\probe\` segera setelah rencana ini disetujui (scratchpad bisa terhapus).

### 15.2 Hasil uji nyata
| Uji | Hasil | Dampak ke rencana |
|---|---|---|
| Giliran dengan `run_shell` gagal + `web_search` (v1/v2) | Frame: `status` routing → context → generating → **`tool_web_search`** → token/segmen → saving → done. Shell gagal **tidak terlihat sama sekali** | B4a dan 9b sah; titik kait `gemini_client.py:998,1029` + `finalize.py:119-135` |
| Jeda `ask_user_question` (v1/v2) | Frame `ask_user_question {pending_id, conversation_id, questions[{question, header, options[{label, description}]}]}`; **hanya pesan pengguna yang di-insert**, teks "Sebentar," tidak tersimpan | B2a sah; B4e (teks sebelum jeda) sah |
| Galat model setelah teks parsial | v1 `error`, v2 `response_error` (pesan Inggris); teks parsial **tidak tersimpan**; status `idle` tanpa unread | B4e (simpan parsial + `final_status`) sah |
| Kartu izin `run_shell`/`write_file` | header `"Persetujuan"`, label `Setujui / Setujui sesi ini / Tolak`, teks "Izinkan agent melakukan ini?" + kode digabung ke `question` | B2a/B2c sah; K6 wajib |
| `approval_choice` | `["Setujui"]`→approve, `["Setujui sesi ini"]`→session, **`["Allow once"]`→deny**, `[]`→deny, dua pilihan→deny | Mengganti label tanpa B2b akan **menolak semua izin**: B2b di-merge sebelum atau bersama label baru |
| GET `…/model`, `…/pending-question`, `…/todo`, `…/mode` untuk id baru (diuji dua kali: id bebas dan uuid4) | 404 tanpa membuat baris (0 → 0); `…/goal` 200 `{goal:null}` tanpa baris. Sebabnya: `get_or_create_conversation` (`conversations.py:19-35`) hanya membuat baris bila id kosong; id tak dikenal = 404 | Klaim baca-kode "GET membuat percakapan kosong" **terbantah**; B1e diperkecil |
| Muat ulang kartu izin berisi kode 160 baris + `diff` (`probe_reload.py`, uji sanitizer) | Live: 5.536 karakter + `diff`. Jalur tree `public_pending_question`: **3.996 karakter, `diff` hilang**. Jalur lama `…/pending-tool-call`: utuh | N14b-1 terbukti; B2a menutupnya |
| Resume v1/v2, sukses dan galat (`probe_reload.py`) | v1 akhir `done` tanpa `protocol_version`, `memory_used`, `created_at`; v2 `response_done` tanpa `memory_used`, `created_at`; **galat v2 = `error`** (bukan `response_error`) | B4e terbukti |
| Jumlah opsi kartu izin per jalur | 3 opsi: `run_shell`, `write_file`, `outside_access`, MCP umum. 2 opsi: `coding_agent`, `execute_code`, tulis Google (`gmail_send`), browser (`navigate`, `snapshot`) | K2: kartu izin selalu baris bernomor (AS-57 diperjelas) |
| Tuan rumah kartu setelah muat ulang | Tidak ada baris asisten selama jeda; klien membuat bubble sementara `awaiting_input` (`chat-store.ts:531-581`) | K2: kartu inline dirender di bubble itu, diisi `partial_text` |

### 15.3 Temuan per lapisan
**Lapisan 1, backend stream dan pipeline**
| Klaim rencana | Label | Tindakan |
|---|---|---|
| Tidak ada frame per tool, tool tidak disimpan | VALID (diuji) | B4a + fakta tuple tanpa argumen/id |
| `run_manager` salah mencatat `response_error` | SUDAH DIKERJAKAN (21.6-8) | dicoret dari B4e |
| Resume mengirim `error` | VALID | B4e, + frame akhir resume tanpa `memory_used`/`created_at` |
| Stop/timeout/galat tidak menyimpan parsial | VALID (diuji) | B4e |
| Teks sebelum jeda hilang | VALID (diuji); hanya hidup di `resumable_state.contents` | B4e diperjelas |
| Event log, `?after=`, keepalive 15 s, replay 7 hari | VALID | — |
| Frame `interrupted` | BERUBAH: `task_status {status:"interrupted"}` | 9a |
| Cari run hidup per percakapan | SUDAH ADA (`GET /api/tasks?conversation_id=`) | 9a memakai yang ada |
| Ekstraksi memori di-await dalam stream | **SALAH** sejak 21.7-7 (thread latar `learning_turn`) | AS-49: `memory_saved` dibatalkan, semua lewat B4f |
| Reasoning | VALID (belum ada) | B4c ditandai irisan terbesar |
| Subagen per langkah, stop per run, ikon/tint | VALID (belum ada) | B4b/B3e tetap |
| Executor memeriksa `cancel_event` / output mengalir | VALID (tidak) | AS-39/AS-40 tetap setelah 1.10.0; teks 9g tetap |
| `/api/shell-output` | SUDAH ADA (output > 8.000 karakter, simpan 30 hari) | 9b memakai `output_id` |
| Usage per pesan dari tabel usage | **SALAH** (agregat harian tanpa tautan) | B3g: dari telemetri giliran |

**Lapisan 2, kartu, kanal, data, endpoint**
| Klaim | Label | Tindakan |
|---|---|---|
| Payload kartu tanpa `kind`/`id`/`detail`/`tool`/`target`/`reason`/`expires_at` | VALID (diuji); datanya sudah ada di state privat | B2a |
| Pemuatan ulang kartu menjaga isi | **SALAH**: `diff` dibuang, `question` dipotong 4.000 | temuan baru **N14b-1**, ditutup di B2a |
| Jawaban berupa label, kosong = tolak | VALID (diuji) | B2b |
| Validasi jawaban | sebagian: jawaban ganda SUDAH (21.7-9); id asing dan panjang BELUM | B2g dirampingkan |
| Izin kedaluwarsa | VALID, malas, bawaan 10 menit | AS-10 di 14b; AS-44 setelah 1.10.0 |
| Telegram `id` / WhatsApp teks label | BERUBAH (WhatsApp angka sejak 21.8; literal masih ada) | B2c |
| Galat tool `{error:{code,message}}` | BERUBAH: bentuk tetap `{error: code, message}`; ±85 pesan masih Indonesia | B2d; gerbang bahasa diperluas |
| Katalog tool satu sumber | BERUBAH: nama satu sumber, deskripsi ganda | B2e |
| Activity tanpa `summary` | BERUBAH: `source/reason/summary` sudah ada | B2f diperkecil |
| `origin_channel` | VALID (belum ada); `messages.origin` bukan kanal | B1a (migrasi 0063, bukan `schema.sql`) |
| Judul lewat role router (AB-04-05) | **SALAH**: masih hardcode | B1d penuh |
| Percakapan kosong dibuat sebelum pesan pertama | **SALAH** untuk 1.9.8 (diuji) | B1e diperkecil |
| Side chat satu pin; chapters, `developer_mode`, endpoint context belum ada; feedback masih ada; model/mode/outside-access/checkpoint restore sudah ada; artifact web-app tanpa `source` | VALID | B3a–B3f, 10a-4, 4d tetap; 9e memakai endpoint checkpoint |

**Lapisan 3, frontend, alat uji, dokumen**
| Klaim | Label | Tindakan |
|---|---|---|
| Semua berkas yang disebut rencana ada | VALID | — |
| Kartu di luar daftar pesan, `botMessageId` ada | VALID | kartu inline (K2) tanpa perubahan backend |
| Panel berkas "kolom" | BERUBAH: tiga varian overlay/drawer/layar penuh | 5c |
| `design-tokens.test.ts`, `eslint-rules.test.ts`, `raw-buttons.test.tsx` belum ada | **SALAH** (sudah ada) | 6a/6e: perluas |
| Radius 6/10/12, `--fg-dim`/`--glow` tak terdefinisi, tanpa serif | VALID | 6a |
| `task_status` tanpa handler, sambung ulang diam-diam | VALID | 9a |
| Polling todo 2 s, goal 1,5 s; juga mode 2 s | VALID + mode | B4d |
| `test:ui-sweep` belum ada | VALID | 14b.T |
| `mockup-14b.html`, `rencana-14b.md` belum ada; `rencana-14b-checkpoint.md` usang (1.9.0/1.7.0) | VALID | 14b.1 |
| `docs/status/fase-14b.md` "ditahan", `audit-ui-ux.md` "menunggu pemilik" | usang | 1e memperbarui keduanya |

**Lapisan 4, desktop dan halaman lain** (sapuan berkas)
| Irisan | Klaim | Label |
|---|---|---|
| 2e | `apps/desktop/src/app-menu.mjs` "(baru)" | BERUBAH: sudah ada; 2e mengubah, bukan membuat |
| 2f | `env(titlebar-area-*)` tanpa cadangan | BERUBAH: `styles.css:363` sudah memakai cadangan `0px`/`100vw`; 2f tinggal verifikasi `--fullscreen` di sapuan, perbaiki hanya bila gagal |
| 14a | IPC `dialog.showOpenDialog` | VALID (belum ada di `main.mjs`/`preload.cjs`) |
| 12f | `notifications.mjs`, `waiting-count.mjs`; Web Notification di `chat-notifications.ts` | VALID (semua ada; dua jalur notifikasi) |
| 7b | `splashHtml` di `theme.mjs`, `csp.mjs` | VALID |
| 11c | `inbox-page.tsx` | VALID (`components/inbox-page.tsx`, di-host `routes/inbox.tsx`) |
| 13c, 11d | katalog di `knowledge/*catalog*`, tab Search | VALID (`components/knowledge/catalog-tab.tsx`, `search-tab.tsx`) |
| 11e | `components/tasks/*` | VALID (activity, jobs, reminders, workflows, job-permissions, log-tabs) |

### 15.4 Fitur 1.9.8 yang wajib dipertahankan rombakan UI
| Fitur | Di kode | Sub-fase penjaga |
|---|---|---|
| Toast "TTS dipotong" dari header `X-TTS-Truncated` | `chat-sse.ts` `fetchTtsAudioInfo`, `chat-actions.tsx` | 10a-4 |
| Toast `/compact` sibuk | `chat.tsx:238`, `compact-command.ts` | 10a-6 |
| Level belajar Standard/Thorough | `learning-card.tsx`, `settings-api.ts` | 4b |
| Hapus pesan ditolak 409 `conversation_busy` saat run hidup | `routers/conversations.py:221-224` | 10a-4, 12a |
| Berkas chat kedaluwarsa → 410 | `chat_files.py:101` | 12a |
| Kartu Plan berlabel Inggris (Run in Manual / Run in Auto / Revise / Cancel) | `tools_plan.py` | 16b `PlanCard` |
| Opsi izin per situs untuk browser | `tools_local.py:738-749` | B2a (`id` sendiri, mis. `approve_site`) |

### 15.5 Dampak ke urutan dan risiko
- Urutan §5 tidak berubah. B4 tetap sebelum 14b.9; B2b wajib sebelum label baru.
- **Risiko terbesar tersisa:** B4c (reasoning, dua adapter) dan B4b (event subagen). Keduanya boleh dipecah tanpa mengubah urutan UI; 10a-5 dan 15a menampilkan keadaan kosong bila frame belum ada.
- Tidak ada keputusan pemilik yang berubah. Koreksi hanya fakta, lokasi, dan ukuran irisan.

### 15.6 Belum diuji dan kapan diuji
| Hal | Alasan | Kapan |
|---|---|---|
| Crash #185, tombol kartu 0 px, hit-test dock, kolom keluar viewport | kode identik dengan reproduksi 2026-10-31; alat sapuan belum ada | 14b.T Te (bukti merah) |
| Gateway Telegram/WhatsApp dengan `id` | butuh akun kanal | uji manual 16 (I8) |
| Thought dari provider nyata | butuh kunci API | uji manual 10a |
