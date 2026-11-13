# Rencana perbaikan pasca-audit demo 14b (gabungan Perintah 1 + 2 + 3)

## Context
Pemilik menguji demo gerbang §3.6 (main 1e0c0e9) dan mengirim 11 revisi bernomor (nomor N = foto N) serta 3 temuan pribadi (semula ditulis 4; koreksi pemilik 2026-11-14). Temuannya:
- Banyak fitur mockup belum terpasang.
- Kartu pertanyaan dan kartu izin terlalu besar, tanpa separator, dan hierarkinya kurang pas.
- Beberapa PR dan rencana di luar Plan belum dikerjakan.

Rencana ini menggabungkan tiga perintah pemilik:
- Perintah 1: audit mockup terhadap main. Prioritas 1 mockup, prioritas 2 masukan pemilik.
- Perintah 2: audit PR di luar Plan.
- Perintah 3: pemecahan ke phase dan sub-phase kecil tanpa konflik.

Hasil akhirnya: Works sesuai `docs/design/mockup-14b.html` dan layak masuk gerbang §3.6.

Prinsip susunan (permintaan pemilik 2026-11-06):
1. Tiap sub-phase cukup kecil untuk Sonnet medium/high: 1–4 berkas inti, satu tujuan, kriteria selesai yang bisa diuji.
2. Urutan dari fondasi ke permukaan, supaya tidak ada yang dikerjakan dua kali. Urutannya: spesifikasi (mockup) → alat uji → pembersihan kode yang dihapus → backend/desktop → token dan komponen dasar UI → tata letak shell → isi kartu → kolom chat → Settings/Inbox → backlog → gerbang.
3. Tiap sub-phase UI membawa acuan visual: seksi mockup, selector, dan nilai CSS. Tiap sub-phase backend membawa urutan logika.

## Keputusan pemilik (2026-11-06)
| # | Topik | Keputusan |
|---|---|---|
| K1 | Separator kartu pertanyaan/izin | Mockup belum punya, jadi digambar dulu di mockup (0.2) |
| K2 | Pil "Works is waiting for your answer" | Dikembalikan, ikut mockup (membatalkan penghapusan di G4b) |
| K3 | Chip lanjutan | Chip statis DAN chip topik LLM dihapus: frontend, backend, dokumen |
| K4 | Teks baris activity | 13px, ikut mockup (membatalkan R4b) |
| K5 | Lokasi mockup | Diedit di main lewat branch + PR |
| K6 | Toolbar | Globe = munculkan browser Playwright yang dikendalikan CDP. Folder = buka folder kerja di File Explorer. Terminal = PowerShell `cd <folder kerja>` |
| K7 | PR 211 | Semua masuk, sebagai 14b.21; dependensi baru (Shiki) boleh |
| K8 | Backlog non-UI | 15.7 c–h, 21.7 bersih berkas, PR 127 katalog bertanda |
| K9 | Folder kerja | Per percakapan; kolom `conversations.work_folder` lewat migrasi |
| K10 | Batas folder kerja | Boleh di mana saja di semua drive lokal; drive jaringan/UNC ditolak |
| K11 | Izin | Folder kerja percakapan dan folder izin = "dalam". Di dalam berlaku aturan mode biasa (Auto tidak bertanya). Di luar selalu kartu izin: Allow once / Allow for this chat / Deny. Switch 4d tetap sebagai pengaman: bila mati, akses luar ditolak tanpa kartu. Bawaan switch = nyala untuk pengguna yang belum pernah mengaturnya |
| K12 | Tombol Folder | Klik membuka Explorer. Ganti folder lewat baris folder di kartu Environment (dialog pilih folder Windows) |
| K13 | Menu ⋯ | Side chat, Background tasks, Plan, Chapters, Set goal, Run in background, Compact, Keep computer awake (switch) / Export, Rename, Fork, Archive, New incognito chat. Reading mode dan Collapse/Expand all dihapus |
| K14 | Notifikasi | Inbox dan pane Notifications sama-sama ada. Inbox = item untuk diputuskan; Notifications = preferensi |
| K15 | Merge | Sesi boleh merge sendiri setelah CI hijau dan gerbang sub-phase lulus (izin tetap D2, `gh pr merge --merge`) |
| K16 | Baris Git di Environment | Di bawah baris folder: branch, label "worktree", owner/repo, PR terbuka + status CI. Klik membuka menu branch/worktree; memilih worktree mengganti folder kerja. Repo/branch masuk konteks agen. "Connect GitHub" bila MCP GitHub belum terpasang. Baris hilang bila bukan repo git |
| K17 | Chapters | Tabel baru `chapters` (migrasi) |

Konflik yang diselesaikan ikut mockup atau keputusan lama:
- **Revisi 2.** Pemilik meminta tombol Side chat di toolbar dipertahankan dan item menunya dihapus. Mockup menaruh Side chat hanya di menu ⋯ + `Ctrl ;`, dan K13 memuatnya di menu. Jadi yang dihapus tombol luar.
- **Revisi 3.** Chip hanya-saat-hover gugur karena semua chip dihapus (K3). Tombol Reading mode tetap dihapus.
- **Revisi 6.** Baris Mode di kartu Environment dihapus, karena mockup tidak punya. Mode tampil sebagai badge di samping judul toolbar dan di composer. Bug cache key juga diperbaiki.
- **Thumbs up/down di action row.** Tidak dipasang. Fitur ini dihapus oleh keputusan pemilik 14b.10a-4 (migrasi 0069), meski ada di satu seksi mockup.
- **Badge Inbox.** Ada dua gaya di mockup: solid di seksi `sidebar`, tinted di `sidebar-kanal` dan `inbox`. Dipakai tinted (`bg-accent` + `text-accent`), karena seksi yang lebih baru memakainya.
- **Session rail.** Ada dua versi di mockup: `sidebar` (rail menyisip 296px) dan `side-chat` v3 (rail melayang 258px). Dipakai v3 karena lebih baru dan sesuai Revisi 1. Isi kartu memakai seksi `sidebar`.

Koreksi catatan audit lama (sudah dicek ulang ke mockup):
- Kartu pertanyaan memang memakai galat inline "Choose an option first", bukan tombol nonaktif.
- Label izin di mockup adalah "Allow for this chat".
- Radius kartu activity 12px, bukan 8px.

## Amandemen 2026-11-06 (bersama rencana lanjutan)
Disetujui pemilik bersama [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md). Sudah dilebur ke sub-phase di bawah:
| # | Amandemen | Alasan |
|---|---|---|
| A1 | 4.1: fokus keyboard `:focus-visible { outline: 2px solid var(--border-accent); outline-offset: 2px }`; tombol `:active { transform: scale(.98) }`; hover tombol = latar `--surface-1` tanpa naik/membesar. Efek pop up 10e-3 dihapus; aturan "tanpa outline fokus" (O3) dicabut | L1: ikut mockup, termasuk WCAG 2.4.7 |
| A2 | 4.7 baru: konstanta motion (dari 14b.8a) | L4: fondasi sebelum UI |
| A3 | 4.8 baru: skala z-index + token composer-muted (dari 14b.19a/19b) | L4 |
| A4 | 3.9 sekaligus PathPicker 14b.14a | L4 |
| A5 | 7.11: menu tata letak side chat tetap; panel kanan 380px + Expand 640px jadi bawaan | L2 |
| A6 | 4.7 dan 4.8 jalan setelah 4.1 dan sebelum P5 | — |

## Aturan kerja tiap sub-phase
1. `git fetch origin`, lalu buat branch `fase-14b-<id>-<slug>` dari `origin/main` di worktree sendiri.
2. Isi brief: id sub-phase, berkas, acuan (seksi mockup + selector + nilai), logika, kriteria selesai, uji, dan titik berhenti. Untuk UI, brief menyertakan potongan lembar spesifikasi seksi mockup dari 0.5 (CSS + markup) dan perintah render PNG acuan (1.2). Jadi sesi tidak menebak.
3. Ubah hanya berkas di brief. Berkas lain yang ternyata perlu disentuh dicatat di PR. Bila lebih dari 2 berkas tambahan, sesi berhenti dan bertanya ke main chat.
4. Stage path eksplisit. Commit dengan `git -c user.name="RAFI RAHARJA" commit`. Python memakai LF.
5. Uji:
   - backend `run_offline_tests.py` (0 gagal) bila backend disentuh;
   - tes unit UI;
   - skrip interaksi Electron terkait, terang + gelap, dengan `WORKS_DATA_DIR` sementara. DB nyata tidak pernah disentuh.
6. Gerbang kesesuaian (1.2): screenshot Works dan mockup berdampingan untuk seksi terkait, di lebar 1280 dan 1712, terang dan gelap. Gambar dilampirkan di PR, dan beda yang tersisa dicatat.
7. PR, lalu CI hijau. Status dibaca sekali; merge hanya bila OPEN + MERGEABLE + semua SUCCESS. Merge dengan `gh pr merge --merge`.
8. Perbarui `docs/status/perbaikan-pasca-audit-14b.md` (baris sub-phase: PR, commit merge, hasil uji, beda tersisa). Commit di PR yang sama.
9. Titik berhenti (sesi bertanya ke main chat, lalu ke pemilik):
   - keputusan visual yang tidak diatur mockup;
   - keputusan keamanan atau migrasi di luar K9–K17;
   - data atau backend yang dibutuhkan ternyata belum ada;
   - tugas lebih besar dari brief.
10. Model:
    - Sonnet medium untuk UI ringan–sedang.
    - Sonnet high untuk backend, migrasi, keamanan, dan Electron berat.
    - Haiku (maksimal medium) untuk dokumen dan tugas mekanis.
    - Paling banyak 3 sesi Electron bersamaan.

