# 11.2a Audit masukan demo pemilik (2026-11-14)

Audit saja: tidak ada kode, mockup, seed, atau gerbang yang diubah. Sumber masukan: [masukan.md](../../../design/foto-11-2-pemilik/masukan.md) (10 foto). Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran kecuali pemilik memutuskan lain.

## Cara uji
- Commit dasar `6647ff87` (main). Electron nyata lewat `demo-semua.mjs --reset --no-build` dengan data sendiri `D:\VSCode\Works-demo-data-p11-2a` dan WORKS_PYTHON dari checkout utama. DB nyata tidak disentuh. Proses demo milik sesi lain tidak disentuh.
- PNG 1280 × 800 terang + gelap, diambil lewat CDP. Tema diganti lewat `localStorage["works.theme"]` + `data-theme` (bukan hanya `desktop.setTheme`, yang tidak mengubah tema renderer). Semua PNG ada di folder ini.
- DPR jendela 1,25: `border-[0.5px]` terbaca 0,8 px di `getComputedStyle`. Angka di tabel ditulis menurut kelas (0,5 px).
- Batas uji: jendela Electron berstatus `visibilityState = hidden` (tertutup jendela lain), jadi (1) klik mouse OS nyata gagal diulang (kontrol no-drag pun tidak merespons klik skrip), dan (2) `queryLocalFonts()` menolak "Page needs to be visible". Dua hal itu ditandai di bawah sebagai **belum terbukti di Electron yang tampak**.

## Ringkasan akar
| Butir | Akar | Berkas |
|---|---|---|
| 1 Kotak jawaban | Fitur "pilih jawaban" 6.5: pembungkus tiap jawaban bot memakai `bg-surface` saat dipilih dan `bg-surface/55` saat hover | `chat-message-item.tsx:140-148` |
| 2 Code font | `<input type="text">` + regex, sesuai rencana 14b.21 ("teks bebas") | `appearance-section.tsx:211-230` |
| 3 Settings | Tiga keluarga kartu berbeda; satu memakai kelas yang tak punya token (`rounded-card`, radius 0); segmented varian `default` memotong teks | lihat §3 |
| 4 Landing | L4.1/14b.3a (hapus kartu + catatan) belum dikerjakan; chip masih ada | `chat-landing-state.tsx:63-105` |
| 5 Tombol lipat sidebar | Tombol "Collapse sidebar" berada di wilayah geser jendela (`-webkit-app-region: drag`): selektor no-drag hanya mencakup anak `.app-toolbar` | `app-sidebar.tsx:169`, `styles.css:415` |
| 6 Folder/terminal | `canOpen = bridge && folder`; tanpa folder tombol `aria-disabled`; landing tidak punya `conversationId` jadi query folder mati | `chat-toolbar-actions.tsx:49-60` |

## 1. Jawaban AI berkotak (foto 1)
**Keadaan sekarang.** Terbukti sama dengan foto 1: setelah jawaban diklik, jawaban + baris aksi (copy, retry, simpan, suara, ⋯, jam) berada dalam kotak `rgb(242,242,247)` radius 12. Hover menampilkan kotak 55 % yang sama; kotak bertahan karena pilihan disimpan global (`source-answer.ts`). PNG: `b1-0-jawaban-awal-terang`, `b1-1-jawaban-hover-terang`, `b1-2-jawaban-terpilih-terang`, `b1-3-jawaban-terpilih-gelap`, `b1-4-jawaban-hover-gelap`.

**Akar.** `chat-message-item.tsx:140-148`: bila `isSelectableAnswer` (bot, tanpa error, ada teks) pembungkus diberi `-mx-1.5 rounded-lg px-1.5 py-0.5`, lalu `bg-surface` (terpilih) atau `hover:bg-surface/55`. Klik di mana pun (termasuk saat memilih teks) memilih jawaban. Pilihan menentukan isi kartu Sources ("Answer N of M"). Bubble pesan pengguna tidak terkena.

