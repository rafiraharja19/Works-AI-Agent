# 14b.17 Adopsi kontrol Works (menyelesaikan N14b-21)

Rencana implementasi. Asal: temuan **N14b-21** di `docs/status/komparasi/14b-6.md` dan audit berkas 2026-11-04. Keputusan pemilik: seluruh menu pilihan bawaan (daftar A) dan kontrol bawaan lain (daftar B nomor 17–21) dikerjakan dalam **satu sub-fase adopsi tersendiri**, bukan tersebar di sub-fase lain.

**Tambahan keputusan pemilik 2026-11-04:** semua toggle nyala/mati yang kini berupa `Checkbox` diubah menjadi `Switch` (inventaris dan pembagian irisan di §2C dan §4). Irisan baru **17e** mengerjakan Switch di pane yang tidak punya menu pilihan; irisan uji `PromptDialog` tetap **17f**; irisan penutup (gerbang) menjadi **17g**.

Dibuat dari pembacaan kode pada `origin/main` setelah PR 229 (worktree audit). Belum ada kode yang diubah. Angka berkas diperiksa ulang oleh pelaksana di awal pekerjaan (lihat §7).

## 1. Masalah dalam bahasa tampilan

Primitif bergaya Works sudah dibangun di 14b.6 (`Switch`, `Select`, `Combobox`, `BadgeList`) tetapi dipakai di **0 berkas**. Layar masih memakai kontrol bawaan peramban lewat pembungkus `NativeSelect` dan `<input>` mentah. Di layar ini tampak sebagai menu dengan latar dan tinggi baris sistem, kotak centang bawaan, dan kalender bawaan, bercampur dengan menu Works (model, mode) di sebelahnya. Tidak bisa diberi kolom cari, deskripsi, atau tint Apple HIG (`docs/design/apple-design.md`).

## 2. Cakupan (inventaris)

### A. Menu pilihan bawaan: 16 berkas, 32 pemakaian `NativeSelect`
| No | Berkas | Jml | Memilih apa | Irisan |
|---|---|---|---|---|
| 1 | `settings/providers-section.tsx` | 4 | Jenis penyedia, strategi kunci, penyedia, "Add a model…" | 17b |
| 2 | `settings/access-section.tsx` | 3 | Akses folder, transport MCP, kepercayaan | 17b |
| 3 | `settings/subagents-section.tsx` | 2 | Profil bawaan, model | 17b |
| 4 | `settings/developer-section.tsx` | 2 | Agen impor, filter alat | 17b |
| 5 | `settings/tool-hooks-card.tsx` | 1 | Kapan hook jalan | 17b |
| 6 | `settings/remote-section.tsx` | 1 | Balasan suara | 17b |
| 7 | `settings/plugins-section.tsx` | 1 | Sumber plugin | 17b |
| 8 | `knowledge/skills-tab.tsx` | 1 | Sumber skill | 17c |
| 9 | `knowledge/memory-tab.tsx` | 5 | Jenis, tingkat penting (form tambah, form ubah), filter jenis | 17c |
| 10 | `tasks/jobs-tab.tsx` | 3 | Jenis jadwal, mode job, catch-up | 17c |
| 11 | `tasks/reminders-tab.tsx` | 2 | Prioritas, pengulangan | 17c |
| 12 | `setup-page.tsx` | 1 | Akses folder saat setup | 17d (lihat catatan 14b.3) |
| 13 | `chat-branch-controls.tsx` | 1 | Pilihan kolom | 17d |
| 14 | `chat-artifact-action.tsx` | 1 | Kategori field | 17d |
| 15 | `chat-calc.tsx` | 2 | Satuan | 17d |
| 16 | `chat-calc-tools.tsx` | 2 | Target dan input terpilih | 17d |

