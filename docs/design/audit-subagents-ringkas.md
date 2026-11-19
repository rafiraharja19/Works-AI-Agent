# Audit Settings › Subagents dan usulan versi ringkas (22.U-sa)

Status: **audit dan mockup; 8 pilihan visual disetujui pemilik 2026-11-19 (§7). Belum ada kode.** Mockup: [mockup-subagents-ringkas.html](mockup-subagents-ringkas.html). Bukti tangkapan layar: `docs/status/komparasi/bukti/22-sa-mockup/` (19 keadaan × terang/gelap × 720/1280 = 76 gambar, nama `sa-<keadaan>-<tema>-<lebar>.png`; skrip `ambil.mjs` di folder yang sama). Bahan: `apps/ui/src/components/settings/subagents-section.tsx` (597 baris, setelah PR 690), `subagent-icon-picker.tsx` (112 baris), [rencana-fase-22.md](rencana-fase-22.md) §3 dan baris U-panes-b, [apple-design.md](apple-design.md) §4, §6, §9, §11.

Pane ini dirender oleh `SubagentsSection` (`subagents-section.tsx:587-597`): tiga kartu berurutan di satu kolom (`flex-col gap-3`).

## 1. Inventaris sekarang

Semua nomor baris dari `subagents-section.tsx` kecuali disebut lain.

### Kartu 1, "Subagents" (`SettingsCard`, 37-118)
| Elemen | Baris |
|---|---|
| Judul kartu + catatan dua kalimat ("Helpers the main agent can delegate sub-tasks to…") | 62-63 |
| Sakelar "Allow the agent to use subagents" | 84 |
| Angka "Run in parallel (max)" (1-5) | 85 |
| Pilihan "Default profile" | 86-95 |
| Tombol "Advanced limits" (membuka 5 angka) | 96-100 |
| Lima angka di Advanced: Per task, Items per call, Token limit per subagent, Token limit for all subagents in one task, Skill budget | 103-107 |
| Tombol "Save settings" | 110-114 |

### Kartu 2, "Suggested profiles" (`SuggestionsCard`, 291-385)
| Elemen | Baris |
|---|---|
| Judul, tombol "Forget dismissed" (dengan konfirmasi) | 304-316 |
| Catatan dua kalimat ("The assistant can suggest a profile…") | 318 |
| Keadaan kosong "No suggestions right now." (selalu tampil sebagai blok ikon + kalimat bila tidak ada usulan) | 319-323 |
| Satu blok per usulan: nama, lencana "Similar to …", alasan, deskripsi, daftar tool mono, skill, peringatan | 326-344 |
| **Tiga tombol per usulan**: Create, Edit then create, Dismiss | 345-355 |
| Form `ProfileForm` untuk "Edit then create", di bawah baris usulan | 357-380 |

### Kartu 3, "Subagent profiles" (`ProfilesCard`, 440-585)
| Elemen | Baris |
|---|---|
| Judul + "N of M active" | 464-465 |
| **Tiga tombol di kepala kartu**: Restore defaults, Import profiles…, New profile (primary) | 466-481 |
| Catatan satu kalimat | 483 |
| Pratinjau impor (`ImportPreview`, 388-438: Cancel dan Import N profiles) | 484-494 |
| Penyaring All / Active (2 tombol) | 495-504 |
| Keadaan kosong "No profiles." dan "No active profiles…" | 505-514 |
| Satu blok per profil (515-566): avatar 518; nama 519; lencana Built-in/Off/Default 520-522; sakelar "Turned on" 523-532; lencana "Risky tool mix" 533; deskripsi 535; peringatan ketersediaan 536-540; daftar id tool mono 541; skill 542; tombol Edit + menu ⋯ (Duplicate…, Delete) 543-564 | |
| `ProfileForm` untuk Edit/New, dirender **sesudah semua baris**, di dasar kartu | 567-569 |
| Dialog Duplicate (`PromptDialog`) | 570-582 |

### Form profil (`ProfileForm`, 156-288)
ID (211), Name (214), Icon (217-240, membuka `SubagentIconPicker`), Description (241), Instruction (244), Model (247), Seconds (257), Steps (260), Result chars (263), Tools (266-276, `ToolList` + peringatan), Skills (`SkillPicker`, 123-154, dipanggil di 277), Cancel + Save/Create (278-285). 12 bidang dan tidak ada yang terlipat.