**Mockup / konflik.** Mockup `#sources` mendefinisikan `.msel` (`background: surface-1` saat `.cur`, 55 % saat hover, radius 8, sorotan fokus). Pemilik menyetujui bentuk ini di 6.5a (`perbaikan-pasca-audit-14b.md`). **Masukan sekarang bertentangan dengan mockup yang disetujui.** Pertanyaan P1.

**Usulan 11.2b.** Hapus kelas latar/hover/padding pembungkus sesuai keputusan P1; perbarui tes `sources`/`app-sidebar`/`chat-bubble` yang mengunci kelas itu dan seksi gerbang `sources`. Berkas: `chat-message-item.tsx`, `lib/source-answer.ts` (bila P1 = hapus pilihan), `inspector/sources-card.tsx`, tes terkait. Selesai bila: PNG terang+gelap tanpa kotak saat diam/hover/klik; Sources tetap benar.

## 2. Code font (foto 2)
**Keadaan sekarang.** Kolom teks 200 × 30 px, placeholder "JetBrains Mono", deskripsi "Installed fonts only. Empty uses JetBrains Mono." PNG: `b2-codefont-light`, `b2-codefont-dark`. Pola acuan "Interface font" = komponen `Select` (160 × 32, 12 px, chevron ganda), opsi bisa membawa `fontFamily` untuk pratinjau (`ui/select.tsx:12`); `Combobox` = varian dapat dicari.

**Akar.** `appearance-section.tsx:211-230` + `CODE_FONT_PATTERN` / `codeFontCss` di `lib/appearance.ts:36-48`. Nilai dipasang sebagai `--font-code-user`; nama yang tidak terpasang diam-diam jatuh ke `--font-mono`.

**Sumber daftar font (tiga pilihan).**
- Tidak ada IPC atau dependensi daftar font sekarang. `window.queryLocalFonts` ada di renderer tetapi `configureSession` (`main.mjs:624-626`) hanya mengizinkan `media`, `notifications`, `clipboard-sanitized-write`, `fullscreen`. Tanpa izin `local-fonts` hasilnya **0 font** (terukur). Dengan izin: API hanya memberi family/style, tanpa tanda monospace; perlu heuristik klien (ukur lebar "iiii" vs "WWWW" di canvas). Belum teruji karena jendela tersembunyi.
- IPC baru `desktop:list-fonts` (baca-saja, `assertTrusted`) atau dependensi pembaca font.
- Daftar tetap (mis. JetBrains Mono, Cascadia Code, Consolas, Fira Code, Source Code Pro).

**Keamanan (keputusan pemilik).** Izin `local-fonts` memberi halaman tepercaya (`app://works`) daftar font terpasang: sidik jari ringan, tanpa jalur berkas, tanpa tulis. IPC baru menambah satu permukaan IPC. Daftar tetap tidak menambah apa pun.

**Mockup / konflik.** Mockup memuat keadaan `appearance-font-salah` ("Font kode tidak valid") dan `rencana-14b-21.md:73` menetapkan "teks bebas". Menjadi list menghapus keadaan galat itu dan mencabut keputusan tercatat. Pertanyaan P2.

**Usulan 11.2c.** Ganti input dengan `Combobox` (opsi pertama "Default (JetBrains Mono)", nilai "" ), hapus blok galat; pertahankan `CODE_FONT_PATTERN` untuk nilai tersimpan lama. Berkas: `appearance-section.tsx`, `lib/appearance.ts`, tes `appearance-section.test.tsx`; tambah `main.mjs`/`preload.cjs` hanya bila memilih IPC. Selesai bila: PNG terang+gelap daftar terbuka; font tersimpan lama tetap terbaca.

