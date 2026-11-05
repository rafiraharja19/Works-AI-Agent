# Inventaris temuan N14b-1 s.d. N14b-39 (gerbang §3.6)

- Status: menunggu pemilik
- Diperbarui: 2026-11-06 (sesi inventaris, Haiku 5.5)
- Branch / worktree: claude/practical-jennings-5ebb68 di `D:\VSCode\Works-AI-Agent\.claude\worktrees\practical-jennings-5ebb68`
- Langkah terakhir selesai: tabel 39 baris disusun dari sumber dan cek kode (grep, tanpa ubah kode)
- Langkah berikutnya: pemilik memutuskan status MENGGANTUNG dan TIDAK PASTI di bagian akhir
- Menunggu: keputusan pemilik
- Rencana disetujui: tidak ada (dokumen ini inventaris, bukan rencana)
- Bahan: `docs/design/rencana-14b.md`, `docs/design/rencana-revisi-audit-14b.md`, `docs/status/fase-14b.md`, `docs/status/serah-terima-2026-11-04.md`, `docs/status/komparasi/*.md`, `docs/status/tinjauan-keamanan-14b-10b-webapp.md`, `docs/status/audit-14b-*.md`, `git log origin/main --grep="N14b-<n>"`
- Aturan khusus alur: hanya baca dan tulis dokumen ini; kode tidak diubah

## Cara membaca

- **SELESAI**: ada PR atau commit di `origin/main`, dan bukti kode (berkas/simbol) ditemukan.
- **DITUTUP tanpa kode**: pemilik memutuskan tanpa pekerjaan kode.
- **DIPINDAH ke 14b.x**: ada lokasi di `rencana-14b.md` atau `rencana-revisi-audit-14b.md` (baris disebut) dan kode belum berubah.
- **MENGGANTUNG**: temuan terbuka atau keputusan ada, kode belum menyelesaikan, dan tidak ada baris sub-fase mendatang yang menampung.
- **TIDAK PASTI**: sumber bertentangan atau bukti kurang. Alasan ditulis di bagian akhir.
- Nomor `N14b-` dipakai per laporan. `N14b-24/25` di `komparasi/14b-6.md` lama sudah diganti N14b-35/36 (commit `04f08cf`); baris di bawah memakai nomor yang sudah dikoreksi.

## Tabel

