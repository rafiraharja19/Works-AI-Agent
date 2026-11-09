# Perbaikan pasca-audit demo 14b (P0–P11)
- Status: berjalan
- Diperbarui: 2026-11-09 (main chat, Opus; batch 4B selesai)
- Branch / worktree: satu branch per sub-phase `fase-14b-<id>-<slug>` dari `origin/main`; P0.1 = `fase-14b-p0-1-dokumen` di `D:\VSCode\Works-p0-1-dokumen`
- Langkah terakhir selesai: batch 4B merge (PR 335–357: 5.1–5.8 dengan sisipan 5.1a, 5.3a, 5.7a–d, 5.8a/b, T3–T5)
- Langkah berikutnya: batch 4C [rencana-gelombang-4-pasca-audit.md](../design/rencana-gelombang-4-pasca-audit.md) (P6 isi rail 6.1–6.6), atas aba-aba pemilik
- Menunggu: tidak ada (batch 4C dimulai 2026-11-09: 6.1)
- Rencana disetujui: [docs/design/rencana-perbaikan-pasca-audit-14b.md](../design/rencana-perbaikan-pasca-audit-14b.md)
- Penugasan sesi (brief, model, PR): [penugasan/README.md](penugasan/README.md)
- Bahan: 11 foto + revisi pemilik (nomor N = foto N), audit A/B/C di rencana
- Aturan khusus alur: merge sendiri setelah CI hijau + gerbang sub-phase (K15, `gh pr merge --merge`); tanya pemilik untuk tiap keputusan visual yang tidak diatur mockup; DB nyata tidak disentuh

## Tabel sub-phase
Status: ☐ belum · ◐ berjalan · ☑ merge · ⏸ menunggu pemilik. Kolom "Beda tersisa" diisi dari gerbang 1.2.

