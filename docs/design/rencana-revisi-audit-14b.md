# Rencana revisi audit 14b (N14b-40 s.d. 94), versi 2

## Context
Audit retroaktif urutan 11–22 selesai (PR draf 247, 248, 249), dan pemilik sudah menjawab semua temuan (2026-11-04). Ini langkah (3) gerbang §3.6.

Aturan baru pemilik:
- Sekarang hanya dikerjakan revisi atas sub-fase yang **sudah selesai**, dan hanya bila areanya **tidak** disentuh sub-fase yang belum berjalan.
- Butir lain dipindah ke sub-fase tujuannya. Di sana keputusan 2026-11-04 dikomparasikan dengan rencana tertulis, dalam tabel yang diputuskan saat giliran sub-fase itu tiba.
- Setiap revisi dikunci dengan tes gerbang agar sub-fase berikutnya tidak bisa merusaknya tanpa CI merah.
- Masukan tetap: semua yang menyentuh Agentic Activity memakai satu design, satu perilaku, dan satu arah visual, mengikuti `mockup-14b.html` `#activity-stream` dan Claude.ai.

## Verifikasi pemilahan terhadap §7 `rencana-14b.md`
Pemilahan pemilik sesuai §7, dengan satu catatan kecil:
- **14b.12:** 12a `describeError`, 12c K9 dan toast, 12e skeleton/EmptyState/placeholder artifact/banner offline. Benar untuk 45, 61, 84, 56, dan bagian `describeError` dari 83.
- **14b.3:** 3a composer landing, 3b `SetupBanner`. Benar.
- **10c PR 3:** 10c-6 menyentuh `chat-actions.tsx`, menu ⋯ › Chapters. Benar untuk 46.
- **14b.15:** 15b menyentuh baris delegasi, 15c `SubagentAvatar`. Benar untuk 87 dan 88.
- **Folder kerja:** 14b.14 14a `PathPicker`/IPC dialog, 14b.4 4d akses luar folder. Benar.
- **Pemindahan lain:** 14b.8 8b motion, 14b.19 19a pemeriksa token, 14b.R R-a sapuan, dan 14b.18 i18n semuanya benar.
- **N14b-41:** yang dimaksud adalah popover Explain dari `chat-explain-markers.tsx` (14b.5), bukan `AiExplainPopover` yang dihapus di 42. Keduanya tidak bertabrakan.

**Koreksi pemilahan (disetujui pemilik 2026-11-04):**
1. **44, bagian pesan timeout** ("Took longer than 15 min") pindah ke 14b.12, satu keluarga dengan 84 dan K9. "Thinking…", "Thought for Ns", dan kursor 2 px tetap dikerjakan sekarang.
2. **92 tidak dikerjakan sekarang.** Rencana tetap mengikuti N14b-12 dan N14b-16: `TurnSummary` menampilkan token, biaya, dan durasi, termasuk "$0" bila harga belum diatur. Keputusan 92 ("cukup Worked for 4.2s"), N14b-12, N14b-16, dan tooltip biaya 46 masuk satu tabel komparasi di 10c PR 3, supaya biaya dan ringkasan diputuskan sekali. `TurnSummary` tidak disentuh di gelombang ini.

## A. Dikerjakan sekarang: irisan
Setiap irisan bercabang dari `main` terbaru, memakai Sonnet medium kecuali disebut lain, dan berhenti di PR. Kolom **Gerbang** adalah kriteria selesai: tes atau skenario yang membuat CI merah bila perbaikannya dirusak. Polanya mengikuti `controls-gate.test.tsx` (14b.17g).

### Status penutupan (2026-11-05)
Semua irisan selesai dan merge ke main: R0 (PR 250), R11 (251), R4a (252), R4b (255), R1 (256), R4c (257), R-dock (259), R4d (260), R5 (261), R7 (254), R8 (263), R6 (264). Ada satu pengecualian pada gerbang R8/R7: sapuan penutup menemukan `side-chat-interaksi` gagal di main sejak R8; lihat `docs/status/komparasi/revisi-penutup.md`.