## 3. Settings: inventaris inkonsistensi
### Acuan (foto 3, Appearance › General), terukur di Electron
| Elemen | Nilai |
|---|---|
| Judul kelompok (di luar kartu) | 12 px / 500, `muted-foreground`, padding `2 4 6` |
| Kartu | `bg-background` (putih; mockup `.card` transparan), radius 12 (`rounded-xl`), `border-[0.5px] border-border`, margin bawah 12, `overflow-hidden` |
| Baris | `px-3.5 py-[9px]`, `border-t-[0.5px] border-border` (kecuali baris pertama), gap 10, `text-callout` |
| Label | 13 / 400, `foreground` |
| Deskripsi | di bawah label, 12 / 400, `muted-foreground`, leading 1,45 |
| Select | 160 × 32, teks 12, radius 8, rata kanan baris |
| Segmented | varian `pane`: tinggi ±30, teks 12, padding `3 11`, radius 12 (kartu) |
Sumber: `appearance-section.tsx:66-85` (`Row`, `PaneCard`, `PaneHeading`). Mockup `.card/.r/.sec` (radius 12, 0,5 px, `.r` 9 × 14, 13 px, `.sec` 12/500) cocok dengan acuan. **Masukan pemilik selaras dengan mockup; tidak ada konflik di §3 kecuali pertanyaan P3.**

### Akar umum (satu perbaikan memberi hasil terbanyak)
1. **`Card`** (`kit.tsx:19-39`): `rounded-lg border border-border bg-card p-4 sm:p-5`, judul `text-headline font-semibold` (15/600), deskripsi `text-body` (14), isi bertumpuk tanpa garis pemisah. Dipakai 14 pane. Penyebab (a), (c), (f), (g) dan border 1 px (bukan 0,5).
2. **`PaneCard`/`PaneRow`** (`usage-section.tsx:122-147`): kelas **`rounded-card`**. Token `--radius-card` **tidak pernah didefinisikan** di `styles.css` (hanya `--radius-xs…3xl`, `-control`, `-full`), jadi radius terukur **0 px**. Itu penyebab "terlalu kotak" (foto 5). Sisa rename 14b.6 yang lolos `design-tokens.test.ts`. Kena juga `chat-chapters.tsx:173`. Baris memakai `border-t` 1 px dan `py-2` (acuan 0,5 px, 9 px); `hint` sebaris, bukan di bawah.
3. **`bg-card`** pada kartu gaya acuan di Notifications (`notifications-section.tsx`): kartu bergaya benar tetapi berlatar `surface` (242,242,247) = "masih biru" (foto 4). Mockup `.card` tanpa latar.
4. **`SegmentedControl` varian `default`** (`ui/segmented-control.tsx`): `flex-1 truncate whitespace-nowrap px-0.5 text-caption` dalam `inline-flex`; lebar menyusut sehingga label dipotong (foto 7). Varian `pane` tidak terkena.
5. **Judul turunan H3 14/600** (Learned recently, Waiting for you, Allowed sites, Paired devices, dsb.) dan `Field` label 14/600 (`kit.tsx`) di dalam kartu: ukuran berbeda dari baris 13/400 (foto 6).

### Tabel per pane (jenis a–g; nilai sekarang → acuan)
Singkatan: **C** = `Card` (kit.tsx), **P** = `PaneCard`/`PaneRow` (usage-section), **R** = `Row`/`PaneCard` acuan (appearance-section), **N** = kartu Notifications.