### B. Kontrol bawaan lain (nomor 17–21 audit)
| No | Berkas | Kontrol | Pengganti | Irisan |
|---|---|---|---|---|
| 17 | `kit.tsx:89` | `Checkbox` (kotak centang bawaan) | `Checkbox` bergaya Works (lihat §4) | 17a |
| 18 | `tasks/reminders-tab.tsx` | kotak centang + `datetime-local` | `Checkbox`, `DateTimeField` | 17c |
| 19 | `tasks/jobs-tab.tsx` | `datetime-local` + `time` | `DateTimeField`, `TimeField` | 17c |
| 20 | `chat-artifact-action.tsx` | `datetime-local` | `DateTimeField` | 17d |
| 21 | `settings/subagents-section.tsx` | `type="file"` | `FilePickButton` | 17b |

### C. Toggle nyala/mati: `Checkbox` → `Switch` (keputusan pemilik 2026-11-04)
**Aturan putusan (satu aturan, supaya tidak diperdebatkan ulang per berkas):**
- **`Switch`** bila kontrolnya menyalakan/mematikan **suatu fitur, saluran, aturan, server, atau entri** (kata kerja "Enable/Allow/Turn on/Run/Show/Start/Keep/Learn/Check/Tidy/On"), baik langsung berlaku maupun lewat tombol Simpan.
- **`Checkbox`** tetap untuk: (1) **memilih butir dari daftar** (skill, tool, hari, kanal, jenis peristiwa), (2) **pernyataan persetujuan** ("I understand the risk…"), (3) **pengubah di samping kolom isian** ("No daily limit"), (4) **penanda selesai** (to-do pengingat).
- Semua `Switch` memakai `SwitchRow` (`components/ui/switch.tsx`, dibangun di 17a, PR 232): label di kiri dengan deskripsi opsional, sakelar di kanan, label ikut mengubah, nama aksesibel dari label.

**Inventaris (hitungan `grep -rn "<Checkbox"` di `origin/main` setelah PR 229; periksa ulang di awal tiap irisan):**

| Berkas | Pemakaian (label) | Putusan | Irisan |
|---|---|---|---|
| `settings/providers-section.tsx` | "Enabled" (form penyedia) | Switch | 17b |
| `settings/access-section.tsx` | "This server needs me to sign in (OAuth)" | Switch | 17b |
| `settings/subagents-section.tsx` | "Allow the agent to use subagents" (61); status aktif profil (501) | Switch ×2 | 17b |
| `settings/subagents-section.tsx` | Skill terpilih (114), skill tak tersedia (127), tool profil (226) | **Checkbox** (pilih dari daftar) | tetap |
| `settings/developer-section.tsx` | "Turn on the MCP server" (27); "Allow the assistant to run code" (112) | Switch ×2 | 17b |
| `settings/tool-hooks-card.tsx` | "Run tool hooks" | Switch | 17b |
| `settings/remote-section.tsx` | "Allow remote access" (59); "Enable the Telegram channel" (174) | Switch ×2 | 17b |
| `knowledge/catalog-tab.tsx` | "Approve verified items automatically" | Switch | 17e |
| `settings/approvals-section.tsx` | "Enabled" per aturan (45); "Smart approval" (125) | Switch ×2 | 17e |
| `settings/browser-section.tsx` | "Allow the assistant to use a browser" | Switch | 17e |
| `settings/desktop-section.tsx` | Keep running in tray, Start with Windows, Start in tray, Desktop notifications, Remote images (36–91) | Switch ×5 | 17e |
| `settings/desktop-section.tsx` | Jenis peristiwa notifikasi (77, satu per peristiwa) | **Checkbox** (pilih dari daftar) | tetap |
| `settings/email-card.tsx` | "Enable the Email channel" | Switch | 17e |
| `settings/external-agents-section.tsx` | "Allow Claude Code to work on my code" | Switch | 17e |
| `settings/learning-card.tsx` | "Learn from my work in the background" (93) | Switch | 17e |
| `settings/learning-card.tsx` | "No daily limit" (117) | **Checkbox** (pengubah kolom isian) | tetap |
| `settings/memory-upkeep-card.tsx` | "Tidy memories weekly" | Switch | 17e |
| `settings/proactive-card.tsx` | "Check in the background" | Switch | 17e |
| `settings/project-instructions-card.tsx` | "Add to the prompt" per folder | Switch | 17e |
| `settings/webhooks-card.tsx` | "On" per webhook | Switch | 17e |
| `settings/whatsapp-card.tsx` | "Enable the WhatsApp channel" (107) | Switch | 17e |
| `settings/whatsapp-card.tsx` | "I understand the risk…" (71) | **Checkbox** (persetujuan) | tetap |
| `tasks/job-permissions.tsx`, `tasks/jobs-tab.tsx` | Tool, hari, kanal notifikasi, peristiwa notifikasi | **Checkbox** (pilih dari daftar) | tetap (17c hanya memeriksa tampilannya) |
| `tasks/reminders-tab.tsx` | Tandai selesai (input mentah) | **Checkbox** (penanda selesai) | 17c |