### Hitungan kontrol (3 profil, 0 usulan, form tertutup)
| | Sekarang | Mockup |
|---|---|---|
| Kontrol yang bisa diklik di layar pertama | 20 (kartu 1: 5; kartu 2: 1; kartu 3: 3 + 2 + 3 profil × 3) | 9 (segmen 2, New profile, ⋯, cari, All/Active 2, sakelar 3) |
| Tombol di kepala pane | 3 di kartu 3 | 1 primary + 1 menu ⋯ |
| Tombol per usulan | 3 | 1 + menu ⋯ |
| Tombol per profil | 3 (sakelar, Edit, ⋯) | 1 (sakelar); ⋯ hanya di baris yang terbuka |

## 2. Perkiraan tinggi halaman

Tinggi isi pane (di bawah judul, tanpa jendela modal), lebar 1280. **Sekarang** adalah perkiraan dari tangkapan `docs/status/komparasi/bukti/22u-panes-b/u22-panes-b-dark-1280-subagents-*.png` (kartu 1 tertutup 333 px; kepala kartu 3 + catatan + penyaring 158 px; satu baris profil 134 px; kartu 2 kosong ±190 px; satu usulan ±150 px; jarak antar kartu 12 px) dan kode; di lebar 720 teks membungkus lebih banyak, jadi angkanya ≥ nilai ini. **Mockup** diukur dari `sa-*-light-720.png` (tinggi gambar dikurangi nav, judul, dan padding ±138 px; di 1280 sama karena isi dibatasi 640 px).

| Profil | Usulan | Sekarang | Mockup | Hemat |
|---|---|---|---|---|
| 3 | 0 | ≈ 1.110 px | ≈ 240 px | 78% |
| 3 | 3 | ≈ 1.480 px | ≈ 450 px | 70% |
| 8 | 0 | ≈ 1.780 px | ≈ 480 px | 73% |
| 8 | 3 | ≈ 2.150 px | ≈ 690 px | 68% |
| 20 | 0 | ≈ 3.390 px | ≈ 1.070 px | 68% |
| 20 | 3 | ≈ 3.760 px | ≈ 1.280 px | 66% |

Per profil: sekarang ≈ 134 px, mockup 49 px. Satu usulan: sekarang ≈ 150 px, mockup ≈ 54 px (strip memakai kepala 36 px sekali). Tanpa usulan: sekarang kartu kosong ±190 px; mockup 0 px (strip tidak tampil).

Pane Settings dengan jendela minimum 720 × 500 menyisakan viewport isi ±300 px: halaman sekarang dengan 3 profil ≈ 3,7 layar, mockup ≈ 0,8 layar. Di 1280 × 900 (viewport ±545 px): 2 layar berbanding 0,45 layar.

Form: `ProfileForm` ≈ 1.100 px (12 bidang + daftar tool + skill) dan **muncul di dasar kartu 3**, jadi mengedit profil teratas menuntut menggulir ke ujung halaman. Di mockup form dasar ≈ 590 px (≈ 880 px bila grup Files dan Memory terbuka), Advanced menambah ≈ 400 px, dan form muncul tepat di bawah barisnya.

Segmen Settings di mockup ≈ 320 px (≈ 600 px dengan Advanced), setara kartu 1 sekarang (333 px; ≈ 573 px dengan Advanced) tetapi tidak ikut menggulirkan daftar profil.

## 3. Masalah lain