| Irisan | ID | Isi | Berkas utama | Gerbang |
|---|---|---|---|---|
| **R0** Dokumen | Semua | Isi kolom "Koreksi pemilik" di 12 laporan. Perbarui `apple-design.md`: §2.5 ukuran teks aktivitas = `--chat-body-size` sans; K1 "Reconnecting…" pindah ke kolom chat; token lebar tunggal; urutan toolbar; tanpa cincin fokus (53). Tulis **tabel komparasi** (bagian B) di rencana tiap sub-fase tujuan. Tambahkan baris "ikuti keputusan revisi R-x, jangan buat ulang" (bagian C). 52: rujukan `chat-composer-spec.md` diganti. | `docs/design/*`, `docs/status/komparasi/*` | `test_docs_sync` |
| **R11** Tes, harness, lampu | 50, 41, 89, 91, 90 (ukur) | 50: `Emulation.setFocusEmulationEnabled` di `activity-`, `composer-`, `side-chat-`, `switch-interaksi`, `ui-sweep`. 41: skenario Esc popover Explain (seed "I9 · Explain"). 89: skenario baris tugas latar. 91: tes interval 5 detik Changes; komentar usang di `lib/conversation-status.ts`; CSS `.conv-lamp--generating`. 90: ukur kontras titik waiting terang dan gelap; bila < 3:1, batas pudar naik ke 0,5 atau titik dibuat lebih terang di tema gelap. | `apps/desktop/test/*`, `styles.css` (blok lamp), `lib/conversation-status.ts`, tes inspector | Tes kontras lamp (nilai terhitung ≥ 3:1); harness lulus dengan emulasi fokus |
| **R4a** Backend urutan dan durasi | 80, 93, 44 | `ActivityTracker` menyimpan posisi sisip tiap item (offset teks atau indeks segmen), ikut dipersist di daftar `tool_activity`. Frame `reasoning` membawa durasi berpikir. `duration_ms` giliran dikirim ke klien. Tanpa migrasi; bila ternyata butuh migrasi, berhenti dan tanya. **Sonnet high.** | `services/agent/tool_activity.py`, `chat_pipeline/finalize.py`, `conversations.py` | Tes backend: posisi dan durasi ada di frame dan di riwayat |
| **R4b** Activity: accordion per aksi | 80, 83 (klik dan foldable), 69 | Grup dipecah narasi. Posisi direkam saat frame tiba (live) dan diambil dari R4a saat dimuat ulang. Tiap aksi menjadi item accordion sendiri seperti mockup: `<details>`, chevron, kartu rincian. Teks berukuran `--chat-body-size`, sans. Baris galat bisa diklik dan membuka kartu foldable; isi kalimatnya tetap seperti sekarang (`describeError` milik 14b.12). Komentar usang di `chat-message-item.tsx:55` dan `chat-actions.tsx:33` dihapus. **Sonnet high.** | `components/activity/*`, `chat-message-item.tsx`, `chat-bot-response.tsx`, `chat-store.ts`, `lib/activity/*` | `activity-gate.test.tsx`: narasi memutus grup; satu item `aria-expanded` per aksi; ukuran teks memakai token jawaban; baris galat bisa dibuka. Perluas `activity-interaksi.mjs`. |
| **R4c** Thinking dan reasoning | 44 (kecuali timeout), 81 | "Thinking…" sebelum token pertama. Kursor 2 px. Frame `reasoning` dibaca. Baris "Thought for Ns" foldable (ikon `Sparkles`), dengan desain yang sama dengan R4b. | `chat-sse.ts`, `chat-store.ts`, `activity/reasoning-row.tsx` (baru), `chat-bot-response.tsx` | Gerbang R4b diperluas: reasoning tampil dan bisa dilipat; kursor hanya saat streaming |
| **R4d** Status giliran dan store | 86, 93, 85, 49 | 86: "Reconnecting…" menjadi baris aktivitas di kolom chat, setelah jawaban sebelumnya; jalur header lama dihapus. 93: durasi grup dan durasi giliran memakai angka backend sebagai satu-satunya sumber. Isi dan susunan `TurnSummary` tidak diubah (milik 10c PR 3). 85: `task_status` tak dikenal menutup giliran dengan aman. 49: id daftar tidak di-bump per baris; baris yang berubah setelah permintaan dimulai digabungkan ke hasil daftar. | `activity-stream-header.tsx`, `turn-summary.tsx`, `chat-store.ts`, `lib/activity/run-state.ts` | Tes store: daftar tidak dibuang saat ada pembaruan baris di tengah pemuatan; `task_status` tak dikenal → `streaming: false`. Skenario reconnect di `activity-interaksi.mjs`. |
| **R1** Pembersihan | 42, 48 | Hapus `ai-explain-popover.tsx` dan provider di `routes/chat.tsx:610-666`. Hapus `ai-label.tsx` dan pemakaiannya di `chat-markdown.tsx:513`. Hapus kunci i18n mati (`bot.compactBusy`, `bot.compactNothing`). | `routes/chat.tsx`, `chat-markdown.tsx` | `removed-modules.test.ts`: berkas dan impor itu tidak ada lagi |
| **R5** Blok konten | 62, 63, 64, 65, 66 | 62: gambar ukuran asli, tanpa potong, maksimal selebar kolom, rasio tetap, lightbox. Keadaan gambar gagal dibiarkan seperti sekarang (61 milik 14b.12). 63: cari ancestor tanpa `min-w-0` di komponen pesan atau markdown; bila harus di `routes/chat.tsx`, berhenti dan laporkan. 65: "No rows". 66: tabel markdown bergaya tabel terang. 64: options-card dengan "Show more" (pola `chat-artifact-recipe.tsx`), tinggi dibatasi, dan gulir. | `chat-artifact-card.tsx`, `chat-artifact-image.tsx`, `chat-artifact-table.tsx`, `chat-markdown.tsx`, `chat-artifact-options-card.tsx` | `content-blocks-gate.test.tsx` (tanpa `object-cover` di gambar chat, pesan kosong, kelas tabel, lipatan options). Skenario Electron W1: `scrollWidth == clientWidth` pada `[data-page-scroll]`. |
| **R-dock** Pil Waiting | 82 | Satu komponen `DockHint`, diturunkan dari pil `chat.tsx:653-658`. "Waiting for you" tampil di atas composer, di bawah kartu tanya. Chip duplikat `chat-dock.tsx:47-57` dihapus. `DockHint` disiapkan agar bisa dipakai ulang 56 di 14b.12. | `routes/chat.tsx`, `chat-dock.tsx`, `components/dock-hint.tsx` (baru) | Tes urutan dock: kartu tanya → pil → composer, satu pil saja. Skenario Electron. |
| **R7** Side chat chrome | 68, 70 | 68: scrollbar strip tab disembunyikan; tab bisa digeser dengan roda dan klik-tahan-geser; tepi diberi fade. 70: mode float memakai `--shadow-window`, latar tidak diredupkan. | `chat-side-chat.tsx` (strip tab), `side-chat-layout.tsx` (float) | Tes: strip tab tanpa scrollbar terlihat dan menggulir dengan wheel; float memakai token bayangan |
| **R8** Toolbar dan rail | 67 (Session Rail, Side chat, ⋯), 60, N14b-27 | Ekstrak `chat-toolbar-actions.tsx`, urutan Session Rail · Side chat · ⋯, dengan tempat kosong yang rapi untuk Globe/Terminal/Folder nanti. 60: kartu Output di session rail memakai `ChatFileResult` untuk berkas buatan agen. Selidiki sumber data (`ai-generated/`, artefak, `FilesCard` bagian generated) dan hindari daftar ganda dengan `FilesCard`; bila butuh endpoint baru atau migrasi, berhenti dan tanya. N14b-27: `FeatureBoundary` per kartu rail (rencana `rencana-14b-5-tindak-lanjut.md` §1). | `routes/chat.tsx` (toolbar dan rail), `components/chat-toolbar-actions.tsx` (baru), `components/inspector/*`, `chat-file-result.tsx` | Tes urutan toolbar; `session-rail-boundary.test.tsx` (bukti di `docs/status/komparasi/bukti/14b-5-n14b-27.test.tsx.txt`); tes kartu Output |
| **R6** Composer dan lebar | 43 (kecuali landing), 47/55, 51, 54 | 43: satu token `--chat-column-width` untuk pesan, dock, goal bar, todo bar, composer chat, dan prosa. Landing tetap untuk 14b.3. 47/55: `SideComposer` dihapus dan diganti `ChatComposer variant="side"`; ukuran teks sama; bubble 80% di keduanya; pada split kiri/kanan, tepi atas dan bawah kedua composer sejajar. 51: `pending-model.ts` disimpan di `sessionStorage`. 54: hover tombol kontrol composer mengikuti `Button`. | `chat-composer.tsx`, `chat-side-composer.tsx` (hapus), `chat-side-chat.tsx`, `side-chat-layout.tsx`, `styles.css` (token), `chat-dock.tsx`, `chat-goal-bar.tsx`, `chat-todo-progress.tsx`, `routes/chat.tsx`, `pending-model.ts` | `chat-width-gate.test.tsx`: tanpa `max-w-3xl` atau `max-w-[768px]` di berkas chat selain token; `SideComposer` tidak ada; bubble 80%. Skenario Electron split kiri dan kanan: selisih tepi atas dan bawah ≤ 1 px. |