Total **26 Switch** (9 di 17b, 17 di 17e) dan 12 `Checkbox` yang sengaja tinggal (11 pemakaian `<Checkbox` ditambah kotak mentah pengingat). Dua irisan ini tidak berbagi berkas dengan 17c, 17d, dan satu sama lain, jadi aman paralel.

### Di luar cakupan (dengan alasan)
- Slider dan angka di `chat-artifact-parametric-chart.tsx`: kontrol di dalam artifact, kemungkinan sengaja. Dinilai di sapuan; tidak diubah.
- `<details>` di 7 berkas (lipatan bawaan): bukan menu pilihan. Dinilai di sapuan visual 17g; bila segitiga bawaan terlihat janggal, dicatat sebagai temuan, tidak dikerjakan di sini.

## 3. Aturan pemetaan (satu aturan untuk semua berkas)

| Kasus | Gunakan |
|---|---|
| Pilihan ≤ 7 butir, tetap | `Select` |
| Pilihan > 7 butir, atau daftar dinamis (model, penyedia, profil) | `Combobox` (ada kolom cari) |
| Pengaturan nyala/mati (lihat §2C) | `SwitchRow` |
| Memilih butir dalam daftar, persetujuan, pengubah kolom isian, penanda selesai | `Checkbox` |
| Tanggal dan jam | `DateTimeField` / `TimeField` (§4) |
| Memilih berkas atau folder | `FilePickButton` (§4); folder lewat `PathPicker` 14b.14a bila sudah ada |

Pilihan di chat (`chat-calc*`, `chat-branch-controls`, `chat-artifact-action`) tampil di dalam blok pesan: pakai `Select` dengan `className` kecil (tinggi 28–32 px), bukan `Combobox`.

Menu yang tampil di `Select` memuat label, deskripsi satu baris bila ada (mis. "Take turns" / "Use each key in order"), dan centang pada pilihan aktif, seperti `components/model-picker.tsx`.

## 4. Irisan

### 17a Primitif tambahan dan penyesuaian
| Perubahan | Berkas | Tes |
|---|---|---|
| `Select`/`Combobox`: dukung `required`/`name` secara semantik (input tersembunyi untuk `FormData` bila ada form yang membacanya), `size="sm"` untuk blok chat, `disabled`, lebar mengikuti pemicu, label tak ditemukan → `placeholder` | `components/ui/select.tsx` | `controls.test.tsx`: keyboard (panah, Home/End, Enter, Esc), `aria-selected`, filter di `Combobox`, `disabled` |
| `Checkbox` bergaya Works: kotak 16 px, sudut `rounded-sm`, centang ikon, fokus cincin; tetap `<input type="checkbox">` tersembunyi secara visual agar form dan pembaca layar tetap benar | `components/kit.tsx` | Klik, Space, fokus, disabled, terang/gelap |
| `DateTimeField` dan `TimeField` (popover: kalender bulanan + jam/menit dengan `Select`; nilai tetap string ISO lokal seperti `datetime-local` agar kode pemanggil tidak berubah; ketik langsung tetap bisa) | `components/ui/date-time-field.tsx` *(baru)* | Pilih tanggal, ketik, batas min/max, kosong, nilai tidak valid, zona waktu lokal |
| `SwitchRow`: baris label + deskripsi + `Switch` (label ikut mengubah, `aria-labelledby`/`aria-describedby`). **Sudah ada di PR 232**; irisan lain tidak perlu membuatnya lagi | `components/ui/switch.tsx` | `controls-17a.test.tsx` (2 tes) |
| `FilePickButton`: `Button` yang membuka dialog berkas; `<input type="file">` tersembunyi di dalam komponen; nama berkas terpilih tampil di sebelahnya | `components/ui/file-pick-button.tsx` *(baru)* | Pilih, ganti, batalkan |
| Helper tes `pickOption(user, nama, label)` supaya tes lama (yang memakai `selectOptions`) mudah dipindah | `test/` (sesuai pola yang ada) | — |