1. **Teks berulang.** Judul "Subagents" muncul tiga kali (judul pane, judul kartu 1, nama tab "Subagents" di tangkapan) dan tiap kartu punya catatan 1-2 kalimat yang mengulang yang lain: kartu 1 (63) "helpers … never get more permissions", kartu 2 (318) "Nothing is created until you decide, and a profile you create starts turned off", kartu 3 (483) "Turned-off profiles are not offered". Kalimat penjelas pane sudah disediakan U-settings (`blurb`, `routes/settings.tsx:57`). Mockup memakai satu kalimat di bawah judul dan satu keterangan di kepala strip usulan.
2. **Istilah.** Teks masih menyebut "the main agent" (63), "the assistant" (318, 483, 512), "sub-tasks", "subagent" di banyak label. Aturan KT-1 menuntut "Works"; kamus §3 menuntut nama ramah. Mockup memakai "Works", "helper" untuk kata benda umum dan nama pane tetap "Subagents". Label bidang "Seconds", "Steps", "Result chars" (257-265) adalah istilah teknis tanpa penjelasan; mockup menamai "Time limit", "Steps", "Result length" dengan satuan di bawahnya dan menaruhnya di Advanced.
3. **Deskripsi panjang.** Deskripsi profil ditampilkan penuh di tiap baris (535) dan di tiap usulan (332), plus alasan usulan (331), sehingga satu blok bisa 5-7 baris. Mockup: baris tertutup hanya satu baris; deskripsi hanya di form; usulan satu baris alasan terpotong.
4. **KU-1 (maks. dua tombol per baris).** Usulan: tiga tombol (345-355), melanggar. Kepala kartu 3: tiga tombol (466-481). Baris profil: sakelar + Edit + ⋯ = tiga kontrol (523-564; sakelar dihitung kontrol, bukan tombol, jadi masih di batas, tetapi dua baris tombol per blok). Mockup: usulan = Create + ⋯; baris profil = sakelar saja (⋯ hanya di baris terbuka); aksi pane jarang (Import, Restore defaults, Forget dismissed) pindah ke menu ⋯ di kepala pane.
5. **Form terbuka bawaan.** Tidak ada form yang terbuka bawaan: `editing` mulai `null` (446) dan "Advanced limits" mulai tertutup (53). Temuan nyata yang menyerupai ini: (a) form edit dirender di dasar kartu (567-569), jauh dari baris yang diedit; (b) form "Edit then create" menambah ±1.100 px di tengah halaman; (c) ketika 12 bidang terbuka, tombol primary pane ("New profile") sudah tergulir keluar layar.
6. **Peringatan "risky tool mix" bawaan.** Researcher bawaan (`services/agent/store/subagents.py:73`) memicu `read_and_outbound` karena memuat `web_search` bersama `read_file`/`list_dir`/`memory_search`. Pemilik sudah memilih memecahnya (lihat §5); setelah itu Web researcher dan Local researcher tidak lagi memicu peringatan, dan lencana "Risky tool mix" hanya tampil pada profil buatan pemilik (di mockup: ikon peringatan di baris, kalimat peringatan di form).
7. **Baris lain.** Daftar id tool mono di tiap baris (541) membocorkan id (kamus §3: pakai nama ramah, id di rincian). Profil mati memakai `opacity-70` (516): teks abu di atas opasitas dapat turun di bawah 4,5:1 (`inbox-done-contrast` sudah menolak pola ini di Inbox, U-inbox). Pemilik memilih **tetap 70%** (§7 butir 5, beda dari rekomendasi); risikonya dicatat di irisan 22.U-sa-1 sebagai tugas ukur kontras. Dua penyaring "All/Active" berupa dua tombol `aria-pressed` (497-502) padahal pola segmen sudah ada (§4: pilihan setara memakai segmented control). Tidak ada kolom cari, sehingga 20+ profil hanya bisa digulir.
8. **Satu primary.** "New profile" (479) adalah satu-satunya primary dan tetap begitu, tetapi di segmen Settings tombol itu tidak berarti; lihat pilihan 1.

## 4. Mockup: apa yang diusulkan

Sesuai keputusan pemilik 2026-11-19:

1. **Susunan.** Judul + satu kalimat; segmen "Profiles" / "Settings" (`SegmentedControl` varian pane, seperti Usage di 14c-3 dan Knowledge di U-knowledge). Di Profiles: tombol primary "New profile" + menu ⋯ (Import profiles…, Restore built-in profiles…, Forget dismissed suggestions…). Strip "Suggested by Works" hanya tampil bila ada usulan (maks. 3); Create + ⋯ (Edit then create…, Dismiss).
2. **Daftar.** Baris lipat satu per profil: chevron, avatar, nama (+ lencana Default, + ikon peringatan bila perlu), "model · jumlah tool", sakelar. Klik baris membuka rincian di tempat; satu baris terbuka sekaligus. Baris terbuka mendapat ⋯ (Make default, Duplicate…, Delete…).
3. **Cari.** Kolom cari "Search profiles…" selalu ada bila ada profil; segmen All / Active; hitungan "3 of 8".
4. **Form.** Dasar: Name, Description, Instruction, Model, Tools (`ToolList` per grup, nama ramah, id mono di bawahnya). Di balik "Advanced": ikon, skill, Time limit, Steps, Result length, dan ID (hanya untuk profil baru, dibuat dari nama).
5. **Segmen Settings.** Sakelar "Let Works use subagents", Default profile, Run in parallel; "Advanced" membuka lima batas lain; "Save settings" (secondary). Bila sakelar mati, baris lain `disabled`, bukan disembunyikan.
6. **Keadaan** (semua ada di mockup, terang dan gelap, 720 dan 1280): 3, 8, dan 20 profil; usulan (strip, menu, edit-lalu-buat); baris terbuka dasar, Advanced, menu baris, profil berisiko; profil baru; menu pane; kosong; cari tanpa hasil; tidak ada yang aktif; subagent mati (pemberitahuan di Profiles, baris dimatikan di Settings); Settings, Settings + Advanced.