| Pane | Kartu / baris | Jenis | Nilai sekarang | Acuan | Komponen |
|---|---|---|---|---|---|
| Appearance | General, Code, baris-barisnya | – (acuan) | – | – | R |
| Appearance | Code font | e | input teks 200 × 30 | Select 160 × 32 | `appearance-section.tsx:211` |
| Appearance | "Light/Dark code theme" (CodeThemePicker) | c | label 12, select 294 × 32 teks 14 di luar pola baris | baris 13/12, Select 160 | `code-theme-picker.tsx` |
| Notifications | Channels, Delivery, Quiet hours, Chat, Scheduled work, Inbox and app (6 kartu) | a | bg 242,242,247 | tanpa isi warna | N (`bg-card`) |
| Notifications | judul kartu di dalam kartu | c | 13/500 hitam | mockup `.ch` 13/500: **sama dengan mockup**, beda dari foto 3 (judul di luar) | N |
| Notifications | Play sound, Task finished, Task failed, Needs approval, Missed run, Reminders due | f | tanpa deskripsi | judul + deskripsi 12 | `Row` |
| Personal | About you, Persona | a, b(1 px), c, g | C: bg `surface`, border 1 px, judul 15/600, deskripsi 14, label 14/600, textarea `rounded-md` 8, Save/Discard di dalam | R | C |
| Personal | What Works remembers | b | radius **0**, border 1 px (foto 5) | radius 12, 0,5 | P (`rounded-card`) |
| Personal | Learning (+ "Learned recently", "Waiting for you") | b, c, d, g | radius 0; H3 14/600; deskripsi 12–14 campur; segmented "Standard / Thorough" memotong ("Thorou…", 112 × 26, teks 11) | baris 13/12, segmented `pane` | P + `learning-card.tsx` |
| Models & keys | Providers, Roles | – (baris selaras; `border-hairline`, 12 px) tetapi baris memakai `py-2` dan select 224 × 32 teks 14 | select 160, teks 12 | `providers-section.tsx` |
| Models & keys | API keys | a, c, g | C bg `surface`, judul 15/600 | R | C |
| Models & keys | input form | c | `h-10` rounded-md teks 14 | tinggi 32, teks 12–13 | `Field` |
| Usage & budget | This month, Budget, By model | b, g | radius 0 (P); baris `border-t` 1 px; hint sebaris | radius 12, 0,5, deskripsi di bawah | P |
| Usage & budget | Usage, Tool result compression, Background learning | a, c, d | C; segmented Period "30 d…/90 d…" dan "Measure only" terpotong (sw 74 > cw 47) | R + segmented `pane` | C + SegmentedControl default |
| Approvals & safety | Approval requests, Rules, Always blocked | a, c, g | C; judul 15/600; sub-bagian dipisah `border-t` 1 px | R | C |
| Approvals & safety | Rule action / Rule applies to | d, e | segmented default 288 × 26 (varian `default`) | segmented `pane` atau Select | SegmentedControl |
| Access | Allowed folders, Outside allowed folders | b | radius 0 | 12 | P |
| Access | Project instructions, MCP servers | a, c | C | R | C |
| Automations | Webhooks, Proactive checks, Tool hooks | b | radius 0 | 12 | P |
| Automations | select "When" | e | 294 × 32 teks 14 | 160 × 32 teks 12 | `proactive-card.tsx` |
| Subagents | Subagents, Suggested profiles, Subagent profiles | a, c, g | C; judul 15/600 | R | C |
| Coding agents | Coding agents, Runs | a, c | C; grid 10rem + `border-t` 1 px | R | C |
| Connectors | Add a plugin, Waiting, Installed plugins | a, c, e | C; Select "Source" selebar 589 px | Select 160 rata kanan | C + Select |
| Browser & vault | Browser, Vault | a, c | C | R | C |
| Browser & vault | segmented "Browser to use" | d | "Works browser" terpotong (sw 83 > cw 78) | segmented `pane` | SegmentedControl default |
| Remote | Remote access, Telegram, Email, WhatsApp | a, c, e | C; sub-judul H3 14/600; Select "Voice replies" 589 px; kotak peringatan warning radius 12 | R | C |
| Data & backups | Data cleanup, Memory upkeep, Archived chats, Backups | a, c | C | R | C |
| Desktop | Desktop app, Maintenance | a, c | C | R | C |
| Diagnostics | Status, Developer mode | – | baris sudah gaya acuan (R-like, `border-t-[0.5px]`) | – | `SCard/SRow` (diagnostics-section) |
| Diagnostics | Backend status, Capabilities | a, c | C | R | C |
| Developer | Works as an MCP server, Tool result compression, Build | – | gaya acuan (`SCard`) | – | `SCard/SRow` |
| Developer | Tools, Run code, Import from another agent | a, c | C; select "Show" 160 teks 14; daftar tool `py-2` tanpa garis atas | R | C |

Catatan: (e) segmented 2–3 opsi memang sah menurut HIG (§4) dan dipakai Appearance sendiri; yang diinventaris adalah varian `default` yang memotong teks serta Select selebar kolom (Source, Voice replies) yang tidak mengikuti pola baris-kanan. Pane Personal juga memuat `input[type=checkbox]` (Checkbox pengecualian) dan Subagents `input[type=file]` tersembunyi; keduanya komponen resmi, bukan pelanggaran.