| ID | Asal (laporan/sub-fase) | Isi singkat | Keputusan pemilik (kutipan ringkas + sumber) | Status | Bukti |
|---|---|---|---|---|---|
| N14b-1 | B2a, kartu izin dimuat ulang (`rencana-14b.md` baris 340; `komparasi/14b-B2.md` baris 15) | Muat ulang mode tree membuang `diff`, memotong teks 4.000 karakter | Ditutup di B2a: `detail` dan `diff` disimpan utuh (`rencana-14b.md` baris 340) | SELESAI (81c7c3c, sudah di main) | `services/agent/test_decision_card.py` memuat tes muat ulang `detail`/`diff`/id |
| N14b-2 | 14b.10b, skrip inline web-app diblokir CSP Electron (`komparasi/14b-10b.md` baris 24; `tinjauan-keamanan-14b-10b-webapp.md`) | Widget web-app tidak menjalankan skrip inline di Electron | Pemilik 2026-11-03: pakai dokumen iframe terpisah, CSP aplikasi tidak dilonggarkan (`rencana-14b.md` baris 806) | DIPINDAH ke 14b.10d (`rencana-14b.md` baris 527–528) | `apps/desktop/src/csp.mjs` tanpa dokumen `webapp-frame.html`; hanya `chat-artifact-webapp-frame.test.tsx` di `apps/ui` |
| N14b-3 | 9f, `memory_search` berlabel "Searched" (`komparasi/9f.md` baris 42) | Grup pencarian memori perlu label "Recalled memories" | Tidak ada keputusan tertulis (hanya saran di laporan) | TIDAK PASTI (lihat daftar) | `apps/ui/src/lib/i18n.tsx:131` punya `act.recalled.some` = "Recalled memories"; commit penerapan tidak teridentifikasi |
| N14b-4 | B4f, frame `learning_update` tidak dikirim backend (`komparasi/14b-B4.md` baris 25, 68) | Klien tidak menerima frame `learning_update` | Pemilik 2026-11-04: kirim dari backend ke klien (`komparasi/14b-B4.md` baris 68) | SELESAI (5052ee7; merge PR 229, 72ca2b7) | `services/agent/learning_turn.py`; `services/agent/test_learned_on_message.py` |
| N14b-5 | 9f dan 9c, subagen/tugas/preferensi hilang setelah muat ulang (`komparasi/9f.md` baris 44; `9c.md` baris 20) | Data sesi hilang saat halaman dimuat ulang | Tidak ada keputusan; 9c hanya merujuk "butuh backend" | MENGGANTUNG | Tidak ada commit atau baris sub-fase; `refreshTreeMessages` hanya menjaga sampai muat ulang (`komparasi/9f.md` baris 15) |
| N14b-6 | 9f, redaksi ringkasan giliran dan footer beda dari mockup (`komparasi/9f.md` baris 45) | Huruf kapital, urutan, dan ikon berkas beda mockup | "Tinggal diputuskan" (`komparasi/9f.md` baris 45); belum ada keputusan | MENGGANTUNG | Belum ada commit; bersinggungan dengan keputusan 92 (`rencana-revisi-audit-14b.md` baris 24), tetapi keputusan itu tidak menyebut butir 6 |
| N14b-7 | 9f, pembatas goal di awal giliran, mockup di akhir (`komparasi/9f.md` baris 46) | Letak `GoalDivider` berbeda dari mockup | "Perlu keputusan letak" (`komparasi/9f.md` baris 46); belum ada keputusan | MENGGANTUNG | `apps/ui/src/components/activity/goal-divider.tsx` ada; letak tidak diperiksa ulang |
| N14b-8 | 14b.T, tiga bukti merah tidak pernah direproduksi (`komparasi/14b-T.md` baris 54) | M6.1, S7.1, P3.2 tanpa merah-lalu-hijau | "Perlu keputusan: cukup, atau tambah skenario" (`komparasi/14b-T.md` baris 54) | MENGGANTUNG | Belum ada keputusan atau baris sub-fase; `komparasi/14b-T.md` baris 43–47 mencatat "Belum dikerjakan" |
| N14b-9 | 14b.T, seed tanpa katalog ±143 item (`komparasi/14b-T.md` baris 55) | Halaman Catalog belum dijaga sapuan | Belum ada keputusan (`komparasi/14b-T.md` baris 45) | MENGGANTUNG | Isi `services/agent/test_seed_ui_audit.py` tidak diperiksa |
| N14b-10 | B2, pesan galat tool masih Indonesia (`komparasi/14b-B2.md` baris 48) | Galat tool sebagian Indonesia | Pemilik: dikerjakan (`komparasi/14b-B2.md` baris 62; PR 227) | SELESAI (PR 227, 20564da) | Gerbang `test_api_errors` diperluas (dicatat di `komparasi/14b-B2.md`; tidak diperiksa ulang) |
| N14b-11 | B2, literal "Setujui/Tolak" dan header Indonesia (`komparasi/14b-B2.md` baris 49) | Literal Indonesia tersisa di kartu lama | Pemilik: dihapus (`komparasi/14b-B2.md` baris 63; PR 227) | SELESAI (PR 227, 20564da) | `services/agent/approval_policy.py` menyebut "Setujui sesi ini" hanya di komentar dan docstring |
| N14b-12 | B3, pemakaian per pesan tidak ditampilkan (`komparasi/14b-B3.md` baris 44; `rencana-14b.md` baris 540) | Token, biaya, durasi, status akhir belum tampil di UI | Pemilik: tampilkan di Agentic Activity dan kartu Subagents; format diputuskan saat sub-fase; satu keputusan biaya dengan 10c PR 3 (`rencana-revisi-audit-14b.md` baris 24) | DIPINDAH ke 14b.10c PR 3 (`rencana-14b.md` baris 498–499); juga catatan 14b.9 baris 540 | Belum ada commit; `TurnSummary` tidak menampilkan token atau biaya (`apps/ui` tidak ditelusuri lebih jauh) |
| N14b-13 | B3, `source` artifact selalu `model:AI model` (`komparasi/14b-B3.md` baris 57, 87) | Skill/plugin tidak tercatat sebagai source | Perbaikan audit B3 (`komparasi/14b-B3.md` baris 87) | SELESAI (16e974d, sudah di main) | `services/agent/tools_skills.py` dan `services/agent/artifacts.py` (`note_source`) |
| N14b-14 | B3, ikon dan tint hanya untuk 2 dari 30 profil (`komparasi/14b-B3.md` baris 61, 99) | Profil subagen tanpa identitas visual | Pemilik: semua profil diberi ikon dan tint; 50 ikon bisa dipilih (`komparasi/14b-B3.md` baris 99) | DIPINDAH ke 14b.15 (`rencana-14b.md` baris 638, 647) | `services/agent/store/subagents.py:36` hanya 10 ikon; belum ada pemilih ikon |
| N14b-15 | B3, kolom pemakaian tidak ada di payload API (`komparasi/14b-B3.md` baris 79, 86) | UI tidak bisa membaca pemakaian per pesan | Harus dikerjakan bersama N14b-12 (`komparasi/14b-B3.md` baris 79) | SELESAI (16e974d) | `services/agent/store/rpc.py` memuat `final_status` di `conversation_active_path` |
| N14b-16 | B3, `cost_usd` kosong bila model tanpa harga (`komparasi/14b-B3.md` baris 80, 100) | Biaya tidak tampil bila harga belum diatur | Pemilik: tampil "$0" dengan keterangan "harga belum diatur" (`komparasi/14b-B3.md` baris 100) | DIPINDAH ke 10c PR 3 (`rencana-14b.md` baris 498–499) | Tidak ada teks "Price not set" atau "harga belum" di `apps/ui/src` |
| N14b-17 | B3, `used_tokens` tidak sama dengan `input_tokens` giliran (`komparasi/14b-B3.md` baris 81, 101) | Kartu Context mencampur dua angka | Pemilik: pisahkan dan tambah keterangan (`komparasi/14b-B3.md` baris 101) | DIPINDAH ke 14b.9 (catatan `rencana-14b.md` baris 420; tanpa baris tabel) | `apps/ui/src/components/inspector/context-card.tsx` masih memakai `used_tokens` saja |
| N14b-18 | B4, fase goal `judging` tidak sampai klien (`komparasi/14b-B4.md` baris 55, 69) | Pembatas goal macet di `judging` | Pemilik: samakan dengan hasil polling (`komparasi/14b-B4.md` baris 69) | SELESAI (5052ee7; merge PR 229, 72ca2b7) | `services/agent/learning_turn.py`; `services/agent/test_partial_text_pause.py` (tes terkait) |
| N14b-19 | B4, thinking Anthropic belum aktif (`komparasi/14b-B4.md` baris 56, 70) | Kartu reasoning tidak muncul bila Claude dipakai | Pemilik 2026-11-04: hapus janji "Anthropic" dari rencana B4c (`komparasi/14b-B4.md` baris 70) | DITUTUP tanpa kode (afa236f, e6c743d) | `rencana-14b.md` baris 372 mencatat penutupan |
| N14b-20 | B4, tes regresi `partial_text` belum ada (`komparasi/14b-B4.md` baris 57, 71) | Teks sebelum jeda perlu tes eksplisit | Pemilik: tes regresi (`komparasi/14b-B4.md` baris 71) | SELESAI (5052ee7) | `services/agent/test_partial_text_pause.py` (8 tes) |
| N14b-21 | 14b.6, primitif kontrol tidak dipakai; `<select>` asli (`komparasi/14b-6.md` baris 58, 97) | Adopsi kontrol Works belum dilakukan | Pemilik: dikerjakan sebagai 14b.17 (`komparasi/14b-6.md` baris 97) | SELESAI (14b.17, PR 232, 234–238, 244) | `NativeSelect` tidak ada di `apps/ui/src` kecuali tes; `rencana-14b.md` baris 718 |
| N14b-22 | 14b.6, perataan `i18n.tsx` belum punya fase (`komparasi/14b-6.md` baris 59, 98) | Lapisan i18n tanpa jadwal | Pemilik: 14b.18 (`komparasi/14b-6.md` baris 98) | DIPINDAH ke 14b.18 (`rencana-14b.md` baris 732) | `apps/ui/src/lib/i18n.tsx` masih ada; belum ada commit implementasi |
| N14b-23 | 14b.6, kebersihan token dan skala z (`komparasi/14b-6.md` baris 60, 99) | Kelas `composer-muted` tanpa token; z bawaan lolos tes | Pemilik: 14b.19 (`komparasi/14b-6.md` baris 99) | DIPINDAH ke 14b.19 (`rencana-14b.md` baris 748–766) | `composer-muted` tidak ada di `apps/ui/src/styles.css`; ±20 baris `z-<angka>` di `apps/ui/src` |
| N14b-24 | 14b.2, sidebar beda dari mockup (logo W, ikon +, kepadatan) (`komparasi/14b-2.md` baris 48, 63; `rencana-14b.md` baris 401) | Logo W, New chat, dan kepadatan 34/30 px belum sama mockup | Pemilik 2026-11-04: samakan dengan mockup (`komparasi/14b-2.md` baris 63) | MENGGANTUNG | Catatan `rencana-14b.md` baris 401 menulis "dikerjakan main chat", tanpa baris sub-fase; commit 01b0acb dan bc015d1 hanya dokumen |
| N14b-25 | 14b.2, ikon WhatsApp/Telegram generik (`komparasi/14b-2.md` baris 49, 64; `rencana-14b.md` baris 402) | Ikon kanal tidak memakai SVG buatan sendiri | Pemilik: buat SVG di `components/icons/` (`komparasi/14b-2.md` baris 64) | MENGGANTUNG | `apps/ui/src/components/icons/` tidak ada; catatan tanpa baris sub-fase |
| N14b-26 | 14b.2, menu Electron tidak dari registri (`komparasi/14b-2.md` baris 50, 65; `rencana-14b.md` baris 403) | Akselerator menu tetap, tidak dari `desktop-commands.ts` | Pemilik: bangun dari registri, termasuk Search dan Go to 1–4 (`komparasi/14b-2.md` baris 65) | MENGGANTUNG | `apps/desktop/src/app-menu.mjs` tidak mengimpor registri; akselerator tetap (baris 14–29). Irisan 2e (`rencana-14b.md`) sudah lewat |
| N14b-27 | R8, kartu rail tidak dibungkus `FeatureBoundary` (`komparasi/14b-5.md` baris 49, 64; `komparasi/R8.md` baris 9) | Satu kartu rusak menjatuhkan seluruh thread | Pemilik: buktikan dan kerjakan (`komparasi/14b-5.md` baris 64) | SELESAI (a0da1b9, PR 263; merge d7e03bd) | `komparasi/R8.md` ✅; tes `session-rail-boundary.test.tsx` disebut di sana |
| N14b-28 | 14b.5g, Collapse/Expand all tidak ada (`komparasi/14b-5.md` baris 50, 65) | Menu ⋯ tanpa collapse/expand aktivitas | Pemilik: kerjakan (`komparasi/14b-5.md` baris 65; `rencana-14b.md` baris 418) | SELESAI (59681a7; merge PR 233, 0f611e3) | `lib/activity-collapse.ts` dan `conversation-menu.tsx` (sesuai `komparasi/14b-5.md`) |
| N14b-29 | 14b.5, ikon Globe, Folder, Export tidak ada (`komparasi/14b-5.md` baris 51, 66; `rencana-14b.md` baris 425) | Bilah kanan atas tanpa Globe, Folder, Export | Pemilik: pakai usulan (Globe → Sources, Folder → Files, Export → dialog ekspor) (`rencana-14b.md` baris 425) | TIDAK PASTI (lihat daftar) | Ikon tidak ada di `chat-toolbar-actions.tsx`; R8 hanya menyisakan tempat kosong (`rencana-revisi-audit-14b.md` baris 44); rencana kerja ada di dokumen tindak lanjut 14b.5 di luar daftar sumber |
| N14b-30 | 14b.16 lanjut, polling todo 2 dtk (`komparasi/14b-16.md` baris 50) | Polling `todo` masih berjalan | Keputusan di commit 78f4233 "hapus polling todo"; tidak ada kutipan pemilik | SELESAI (78f4233, sudah di main) | `apps/ui/src/components/chat-todo-progress.tsx` tanpa `refetchInterval` |
| N14b-31 | 14b.16 lanjut, prop `awaitingAnswer` (`komparasi/14b-16.md` baris 51) | Prop masih dipakai `ChatComposer` | Keputusan di commit 78f4233 "kunci awaitingAnswer composer"; tidak ada kutipan pemilik | SELESAI (78f4233) | `awaitingAnswer` di `apps/ui/src` hanya di tes |
| N14b-32 | 14b.16, `PlanCard` hanya teks `pre-line` (`komparasi/14b-16.md` baris 52) | Langkah, berkas, risiko tidak terstruktur | Keputusan di commit 142d2c2 "kartu rencana terstruktur"; tidak ada kutipan pemilik | SELESAI (142d2c2) | `apps/ui/src/components/question-card/plan-structured.test.tsx`; `question-card.tsx` (data-testid `plan-card`) |
| N14b-33 | 14b.16, strip pemberitahuan di dock tidak ada (`komparasi/14b-16.md` baris 53) | Penempatan strip notifikasi | Keputusan di commit 142d2c2 (strip dock); tidak ada kutipan pemilik | SELESAI (142d2c2; digantikan DockHint a653af2 R-dock) | `apps/ui/src/lib/chat-notice.ts`, `chat-notice.tsx`; `chat-dock.tsx` |
| N14b-34 | 14b.16, detail kartu izin `<pre>` dan batas 40% (`komparasi/14b-16.md` baris 54) | Detail izin tidak memakai `CodeBlock`; batas tinggi tidak ada | Keputusan "opsi A" di commit f45c70e: semua opsi tampil, detail dibatasi `max(4.5rem, 40vh-12rem)` | SELESAI (f45c70e, 142d2c2) | `apps/ui/src/components/question-card/question-card.tsx:85` memuat batas 40vh |
| N14b-35 | 14b.6, tautan chat tema gelap 3,14:1 (`komparasi/14b-6.md` baris 86, 93; `serah-terima-2026-11-04.md` baris 74) | Tautan markdown `#0066D6` di atas `#1C1C1E` | Usul "masuk 14b.19" (`serah-terima-2026-11-04.md` baris 74); belum diputuskan | MENGGANTUNG | `apps/ui/src/components/chat-markdown.tsx:229` `[&_a]:text-primary` masih; `accent-link` (`styles.css:184`) belum dipakai tautan; 14b.19 tidak memuatnya |
| N14b-36 | 14b.6, scrollbar global menampilkan tombol panah (`komparasi/14b-6.md` baris 92; `serah-terima-2026-11-04.md` baris 75) | Tombol panah scrollbar terlihat di Electron | Usul "masuk 14b.19" (`serah-terima-2026-11-04.md` baris 75); belum diputuskan | TIDAK PASTI (lihat daftar) | `apps/ui/src/styles.css:702` `::-webkit-scrollbar-button { display: none }` sudah ada (commit 2c8d430, 2 Nov); audit 4 Nov masih melihat panah |
| N14b-37 | — | tidak dipakai | — | tidak dipakai | Tidak muncul di sumber mana pun |
| N14b-38 | — | tidak dipakai | — | tidak dipakai | Tidak muncul di sumber mana pun |
| N14b-39 | — | tidak dipakai | — | tidak dipakai | Tidak muncul di sumber mana pun |