## Peta warna mockup → Works (dipakai semua sub-phase UI)
| Mockup | Works | Catatan |
|---|---|---|
| `--surface-2` (#fff / #1c1c1e) | `bg-background` | latar kolom chat, kartu rail, menu, modal |
| `--surface-1` (#f2f2f7 / #2c2c2e) | `bg-surface` / `bg-card` | sidebar, hover, bubble user |
| `--surface-0` (#e5e5ea / #3a3a3c) | `bg-surface-2` | baris aktif, track segmented |
| `--border` 0.5px | utilitas hairline baru (4.1) | Works sekarang 1px |
| `--radius` 8px | token radius kontrol baru (4.1) | Works `rounded-lg` = 12px |
| `--text-secondary` / `--text-muted` | ditetapkan di tabel 4.1 | sesi 4.1 mengisi padanan pasti |

---

## P0 — Spesifikasi: dokumen dan mockup
Semua sub-phase P0 hanya menyentuh dokumen dan `docs/design/mockup-14b.html`.

### 0.1 Dokumen dasar — Haiku medium
- **Berkas:**
  - `docs/design/rencana-perbaikan-pasca-audit-14b.md`: salinan rencana ini.
  - `docs/status/perbaikan-pasca-audit-14b.md`: tabel semua sub-phase, kolom status/PR/commit/uji.
  - `docs/PLAN.md`: baris P0–P11; perbaiki baris 971 (20.3 sudah dibangun PR 148–151, bukan DITUNDA).
  - `docs/status/audit-14b-{a,b,c}.md`: rujukan ke berkas yang ada di main.
- **Selesai bila:** K1–K17 tercatat; tautan valid; PR 243 (aturan hapus worktree) di-merge bila masih mergeable dan CI hijau.

### 0.2 Mockup kartu pertanyaan dan izin — Sonnet medium
- **Berkas:** `docs/design/mockup-14b.html`, seksi `kartu-inline` (fungsi `shell`, `render`).
- **Yang digambar (K1):**
  - Separator `height:0.5px; background:var(--border); margin:10px -16px`, menempel penuh ke tepi kartu, di dua tempat:
    - di bawah baris header (`Approach · 1 of 2`, `Run command · Expires in 9:42`);
    - di atas baris tombol footer.
  - Kartu Approval: separator di bawah header dan di atas daftar opsi.
  - Hierarki (dari atas):
    - header 13px `--text-secondary`;
    - judul 15px/500 `--text-primary`;
    - deskripsi 13px `--text-secondary`;
    - opsi 14px dengan deskripsi 13px;
    - footer 13px.
  - Padding kartu 14px 16px. Tinggi kartu mengikuti isi (tanpa tinggi minimum). Jarak kartu ke teks di atasnya 4px, ke bawah 8px.
  - Keenam keadaan (Choice, Confirm, Approval, Answered, Expired, Cancelled) diperbarui. Answered dan Cancelled tetap baris tenang tanpa kartu.
- **Selesai bila:** keenam tab render di terang dan gelap; screenshot dikirim ke pemilik.

### 0.3 Mockup toolbar, menu ⋯, dan Environment — Sonnet medium
- **Berkas:** seksi `side-chat` (v3).
- **Toolbar `.tb`** (46px, gap 2, padding 0 10px, tanpa garis bawah):
  - Kiri: judul 13px/500, lalu badge Mode berupa pill 11px dengan padding 1px 8px dan radius 99px. Warna badge:
    - Ask: `--text-secondary`;
    - Plan: `--text-accent`;
    - Auto: `--text-warning`.
  - Kanan, berurutan, semuanya `.ib` 30px:
    - `ti-world` (Globe);
    - `ti-folder` (Folder);
    - `ti-terminal-2` (Terminal);
    - `ti-dots` (⋯);
    - `ti-layout-sidebar-right` (toggle rail), dengan `.dot` 6px `--text-warning` di top 5 / right 5 saat ada aktivitas berjalan.
- **Menu ⋯ `.menu`:**
  - Wadah: 250px, radius 12, padding 6.
  - Item `.mi`: padding 7px 8px, 13px, ikon 16px `--text-secondary`, `kbd` 11px muted di kanan.
  - Separator `.sep` 0.5px.
  - Isi sesuai K13, dengan ikon Tabler:
    - Side chat `ti-message-2` `Ctrl ;`
    - Background tasks `ti-player-play`
    - Plan `ti-list-check`
    - Chapters `ti-bookmark`
    - Set goal `ti-target`
    - Run in background `ti-arrow-bar-to-down`
    - Compact `ti-arrows-minimize`
    - Keep computer awake `ti-coffee` + switch `.tg`, subjudul "Only while this chat runs"
    - (separator) Export `ti-download`, Rename `ti-pencil`, Fork `ti-git-fork`, Archive `ti-archive`, New incognito chat `ti-spy`
- **Kartu Environment:**
  - Baris folder `.li`: `ti-folder` + nama folder terakhir + path muted ber-ellipsis, lalu tautan "Change…" 12px `--text-accent` di kanan.
  - Baris Git (K16): `ti-git-branch` + nama branch 12px `--text-primary`. Bila worktree, pill "worktree" 10px (`--surface-1`, radius 99). Lalu `owner/repo` muted. Di kanan: `#123` + titik CI 6px (hijau `--text-success`, merah `--text-danger`, berjalan `--text-accent` berdenyut).
  - Klik baris Git membuka popover 250px gaya `.menu` dengan dua kelompok:
    - "Branches": centang di branch aktif;
    - "Worktrees": path muted.
  - Keadaan belum terhubung: baris kedua "Connect GitHub" 12px `--text-accent`.
- **Selesai bila:** semua keadaan bisa dipilih lewat tombol `.ctl` di atas iframe; screenshot dikirim ke pemilik.

### 0.4 Mockup pane Appearance dan Notifications — Sonnet medium
- **Berkas:** seksi `settings`.
- **Isi:** butir 17a–17l dari PR 211 (kecuali 17j, duplikat 14b.12f) digambar sebagai pane memakai pola modal yang ada: `.card`, `.ch`, `.r`, `.tg`, `.chip`, `.note`.
- **Notifications (K14):** hanya preferensi (kanal, jenis, jam tenang). Item keputusan tetap di Inbox.
- **Selesai bila:** kedua pane ada di nav grup yang benar; screenshot dikirim ke pemilik.

### 0.5 Lembar spesifikasi mockup — Haiku medium
- **Berkas:**
  - `scripts/mockup-spec.mjs` (baru);
  - `docs/design/mockup-14b-spec/<id-seksi>.md` (hasil skrip, di-commit).
- **Logika:**
  1. Baca `mockup-14b.html`.
  2. Untuk tiap `<section id>`, dekode `srcdoc`.
  3. Ambil isi `<style>`, buang blok `:root` bersama.
  4. Ambil markup `<body>` sampai `<script>` pertama, dan fungsi render keadaan.
  5. Tulis satu berkas md per seksi dengan dua blok kode (css, html).
- **Selesai bila:** 12 berkas terbentuk. Menjalankan skrip dua kali memberi hasil identik (tes kecil membandingkan hash).

**Titik berhenti P0:** pemilik menyetujui screenshot 0.2–0.4. Sub-phase yang memakainya (5.6, 5.7, 6.1, 6.2, 7.2–7.4, P9) baru dimulai setelah itu.

---

## P1 — Alat uji (fondasi verifikasi)

### 1.1 Tes interaksi ke CI — Haiku medium
- **Berkas:** `apps/desktop/package.json`, `apps/desktop/scripts/test-all.mjs`, `.github/workflows/ci.yml` (job ui-desktop).
- **Logika:**
  1. Tambah script npm untuk `chat-16-lanjut-interaksi` (sekarang belum ada).
  2. Masukkan `activity-interaksi` dan `chat-16-lanjut-interaksi` ke `test-all.mjs`.
- **Selesai bila:** CI ui-desktop menjalankan keduanya dan hijau. Durasi tambahan dicatat.

### 1.2 Gerbang kesesuaian mockup — Sonnet medium
Dari PR 208, dikerjakan ulang; PR 208 ditutup dengan rujukan.
- **Berkas:** `apps/desktop/scripts/gerbang-mockup.mjs` (baru), `docs/design/gerbang-mockup.md` (tabel sub-phase → id seksi + keadaan).
- **Logika:**
  1. Argumen `--section <id> --state <nama> --widths 1280,1712 --themes light,dark`.
  2. Render mockup lewat Playwright: buka berkas, pilih tab keadaan lewat tombol `.ctl`/`.st`, screenshot iframe.
  3. Jalankan Works demo (`WORKS_DATA_DIR` sementara) ke keadaan yang sama lewat skrip langkah per seksi.
  4. Simpan pasangan PNG ke folder keluaran sementara, plus HTML berdampingan.
- **Selesai bila:** minimal seksi `kartu-inline` dan `sidebar-kanal` berjalan. Seksi lain ditambahkan oleh sub-phase yang memakainya.

### 1.3 Seed demo — Sonnet medium
- **Berkas:** `services/agent/scripts/.../seed_ui_audit.py --demo`, `seedDemo` di skrip demo desktop.
- **Isi:**
  - percakapan Starred;
  - jawaban dengan 5 sumber web (untuk Sources/sitasi);
  - folder demo berisi repo git sementara dengan 2 branch dan 1 worktree (untuk baris Git);
  - percakapan dengan subagen selesai dan berjalan;
  - satu pertanyaan, satu izin, satu jawaban Answered.
- **Selesai bila:** `npm run demo:semua -- --reset` menampilkan semua data itu. Data demo lama tidak dihapus (keputusan D1).

---

## P2 — Pembersihan dan bug (hapus dulu, sebelum restyle)

### 2.1 Hapus chip dan Reading mode di frontend (Revisi 3, 4) — Sonnet medium
- **Berkas:**
  - hapus `components/chat-follow-up-chips.tsx`, `lib/follow-up-chip-rules.ts`, `lib/follow-up-chip-compose.ts`;
  - ubah `chat-message-item.tsx`, `routes/chat.tsx`, i18n (baris 751-762, 868);
  - ubah `chat-actions.tsx:21,31-32,139`, `chat-bot-response.tsx:178-184`, menu ⋯ (item Reading mode).
- **Logika:**
  1. `git grep` semua rujukan chip dan reading mode.
  2. Hapus komponen beserta pemakaiannya.
  3. Bila Reading mode tidak punya pintu masuk lain (tombol, pintasan), hapus juga state dan stylenya.
  4. Frontend tetap mengabaikan event SSE chip, supaya backend lama tidak menjatuhkan UI sebelum 2.2 merge.
- **Selesai bila:** tidak ada rujukan tersisa (`git grep -i "follow.up.chip\|reading.mode"` bersih di `apps/ui`); tes unit hijau.

### 2.2 Hapus chip di backend (K3) — Sonnet high
- **Berkas:**
  - hapus `services/agent/follow_up_chips.py`, `test_follow_up_chips.py`;
  - ubah `chat_pipeline/stream_response.py:848-874`, `chat_pipeline/resume_response.py:405-424`, `request_context.py`, `explain_notes.py` (bagian chip saja);
  - ubah `apps/ui/src/lib/chat-sse.ts:186`, `chat/types.ts:58-60`, `chat-store.ts` (`FOLLOW_UP_TAIL_TIMEOUT_MS`);
  - ubah dokumen `services/agent/docs/*.md` yang menyebut chip.
- **Logika:**
  1. Hapus pemanggilan pembuat chip setelah jawaban selesai.
  2. Hapus event SSE dan tipe.
  3. Hapus penantian ekor 8 detik di store. Akhir giliran sekarang langsung saat event `done`.
  4. Sesuaikan tes yang menghitung panggilan provider (`test_provider_call_counter`, `test_stream_offload`, dan lainnya di daftar `git grep`). Jumlah panggilan berkurang satu.
- **Selesai bila:** tes offline 0 gagal; tidak ada rujukan tersisa; giliran chat di demo selesai tanpa jeda 8 detik.

### 2.3 Hapus ikon ↵ di composer (Revisi 5) — Haiku medium
- **Berkas:** `chat-composer.tsx:4,573,576-578` (ikon dan `pr-7`); tes `chat-composer-layout.test.tsx:94-96`, `composer-interaksi.mjs:194`, `audit-14b-a-composer.mjs:194`.
- **Selesai bila:** ikon hilang dari composer utama dan side chat; ketiga tes diperbarui dan hijau.

### 2.4 Mode di Environment (Revisi 6) — Haiku medium
- **Berkas:** `environment-card.tsx` (baris 11 dan baris Mode).
- **Logika:**
  1. Hapus baris Mode dari kartu Environment.
  2. Pastikan tidak ada lagi query `["conversation-mode"]`. Satu-satunya sumber mode adalah `["work-mode"]` (`chat-mode-picker.tsx:24,39`, `chat.tsx:190`).
- **Selesai bila:** `git grep conversation-mode` bersih; mengganti mode di composer langsung terlihat di semua tempat.

### 2.5 Scroll jawaban terakhir (Revisi 8) — Sonnet medium
- **Berkas:** `routes/chat.tsx` (370-450, 596-597).
- **Logika:**
  - Saat giliran baru, `alignTurnStart` memberi `minHeight = anchorTop + clientHeight`, supaya pesan user bisa naik ke atas layar. Spacer ini tidak pernah dikecilkan setelah jawaban selesai, sehingga ada ruang kosong di bawah jawaban terakhir.
  - Perbaikannya: saat `pending` berubah dari true ke false (giliran selesai), hitung `naturalHeight` (tinggi isi tanpa minHeight) dan `viewBottom = container.scrollTop + container.clientHeight - contentOffsetTop`.
  - Setel `turnMinHeight` ke `naturalHeight >= viewBottom ? undefined : viewBottom`. Pandangan tidak melompat, dan pengguna tidak bisa menggulir melewati layar saat ini.
  - Saat pengguna menggulir ke atas sampai bawah layar berada di atas `naturalHeight`, setel `turnMinHeight = undefined`.
  - `pb-16` tetap: jarak aman composer.
- **Selesai bila:** tes unit atau skrip interaksi membuktikan dua hal setelah jawaban selesai. Pertama, `scrollHeight - clientHeight - scrollTop` ≤ 1px di posisi akhir. Kedua, tidak ada lompatan scroll saat spacer dikecilkan.

### 2.6 Lebar sidebar — Haiku low
- **Berkas:** `routes/chat.tsx:94` `APP_SIDEBAR_PX` 208 → 240 (sama dengan lebar sidebar sebenarnya). Jalan setelah 2.5 (berkas sama).
- **Selesai bila:** `getViewportMode` di 1488 dan 1712px memberi mode yang sama dengan pengukuran nyata (tes unit).

---

## P3 — Fondasi backend dan desktop
Lajur backend. Jalan paralel dengan P4–P5 karena berkasnya berbeda.

### 3.1 Migrasi folder kerja (K9, K10) — Sonnet high
- **Berkas:** `store/migrations/0070_conversations_work_folder.sql`, modul store percakapan, router percakapan, `test_migration_upgrade.py` + tes baru.
- **Logika:**
  1. `ALTER TABLE conversations ADD COLUMN work_folder TEXT` (NULL = belum dipilih).
  2. `get_work_folder(cid)`: nilai kolom, atau folder izin readwrite pertama bila NULL, atau None bila tidak ada folder izin.
  3. `set_work_folder(cid, path)` memvalidasi berurutan:
     - string tidak kosong, tanpa `\x00`;
     - absolut;
     - bukan UNC (`\\server\...`) dan drive-nya lokal (`GetDriveTypeW` = FIXED atau REMOVABLE; jaringan ditolak);
     - folder ada;
     - bukan jalur terlarang (`permissions.forbidden_reason`);
     - setelah `realpath`, aturan yang sama diperiksa ulang (symlink/junction).
  4. Simpan dalam bentuk huruf asli (`_original_case`). Catat ke audit log.
  5. API: `GET/PUT /api/conversations/{id}/work-folder`.
- **Selesai bila:** tes migrasi naik dari 0069 ke 0070 pada salinan DB sementara; tes validasi (UNC, drive jaringan dengan mock, jalur terlarang, symlink keluar, folder tidak ada) semua ditolak dengan pesan jelas.

### 3.2 Aturan izin folder kerja (K11) — Sonnet high
- **Berkas:** `permissions.py`, `store/app_settings` (bawaan switch), tes izin.
- **Logika `resolve_path(path, access)`:**
  1. Validasi string seperti sekarang.
  2. Bila jalur ada di dalam folder izin dengan akses cukup, kembalikan (seperti sekarang).
  3. **Baru:** ambil `conversation_id` dari `run_context.current()`, lalu `get_work_folder`. Bila jalur ada di dalam folder kerja, kembalikan, dengan dua pengecualian:
     - bila `access == "readwrite"` dan jalur terlindungi, `PermissionDenied`;
     - bila jalur termasuk `forbidden_reason`, `PermissionDenied` (jalur terlarang tetap terlarang walau ada di dalam folder kerja).
  4. Bila switch 4d mati, `PermissionDenied` (seperti sekarang).
  5. Sisanya seperti sekarang: jalur terlarang ditolak; sudah di-grant (sekali/sesi) diizinkan; selain itu `OutsideFolder`, lalu kartu izin.
- **Bawaan switch:** `outside_access_enabled()` mengembalikan True bila kunci belum pernah disimpan. Nilai yang pernah disimpan pengguna tidak diubah.
- **Grant "Allow for this chat":** sudah ada (`grant_session`, di memori per percakapan). Tetap di memori; hilang saat aplikasi restart (tanpa izin permanen, K11).
- **Selesai bila:** tes matriks (dalam folder izin / dalam folder kerja / luar + switch nyala / luar + switch mati / terlarang di dalam folder kerja / `..` / junction / beda huruf) lulus. Catatan logika ditulis di `docs/ARCHITECTURE.md` bagian izin.

### 3.3 cwd tool dari folder kerja — Sonnet high
- **Berkas:** tool `run_shell`, `execute_code`, `run_skill_script` (lokasi lewat `git grep resolve_cwd`), tes tool.
- **Logika:** cwd bawaan tiap tool = `get_work_folder(cid)`. cwd eksplisit dari model tetap lewat `resolve_cwd`, yang kini menerima folder kerja (3.2). Tanpa folder kerja dan tanpa folder izin, tool gagal dengan pesan "Pilih folder kerja dulu".
- **Selesai bila:** tes membuktikan ketiga tool berjalan di folder kerja, dan mengganti folder kerja mengubah cwd giliran berikutnya.

### 3.4 Migrasi Chapters (K17) — Sonnet high
- **Berkas:** `store/migrations/0071_chapters.sql`, store chapters, router, tes.
- **Skema:** `chapters(id TEXT PK, conversation_id TEXT NOT NULL REFERENCES conversations ON DELETE CASCADE, message_id TEXT NOT NULL REFERENCES messages ON DELETE CASCADE, title TEXT NOT NULL, created_at TEXT NOT NULL)`, `UNIQUE(message_id)`, indeks `(conversation_id, created_at)`.
- **API:**
  - `GET /api/conversations/{id}/chapters`: urut sesuai urutan pesan.
  - `POST` dengan `{message_id, title?}`. Judul bawaan = 6 kata pertama pesan user di giliran itu.
  - `PATCH` untuk rename: 1–80 karakter, dipangkas.
  - `DELETE` untuk lepas pin.
- **Selesai bila:** tes CRUD; menghapus pesan atau percakapan ikut menghapus chapter; migrasi 0070 → 0071 lulus.

### 3.5 Info Git (K16, baca) — Sonnet medium
- **Berkas:** `worktrees.py` (pakai `inspect_repo`, `current_branch`, `list_worktrees`), router baru, prompt sistem/konteks agen, tes dengan repo sementara.
- **Logika:**
  1. Ambil folder kerja. Bila bukan repo, `null`.
  2. Kumpulkan:
     - `branch` (atau `detached@<sha7>`);
     - `is_worktree` (`git rev-parse --git-common-dir` ≠ `--git-dir`);
     - `repo` dari `remote.origin.url`, hanya bila host github.com; format `owner/name`; URL dengan kredensial dibersihkan;
     - `branches` (lokal, maks 50);
     - `worktrees`.
  3. Timeout tiap perintah git 3 detik. Cache 10 detik per folder.
  4. API: `GET /api/conversations/{id}/git`.
  5. Konteks agen: satu baris `Git: <owner/repo> @ <branch> (worktree)` ditambahkan ke konteks lingkungan bila ada.
- **Selesai bila:** tes repo biasa, worktree, detached, bukan repo, dan remote non-GitHub.

### 3.6 Ganti branch dan worktree — Sonnet high
- **Berkas:** `worktrees.py` (fungsi baru), router 3.5, tes.
- **Logika:**
  - **Pilih worktree:** path harus ada di `list_worktrees` repo yang sama. Lalu `set_work_folder` (3.1).
  - **Ganti branch:**
    1. Tolak bila ada giliran agen yang sedang berjalan di percakapan itu.
    2. `git status --porcelain`. Bila ada isi, tolak dengan pesan "Commit atau simpan perubahan dulu" (tanpa stash otomatis).
    3. Validasi nama branch dengan `git check-ref-format --branch` dan branch harus ada.
    4. `git switch -- <branch>`.
    5. Catat ke audit log.
- **Selesai bila:** tes bersih/kotor/sedang berjalan/nama jahat (`--force`, `../x`).

### 3.7 GitHub connector dan status PR — Sonnet high
- **Berkas:** `mcp_manager.py` (deteksi), router 3.5, tes dengan MCP palsu.
- **Logika:**
  1. Cari server MCP terpasang yang dikenali sebagai GitHub: id katalog GitHub, atau perintah/paket server GitHub resmi.
  2. Bila tidak ada, `{github:"not_connected", catalog_id}`. UI membuka pemasangan dari katalog connector; token lewat penyimpanan rahasia yang sudah ada.
  3. Bila ada dan `repo` + `branch` diketahui, panggil tool daftar PR dengan filter `head=<owner>:<branch>`, `state=open`. Ambil nomor, judul, dan URL, lalu status CI (combined status/check runs) bila tool tersedia.
  4. Cache 60 detik. Galat MCP menghasilkan `{github:"error"}`, tanpa menjatuhkan API.
- **Titik berhenti:** bila MCP GitHub di katalog tidak punya tool daftar PR atau status, sesi melapor dan bagian status CI ditunda.
- **Selesai bila:** tes not_connected / tanpa PR / PR + CI hijau / galat.

### 3.8 API memunculkan browser (K6) — Sonnet medium
- **Berkas:** modul browser Playwright/CDP yang ada (19.10b), router, tes.
- **Logika:** `POST /api/browser/show`:
  - bila sesi browser belum ada, buat dengan mode bawaan yang berlaku;
  - bawa jendela ke depan (CDP `Browser.setWindowBounds` / `Page.bringToFront`);
  - kembalikan `{started, mode}`.
- **Selesai bila:** tes dengan browser palsu; uji manual di demo.

### 3.9 IPC desktop: folder, terminal, pilih folder, PathPicker (K6, K12, 14b.14a) — Sonnet high
- **Amandemen A4:** sekaligus PathPicker 14b.14a. IPC `pickFolder`/`pickFile` dengan opsi terbatas (bukan argumen bebas), hanya mengembalikan jalur yang dipilih pengguna; komponen `components/ui/path-picker.tsx` dengan cadangan input teks di web/remote; tinjauan keamanan IPC dicatat di PR.
- **Berkas:** `apps/desktop` main + preload, tipe di `apps/ui`, tes desktop.
- **Logika:**
  - `openFolder(path)`: `shell.openPath(path)`. Path harus folder yang ada; selain itu galat.
  - `openTerminal(path)`: `spawn("powershell.exe", ["-NoExit", "-Command", "Set-Location -LiteralPath $env:WORKS_CWD"], {cwd: path, env: {...process.env, WORKS_CWD: path}, detached: true, shell: false})`. Path tidak pernah diinterpolasi ke string perintah.
  - `pickFolder(defaultPath)`: `dialog.showOpenDialog({properties: ["openDirectory"]})`. Hasilnya dikirim ke `PUT work-folder`, dan backend yang memvalidasi.
- **Selesai bila:** uji Electron membuka ketiganya pada folder sementara (terminal diverifikasi lewat proses anak, lalu ditutup). Tes path dengan `'`, `;`, `$` tidak bisa menjalankan perintah lain.

---

## P4 — Token dan komponen dasar UI
Wajib sebelum P5–P9.

### 4.1 Token global — Sonnet medium
- **Amandemen A1 (fokus dan tekan, ikut mockup):** `:focus-visible { outline: 2px solid var(--border-accent); outline-offset: 2px }` hanya untuk fokus keyboard (bukan klik mouse); tombol `:active { transform: scale(.98) }`; hover tombol = latar `--surface-1` tanpa naik/membesar. Hapus efek pop up 10e-3 dan aturan tanpa-outline (O3). Uji: Tab menampilkan ring di tombol, input, kartu opsi; klik mouse tidak.
- **Berkas:** `apps/ui/src/styles.css`, `docs/design/apple-design.md` (bagian token).
- **Isi:**
  - Utilitas hairline: `border-hairline` = 0.5px `--border`; varian `-strong`.
  - Token radius kontrol 8px.
  - Scrollbar tipis sesuai `.thin`:
    - lebar 8px, track transparan;
    - thumb `--border-strong` radius 8 dengan border 2px transparan;
    - hover thumb `--text-muted` (bukan biru, `styles.css:712`);
    - tanpa tombol.
  - Tabel padanan teks mockup → token Works ditulis di apple-design.md.
- **Selesai bila:** utilitas dipakai minimal di satu tempat dengan tes snapshot kelas; tidak ada perubahan warna lain.

### 4.2 IconButton — Sonnet medium
- **Berkas:** `components/ui/icon-button.tsx` (19, 22, 52, 55) + tesnya.
- **Acuan `.ib`:**
  - ukuran `toolbar` 30×30, radius 7, ikon 16–17px; ukuran `row` 28×28, ikon 15px;
  - warna `--text-secondary`;
  - hover dan `.on` = latar `--surface-1`, teks `--text-primary`;
  - tanpa lift/scale/shadow;
  - fokus memakai ring fokus global.
- **Selesai bila:** semua pemakai lama tetap render (tes unit); screenshot toolbar sebelum/sesudah di PR.

### 4.3 Switch — Haiku medium
- **Berkas:** komponen switch yang ada.
- **Acuan `.tg` (seksi settings):**
  - 32×18 radius 99; knob 14px putih di left 2 / top 2; nyala = `--fill-accent` dengan knob di left 16; transisi .15s.
  - Varian kecil 28×16 untuk rail dan menu (knob 12).
- **Selesai bila:** tes unit dan aksesibilitas (`role=switch`, `aria-checked`).

### 4.4 Menu — Sonnet medium
- **Berkas:** komponen dropdown/menu yang ada.
- **Acuan `.menu`:**
  - 250px (prop lebar), `--surface-2`, hairline-strong, radius 12, padding 6, tanpa bayangan berat (mockup tanpa shadow);
  - item `.mi`: padding 7px 8px, radius 8, gap 10, 13px; ikon 16px `--text-secondary`;
  - `kbd` di kanan 11px muted; subjudul `small` 11px muted;
  - hover `--surface-1`; separator 0.5px dengan margin 4px 2px.
- **Selesai bila:** semua menu lama memakai gaya baru; navigasi keyboard tetap jalan (tes).

### 4.5 Segmented control — Haiku medium
- **Berkas:** komponen baru `components/ui/segmented.tsx` (atau komponen yang ada bila sudah ada).
- **Acuan `.seg`:**
  - track `--surface-0`, radius 8, padding 2, gap 2;
  - tombol flex:1, 11px, padding 4px 2px, radius 6, `--text-secondary`;
  - aktif `--surface-2` dengan teks `--text-primary`.
  - Varian `inbox`: track `--surface-1`, radius 9, tombol 12px dengan padding 4px 12px, aktif dengan hairline.
- **Selesai bila:** tes unit dan keyboard (panah kiri/kanan).

### 4.6 Kartu rail — Sonnet medium
- **Berkas:** komponen kartu rail yang dipakai `session-rail.tsx`.
- **Acuan (seksi `sidebar` `.card/.ch/.cb`):**
  - Wadah: `--surface-2`, hairline, radius 12, overflow hidden.
  - Header `.ch` 38px, padding 0 12px, gap 8, 13px:
    - ikon depan 15px `--text-secondary`;
    - judul;
    - ringkasan `.sum` di kanan, 12px muted, tabular-nums;
    - chevron `.cv` paling akhir, 14px muted, berputar 90° dalam .15s saat terbuka.
  - Hover header `--surface-1`.
  - Body `.cb`: padding 2px 12px 10px, 12px `--text-secondary`; buka/tutup `max-height` 250ms ease-out (pola seksi `sources`).
  - Baris isi `.li` 24px, gap 8, ikon 14px muted.
- **Selesai bila:** semua kartu rail lama memakai komponen ini tanpa mengubah isinya.

### 4.7 Konstanta motion (amandemen A2, dari 14b.8a) — Sonnet medium
- **Berkas:** `apps/ui/src/lib/motion.ts` (baru), `styles.css` (var), `motion.test.ts`.
- **Isi:** `DURATION_FAST = 150`, `DURATION_BASE = 250`, `EASE_STANDARD = cubic-bezier(.2,0,0,1)` + CSS var `--ease-standard`, `STAGGER = 30`, spring tanpa overshoot. Pemakai framer yang ada dipindah ke konstanta ini.
- **Selesai bila:** `motion.test.ts` memeriksa tidak ada durasi/easing framer di luar konstanta; semua sub-phase pasca-audit sesudahnya memakai konstanta ini.

### 4.8 Skala z-index dan token composer-muted (amandemen A3, dari 14b.19a/19b) — Sonnet medium
- **Berkas:** `styles.css`, 16 berkas pemakai `z-<angka>`, konfigurasi ESLint, tes token.
- **Isi:** skala `--z-base/raised/rail/sidechat/menu/modal/toast`; 22 pemakaian `z-<angka>` diganti; lint melarang `z-<angka>` baru; `--color-composer-muted` didefinisikan; pemeriksa token: tiap kelas token yang dipakai terdefinisi, dan daftar `--text-*` sama dengan `lib/utils.ts`.
- **Selesai bila:** tes dan lint hijau; tumpukan rail/side chat/menu/modal tetap benar (uji Electron).

---

## P5 — Tata letak shell

### 5.1 Wadah sidebar dan rail (Revisi 7) — Sonnet medium
- **Berkas:** `app-shell.tsx:96-114`, `app-toolbar.tsx:14`, komponen sidebar.
- **Acuan (seksi `sidebar`):**
  - `.sb` 240px, latar `--surface-1`, hairline kanan, padding 10px 8px, gap 2; transisi `width .25s ease`.
  - Mode rail 56px: label, Recents, dan badge disembunyikan; baris rail 36×36 terpusat; badge `position:absolute; top:2px; right:0` (`.rail .bd` di `sidebar-kanal`).
- **Logika:** tombol lipat di header sidebar dan toggle toolbar berpindah expanded ↔ rail. `Ctrl+\` tetap bersiklus expanded → rail → hidden. Mode tersimpan seperti sekarang.
- **Selesai bila:** uji Electron di 1280/1712 menunjukkan rail 56px dengan ikon dan badge, animasi lebar, dan tanpa lompatan kolom chat.

### 5.2 Baris nav sidebar — Haiku medium
- **Berkas:** komponen nav sidebar.
- **Acuan `.row`:**
  - 34px, padding 0 10px, radius 8, gap 10, ikon 18px, `--text-secondary`;
  - hover dan aktif `--surface-0`; aktif dengan teks `--text-primary` dan tidak tebal;
  - badge Inbox tinted: 11px, padding 1px 6px, radius 99, `--bg-accent` / `--text-accent`;
  - logo 24px radius 6 `--text-accent`, huruf 13/600;
  - hint "Ctrl K" di baris Search, 11px muted di kanan.
- **Selesai bila:** screenshot gerbang seksi `sidebar` di terang dan gelap.

### 5.3 Recents dan grup — Sonnet medium
- **Berkas:** `sidebar-recents.tsx` (bagian label dan grup).
- **Acuan (`sidebar-kanal`):**
  - label seksi `.sec` "Recents" 12px `--text-secondary`, padding 10px 10px 4px;
  - grup kanal `.grp` 12px secondary, padding 6px 10px, radius 8, hover `--surface-0`, jumlah di kanan;
  - label hari `.day` 11px muted, padding 4px 10px 2px 28px; teks "Today", "Yesterday", "Previous 7 days", "Older";
  - baris chat menjorok 28px;
  - Starred memakai ikon bintang;
  - tidak ada garis pemisah antar grup.
- **Selesai bila:** screenshot gerbang `sidebar-kanal`.

### 5.4 Filter kanal (Revisi 10) — Haiku medium
- **Berkas:** `sidebar-recents.tsx:320-327`.
- **Acuan:** pakai komponen 4.5 varian bawaan, dengan margin `2px 6px 6px` dan tanpa wrap. Label tetap satu baris: ellipsis bila sempit.
- **Selesai bila:** screenshot gerbang; filter tetap berfungsi (tes yang ada).

### 5.5 Baris riwayat terpilih dan titik status (Revisi 11) — Haiku medium
- **Berkas:** `sidebar-recents.tsx:199,201`, `styles.css:163`.
- **Acuan:**
  - Terpilih: latar `--surface-0` rata, teks `--text-primary`; `shadow-active-bar` dan `bg-accent/10` dihapus.
  - Hapus kelas `shadow-active-bar` bila tidak dipakai di tempat lain.
  - Titik `.dot` 8px di kanan judul (setelah judul yang ber-ellipsis, sebelum aksi hover):
    - generating `--text-accent`;
    - waiting `--text-warning` (oranye, tanpa kedip);
    - unread `--text-secondary` (abu).
- **Selesai bila:** screenshot gerbang dengan tiga keadaan titik dari seed 1.3.

### 5.6 Toolbar halaman chat (Revisi 2, K6) — Sonnet medium
- **Berkas:** `chat-toolbar-actions.tsx`, header halaman chat.
- **Acuan:** mockup hasil 0.3 dengan `.tb` 46px, gap 2, padding 0 10px, tanpa `border-b`.
- **Logika:**
  - Kiri: judul, lalu badge Mode (dari `["work-mode"]`).
  - Kanan berurutan:
    - Globe memanggil `POST /api/browser/show` (3.8);
    - Folder memanggil `openFolder(work_folder)`; nonaktif + tooltip "Choose a work folder" bila kosong;
    - Terminal memanggil `openTerminal(work_folder)`, dengan aturan nonaktif yang sama;
    - ⋯;
    - toggle rail paling kanan, dengan titik aktivitas bila ada run berjalan.
  - Hapus tombol Side chat luar (`:28`) dan tombol sidebar di kiri judul.
- **Selesai bila:** uji Electron mengklik kelima tombol; screenshot gerbang.

### 5.7 Isi menu ⋯ (K13) — Sonnet medium
- **Berkas:** komponen menu ⋯ halaman chat.
- **Logika:**
  - Item sesuai 0.3, memakai komponen 4.4.
  - Hapus Collapse/Expand all activity (Reading mode sudah hilang di 2.1).
  - Item tanpa fitur di Works (perkiraan: Set goal, Run in background, Compact) tidak dibuat tiruan. Sesi mendaftarnya di PR, dan main chat menanyakan pemilik.
  - Item Chapters membuka daftar (aktif setelah 7.7). Sampai itu tersembunyi lewat flag fitur.
  - Keep computer awake: switch kecil 4.3, dengan subjudul.
- **Selesai bila:** semua item yang ada berfungsi (tes interaksi); daftar item yang ditunda tercatat di status.

### 5.8 Area chat, rail melayang, side chat (Revisi 1) — Sonnet high
- **Berkas:** `routes/chat.tsx` (tata letak), `session-rail.tsx:48`, wadah side chat.
- **Acuan (`side-chat` v3):**
  - Area chat memakai `--insw: 282px` saat rail terbuka (0 saat tertutup). Padding kanan kolom gulir = `--insw + 24px`, transisi `padding .25s cubic-bezier(.2,0,0,1)`.
  - Kolom jawaban maks 620px di tengah.
  - Rail `.ins`:
    - `position:absolute; top:4px; right:18px; width:258px`, kolom dengan gap 8;
    - tanpa latar dan tanpa `border-l`, sehingga kartu tampak mengambang di atas latar kolom chat (`--surface-2`);
    - tertutup: `opacity:0; transform:translateX(24px); pointer-events:none`, transisi .25s;
    - kartu muncul bertahap dengan stagger 30ms (`nth-child` delay .03s, .06s, dan seterusnya).
  - Side chat: kolom paling kanan, `width` 0 → 380px (Expand 640px), transisi .25s cubic-bezier(.2,0,0,1), hairline kiri saat terbuka. Isi masuk dari `translateX(24px)` dan opacity 0.
  - Footer composer: `position:absolute; bottom:0; right:calc(var(--insw) + 10px)`, gradien `transparent → --surface-2 40%`.
- **Selesai bila:** uji Electron di 1280/1488/1712/1920 (lebar 1488–1712 pernah crash, #185) terang dan gelap: rail mengambang, kolom bergeser mulus, side chat tidak menimpa rail.

---

## P6 — Isi kartu rail
Berurutan; semuanya di lajur rail.

### 6.1 Urutan, motion, dan Environment — Sonnet medium
- **Berkas:** `session-rail.tsx`, `environment-card.tsx`.
- **Urutan kartu:** Environment, Context, Connectors, Changes, Background, Files, Sources (paling bawah). Output keluar dari rail. Bila isinya tidak punya tempat lain, sesi berhenti dan bertanya.
- **Environment:**
  - baris model · provider;
  - baris folder kerja + "Change…" (memanggil `pickFolder`, lalu `PUT work-folder`, lalu invalidasi query git dan folder);
  - Remote control dengan switch kecil;
  - ikon settings di header.
- **Selesai bila:** mengganti folder di demo langsung mengubah toolbar Folder/Terminal dan cwd giliran berikutnya.

### 6.2 Baris Git (K16) — Sonnet medium
- **Berkas:** `environment-card.tsx`, komponen popover baru kecil.
- **Acuan:** mockup 0.3 (baris Git, popover, Connect GitHub).
- **Logika:**
  - Query `GET git`, refetch tiap 15 detik saat jendela fokus dan setelah tiap giliran selesai.
  - Pilih worktree: `PUT work-folder`.
  - Pilih branch: panggil API ganti branch. Galat "perubahan belum di-commit" tampil sebagai baris galat 12px `--text-danger` di popover.
  - Klik "#123" membuka URL PR di browser bawaan sistem.
  - "Connect GitHub" membuka pemasangan katalog untuk `catalog_id`.
- **Selesai bila:** uji Electron dengan repo demo 1.3 (dua branch, satu worktree, keadaan kotor).

### 6.3 Context, Connectors, Background — Haiku medium
- **Berkas:** ketiga komponen kartu.
- **Acuan (`sidebar`):**
  - Context: bar 56×4px radius 2 di header (`.bar`), warna mengikuti persentase.
  - Connectors: titik status 6px per baris.
  - Background: baris dengan durasi tabular-nums, tombol stop `.stop` 16px (kotak 6px), dan ringkasan "N finished".
- **Selesai bila:** screenshot gerbang.

### 6.4 Files (Revisi 9) — Sonnet medium
- **Berkas:** `files-card.tsx` (118-131, 184-253).
- **Acuan `.li`:** baris 24px berisi ikon tipe 14px muted (`ti-file-text`, `ti-photo`, `ti-file-code`, dan seterusnya), nama ber-ellipsis 12px, ukuran di kanan 12px muted tabular-nums. Tile lama dihapus.
- **Logika:** klik baris = aksi utama yang ada (buka/preview). Aksi lain lewat menu klik kanan yang sudah ada. Tidak ada tombol hover baru (mockup diam).
- **Selesai bila:** screenshot gerbang; tes yang ada untuk aksi berkas tetap hijau.

### 6.5 Sources — Sonnet medium
- **Berkas:** kartu Sources.
- **Acuan (seksi `sources`):**
  - header 34px dengan `b` 500;
  - subjudul "For latest answer" atau "Answer N of M";
  - baris `.src` padding 6px 10px dengan hairline atas, favicon `.fav` 16px radius 4 (fallback huruf 9px/500 di latar tinted);
  - judul `.t1` regular `--text-primary`, domain `.t2` 11px;
  - pill "Official" 10px tinted success;
  - sorotan `.hl` `--bg-accent`.
- **Logika:** memilih jawaban di kolom chat (`.msel`) mengganti isi kartu. Tier dan fallback favicon diambil dari PR 208.
- **Selesai bila:** seed 1.3 dengan 5 sumber; screenshot gerbang.

### 6.6 Subagen — Sonnet high
- **Berkas:** kartu baru di rail; API run subagen (migrasi 0067 sudah ada).
- **Acuan (seksi `subagen`):**
  - satu kartu per subagen, header min 40px;
  - avatar 22px radius 6 per peran (res/cod/rev/wri tinted), nama 500;
  - ringkasan kanan, chevron `.tri`;
  - tugas 12px menjorok 30px;
  - meta 11px dengan bar 3px `--fill-accent`;
  - log mono 11px dengan garis kiri 1.5px, maks 150px, baris baru masuk dengan `fi` .25s;
  - tombol stop 22px;
  - grup "Finished" dengan baris yang bisa diklik;
  - `.hl` hairline accent saat baris Agent di kolom chat disorot.
- **Titik berhenti:** bila event run tidak memuat langkah atau progres, sesi menulis kebutuhan backend dan berhenti.
- **Selesai bila:** demo dengan subagen berjalan dan selesai; uji klik baris Agent menyorot kartu.

---

## P7 — Kolom chat

### 7.1 Activity stream (K4) — Sonnet medium
- **Berkas:** `styles.css:1054-1060` (`activity-text`), komponen baris dan kartu activity.
- **Acuan (`activity-stream` + `chat-changes`):**
  - baris 13px `--text-secondary`, padding 4px 0, gap 8, chevron berputar 150ms, tanpa min-height 32;
  - kartu: hairline, radius 12, `--surface-2` solid, margin `6px 0 6px 20px`, tanpa garis kiri;
  - header kartu 13px, padding 8px 12px;
  - output: mono 12.5px dengan hairline atas, padding 8px 12px, `--surface-1`, `white-space:pre`, overflow-x auto;
  - gagal: garis 3px `--border-danger`;
  - Thought tanpa ikon Sparkles;
  - "Allowed once" 12px tanpa tebal;
  - chip Queued radius 8;
  - baris baru masuk dengan opacity dan translateY(2px) .25s (`reduced-motion` mematikannya).
- **Wajib tercakup (sudah ada di Works, disamakan visualnya):** baris memori dan preferensi (`Saved preference: …`, ikon `SlidersHorizontal`); varian keadaan Dihentikan: "Stopped by you", "Interrupted (Works restarted)", "Stopped: token budget reached", "Stopped — a running command may still finish"; baris delegasi ("Delegated to Codex · …"); strip "Reconnecting…".
- **Catatan:** seksi mockup `chat-stream` tidak dipakai (mockup menandainya diganti oleh `activity-stream`).
- **Selesai bila:** skrip `activity-interaksi` (sudah di CI) hijau dengan nilai baru; screenshot gerbang kelima keadaan.

### 7.2 Kartu pertanyaan: Choice dan Confirm — Sonnet medium
- **Berkas:** `question-card.tsx`.
- **Acuan:** mockup 0.2.
  - Hapus `min-h-48` (`:309`) dan `min-h-[4.5rem]`.
  - Shell: `--surface-2`, hairline, radius 12, padding 14px 16px, margin 4px 0 8px.
  - Header: kiri label 13 secondary, kanan "1 of 2"; tanpa separator (keputusan pemilik 2026-11-07), jarak ke judul 4px.
  - Judul 15/500 dengan margin 4px 0 8px.
  - Opsi `.opt`: tombol terpisah, border 0.5px `--border`, latar `--surface-2`, padding 9px 10px, radius 8, gap 10, jarak antar opsi 6px (daftar flex kolom); hover `--surface-1` + border `--border-strong`.
    - Terpilih: hairline `--border-accent` + latar `--bg-accent`. Label tidak tebal, nomor tidak terisi.
    - Nomor `.num` 20px radius 6 hairline-strong 11px.
    - Deskripsi 13px secondary.
    - "Other…" dengan deskripsi "Type your own answer in the composer".
  - Footer kanan: tanpa separator, margin-top 10px; galat inline 13px `--text-danger` di kiri ("Choose an option first"); Back (langkah 2+); tombol utama "Next" / "Submit" berlatar `--text-primary` dengan `kbd` "Ctrl ⏎".
  - × skip di header dihapus. Skip tetap lewat composer ("Type your own answer").
  - Confirm: judul 15/500 dan deskripsi 13px, tanpa separator, tombol utama + "Not now" margin-top 10px.
- **Selesai bila:** tes interaksi kartu yang ada diperbarui; screenshot gerbang Choice (2 langkah) dan Confirm.

### 7.3 Kartu izin (Approval) — Sonnet medium
- **Berkas:** `question-card.tsx` (bagian approval), pemanggil API persetujuan.
- **Acuan:**
  - Header: 13px `--text-secondary` dengan ikon `ti-terminal-2` (ikon sesuai jenis aksi; jangan Shield; keputusan pemilik 2026-11-07, bukan 15/500); kanan "Expires in m:ss" 13px muted dengan `ti-clock` (tanpa warna warning).
  - Deskripsi 13px secondary, jarak 4px dari header. Tanpa separator header/footer.
  - Blok command tampil sekali, bergaya editor:
    - `--surface-1`, radius 8, mono 12px, tinggi baris 20px, max-height 128px (6 baris + scrollbar 8px), overflow auto, `padding-bottom` 10px agar scrollbar horizontal tidak menutupi baris terakhir.
    - Kolom nomor baris sticky (kiri), rata kanan, `--text-muted`, tidak bisa diseleksi, garis vertikal 0.5px `--border`; tanpa garis horizontal antar baris (keputusan pemilik 2026-11-07).
    - Warna syntax per token (tokenizer regex sederhana), latar baris polos `--surface-1`: kata kunci/cmdlet `--text-accent`; string `--text-success`; variabel `--text-warning`; flag/parameter `--text-secondary`; komentar `--text-muted` miring; lainnya `--text-primary`.
    - Scrollbar `.thin` (8px, thumb `--border-strong`, tanpa panah).
    - Gradien pudar 16px di bawah (hilang di dasar) + baris 12px secondary "N lines · Copy" untuk command panjang.
  - Keadaan "Approval (file edit)": header 13px secondary `ti-file-diff` "Edit file" + path mono; blok diff bergaya foto pemilik `docs/design/foto-pasca-audit/12-diff-warna.png`: nomor lama/baru sticky di kiri, baris dihapus latar `--bg-danger` teks `--text-danger` tanda `−`, baris ditambah latar `--bg-success` teks `--text-success` tanda `+`, konteks polos teks `--text-secondary`; batas tinggi, gulir, dan gradien sama dengan blok command; baris kecil "+N −M lines".
  - Tiga opsi `.opt` bernomor (bergaya tombol seperti 7.2): Allow once, Allow for this chat, Deny.
- **Logika:**
  - "Allow for this chat" memanggil jalur persetujuan yang sama dengan `scope=session`, lalu backend memanggil `grant_session`.
  - Untuk aksi non-jalur (shell tanpa jalur luar), sesi mengecek apakah izin per-chat sudah ada untuk tier itu. Bila belum, opsi ini disembunyikan untuk jenis tersebut dan dicatat.
- **Selesai bila:** uji interaksi tiga opsi; akses luar folder kedua di chat yang sama tidak bertanya lagi.

### 7.4 Keadaan kartu dan pil tunggu (K2) — Sonnet medium
- **Berkas:** `question-card.tsx`, composer (pil).
- **Acuan:**
  - Answered: baris 13px secondary dengan `ti-circle-check`, isi "Answered · Approach: … · Scope: …" + tautan "Show" (membuka detail). Tanpa kartu.
  - Expired: kartu dengan header "Run command" kiri dan `ti-clock-off` "Expired" kanan (13px secondary), blok command ber-opacity .4, lalu baris "The command was not run".
  - Cancelled (baru): baris 13px dengan `ti-circle-x`, isi "Cancelled · <pertanyaan>". Pemicunya: giliran dihentikan saat kartu terbuka.
  - Pil tunggu di atas composer, di tengah: 12px, padding 4px 10px, radius 99, `--surface-2`, hairline, ikon `ti-arrow-up`, teks "Works is waiting for your answer". Tampil selama kartu Choice, Confirm, atau Approval terbuka.
  - Placeholder composer: "Type your own answer" (pertanyaan), "Tell Works what to do instead" (izin), "Reply to Works" (normal).
- **Selesai bila:** keenam keadaan di demo; screenshot gerbang.

### 7.5 Action row — Sonnet medium
- **Berkas:** `chat-actions.tsx`, `chat-message-item.tsx`.
- **Acuan (`side-chat` `.acts`):**
  - gap 2, margin `4px 0 6px -8px`;
  - tombol 28px dengan ikon 15px: Copy, Retry, Pin as chapter (`.pinned` = `--text-accent`), Read aloud, More (Fork dan aksi lain pindah ke More);
  - "Just now" (waktu relatif) 11px muted di kanan, selalu tampil;
  - `.usage` 11px muted dengan tooltip 210px (token, biaya) bila data usage pesan tersedia;
  - baris terlihat saat hover, saat fokus, dan selalu di pesan terakhir.
- **Titik berhenti:** bila pesan tidak membawa data usage, bagian usage ditunda dan dicatat.
- **Pin as chapter:** dinonaktifkan sampai 7.7.
- **Selesai bila:** tes unit dan interaksi.

### 7.6 Composer — Sonnet medium
- **Berkas:** `chat-composer.tsx`, kartu Plan.
- **Acuan (`chat-changes` `.cmp`):**
  - hairline-strong, radius 20, padding 10px 12px 8px, latar `--surface-2`;
  - urutan bar: + · Mode pill · spacer · Model pill · Mic · Send (32px bulat);
  - pill 28px, padding 0 10px, radius 99, 12px; warna Plan `--text-accent`, Auto `--text-warning`;
  - placeholder "Reply to Works…";
  - kartu Plan `.plan`: hairline-strong, radius 12, padding 12px 14px; h4 14/500; ol 13px line-height 1.7; meta grid 70px / 1fr; tombol 12px dengan tombol utama terisi.
- **Selesai bila:** tes composer (setelah 2.3) dan screenshot gerbang.

### 7.6b Bilah goal di atas composer — Sonnet medium
- **Berkas:** `components/chat-goal-bar.tsx` (sudah ada).
- **Acuan (`chat-changes` `.goal`, `.prog`):**
  - satu baris di atas composer, lebar sama dengan composer, `margin: 0 auto 6px`, `padding: 0 10px`, flex gap 8, 12px `--text-secondary`;
  - ikon `ti-target-arrow` 14px, lalu "Goal: <judul goal>";
  - progress `.prog` 60×3px radius 2, latar `--surface-1`, isi `--fill-success` selebar persentase langkah;
  - teks "3 of 5 steps";
  - chevron `ti-chevron-up` 13px di kanan (`margin-left: auto`) membuka detail goal yang ada.
- **Logika:** tidak ada data baru; tampil hanya bila percakapan punya goal aktif.
- **Selesai bila:** screenshot gerbang `chat-changes` terang/gelap; tes unit tampil/tersembunyi.

### 7.7 Chapters UI (K17) — Sonnet medium
- **Berkas:** komponen baru chapters, `chat-actions.tsx` (aktifkan Pin), menu ⋯ (aktifkan item).
- **Acuan (`side-chat` `.chap`, `.toc`):**
  - Divider di atas giliran yang di-pin: margin 22px 0 4px, 12px secondary, garis 0.5px di kiri dan kanan judul.
  - Rename: dobel-klik judul membuka `input` 200px radius 6; Enter simpan, Esc batal.
  - Daftar `.toc`: absolut di kanan atas area chat (`right: --insw + 16px; top: 10px`), lebar 200, item 12px dengan titik 6px.
    - Bila kolom ≥ 860px, daftar selalu terbuka tanpa latar.
    - Bila < 860px, tombol "Chapters · N" 28px membuka daftar berlatar.
  - Klik item menggulir halus ke divider.
- **Logika:** pakai API 3.4; optimistic update dengan rollback saat galat.
- **Selesai bila:** uji Electron pin, rename, lepas pin, navigasi, dan ambang 860px.

### 7.8 Kartu berkas inline — Sonnet medium
- **Berkas:** komponen baru di jawaban bot.
- **Acuan:** kartu berkas di seksi `side-chat` atau `chat-changes` (lihat lembar spesifikasi). Muncul saat tool menghasilkan berkas (contoh `ci-report.md`). Klik membuka preview yang ada.
- **Selesai bila:** demo seed menghasilkan satu berkas; screenshot gerbang.

### 7.9 Explain — Sonnet high
- **Berkas:** komponen Explain (pengganti gutter), `explain_notes` API yang ada.
- **Acuan (seksi `explain`):**
  - Penanda: garis bawah 1.5px dotted `--text-accent` pada frasa ber-catatan, digambar dengan CSS Highlight API (dari PR 208), tanpa mengubah DOM teks.
  - Toolbar seleksi `.tb`: `--surface-2`, hairline-strong, radius 8, padding 3; tombol 12px "Explain" dan "Copy".
  - Popover `.pop` 300px radius 12 padding 12px 14px 13px: h3 13/600, isi, meta 12px secondary, aksi "Explain again" / "Delete note".
- **Selesai bila:** uji Electron memilih teks, Explain, popover muncul, dan Delete menghapus penanda. Lebar 1488–1712 tanpa crash (#185).

### 7.10 Sitasi — Sonnet medium
- **Berkas:** renderer markdown jawaban, kartu Sources.
- **Acuan `.cite`:**
  - min-width 16px, tinggi 16px, padding 0 4px, radius 4, `--surface-1`, 10.5px, vertical-align 2px;
  - hover dan `.hl` memakai warna accent.
- **Logika:** klik sitasi N membuka rail (bila tertutup), membuka kartu Sources, menggulir ke sumber N, dan memberi `.hl` selama 1.5 detik.
- **Selesai bila:** uji interaksi.

### 7.11 Isi side chat — Sonnet medium
- **Berkas:** komponen side chat.
- **Acuan (`side-chat`):**
  - Tab bar 46px tanpa garis bawah. Tab `.tab`: 30px, maks 150px, radius 8, 12px; aktif `--surface-1` dengan hairline; tombol × 18px.
  - Ikon mata pada konteks "Reads".
  - Bubble user `.sum`: `--surface-1`, radius 14, 13px.
  - Jawaban serif 14px, line-height 1.6.
  - Composer `.scmp` radius 14 dengan placeholder "Reply in side chat…" dan ikon kirim-ke-main `ti-corner-up-left`.
  - Tombol Expand 640px ditambahkan. Menu tata letak yang ada (kiri/kanan/atas/bawah, Fill, Split, mengapung) **tetap** (amandemen A5); panel kanan 380px menjadi bawaan.
- **Selesai bila:** skrip `chat-16-lanjut-interaksi` (sudah di CI) diperbarui dan hijau.

---

## P8 — Settings modal dan Inbox

### 8.1 Wadah modal Settings — Sonnet high
- **Berkas:** route/komponen Settings.
- **Acuan (`settings`):**
  - overlay `rgba(0,0,0,.38)`;
  - modal 900×600, radius 16, hairline-strong;
  - nav 220px `--surface-1` dengan h3 15/500;
  - grup `.grp` 11px muted;
  - item `.it` 30px radius 8 13px; aktif `--surface-2` + hairline;
  - header pane 52px dengan hairline bawah dan tombol × 28px;
  - isi berpadding 16px 20px.
- **Logika:** URL Settings lama tetap bekerja dan membuka modal di pane yang sesuai. Esc menutup modal. Fokus terkunci di dalam modal.
- **Selesai bila:** semua pane lama terbuka di modal; uji keyboard.

### 8.2 Pane Settings sesuai mockup (dipecah per pane)
Acuan umum seksi `settings`: kartu `.card` (hairline, radius 12, margin-bottom 12); header `.ch` 13/500 padding 10px 14px dengan `small` 12 muted dan tombol 12px di kanan; baris `.r` padding 9px 14px hairline atas 13px, subteks `.s` 12px secondary, aksi `.rt` di kanan; catatan `.note` 12px; peringatan `.warn`; bar `.bar` 6px fill-success; badge "New" `.new` 10px tinted. Isi data memakai API yang sudah ada; bila data yang digambar mockup tidak ada di backend, sesi berhenti dan melapor.

- **8.2a Nav** — Haiku medium: urutan dan grup persis mockup:
  - General: Appearance (`ti-palette`), Personal (`ti-user`)
  - Models: Models & keys (`ti-cpu`), Usage & budget (`ti-chart-bar`)
  - Safety: Approvals & safety (`ti-shield-check`), Access (`ti-folder-cog`)
  - Work: Automations (`ti-bolt`, badge New), Subagents (`ti-users`), Coding agents (`ti-robot`), Connectors (`ti-plug-connected`)
  - Devices: Browser & vault (`ti-browser`), Remote (`ti-device-mobile`), Data & backups (`ti-database`), Diagnostics (`ti-stethoscope`), Developer (`ti-code`, tersembunyi sampai Developer mode nyala)
  - Selesai bila: tes navigasi dan deep link `?section=`.
- **8.2b Models & keys** — Sonnet medium:
  - kartu "Providers · N connected" + "Add provider": satu baris per provider (nama, subteks "2 keys · rotates on limit" / "Key rejected. Replace it to use … models." dengan warna danger, tombol Edit/Replace key);
  - kartu kapabilitas model ("<model> · <provider>", note "What this model can do"): chip `.chip` per kapabilitas (Tools, Vision, Reasoning, Long context · 1M, Audio input, Image output), klik = toggle; tanpa JSON (bersama L3.3);
  - kartu "Roles · which model does what": baris Chat, Fast tasks and titles, Risk check (Auto mode) dengan pemilih model di kanan.
- **8.2c Usage & budget** — Sonnet medium:
  - kartu "This month · <bulan tahun>": "Spent $X of $Y" + `.bar`;
  - kartu "Budget · moved here from Data": baris Per task ("stop and ask when reached", nilai token) dan Per month (nilai $);
  - kartu "By model": baris model + provider, kanan "N requests · $X".
- **8.2d Access, Personal** — Sonnet medium:
  - Access: kartu "Allowed folders" + "Add folder" (baris ikon folder, nama, path muted, "Read and write"/"Read only"); kartu "Outside allowed folders" badge New dengan switch, note sesuai K11, dan baris status "On. Each outside read still needs your approval and is logged.";
  - Personal: kartu "About you" (teks bebas); "What Works remembers" (badge New, "N preferences") dikerjakan 8.3; kartu "Learning · moved here from Approvals" dengan ringkasan "N lessons this week".
- **8.2e Automations** — Sonnet medium: note "Everything that runs without you typing, in one place. Scheduled jobs stay in Tasks."; kartu Webhooks (`ti-webhook`, "Add webhook", baris nama + "runs in <mode> · last <waktu>"), Proactive checks (`ti-radar`, jadwal), Tool hooks (`ti-arrow-guide`, pemicu + perintah). Isi dipindah dari Subagents dan Approvals; pane asal tidak lagi memuatnya.
- **8.2f Diagnostics + Developer mode** — Sonnet medium: kartu Status ("Works is running version X", "N providers reachable"); kartu Developer mode dengan switch dan note "Shows tools for building Works itself…". Saat nyala, tampil kartu "Works as an MCP server" (token tersamar + Copy), "Tool result compression · preview" (ringkasan hemat token), "Build" (commit · electron), dan pane Developer di nav.
- Pane lain (Appearance, Approvals & safety, Subagents, Coding agents, Connectors, Browser & vault, Remote, Data & backups) "keeps its current content", hanya memakai gaya kartu di atas; Appearance dikerjakan P9.

### 8.3 "What Works remembers" — Sonnet medium
- **Berkas:** pane Personal/Memory.
- **Acuan:** baris `.r` dengan tombol Forget. Toast `.toast` di bawah tengah memuat "Undo" bergaris bawah selama 5 detik. Undo memulihkan.
- **Selesai bila:** tes Forget lalu Undo.

### 8.4 Keputusan langsung di Inbox — Sonnet high
- **Berkas:** halaman Inbox, API persetujuan dan instalasi yang ada.
- **Logika:**
  - Item izin: Allow once / Add to job permissions / Deny.
  - Item skill: Review and install.
  - Item lain: Approve.
  - Memanggil API yang sama dengan kartu di chat. Item selesai menjadi redup (`.gone` opacity .45) dengan label "Done".
- **Selesai bila:** uji keputusan dari Inbox tercermin di chat asalnya.

### 8.5 Visual Inbox — Haiku medium
- **Berkas:** komponen item Inbox.
- **Acuan `.item`:**
  - hairline, radius 12, padding 12px 14px, gap 12;
  - ikon 30px radius 8 `--surface-1`;
  - judul 13/500, deskripsi 12px, sumber "From …" 11px muted;
  - tombol 12px;
  - judul seksi `.sec` 12px muted;
  - segmented varian inbox (4.5);
  - "Updates" berasal dari Notifications (K14).
- **Selesai bila:** screenshot gerbang.

---

## P9 — Appearance dan Notifications (PR 211 → 14b.21, K7)

### 9.0 Dokumen — Haiku medium
- Pindahkan rencana 17a–17l dari PR 211 ke main sebagai 14b.21a–l, dengan penyesuaian:
  - 17j dibuang (duplikat 14b.12f);
  - 17k mengikuti K14;
  - `lib/code-surface.ts` diganti nama karena bentrok.
- Pecah tiap butir menjadi sub-phase 9.1 … 9.n dengan format brief di atas. Main chat meninjau pecahannya sebelum dikirim.
- Tutup PR 211 dengan komentar rujukan.

### 9.1 … 9.n — Sonnet medium/high
- Satu butir per sub-phase, mengikuti mockup 0.4. Shiki boleh ditambahkan di butir code surface.
- Jalan setelah 8.1.

---

## P10 — Backlog non-UI (K8)
Lajur backend; mulai setelah P3.

### 10.1 Taint per giliran (15.7c) — Sonnet high
- **Logika:** konten dari browser/web menandai giliran sebagai "tainted". Aksi tulis/exec/kirim pada giliran tainted selalu meminta izin, termasuk di mode Auto.
- **Uji:** tes injeksi dari halaman.

### 10.2 Batas browser (15.7d) — Sonnet high
- **Batas:** 5 tab, 30 detik per aksi, 100 aksi, 10 menit per sesi, dicatat ke audit aksi. Berlaku untuk semua mode termasuk `personal` (19.10b tetap).
- **Uji:** tes tiap batas.

### 10.3 Kartu download dan submit (15.7e) — Sonnet high
- **Logika:** unduhan dan submit form oleh agen selalu lewat kartu izin (memakai komponen 7.3).

### 10.4 Banner "controlled" (15.7g) — Sonnet medium
- **Isi:** banner di jendela browser dengan tombol Stop, plus jejak aksi yang bisa dibuka dari rail.

### 10.5 Dokumen dan uji serangan (15.7h) — Sonnet high
- **Isi:** `docs/browser-security.md` dan uji serangan (prompt injection halaman, unduhan berbahaya). Tutup PR 42 dengan rujukan.

### 10.6 Bersih berkas (21.7) — Sonnet high
Jalan setelah 3.3.
- **Logika:**
  1. Aturan prompt: berkas sementara ditulis di folder scratch.
  2. Heuristik deteksi berkas sementara (pola nama, lokasi, umur giliran).
  3. Di akhir tugas, kartu persetujuan hapus + checkpoint.
  4. Pindai cwd juga untuk `execute_code` dan `run_skill_script`.
- **Uji:** tes.

### 10.7 Tes 20.3 — Sonnet medium
- **Isi:** tes C19–20 dan C22–28. Pemilih profil di kartu delegasi hanya bila mockup `subagen` memuatnya (bila diam, tanya).

### 10.8 Katalog bertanda (PR 127) — Sonnet high
- Kerjakan sampai titik kunci, lalu berhenti menunggu kunci pemilik.

---

## P11 — Gerbang akhir

### 11.1 Sweep gerbang — Sonnet high
- Sweep gerbang 1.2 untuk seluruh 12 seksi, lebar 1280/1488/1712/1920, terang dan gelap. Laporan beda tersisa ditulis di status.

### 11.2 Demo dari main terbaru
- Jalankan `npm run demo:semua -- --reset`.
- Pemilik menguji ulang 11 revisi (nomor = foto) dan 3 temuan.

### 11.3 Laporan akhir
- Tulis di `docs/status/perbaikan-pasca-audit-14b.md`. Bila bersih, lanjut ke gerbang §3.6.

---

## Ketergantungan dan lajur paralel
- **Rantai wajib:**
  - P0.5 → semua brief UI.
  - 0.2–0.4 (disetujui pemilik) → 5.6, 5.7, 6.1, 6.2, 7.2–7.4, P9.
  - 1.2 → semua sub-phase UI.
  - P2 → P4 (kode yang dihapus tidak di-restyle).
  - P4 → P5 → P6/P7.
  - 4.1 → 4.7, 4.8 → P5 (amandemen A6).
  - 2.1 → 2.2 dan 7.5.
  - 2.5 → 2.6.
  - 3.1 → 3.2 → 3.3 → 10.6.
  - 3.1 → 3.5 → 3.6, 3.7 → 6.2.
  - 3.4 → 7.7.
  - 3.8, 3.9 → 5.6.
  - 3.2 → 7.3, 8.2.
  - 7.3 → 10.3.
  - 8.1 → P9.
- **Lajur paralel** (berkas tidak beririsan):
  - A sidebar: 5.1 → 5.2 → 5.3 → 5.4 → 5.5.
  - B rail: 4.6 → 6.1 → 6.3 → 6.4 → 6.5 → 6.6 → 6.2.
  - C kartu: 7.2 → 7.3 → 7.4.
  - D backend: P3 → P10.
  - E kolom chat: 5.8 → 7.1 → 7.5 → 7.6 → 7.6b → 7.7 → 7.8 → 7.9 → 7.10 → 7.11.
  - F Settings: 8.1 → 8.2a → 8.2b–8.2f (berurutan) → 8.3 → P9 → 8.4 → 8.5.
- **Berkas rawan bentrok:**
  - `routes/chat.tsx`: 2.1, 2.5, 2.6, 5.8.
  - `question-card.tsx`: 7.2–7.4.
  - `styles.css`: 4.1, 5.5, 7.1.
  - `chat-actions.tsx`: 2.1, 7.5, 7.7.
  - `environment-card.tsx`: 2.4, 6.1, 6.2.
  - Sub-phase yang menyentuh berkas yang sama berjalan berurutan, satu PR sudah merge sebelum yang berikutnya dimulai.

## Verifikasi
- **Tiap sub-phase:**
  - tes offline backend 0 gagal (bila backend disentuh);
  - tes unit UI;
  - skrip interaksi Electron terkait, terang dan gelap, `WORKS_DATA_DIR` sementara;
  - screenshot gerbang 1.2 terhadap seksi mockup di PR;
  - CI hijau;
  - status diperbarui.
- **Migrasi:** uji naik versi pada salinan DB sementara, tidak pada DB nyata.
- **Keamanan (3.1, 3.2, 3.6, 3.9, P10):** tes serangan path dan perintah tercantum di kriteria selesai.
- **Akhir:** P11.