PNG tiap pane (terang + gelap, bergulir, `-1…-N`): `s-<pane>-light-N.png`, `s-<pane>-dark-N.png`.

### Pertanyaan P3 untuk pemilik
Form berat (textarea Persona/About you, API key, aturan Approvals, MCP, Webhooks) tidak punya pola "label kiri, kontrol kanan". Mockup `.card/.r` hanya mencakup baris sederhana.

### Usulan sub-phase Settings
- **11.2d Fondasi (berurutan, pertama).** Satu set komponen bersama (`PaneHeading`, `PaneCard`, `PaneRow`/`Row` dengan deskripsi di bawah, 0,5 px, 9 × 14, tanpa latar) di berkas bersama; `Card` pane diganti atau dibatasi; definisikan atau hapus `rounded-card` (+ `chat-chapters.tsx`); `SegmentedControl` default tidak memotong teks; tambahkan tes pengunci (setiap `rounded-*` memetakan ke token terdefinisi). Berkas: `styles.css`, `design-tokens.test.ts`, `ui/segmented-control.tsx`, `kit.tsx`, `usage-section.tsx`, `appearance-section.tsx`, `chat-chapters.tsx`. Selesai bila: tes pengunci hijau; PNG Appearance/Notifications/Usage terang+gelap sama dengan acuan.
- **11.2e Kelompok General + Models + Safety** (`notifications-section`, `personal-section`, `learning-card`, `remembers-card`, `memory-upkeep-card`, `providers-section`, `keys-section`, `usage-section`, `approvals-section`, `access-section`, `project-instructions-card`). Setelah 11.2d.
- **11.2f Kelompok Work + Devices** (`automations-section`, `webhooks-card`, `proactive-card`, `tool-hooks-card`, `subagents-section`, `external-agents-section`, `plugins-section`, `browser-section`, `remote-section`, `email-card`, `whatsapp-card`, `data-section`, `desktop-section`, `diagnostics-section`, `developer-section`). Setelah 11.2d; berkas terpisah dari 11.2e, jadi **11.2e dan 11.2f boleh paralel**.
- Tiap sub-phase: PNG terang+gelap per pane, `test:ui-sweep`, vitest. Beban berat per sub-phase (banyak berkas): Sonnet high.

## 4. Halaman awal chat (foto 8)
**Keadaan sekarang.** Sapaan + composer + dua kartu ("What I can help with", "Limits") + tiga chip mono (Set a reminder, Summarize a document, Plan my week) + catatan mono "No conversation yet. Your history is kept until you delete it." PNG: `b4-landing-light`, `b4-landing-dark`. Banner "Works is not connected…" di atas adalah SetupBanner (di luar masukan; muncul karena data demo tanpa kunci).

**Akar.** `chat-landing-state.tsx`: kartu di baris 63-82, chip 84-101 (memanggil `send(suggestion)` langsung), catatan 105. Kunci i18n: `bot.landingCanHelp*`, `bot.landingLimit*`, `bot.suggestSchedule/Tasks/Plan` hanya dipakai berkas ini; `bot.empty` juga hanya dipakai berkas ini (`sidebar-recents.tsx` memakai `bot.emptyHistory`, kunci lain). Tidak ada tes yang mengunci teks landing (grep nol).

**Mockup / konflik.** Mockup tidak punya seksi `landing` (L0.1 belum dibuat). `rencana-14b-lanjutan.md` L0.1/L4.1 dan `rencana-14b.md` 14b.3a: **hapus** kartu Can help/Limits dan catatan monospace, **pertahankan** chip saran (`h-8 rounded-lg`, bukan mono). Pemilik sekarang minta chip juga dihapus: **bertentangan dengan L0.1/L4.1 tercatat** (kartu dan catatan selaras). Pertanyaan P4. Sapaan "Hi there! What can I help with?" dan composer tetap.

**Usulan 11.2g.** Hapus kartu, chip, catatan, dan kunci i18n yang tak terpakai (EN + ID bila ada); sisakan sapaan + composer; periksa jarak vertikal dan transisi turun composer. Berkas: `chat-landing-state.tsx`, `lib/i18n.tsx`, gerbang `composer-landing`. Selesai bila: PNG terang+gelap hanya sapaan + composer, `test:ui-sweep` `composer-landing` hijau.