### Ketergantungan dan paralel (dicek per berkas)
- **W0:**
  - Prasyarat dikerjakan lebih dulu: merge PR 247, 248, 249; 14b.16 lanjut (push, PR, CI, merge); PR 233 (update-branch, merge).
  - Bersamaan: **R0**, **R11**, **R4a**.
  - Berkasnya terpisah: dokumen, harness dan blok lamp, backend. R11 tidak menyentuh `routes/chat.tsx`.
- **W1** (setelah prasyarat W0 merge): **R1**, **R7**, **R4b** (butuh R4a dan PR 233).
- **W2:**
  - **R5** setelah R1, karena `chat-markdown.tsx`.
  - **R-dock** setelah R1, karena `routes/chat.tsx`.
  - **R4c** setelah R4b.
- **W3:** **R8** setelah R-dock (`routes/chat.tsx`); **R4d** setelah R4c (`chat-store.ts`).
- **W4:** **R6** setelah R7, R8, dan R-dock (`routes/chat.tsx`, `chat-dock.tsx`, berkas side chat).
- **Bentrok yang dihindari:**
  - Berkas `routes/chat.tsx` berurutan R1 → R-dock → R8 → R6.
  - `chat-store.ts` berurutan R4b → R4c → R4d.
  - Berkas side chat berurutan R7 → R6.
  - Pada `i18n.tsx` dan `styles.css`, setiap irisan hanya mengubah blok fiturnya sendiri.