Keputusan terbuka yang diputuskan pelaksana di 17a, lalu dicatat di PR: apakah `DateTimeField` memakai kalender buatan sendiri (tanpa pustaka baru, disarankan) atau pustaka kecil. Default: buatan sendiri, mengikuti pola `Popover`.

### 17b Settings (berkas 1–7 dan nomor 21)
Ganti `NativeSelect` di tujuh berkas pane Settings. `providers-section`: "Add a model…" dan pilihan penyedia memakai `Combobox`; jenis penyedia dan strategi kunci memakai `Select` dengan deskripsi. `subagents-section`: model memakai `Combobox`; impor profil memakai `FilePickButton`. Tes tiap berkas (`*-section.test.tsx`) dipindahkan ke `pickOption`.

**Switch di 17b (9 pemakaian, berkas yang sama):** `providers-section` (Enabled), `access-section` (OAuth), `subagents-section` (61 dan 501; tiga `Checkbox` daftar skill/tool tetap), `developer-section` (27, 112), `tool-hooks-card` (92), `remote-section` (59, 174) → `SwitchRow`. Tes yang memakai `getByRole("checkbox", …)` untuk toggle ini diganti `getByRole("switch", …)` (nama dan `aria-checked`); jangan menurunkan cakupan.

### 17c Knowledge dan Tasks (berkas 8–11, nomor 18–19)
Ganti `NativeSelect` di `skills-tab`, `memory-tab` (lima pemakaian; filter jenis "All" tetap bisa dikosongkan), `jobs-tab`, `reminders-tab`. Ganti `datetime-local` dan `time` dengan `DateTimeField`/`TimeField`; kotak centang pengingat dengan `Checkbox` (penanda selesai, bukan Switch). Checkbox tool/hari/kanal/peristiwa di `job-permissions` dan `jobs-tab` sengaja tetap `Checkbox` (§2C); 17c hanya memeriksa tampilannya. Perhatikan validasi `required` pada form tugas: tombol simpan nonaktif atau pesan galat tetap muncul bila tanggal kosong.

### 17d Chat dan setup (berkas 12–16, nomor 20)
Ganti di `chat-branch-controls`, `chat-artifact-action`, `chat-calc`, `chat-calc-tools`, dan `DateTimeField` di aksi artifact. Pastikan popover tidak terpotong oleh `overflow` blok pesan (popover Radix dirender di portal; uji di blok yang dapat digulir) dan tidak menutup saat pesan streaming. **`setup-page.tsx`:** berkas ini diumumkan akan dihapus/diganti di 14b.3. Bila saat 17d dimulai berkas itu sudah hilang, lewati nomor 12; bila masih ada, ganti pemilih aksesnya saja.

### 17e Switch di pane tanpa menu pilihan (17 pemakaian, 12 berkas)
Ganti `Checkbox` toggle nyala/mati menjadi `SwitchRow` di: `knowledge/catalog-tab`, `settings/approvals-section` (45, 125), `browser-section`, `desktop-section` (36–91, lima; `notifyEvents` di baris 77 tetap `Checkbox`), `email-card`, `external-agents-section`, `learning-card` (93; "No daily limit" tetap), `memory-upkeep-card`, `proactive-card`, `project-instructions-card`, `webhooks-card`, `whatsapp-card` (107; pernyataan risiko di 71 tetap). Tes tiap berkas yang memakai `getByRole("checkbox", …)` untuk toggle ini diganti `getByRole("switch", …)`: `catalog-tab`, `approvals-section`, `browser-section`, `external-agents-section`, `learning-card` (5), `memory-upkeep-card`, `proactive-card`, `project-instructions-card`, `webhooks-card`, serta cek `pages.test.tsx`. Perilaku async (mis. `approvals-section` Enabled per aturan memanggil API lalu menyegarkan) tidak berubah: sakelar mengikuti nilai dari server, tidak optimistis; saat `busy` sakelar `disabled`. Dikerjakan dengan `SwitchRow` dari 17a, tanpa membuat komponen baru. Boleh paralel dengan 17b–17d (berkas tidak beririsan).