## 5. Bug sidebar tidak bisa dilipat
**Reproduksi.**
- Dengan JS (`.click()`) dan `Ctrl+\` via CDP, sidebar **berfungsi**: 280 px → rail 56 → hidden 0 → 280, pada 1280 dan 1712. Tombol "Collapse sidebar" → rail; "Expand sidebar" di rail → expanded. `localStorage` (`works.sidebarCollapsed`, `works.sidebarRail`) benar. PNG: `b5-1280-1-expanded-terang`, `b5-1280-2-rail-terang`, `b5-1280-3-hidden-terang`, `b5-1712-1-terang`.
- Pada `<900 px` (`b5-800-*`) sidebar berupa overlay, hanya `Ctrl+\` yang membukanya (lihat catatan di bawah).
- **Akar yang terukur:** `getComputedStyle(button[aria-label="Collapse sidebar"])['-webkit-app-region']` = **`drag`** (induk juga `drag`; `inToolbar: false`). Bandingkan "Show session rail" dan "Open terminal": `no-drag`. Header sidebar memakai `.app-toolbar-drag` (`app-sidebar.tsx:169`), tetapi aturan no-drag di `styles.css:415` berbunyi `.app-toolbar :is(button, a, …, [data-no-drag])`, jadi hanya anak `.app-toolbar` yang kebal. Atribut `data-no-drag` di tombol (`app-sidebar.tsx:172`) tidak berpengaruh. Di Windows, wilayah `drag` pada jendela tanpa bingkai menelan klik mouse, sehingga tombol tidak bereaksi pada klik nyata; `.click()` dan CDP melewati hit-test OS, itulah sebabnya tes lolos. Tombol "Expand sidebar" di rail berada di luar div `drag`, jadi berfungsi.
- **Belum terbukti dengan klik OS nyata** (jendela tersembunyi; lihat batas uji). Bukti kuat: nilai terukur + perilaku wilayah drag Electron yang terdokumentasi.
- Bukan dari 11.1f: tombol dibuat di 5.1 (`7e8dfb1a`) di dalam `.app-toolbar-drag`; 11.1f hanya mengubah lebar (280 px). T10 tidak menyentuh berkas ini.
- Catatan terkait: toolbar chat `bare` tidak punya tombol sidebar (keputusan 5.6). Pada keadaan `hidden` di Chat dan di lebar < 900 px, satu-satunya cara membuka sidebar adalah `Ctrl+\`. Ini bukan penyebab laporan pemilik tetapi memperparahnya. Pertanyaan P5.

**Usulan 11.2h.** Tambah no-drag untuk tombol di `.app-toolbar-drag` (mis. selektor `.app-toolbar-drag :is(button, …, [data-no-drag])` di `styles.css`); tes Electron memeriksa `-webkit-app-region` tombol interaktif di sidebar; verifikasi klik OS nyata dengan jendela terlihat. Berkas: `styles.css`, `app-sidebar.tsx`, uji `apps/desktop/test`. Selesai bila: semua tombol di header sidebar `no-drag`, klik nyata melipat ke rail.

## 6. Tombol folder dan terminal (foto 9, 10)
**Keadaan sekarang.** `chat-toolbar-actions.tsx:49-83`: `canOpen = Boolean(bridge && folder)`; `folder` = `GET /api/conversations/{id}/work-folder` (hanya bila ada `conversationId`). Tanpa itu tombol `aria-disabled` dan tooltip "Choose a work folder" (`bot.tbNoFolder`). Terukur: landing (tanpa percakapan) → keduanya `aria-disabled`; percakapan tanpa folder atau folder izin → `aria-disabled` (`[Demo] Percakapan biasa`); `[Demo] Folder git` → aktif. PNG: `b6-landing-{folder,terminal}-hover-{light,dark}`, `b6-conv-semua-folder-hover-*`, `b6-conv-folder-{folder,terminal}-hover-*`.

**Definisi "environment" yang berlaku sekarang** (`store/chat_data.get_work_folder`): `work_folder` percakapan, bila kosong folder izin `readwrite` pertama, bila tidak ada `None`. Jadi percakapan baru di mesin yang punya folder izin sudah punya "environment".

**IPC yang ada** (`path-ipc.mjs`, `main.mjs:598-603`, `preload.cjs:22-23`):
- `desktop:open-folder(which)`: `"logs"`, `"data"`, atau jalur absolut; jalur lewat `validatePath(…, "dir")` (absolut, ada, folder, bukan UNC/`\\?\`, ≤ 4096, tanpa NUL) lalu `shell.openPath`.
- `desktop:open-terminal(path)`: hanya Windows; `powershell.exe -NoExit -Command "Set-Location -LiteralPath $env:WORKS_CWD"`, `shell: false`, jalur hanya lewat `cwd` dan env `WORKS_CWD`.
- Keduanya `assertTrusted(event)`. Argumen kosong → galat "jalur tidak valid".

**Kebutuhan.** Tanpa environment: buka file manager / terminal OS. Dengan environment: buka folder / `cd` ke folder itu. Yang dibutuhkan: jalur awal tanpa environment dan tombol tetap aktif. Titik awal ditentukan **proses utama**, bukan renderer (renderer tidak mengirim jalur baru), mis. `app.getPath("home")` atau `"documents"`. Dampak keamanan: tombol hanya meluncurkan File Explorer/PowerShell milik pengguna pada folder yang dipilih proses utama; tidak memberi agen akses baru, tidak mengubah izin folder, tidak ada argumen bebas. Bila titik awal berasal dari renderer, validasi `validatePath` tetap wajib. Risiko lebih besar hanya bila jalur yang dikirim berasal dari konten (tidak dipakai di sini).

**Mockup / konflik.** Mockup `.tb` memuat ikon Folder/Terminal bertooltip "Open work folder"/"Open terminal" tanpa keadaan nonaktif; `rencana-perbaikan-pasca-audit-14b.md` K6/K12: Folder membuka Explorer di folder kerja, Terminal = PowerShell `cd`. Perilaku tanpa environment belum diatur: tambahan, bukan konflik. Titik awal = keputusan pemilik (P6).

**Usulan 11.2i.** Perluas IPC (`openFolder`/`openTerminal` menerima `undefined` → titik awal dari proses utama; tes `path-ipc.test`/uji Electron), `chat-toolbar-actions.tsx` (tombol selalu aktif, tooltip "Open work folder"/"Open terminal"; hapus `bot.tbNoFolder`), `i18n.tsx`. Selesai bila: PNG landing + percakapan bertombol aktif; uji Electron membuktikan jalur yang dibuka (tanpa menyentuh DB nyata).

## Daftar pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama)
**P1. Kotak jawaban (mockup `#sources` menetapkan kotak saat dipilih; Anda menyetujuinya di 6.5a).**
1. Hapus semua tampilan kotak (diam, hover, terpilih). Klik jawaban tetap memilihnya untuk kartu Sources ("Answer N of M"), tanpa sorotan. (Direkomendasikan: sesuai permintaan, perubahan terkecil.)
2. Hapus fitur pilih jawaban sama sekali; Sources selalu mengikuti jawaban terbaru.
3. Pertahankan kotak hanya untuk jawaban terpilih, tanpa efek hover.