- Paling banyak 4 sesi bersamaan. CI semua PR diperiksa paralel.

## B. Dipindah: tabel komparasi yang ditulis R0
Format di rencana tiap sub-fase tujuan:

`ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir (kosong)`

Tabel ini dibahas saat giliran sub-fase tiba, dengan keadaan kode terbaru.

| Sub-fase tujuan | ID dan konflik yang wajib masuk tabel |
|---|---|
| **14b.12** | 45 vs K9 (satu kartu untuk semua peringatan, padahal K9 membedakan kotak di bawah jawaban, toast, dan banner offline 12e); peringatan Auto ke `app_settings`; 61 vs 12e (placeholder artifact hilang); 84 vs 12a; 56 vs 12c (kebijakan toast; pakai `DockHint` dari R-dock); 83 bagian `describeError` vs 12a; 44 pesan timeout "Took longer than 15 min"; 86 "Reconnecting…" di kolom chat vs banner offline 12e |
| **14b.3** | 43 composer landing vs 3a (composer di tengah lalu turun); `SetupBanner` vs 3b (membuka Settings › Models & keys) dan desain kartu 45 |
| **10c PR 3** | 46 hover-only vs aturan 10a-4 "jawaban terakhir selalu tampil"; menu ⋯ (Read aloud) vs ⋯ › Chapters di 10c-6; Pin as chapter; **satu keputusan biaya dan ringkasan:** tooltip biaya 46, N14b-12 dan N14b-16 (`TurnSummary` dengan token, biaya, durasi, dan "$0"; rencana tertulis), serta 92 ("cukup Worked for 4.2s" bila grup ada) |
| **14b.15** | 88 "ikon robot, ikuti §7" vs 15c dan N14b-14 (avatar ikon dan tint per profil, 50 ikon); 87 vs 15a dan 15b (kartu Subagen di rail, baris delegasi menyorot kartu) |
| **Baru: Folder kerja per percakapan** | 67 Globe (browser agen), Terminal (OS, `cd` folder kerja), Folder (file manager kecil) vs 14b.14 14a (IPC `PathPicker` dibatasi) dan 14b.4 4d (akses luar folder), `permissions.resolve_cwd`. Arsitektur dan migrasi diputuskan pemilik. |
| **14b.8** | 90 animasi pudar bergelombang pada judul saat dimintai input vs 8a dan 8b (konstanta motion, reduced motion) |
| **14b.19** | 40 tes daftar `--text-*` vs 19a (pemeriksa token) |
| **14b.R** | 57 sapuan bukti vs R-a |
| **14b.18** | 94 string Roll back vs 18b (codemod i18n) |