### 17g Gerbang dan penutup
| Perubahan | Berkas | Tes |
|---|---|---|
| Hapus `NativeSelect` dari `unstyled.tsx` (tak ada pemakai) | `components/ui/unstyled.tsx` | Typecheck |
| **Gerbang Switch/Checkbox** (`controls-gate.test.tsx`, baru): `Checkbox` hanya boleh dipakai di daftar berkas pengecualian beralasan (`subagents-section`, `desktop-section`, `learning-card`, `whatsapp-card`, `job-permissions`, `jobs-tab`, `reminders-tab`); pemakaian baru di berkas lain membuat tes merah dengan pesan "toggle nyala/mati memakai SwitchRow (rencana-14b-17 §2C)" | `components/controls-gate.test.tsx` | Mutasi tangan: sisipkan `<Checkbox` di berkas lain; tes harus merah |
| Perluas gerbang `raw-buttons.test.tsx`: tidak ada `<NativeSelect`, `type="checkbox"`, `type="datetime-local"`, `type="time"`, `type="file"` di luar `components/ui` (daftar pengecualian tertulis dan beralasan) | `components/raw-buttons.test.tsx` | Mutasi tangan: sisipkan satu `<NativeSelect` lalu `type="time"`; tes harus merah |
| Lint: aturan ESLint `no-restricted-syntax` untuk `NativeSelect` dan `input[type=checkbox|time|datetime-local|file]` | konfigurasi lint | `npm run lint` |
| Dokumen: `apple-design.md` §4 (daftar kontrol resmi), `rencana-14b.md` (tutup N14b-21; baris 14b.17 sudah ada), `status/fase-14b.md`, laporan `komparasi/14b-6.md` (koreksi 16 berkas, 32 pemakaian) | docs | — |

### 17f Uji interaksi `PromptDialog` (T6-7)
Asal: T6-7 di `docs/status/laporan-uji-14b-16-2-5-6.md`. Catatan lama ("New profile di Subagents tidak membuka `[role=dialog]`") salah sasaran: "New profile" memang formulir inline. `PromptDialog` sekarang dipakai di tiga tempat dan belum pernah diuji di aplikasi nyata:
- `settings/subagents-section.tsx`: "Duplicate profile" (ID salinan, nilai awal `<id>-copy`);
- `conversation-menu.tsx`: "Rename conversation";
- `conversation-menu.tsx`: "Set a goal".

| Perubahan | Berkas | Tes |
|---|---|---|
| Skenario interaksi Electron nyata untuk ketiga dialog: dialog terbuka dengan `role="dialog"`, fokus awal di kolom teks, Enter mengirim nilai, Esc membatalkan tanpa efek, fokus kembali ke pemicu, kolom kosong tidak dikirim, terang dan gelap | `apps/desktop/test/` (skenario baru atau tambahan di `ui-sweep-scenarios.mjs`) | Lulus di kedua tema; tangkapan layar masing-masing dialog |
| Catat di `rencana-14b.md` 14g bahwa penggantian `window.prompt` di Subagents sudah terpenuhi lewat "Duplicate profile", supaya tidak dikerjakan dua kali | `docs/design/rencana-14b.md` | — |

Irisan ini mandiri dan boleh dikerjakan kapan saja setelah 17a; tidak menyentuh berkas A/B di atas.