**P2. Code font (mockup dan rencana 14b.21 menetapkan teks bebas + keadaan "Font kode tidak valid").**
1. Combobox (bisa dicari) dengan "Default (JetBrains Mono)" + font terpasang dari `queryLocalFonts` dengan memberi izin `local-fonts` di sesi Electron (tanpa IPC baru; filter monospace di klien). (Direkomendasikan.)
2. Select dari daftar font tetap (JetBrains Mono, Cascadia Code, Consolas, Fira Code, Source Code Pro): tanpa izin atau IPC baru, tetapi font yang belum terpasang jatuh ke bawaan tanpa tanda.
3. IPC baru baca-saja `desktop:list-fonts` yang mendaftar font terpasang (permukaan IPC tambahan).

**P3. Form berat di Settings (textarea, API key, aturan Approvals).**
1. Tetap satu kartu gaya acuan: judul kartu 13/500 di dalam (mockup `.ch`) atau judul di luar (foto 3) seragam per pane, lalu baris `.r` 13/12; textarea dan input diletakkan pada baris sendiri selebar kartu. (Direkomendasikan.)
2. Baris "label kiri, kontrol kanan" untuk semua, termasuk textarea pada baris tinggi.
3. Hanya samakan warna/radius/font/garis dan biarkan tata letak form.