## Daftar MENGGANTUNG

- **N14b-5**: data sesi (subagen, tugas, preferensi) hilang setelah muat ulang. Perlu keputusan dan kemungkinan perubahan backend.
- **N14b-6**: redaksi ringkasan giliran dan footer beda dari mockup. Keputusan belum diambil.
- **N14b-7**: letak pembatas goal. Keputusan belum diambil.
- **N14b-8**: tiga bukti merah (M6.1, S7.1, P3.2) belum direproduksi. Keputusan belum diambil.
- **N14b-9**: seed tanpa katalog ±143 item. Keputusan belum diambil.
- **N14b-24**: sidebar belum sama mockup. Pemilik sudah memutuskan, tidak ada baris sub-fase.
- **N14b-25**: ikon WhatsApp dan Telegram belum buatan sendiri. Pemilik sudah memutuskan, tidak ada baris sub-fase.
- **N14b-26**: menu Electron belum dari registri. Pemilik sudah memutuskan; baris 2e di 14b.2 sudah lewat dan tidak dikerjakan.
- **N14b-35**: kontras tautan tema gelap. Baru usulan, belum diputuskan, tidak ada baris.

## Daftar TIDAK PASTI

- **N14b-3**: label "Recalled memories" ada di `i18n.tsx:131`, tetapi saran laporan 9f tidak punya keputusan tertulis dan commit penerapan tidak teridentifikasi. Perlu pemilik: tutup atau tetap terbuka.
- **N14b-29**: keputusan pemilik ada (pakai usulan), tetapi rencana kerjanya berada di dokumen tindak lanjut 14b.5 yang tidak termasuk sumber inventaris. Perlu cek lokasi itu: DIPINDAH atau MENGGANTUNG.
- **N14b-36**: sumber bertentangan. Kode menyembunyikan panah sejak 2 Nov (2c8d430), tetapi audit 4 Nov (`komparasi/14b-6.md` baris 92) melihat panah di Electron. Perlu uji ulang di Electron.

## Catatan

- Tidak ada kode yang diubah. Pemeriksaan kode hanya `grep` singkat.
- Status PR 227, 229, 233, 263, 244 diambil dari `komparasi/*.md` dan pesan merge di `git log origin/main`, tidak dibuka satu per satu.
- Status SELESAI untuk N14b-10 dan N14b-11 bergantung pada laporan `komparasi/14b-B2.md` dan belum diverifikasi ulang per tes.