## 5. Verifikasi (wajib, sama untuk tiap irisan)
1. `cd apps/ui && npm run typecheck && npm run lint && npm test && npm run build`. Backend tidak disentuh; suite penuh hanya dijalankan bila ada kontrak yang berubah.
2. Electron nyata, terang dan gelap, skala Windows 125% dan zoom 150%: buka tiap layar di daftar, buka menu, pilih lewat mouse dan keyboard (panah, Enter, Esc, Tab), pastikan fokus kembali ke pemicu, popover tidak terpotong, teks panjang terpotong dengan tooltip.
3. Tangkapan layar sebelum dan sesudah untuk tiap berkas, disimpan di `docs/design/foto-adopsi-kontrol/`.
4. Sapuan `ui-sweep-scenarios.mjs`: tidak ada kegagalan baru; skenario baru `kontrol-seragam` memeriksa bahwa tidak ada `<select>`, kotak centang bawaan, dan input tanggal bawaan yang tampil di tiap layar.
5. Aksesibilitas: pemicu `role="combobox"`, daftar `role="listbox"`, `Switch` `role="switch"`; label terbaca pembaca layar.

## 6. Cabang dan PR
Satu cabang per irisan dari `origin/main`: `fase-14b-17a-primitif`, `…-17b-settings`, `…-17c-knowledge-tasks`, `…-17d-chat`, `…-17e-switch`, `…-17f-promptdialog`, `…-17g-gerbang`. 17a lebih dulu. 17b–17f boleh paralel setelah 17a merge (17g terakhir), tetapi **tidak boleh menyentuh berkas yang sama** (daftar di §2 sudah dipisah per irisan). Berhenti di tiap PR untuk tinjauan pemilik. Merge hanya dengan izin dan CI hijau. Commit memakai `git -c user.name="RAFI RAHARJA" commit`. Dikerjakan di Sonnet (Opus hanya merencanakan).

## 7. Risiko dan hal yang harus diperiksa pelaksana
- **Angka di laporan 14b.6 (18 berkas) tidak sama dengan hitungan audit (16 berkas, 32 pemakaian).** Hitung ulang dengan `grep -rl "<NativeSelect"` sebelum mulai; pakai hasil hitungan itu sebagai acuan.
- **Tes lama memakai `selectOptions`** pada `<select>` asli; semuanya patah setelah penggantian. Pindahkan ke `pickOption`, jangan menurunkan cakupan.
- **Form yang membaca `FormData`:** `Select` adalah tombol, bukan `<select>`. Periksa tiap form; bila ada yang membaca nilai dari DOM, pakai `name` (input tersembunyi) atau ubah ke state.
- **Popover di dalam dialog/sheet:** dialog Radix menampung popover; periksa urutan fokus dan z-index (skala z 14b.6d).
- **Filter yang boleh kosong** (`memory-tab` "All"): nilai `""` harus tetap bisa dipilih dan ditampilkan.
- **Tanggal:** `DateTimeField` harus mengembalikan string yang sama dengan `datetime-local` (`YYYY-MM-DDTHH:mm`) supaya API dan tes lama tidak berubah.
- **Pilihan lama yang `disabled` dengan alasan** (mis. jenis penyedia `gemini`): tetap tampil dan nonaktif, beserta alasan di tooltip.
- **Primitif di blok yang sering render ulang (streaming)** harus diuji dengan render ulang berulang. Asal: 17d menemukan daftar `Select` merebut fokus pada tiap token, dan Esc di popover ikut menghentikan jawaban; tes 17a tidak menangkap keduanya.

## 8. Selesai bila
- Tidak ada `NativeSelect` dan tidak ada `<input>` checkbox/tanggal/jam/berkas mentah di luar `components/ui`; gerbang tes dan lint menjaganya.
- Tidak ada toggle nyala/mati yang masih berupa `Checkbox` (26 diubah, sisanya sengaja tinggal dan dijaga `controls-gate.test.tsx`).
- Semua layar di §2 memakai primitif Works, terbukti lewat tangkapan layar terang dan gelap.
- Tes lama berpindah ke primitif baru tanpa penurunan cakupan; mutasi tangan pada gerbang merah.
- N14b-21 ditutup di `rencana-14b.md` dan laporan 14b.6 dikoreksi.