Dipertahankan apa adanya: perilaku backend, konfirmasi destruktif (Delete, Restore, Replace saat impor), pratinjau impor, dialog Duplicate, pemilih ikon (`SubagentIconPicker` tanpa perubahan, dibuka dari Advanced), dan aturan "profil dari usulan selalu mulai mati".

## 5. Pekerjaan mendatang yang menyentuh pane ini

| Pekerjaan | Sumber | Menyentuh `subagents-section.tsx`? |
|---|---|---|
| **GU2 "pecah Researcher"**: `peneliti` = Web researcher (`web_search`, `calculate`); `peneliti-lokal` = Local researcher (`read_file`, `list_dir`, `memory_search`); migrasi hanya profil yang belum disunting. Rancangan di `docs/status/fase-22u-panes-b.md`. | keputusan pemilik 2026-11-19 | **Tidak.** Backend saja: `services/agent/store/subagents.py` (`BUILTIN_PROFILES`, `ensure_defaults`), `catalog/curated.json`, tes backend (`test_audit_export.py`, `test_b3_data.py`, `test_capabilities_overview.py`, `test_integration_5_7.py`), dokumen. Tes UI hanya memakai id sebagai fixture. |
| U-panes-b (PR 690, sudah merge) | `rencana-fase-22.md:200` | Ya, sudah selesai; 22.U-sa membangun di atasnya. |
| Daftar "Menunggu pemilik": penyebab peringatan Researcher | `rencana-fase-22.md:312` | Sudah dijawab (pecah). |
| Inbox: butir "Suggested profile" membuka pane ini | apple-design §11 (2026-10-31) | Tautan harus mendarat di segmen Profiles dan strip usulan; dicek di audit mini. |
| `lib/settings-index.ts:29-30` (indeks cari Settings memetakan berkas ke pane) | kode | Hanya bila berkas dipecah atau diganti nama. |
| `routes/settings.tsx:68` (`LONG_PANES` memuat `subagents`) | kode | Pane menjadi jauh lebih pendek; apakah tetap "long" dicek di audit mini. |
| Tes yang mengunci pane: `subagents-section.test.tsx` (19 kasus), `primary-buttons.test.ts`, `controls-gate.test.tsx:9` (pengecualian `Combobox`/`Select` di berkas ini), `routes/settings-panes.test.tsx` | kode | Ya. |
| Fase 22 lain (22.2-d kartu API keys, 22.3, 22.4, 22.6, 23-g) | `rencana-fase-22.md` §4-§5 | Tidak ada yang menyebut `subagents-section.tsx`. 23-g menyentuh `external-agents-section.tsx`, bukan pane ini. |

Kesimpulan: tidak ada irisan lain di rencana yang mengedit berkas UI ini. Pecah Researcher hanya backend, jadi dua irisan tidak berbagi berkas.

## 6. Usulan irisan baru (untuk dimasukkan main chat ke rencana)

### 22.U-sa Subagents ringkas

Gelombang: GU2 (sudah ada irisan U-panes-b di sana) atau gelombang susulan GU2b; tidak ada irisan GU2 lain yang menyentuh berkas ini. Mockup: `mockup-subagents-ringkas.html` (8 pilihan visual disetujui pemilik 2026-11-19, §7).