## C. Baris "ikuti keputusan revisi R-x, jangan buat ulang" (ditulis R0)
| Sub-fase | Baris |
|---|---|
| 14b.8 (8c virtualisasi) | Ikuti R4b, R4c, dan R4d: activity stream accordion per aksi, reasoning, dan baris status. |
| 14b.11 (11e Tasks › Activity) | Memakai kartu aktivitas hasil R4b. |
| 14b.4 4h | Collapsed/Expanded mengatur keadaan awal item accordion hasil R4b. |
| 10c PR 2 | Jendela side chat memakai `ChatComposer variant="side"` hasil R6. |
| *Tambahan dari saya:* 14b.15 15b | Baris delegasi mengikuti struktur baris R4b. |
| *Tambahan:* 14b.12 12e | Skeleton dan EmptyState di permukaan chat mengikuti R4b dan R5. Kartu peringatan diturunkan dari `ChatStreamStatus`. |
| *Tambahan:* 14b.19 19a | Token `composer-muted` diterapkan pada `ChatComposer` yang sudah digabung oleh R6. |
| *Tambahan:* 14b.3 3a | Composer landing memakai `ChatComposer` hasil R6; token lebar diputuskan di tabel 14b.3. |

## D. Ditutup
- 53: tanpa cincin fokus.

## Aturan setiap brief
- Rencana ini disalin ke `docs/design/rencana-revisi-audit-14b.md` di cabang main chat. Setiap brief merujuk berkas itu, menyebut ID, berkas, gerbang (kriteria selesai), dan titik henti.
- Desain activity stream: `mockup-14b.html` baris 791–938, dan Claude.ai.
- Uji Electron nyata, terang dan gelap, lebar 1280. Memakai harness `apps/desktop/test/`: `WORKS_DATA_DIR` sementara, port acak, emulasi fokus.
- UI: `typecheck`, `lint`, dan `test`. Suite backend dijalankan paralel di latar bila menyentuh `services/`.
- Laporan `docs/status/komparasi/R<n>.md` (format §3.5). Baris `fase-14b.md` ditulis sekali lewat PR dokumen di akhir.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit`, path eksplisit, dan push. PR dengan `--body-file`. Berhenti di PR; merge hanya dengan izin pemilik dan `--merge`.
- Jangan sentuh DB nyata, `D:\VSCode\TaskuBuddyWebDevelopment`, atau Supabase MCP.
- Butuh migrasi yang tidak disebut, atau irisan ternyata terlalu besar: berhenti dan minta main chat.

## Verifikasi oleh main chat
Untuk tiap PR:
- Diff hanya menyentuh berkas irisannya.
- Gerbang irisan ada dan gagal bila perbaikannya dibalik (diperiksa sekali, lokal).
- CI hijau.
- Laporan R<n> lengkap.
- Spot-check satu screenshot terhadap mockup.

Setelah semua irisan merge: sapuan `activity-interaksi`, `side-chat-interaksi`, dan `composer-interaksi` di `main`, lalu ringkasan untuk pemilik dan gerbang §3.6 dibuka.