| Id | Judul | Status | PR | Commit merge | Uji | Beda tersisa |
|---|---|---|---|---|---|---|
| 0.1 | Dokumen dasar | ◐ | | | | |
| 0.2 | Mockup kartu pertanyaan/izin | ☑ | [#293](https://github.com/rafiraharja19/Works-AI-Agent/pull/293) | 1eb675dd | docs/status/uji-14b/p0-2/ | menunggu persetujuan pemilik atas tampilan; keputusan pemilik: header Approval tetap 13px abu-abu (bukan 15/500); kode tampil seperti editor (nomor baris, tanpa garis antar baris), warna syntax per token, keadaan Approval (file edit) dengan diff merah/hijau |
| 0.3 | Mockup toolbar, menu ⋯, Environment | ☑ | [#303](https://github.com/rafiraharja19/Works-AI-Agent/pull/303) | 24a6014f | 16 keadaan × terang/gelap di `docs/status/uji-14b/p0-3/` | Baris Git digambar 2 baris (branch+pill+PR/CI; owner/repo di bawahnya) karena rail hanya 258px; keadaan "tanpa folder kerja" belum digambar (rencana diam) |
| 0.4 | Mockup Appearance + Notifications | ☑ | [#307](https://github.com/rafiraharja19/Works-AI-Agent/pull/307) | f5d5b518 | 20 PNG terang+gelap + pane penuh di docs/status/uji-14b/p0-4/ | Keputusan pemilik: Notifications di General, jam tenang dipertahankan, saklar global Telegram; tema kode dari foto rujukan 13–17 (docs/design/rujukan/tema-kode/); keadaan izin OS ditolak belum digambar |
| 0.5 | Lembar spesifikasi mockup | ☑ | [#312](https://github.com/rafiraharja19/Works-AI-Agent/pull/312) | ef08443c | tes determinisme 4/4; 12 berkas seksi + _root.md | docs/design/mockup-14b-spec/ |
| 1.1 | Tes interaksi ke CI | ☑ | [#296](https://github.com/rafiraharja19/Works-AI-Agent/pull/296) | e23d337 | CI ui-desktop SUCCESS: activity-interaksi 94/94, chat-16-lanjut 20/20; durasi tambahan ±12 menit (activity) + ±40 dtk (chat-16) per run PR | — |
| 1.2 | Gerbang kesesuaian mockup | ☑ | [#302](https://github.com/rafiraharja19/Works-AI-Agent/pull/302) | 199f2bf1 | `kartu-inline` (choice, approval) dan `sidebar-kanal` (all, whatsapp) jalan, terang+gelap, 1280/1712: docs/status/uji-14b/p1-2/ | Works sidebar belum punya grup/filter kanal (seed tanpa multi-kanal, 1.3); Works Answered/Expired/Cancelled belum ada (1.3); mockup dirender via Chrome/Edge headless + CDP, bukan Playwright (tidak terpasang) |
| 1.3 | Seed demo | ☑ | [#310](https://github.com/rafiraharja19/Works-AI-Agent/pull/310) | 7afcf411 | offline 0 gagal; demo Electron terang+gelap, docs/status/uji-14b/p1-3/ | Answered (pertanyaan) dan Cancelled belum bisa di-seed tanpa migrasi |
| T1 | Tes Electron goyah (gelombang 3) | ☑ | [#313](https://github.com/rafiraharja19/Works-AI-Agent/pull/313) | 76823a5e | lokal chat-16 10/10, activity 10/10 + 3/3 paralel; CI hijau 2× berturut | akar: klik tanpa menunggu kartu siap, Enter ganda, port debug acak, expires_at kartu izin dihitung saat skrip dimuat |
| T2 | Tes chat-16 goyah (setelah T1) | ☑ | [#324](https://github.com/rafiraharja19/Works-AI-Agent/pull/324) | 2ed1e90d | lokal 10/10, 9/9 (3×3), 32/32 di beban 8 paralel; CI hijau | akar: seed tanpa provider, `/` dialihkan ke `#/setup` saat backend lambat; tes menyetel `works.setup.skipped=1`; hanya berkas tes |
| 2.1 | Hapus chip + Reading mode (frontend) | ☑ | [#294](https://github.com/rafiraharja19/Works-AI-Agent/pull/294) | cbc39f0a | tsc bersih; vitest 1002 lulus; 1 gagal test-prism-language-map (modul Prism, tidak terkait) | event SSE chip diabaikan; tipe/SSE/store dibersihkan di 2.2 |
| 2.2 | Hapus chip (backend) | ☑ | [#305](https://github.com/rafiraharja19/Works-AI-Agent/pull/305) | 81f8af77 | tes offline backend, tsc bersih, vitest 149 berkas/1004 lulus | `follow_up_chips.py` dan SSE `follow_ups` dihapus; ekor store tinggal satu timer 20 dtk untuk explain_notes/learning_update; teks prompt "follow-up chips" diganti |
| 2.3 | Hapus ikon ↵ | ☑ | [#301](https://github.com/rafiraharja19/Works-AI-Agent/pull/301) | 188ab8cf | vitest composer-layout 8/8; vitest penuh 997 lulus, 7 gagal: 1 pra-ada (test-prism-language-map), 6 flaky di beban penuh yang lulus saat dijalankan ulang terpisah; composer-interaksi 52/52 (Electron); typecheck + lint 0 error | ikon dan `pr-7` dihapus; tes audit-14b-a-composer.mjs diperbarui tapi belum dijalankan (tidak masuk gerbang 2.3) |
| 2.4 | Mode di Environment | ☑ | [#300](https://github.com/rafiraharja19/Works-AI-Agent/pull/300) | eec1662e | tsc bersih; vitest 1003 lulus; 1 gagal test-prism-language-map (sama dengan 2.1, tidak terkait) | kartu Environment hanya Model; sumber mode tunggal ["work-mode"] |
| 2.5 | Scroll jawaban terakhir | ☑ | [#299](https://github.com/rafiraharja19/Works-AI-Agent/pull/299) | aba38800 | tsc bersih; vitest turn-spacer 4/4 (sisa gulir ≤1px, tanpa lompatan) | uji Electron nyata (terang+gelap, seed sementara) 30/30: docs/status/uji-14b/p2-5/ |
| 2.6 | Lebar sidebar | ☑ | [#299](https://github.com/rafiraharja19/Works-AI-Agent/pull/299) | aba38800 | tsc bersih; vitest chat-viewport 2/2: 1488→medium, 1712→wide + Electron nyata: sidebar 240 px, 1488→medium, 1712→wide (30/30 bersama 2.5) | — |
| 3.1 | Migrasi folder kerja (0070) | ☑ | [#295](https://github.com/rafiraharja19/Works-AI-Agent/pull/295) | 9fe2a18a | tes baru + suite hijau | |
| 3.2 | Aturan izin folder kerja | ☑ | [#304](https://github.com/rafiraharja19/Works-AI-Agent/pull/304) | d2e660a0 | tes matriks `test_work_folder_permissions_3_2.py` 13 kasus + suite offline | `inside_allowed` ikut menghitung folder kerja (Auto tanpa kartu di sana); `.env`/berkas rahasia di folder kerja tetap ditolak |
| 3.3 | cwd tool dari folder kerja | ☑ | [#308](https://github.com/rafiraharja19/Works-AI-Agent/pull/308) | 5c14f53c | offline 4837, 0 gagal | run_shell memakai folder kerja; execute_code/run_skill_script tidak diubah (sandbox Docker tanpa folder pengguna) |
| 3.4 | Chapters API (tanpa migrasi, opsi C) | ☑ | [#309](https://github.com/rafiraharja19/Works-AI-Agent/pull/309) | 30b96cc7 | test_b3_data + suite offline 0 gagal | Keputusan pemilik C (2026-11-07): tanpa migrasi 0071; tabel conversation_chapters (0064, 14b.B3c) dipakai; tambah GET daftar + PATCH rename |
| 3.5 | Info Git | ☑ | [#311](https://github.com/rafiraharja19/Works-AI-Agent/pull/311) | ca08673a | offline 4842, 0 gagal; test_git_info_3_5 9 tes | — |
| 3.6 | Ganti branch/worktree | ☑ | [#317](https://github.com/rafiraharja19/Works-AI-Agent/pull/317) | 4a6e4922 | 13 kasus tes (bersih/kotor/berjalan/nama jahat/worktree lain); suite offline 0 gagal | rute git/switch + git/worktree; sha kontrak rute diperbarui |
| 3.7 | GitHub connector + status PR | ☑ | [#321](https://github.com/rafiraharja19/Works-AI-Agent/pull/321) | 7c2a684f | backend CI hijau; tes MCP palsu (not_connected/tanpa PR/PR+CI/galat) | deteksi server GitHub pasang manual saja; entri katalog GitHub menunggu keputusan pemilik; belum diuji dengan server GitHub nyata |
| 3.7b | Entri katalog MCP GitHub (G4-1) | ☑ | [#329](https://github.com/rafiraharja19/Works-AI-Agent/pull/329) | 2331523d | offline 4877 (1 gagal regex pin diperbaiki di PR); CI hijau | server resmi `github/github-mcp-server` v2.1.0 via Docker, pin digest; `--read-only` + `--toolsets=pull_requests`; `read_tools` = list_pull_requests, pull_request_read; tinjauan keamanan disetujui pemilik; digest belum dicek pemilik; tanpa uji token/Docker nyata |
| 3.8 | API memunculkan browser | ☑ | [#318](https://github.com/rafiraharja19/Works-AI-Agent/pull/318) | c2ac4d58 | offline 4853, 0 gagal | 409 browser_disabled/browser_personal_mode (tidak menyalakan otomatis); uji manual demo belum |
| 3.9 | IPC folder/terminal/pilih folder | ☑ | [#315](https://github.com/rafiraharja19/Works-AI-Agent/pull/315) | 904bcc33 | unit desktop 59; uji Electron 15 OK; ui typecheck/lint/vitest hijau | tinjauan keamanan IPC di PR 315 (assertTrusted, validasi path di main, terminal tanpa interpolasi) |
| 4.1 | Token global (A1 fokus/tekan, hairline, radius, scrollbar) | ☑ | [#316](https://github.com/rafiraharja19/Works-AI-Agent/pull/316) | 5a274225 | uji Electron 12/12 terang+gelap; tsc bersih | Button/IconButton varian lain di 4.2 |
| 4.2 | IconButton | ☑ | [#328](https://github.com/rafiraharja19/Works-AI-Agent/pull/328) | 44cd6f02 | vitest 1024 lulus (1 prism pra-ada); IconButton 13 tes; Electron `p4-2-icon-button-interaksi` 6/6 terang+gelap; docs/status/uji-14b/p4-2/ | radius 8px (mockup 7px), diterima pemilik; sisi Works gerbang `chat-stream` belum otomatis |
| 4.3 | Switch | ☑ | [#327](https://github.com/rafiraharja19/Works-AI-Agent/pull/327) | 59599988 | vitest 1026 lulus (1 prism pra-ada); controls 43 tes | keputusan pemilik: ikut mockup (knob `#fff` token `--switch-knob`, trek mati `--border-strong`); kontras trek mati gelap ~1,85:1 (< WCAG 3:1) diterima; bawaan 36×20 → 32×18 mengubah ±20 pemakai |
| 4.4 | Menu | ☑ | [#331](https://github.com/rafiraharja19/Works-AI-Agent/pull/331) | e321fd78 | vitest 1031 lulus (1 prism pra-ada); tes keyboard baru | animasi buka masih `animate-in` (belum `lib/motion.ts`); submenu/centang/destruktif belum diatur mockup; di luar brief: `conversation-menu.tsx`, `side-chat-layout-menu.tsx` |
| 4.5 | Segmented control | ☑ | [#330](https://github.com/rafiraharja19/Works-AI-Agent/pull/330) | b962cb7e | vitest 1031 lulus (1 prism pra-ada); CI ui-desktop pertama gagal timeout CDP `activity-interaksi` (goyah, tidak terkait), ulang hijau | keputusan pemilik: gaya mockup untuk 9 pemakai lama (11px, ~20px, target klik < 24px); radius 6→4, 7/9→8; varian `inbox` belum dipakai; tanpa uji Electron |
| 4.6 | Kartu rail | ☑ | [#332](https://github.com/rafiraharja19/Works-AI-Agent/pull/332) | 20270762 | vitest 1029 lulus (1 prism pra-ada); Electron `p4-6-kartu-rail-interaksi` 14/14 terang+gelap; docs/status/uji-14b/p4-6/ | ikon Output `FileOutput` (keputusan pemilik; mockup diam); body pakai grid-rows 0fr→1fr, bukan max-height; gerbang sandingan `sidebar` belum dijalankan; `RailRow` untuk P6 |
| 4.7 | Konstanta motion (A2) | ☑ | [#320](https://github.com/rafiraharja19/Works-AI-Agent/pull/320) | d232bda5 | tes UI + `motion.test.ts`; tsc, eslint bersih | uji Electron/visual tidak dijalankan |
| 4.8 | Skala z-index + composer-muted (A3) | ☑ | [#322](https://github.com/rafiraharja19/Works-AI-Agent/pull/322) | dbd1e83b | uji Electron `p4-8-z-interaksi` 20/20 terang+gelap; tes token | menu (100) di atas modal (90) dan rail = sidechat (40) demi tumpukan lama |
| 5.1 | Wadah sidebar dan rail | ☑ | [#335](https://github.com/rafiraharja19/Works-AI-Agent/pull/335) | 143d2457 | Electron terang+gelap; CI hijau | mockup tombol lipat dan badge rail menyusul di 5.1a |
| 5.1a | Mockup tombol lipat + badge rail | ☑ | [#336](https://github.com/rafiraharja19/Works-AI-Agent/pull/336) | d75ee65e | PNG gerbang `sidebar` | varian B dan opsi 1 dipilih pemilik |
| 5.2 | Baris nav sidebar | ☑ | [#341](https://github.com/rafiraharja19/Works-AI-Agent/pull/341) | c2216437 | vitest 1047 (1 prism lama); Electron 20/20 | badge `bg-primary` #0066d6 vs mockup #0a84ff; radius logo 8; sandingan gerbang manual |
| 5.3 | Recents dan grup | ☑ | [#350](https://github.com/rafiraharja19/Works-AI-Agent/pull/350) | 3073d762 | vitest 1053/1054; Electron 24/24 | mode satu kanal rata 10px (5.3a A) |
| 5.3a | Mockup Recents satu kanal | ☑ | [#352](https://github.com/rafiraharja19/Works-AI-Agent/pull/352) | 78fa5eaa | PNG `sidebar-kanal` | varian A dipilih pemilik |
| 5.4 | Filter kanal | ☑ | [#353](https://github.com/rafiraharja19/Works-AI-Agent/pull/353) | 5a47324c | Electron 33/33; CI hijau setelah T5 | filter sticky (keputusan pemilik; mockup diam); label 11px `text-caption` |
| 5.5 | Baris riwayat terpilih + titik status | ☑ | [#357](https://github.com/rafiraharja19/Works-AI-Agent/pull/357) | 0bfc9f61 | vitest 1067; Electron 20/20 | gerbang `sidebar-kanal` belum punya keadaan titik; 'waiting for you' = `awaiting_input` |
| 5.6 | Toolbar halaman chat | ☑ | [#339](https://github.com/rafiraharja19/Works-AI-Agent/pull/339) | bf12e05c | Electron terang+gelap; CI hijau | judul 500 (token `--text-toolbar-title`); label mode istilah Works |
| 5.7 | Isi menu ⋯ + Run in background (S4) | ☑ | [#344](https://github.com/rafiraharja19/Works-AI-Agent/pull/344) | ad1f68bc | vitest 1066; Electron 24/24 | Chapters tidak dirender sampai 7.7; toast kanan bawah (5.7d A) |
| 5.7a | Mockup Run in background | ☑ | [#345](https://github.com/rafiraharja19/Works-AI-Agent/pull/345) | 9269b986 | PNG `side-chat` | varian B dipilih pemilik |
| 5.7b | Desain giliran ke latar | ☑ | [#346](https://github.com/rafiraharja19/Works-AI-Agent/pull/346) | 88d158c3 | `test_docs_sync` | Opsi A; kind `bg`; sambung otomatis; 409 busy |
| 5.7c S1 | Backend adopsi | ☑ | [#348](https://github.com/rafiraharja19/Works-AI-Agent/pull/348) | ccae64b1 | offline 4887 / 0 gagal | cancel parsial hanya diuji sebatas `manager.stop` |
| 5.7c S2 | Penjaga giliran ganda (409) | ☑ | [#347](https://github.com/rafiraharja19/Works-AI-Agent/pull/347) | a9aad2ac | offline 4880 / 0 gagal | resume sengaja tanpa penjaga |
| 5.7c S3 | Store UI | ☑ | [#351](https://github.com/rafiraharja19/Works-AI-Agent/pull/351) | 779e9e6b | vitest 1059; 9 tes baru | polling status 4 dtk maks 20 mnt; teks belum i18n |
| 5.7c S5 | Dokumen ARCHITECTURE | ☑ | [#356](https://github.com/rafiraharja19/Works-AI-Agent/pull/356) | a5ef19ed | `test_docs_sync` 4/4 | di §4 Runtime |
| 5.7d | Mockup posisi toast | ☑ | [#354](https://github.com/rafiraharja19/Works-AI-Agent/pull/354) | 43aa8c0d | PNG `side-chat` | kanan bawah dipilih pemilik |
| 5.8 | Area chat, rail melayang, side chat | ☑ | [#337](https://github.com/rafiraharja19/Works-AI-Agent/pull/337) | 67245329 | Electron terang+gelap; CI hijau | keadaan sempit menyusul di 5.8a/b |
| 5.8a | Mockup layar sempit | ☑ | [#338](https://github.com/rafiraharja19/Works-AI-Agent/pull/338) | 50903e7b | PNG `side-chat` | 1280+Expand rail tutup otomatis; <1280 overlay |
| 5.8b | Layar sempit: tutup otomatis + overlay | ☑ | [#343](https://github.com/rafiraharja19/Works-AI-Agent/pull/343) | e13d48a9 | Electron 124/124; side-chat 122/124 | tes Move→Left usang; `developer-section.tsx` masih `rounded-card`; radius panel 12 |
| T3 | Tes supervisor goyah | ☑ | [#340](https://github.com/rafiraharja19/Works-AI-Agent/pull/340) | c2f3748f | 10/10 + 10/10 beban | — |
| T4 | Suite offline: penjaga per tes | ☑ | [#349](https://github.com/rafiraharja19/Works-AI-Agent/pull/349) | abf79a8c | offline 3× 0 gagal | durasi suite bergantung beban mesin (7,6–20,3 mnt) |
| T5 | Tes UI goyah (asyncUtilTimeout 5000) | ☑ | [#355](https://github.com/rafiraharja19/Works-AI-Agent/pull/355) | 500c4069 | vitest 5× + 5× beban; activity 3× 94/94 | bukti tidak langsung; worker vitest timeout di beban ekstrem; activity 13+ mnt |
| 6.1–6.6 | Isi rail | ☐ | | | | |
| 7.1–7.11 | Kolom chat | ☐ | | | | |
| 8.1–8.5 | Settings + Inbox | ☐ | | | | |
| 9.0–9.n | Appearance + Notifications (14b.21) | ☐ | | | | |
| 10.1–10.8 | Backlog non-UI | ☐ | | | | |
| 11.1–11.3 | Gerbang akhir | ☐ | | | | |

## Catatan
- Keputusan pemilik K1–K17 ada di rencana. Kata per kata yang penting:
  - Folder kerja: "Buat Tombol Folder bisa memilih di Area Disk C dan D. Sehingga environtment bisa dipindah-pindah. Bisa mengakses diluar folder environtment juga, tetapi meminta izin. Mode auto tidak perlu meminta izin untuk melakukan aksi didalam folder environtment". Lalu: semua drive lokal; Allow once + for this chat; folder kerja + folder izin = dalam.
  - Environment: "Buat agar kartu environtment dapat menampilkan Branch atau keterangan worktree git hub. Sehingga nantinya chat bisa mengerjakan tugas github dan terhubung dengan MCP Github."
  - Susunan rencana: "semua phase dan sub phase cukup kecil untuk dikerjakan sonnet medium/high … dikerjakan urut dari dasar sampai ke permukaan … jika perubahan menyangkut UI, bisa diberikan acuan visual … Jika menyangkut backend berikan acuan logika berfikir".
- P0.1 juga menyalin `rencana-audit-14b-paralel.md` dan `rencana-demo-semua.md` dari branch `claude/fase-14b-works-lanjutan-15334e` ke main, supaya rujukan di `audit-14b-{a,b,c}.md` valid.
- Amandemen A1–A6 (2026-11-06, bersama [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md)): fokus/tekan ikut mockup di 4.1, 4.7 motion, 4.8 skala z + composer-muted, 3.9 = PathPicker 14b.14a, 7.11 menu tata letak side chat tetap.