**P4. Landing: chip saran (L0.1/L4.1 tercatat mempertahankan chip `h-8 rounded-lg`).**
1. Hapus chip (sesuai permintaan Anda); sisakan sapaan + composer. (Direkomendasikan.)
2. Hapus kartu dan catatan saja, pertahankan chip bergaya L0.1.

**P5. Sidebar: tombol cadangan.**
1. Perbaiki hanya wilayah drag; tidak menambah tombol. (Direkomendasikan, sesuai 5.6.)
2. Tambah juga tombol sidebar di toolbar Chat saat `hidden` atau lebar < 900 px.

**P6. Folder/terminal tanpa environment: titik awal.**
1. Folder home pengguna (`C:\Users\<nama>`), ditentukan proses utama. (Direkomendasikan.)
2. Folder Documents.
3. Folder izin pertama; bila tidak ada, home.

**P7. Arti "environment" untuk tombol.**
1. Folder kerja percakapan atau folder izin pertama (aturan sekarang); selebihnya titik awal P6. (Direkomendasikan.)
2. Hanya folder kerja yang dipilih eksplisit di kartu Environment; folder izin tidak dihitung.

## Pemecahan sub-phase (usulan)
Tugas kecil, satu cabang = satu PR. "Paralel" hanya bila berkas terpisah.

| Sub-phase | Isi | Berkas utama | Setelah | Model |
|---|---|---|---|---|
| 11.2b | Kotak jawaban (P1) | `chat-message-item.tsx`, `source-answer.ts`, tes | – | Sonnet medium |
| 11.2c | Code font list (P2) | `appearance-section.tsx`, `lib/appearance.ts` (+ `main.mjs`, `preload.cjs` bila IPC) | 11.2d (berkas `appearance-section.tsx` dipakai bersama) | Sonnet medium |
| 11.2d | Fondasi kartu Settings + segmented + token + tes pengunci | `styles.css`, `design-tokens.test.ts`, `ui/segmented-control.tsx`, `kit.tsx`, `usage-section.tsx`, `appearance-section.tsx`, `chat-chapters.tsx` | – | Sonnet high |
| 11.2e | Settings General + Models + Safety | lihat §3 | 11.2d | Sonnet high |
| 11.2f | Settings Work + Devices | lihat §3 | 11.2d; paralel dengan 11.2e | Sonnet high |
| 11.2g | Landing (P4) | `chat-landing-state.tsx`, `i18n.tsx` | – | Sonnet medium |
| 11.2h | Sidebar no-drag (P5) | `styles.css`, `app-sidebar.tsx`, uji Electron | 11.2d (`styles.css`) | Sonnet medium |
| 11.2i | Folder/terminal (P6, P7) | `chat-toolbar-actions.tsx`, `path-ipc.mjs`, `main.mjs`, `preload.cjs`, `i18n.tsx` | 11.2g (`i18n.tsx`) | Sonnet high |

Urutan disarankan: 11.2b ∥ 11.2d ∥ 11.2g → 11.2c, 11.2e ∥ 11.2f, 11.2h, 11.2i. 11.2h memerlukan uji OS nyata dengan jendela terlihat; sisanya cukup CDP.

## Tidak dikerjakan / batas
- Klik OS nyata untuk bug 5 dan `queryLocalFonts` dengan izin belum terbukti (jendela tersembunyi); akar bug 5 ditegakkan dari nilai terukur.
- Mode gelap dipotret untuk semua pane; inventaris angka diukur di mode terang (nilai sama di gelap; hanya warna isi yang berbeda).
- Pane Notifications 'Chat/Inbox and app' dan baris di bawah lipatan diinventaris dari DOM, bukan seluruhnya dari PNG.