| Irisan | Isi | Berkas | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 22.U-sa-1 | **Kerangka dan daftar.** Segmen Profiles/Settings (pilihan segmen diingat per sesi); kalimat penjelas tunggal; kartu 1 pindah ke segmen Settings dengan "Advanced"; kartu 2 menjadi strip usulan (hanya bila ada usulan); kartu 3 menjadi daftar baris lipat (satu baris terbuka sekaligus) dengan cari + All/Active + hitungan; keadaan kosong, tanpa hasil, tidak ada aktif, subagent mati; menu ⋯ pane (Import, Restore, Forget dismissed); ⋯ baris terbuka (Make default, Duplicate…, Delete…); profil mati tetap opasitas 70% (keputusan pemilik). Form lama dipakai apa adanya di bawah baris terbuka. | `apps/ui/src/components/settings/subagents-section.tsx` (boleh dipecah ke `subagents-list.tsx`, `subagents-settings-card.tsx`), `apps/ui/src/lib/settings-index.ts` bila berkas dipecah | Layar pertama 3 profil memuat ≤ 9 kontrol; satu primary per pane; tinggi isi 3 profil ≤ 260 px di 1280; semua keadaan mockup ada; teks mengikuti §3 rencana; kontras nama dan teks abu pada baris mati diukur (`test:ui-sweep --tier kontras`, terang dan gelap): bila di bawah 4,5:1, berhenti dan tanya pemilik, jangan ubah opasitas sendiri | `subagents-section.test.tsx` diperluas (segmen, baris lipat satu terbuka, cari, filter, strip, keadaan kosong/mati, ⋯ baris); `primary-buttons.test.ts`; `controls-gate.test.tsx`; `settings-panes.test.tsx`; typecheck, lint, vitest folder `components/settings` (`maxWorkers=2`) | S-m |
| 22.U-sa-2 | **Form dasar + Advanced.** Form profil menampilkan Name, Description, Instruction, Model, Tools; ikon, skill, batas angka, dan ID (profil baru) di "Advanced" terlipat; ID dibuat dari nama; peringatan risky mix di dalam form dan penanda di baris; "Edit then create…" memakai form yang sama di bawah baris usulan. Teks: "Works", Time limit / Steps / Result length. Catat keputusan di `apple-design.md` §11. | `subagents-section.tsx`, `subagent-icon-picker.tsx` (tidak berubah, dibuka dari Advanced), `docs/design/apple-design.md` | Ikon, skill, dan batas angka tidak terlihat sebelum "Advanced" dibuka; form muncul tepat di bawah barisnya; pembuatan dari usulan tetap menghasilkan profil mati | vitest form (Advanced terlipat, ID otomatis, peringatan, usulan→profil mati); uji Electron terang+gelap 720/1280/1920 untuk semua keadaan mockup (bukti di `docs/status/komparasi/bukti/22-sa/`) | S-m |

Kolom Sesi: **S-m** untuk keduanya (satu berkas utama, logika UI yang sudah ada, tanpa backend). Naik ke S-h bila pemecahan berkas memicu banyak regresi tes. Dua irisan berurutan (berkas sama), bukan paralel. Titik berhenti: PR dibuka; merge hanya dengan izin pemilik dan CI hijau.

### Urutan terhadap pecah Researcher

- Berkas tidak tumpang tindih (backend vs satu berkas UI), jadi keduanya boleh berjalan **paralel** dan di-merge dalam urutan apa pun.
- Rekomendasi: **22.U-sa-1 dan pecah Researcher dikerjakan dalam gelombang yang sama; 22.U-sa-2 sesudah pecah Researcher merge**, supaya uji Electron akhir dan bukti memakai profil Web researcher dan Local researcher yang nyata, dan agar penanda "risky mix" yang diuji adalah profil buatan pemilik, bukan Researcher lama.
- Bila pemilik ingin satu gelombang saja: 22.U-sa tetap bisa jalan lebih dulu; satu-satunya efek adalah tangkapan Electron memperlihatkan "Researcher" lama dengan penanda peringatan sampai pecah Researcher merge.

## 7. Keputusan visual: disetujui pemilik 2026-11-19

Jawaban pemilik atas 8 pilihan di PR 706 (lewat main chat). Tujuh mengikuti rekomendasi (A); butir 5 berbeda. Mockup menggambar semuanya. Dicatat ke `apple-design.md` §11 oleh 22.U-sa-2.

1. **Tombol "New profile" di segmen Settings.** **Disetujui:** A. Hanya di segmen Profiles.
2. **Strip usulan.** **Disetujui:** A. Satu baris per usulan dengan Create + ⋯.
3. **Aksi pane (Import, Restore defaults, Forget dismissed).** **Disetujui:** A. Menu ⋯ di samping "New profile".
4. **Fakta di baris.** **Disetujui:** A. Teks abu polos "Default model · 2 tools".
5. **Profil mati di daftar.** **Disetujui:** **B (beda dari rekomendasi).** Seluruh baris opasitas 70% seperti sekarang. **Direvisi pemilik 2026-11-19 setelah ukur kontras di Electron (teks abu 2,85:1 terang / 3,37:1 gelap):** opasitas 70% hanya pada avatar, nama, dan sakelar; teks abu "model · tool" tetap penuh (≥ 4,5:1).
6. **ID profil baru.** **Disetujui:** A. Dibuat dari nama, tampil hanya di Advanced profil baru.
7. **Label pembuka batas angka di Settings.** **Disetujui:** A. "Advanced" di semua tempat.
8. **Menjadikan profil default.** **Disetujui:** A. "Make default" di ⋯ baris terbuka, selain pilihan Default profile di Settings.
