# Aturan desain Works (Apple HIG desktop)

> **DIPENSIUNKAN 2026-11-24 (keputusan pemilik).** Acuan desain Works sekarang [works-design.md](works-design.md); isi yang masih berlaku ada di Lampiran A dokumen itu. Berkas ini dipertahankan sementara hanya karena tes `desktop-commands.test.ts` dan `settings-panes.test.tsx` membaca tabelnya; jangan menambah aturan atau keputusan di sini.

Satu-satunya tempat aturan desain UI ditulis. Berlaku untuk `apps/ui` dan UI `apps/desktop` (menu, jendela, tray). Audit asal aturan ini: [audit-ui-ux-apple.md](audit-ui-ux-apple.md). Pelaksanaan: Fase 14 di [../PLAN.md](../PLAN.md).

> **Status 14b.** Bagian bertanda **[14b.N]** adalah aturan rombakan 14b ([rencana-14b.md](rencana-14b.md)). Aturan itu berlaku untuk kode begitu sub-fase N di-merge; sampai saat itu kode mengikuti aturan lama pada baris yang sama, dan lint atau tes yang mengunci aturan baru dinyalakan oleh sub-fase yang sama. Kontrak komponen K1–K12 ada di §4.1.

## Sumber kebenaran
Sumber kebenaran adalah **Apple Human Interface Guidelines untuk desktop (macOS)**, diterjemahkan menjadi aturan konkret di dokumen ini. Bila muncul kebutuhan yang tidak ada di sini (komponen baru, layar baru, kasus tepi), **tidak perlu rencana baru**: ikuti alur ini.
1. Cari aturannya di dokumen ini.
2. Bila tidak ada, buka halaman HIG terkait (tabel tautan di bagian akhir) dan tiru pola aplikasi Apple yang setara (Mail, Notes, Finder, System Settings).
3. Implementasikan hanya dengan token di §2. Butuh token baru → tambahkan dulu ke tabel §2.
4. Catat di §11 Keputusan.
5. Lanjutkan. Berhenti dan tanya pemilik hanya bila keputusan menyentuh identitas (warna aksen, nama, ikon), menghapus fitur, atau bertentangan dengan keputusan pemilik yang tercatat.

**Urutan kewenangan:** dokumen ini → halaman HIG yang ditautkan → contoh aplikasi bawaan Apple → rencana di `docs/PLAN.md`. Bila rencana bertentangan dengan HIG, HIG menang, dan penyimpangan dicatat di §11.

**Pengecualian sah (hanya tiga):**
1. Konvensi platform Windows menang untuk krom OS: tombol jendela, `Ctrl` pengganti `⌘`, menu bar di jendela.
2. Lisensi: Inter menggantikan SF Pro, Lucide menggantikan SF Symbols.
3. Keputusan pemilik yang tercatat: aksen systemBlue, Windows saja, teks UI bahasa Inggris.

## 1. Prinsip
- **Clarity:** teks terbaca, ikon jelas, fungsi tiap kontrol tidak perlu ditebak.
- **Deference:** konten di depan, krom tenang. WAJIB: konten (pesan, berkas, tabel) mendapat ruang terbesar. JANGAN: efek dekoratif (glow, grid, titik melayang, kilap tombol, gradasi).
- **Depth:** hierarki lewat material dan elevasi (latar tingkat 1–3, separator, shadow popover), bukan lewat warna tambahan.
- WAJIB: satu warna aksen. JANGAN: warna aksen kedua atau palet mentah (`text-amber-700`, `bg-emerald-600`, dst.).
- HIG: [Designing for macOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-macos).

## 2. Token
Komponen hanya boleh memakai token. **JANGAN** nilai mentah: `text-[13px]`, `rounded-[7px]`, hex, `rgb()`, `transition-all`. Token ditulis di `apps/ui/src/styles.css` (blok `@theme` + `:root[data-theme=light]` + `:root[data-theme=dark]`).

### 2.1 Warna
Nilai light/dark. Kolom "Nama" memakai konvensi `--color-*` yang sudah ada di `styles.css` (Tailwind v4).

| Peran | Nama | Light | Dark |
|---|---|---|---|
| Latar tingkat 1 (jendela, konten) | `background` | `#ffffff` | `#1c1c1e` |
| Latar tingkat 2 (sidebar, kartu, grouped) | `surface` | `#f2f2f7` | `#2c2c2e` |
| Latar tingkat 3 (hover, kontrol di atas kartu) | `surface-2` | `#e5e5ea` | `#3a3a3c` |
| Label (teks utama) | `foreground` | `#000000` | `#ffffff` |
| Label sekunder (hanya bila lolos kontras, lihat 2.2) | `muted-foreground` | `rgba(60,60,67,.75)` | `rgba(235,235,245,.6)` |
| Label tersier (dekorasi: placeholder, disabled; bukan teks yang harus dibaca) | `tertiary` | `rgba(60,60,67,.3)` | `rgba(235,235,245,.3)` |
| Separator | `border` | `rgba(60,60,67,.29)` | `rgba(84,84,88,.6)` |
| Aksen (fokus, seleksi, ikon aktif; **bukan** teks atau isi tombol) | `accent` | `#007aff` | `#0a84ff` |
| Aksen kuat (isi tombol primary, putih di atasnya) | `primary` | `#0066d6` | `#0066d6` |
| Aksen untuk teks/tautan | `accent-link` | `#0062cc` | `#4da3ff` |
| Bahaya (isi tombol/badge, putih di atasnya) | `destructive` | `#d70015` | `#d70015` |
| Bahaya (ikon dan titik status) | `status-danger` | `#ff3b30` | `#ff453a` |
| Bahaya (teks) | `destructive-text` / `status-danger-text` | `#bc1b11` | `#ff7a72` |
| Batas kontrol (≥ 3:1 terhadap background) | `border-emphasis` | `#8e8e93` | `#8e8e93` |
| Trek Switch nyala (≥ 3:1 terhadap background dan surface; bulatan putih ≥ 3:1) | `switch-on` | `#007aff` (= `accent`) | `#0a84ff` (= `accent`) |
| Trek Switch mati (nilai tetap) | `switch-off` | `#86868b` | `#8e8e93` |
| Separator tebal | `border-strong` | `rgba(60,60,67,.4)` | `rgba(84,84,88,.9)` |
| Teks/ikon nonaktif | `disabled-fg` / `disabled-bg` | `#636366` / `#e5e5ea` | `#98989f` / `#2c2c2e` |
| Overlay modal | `overlay` | `rgba(0,0,0,.4)` | `rgba(0,0,0,.6)` |
| Warna grafik 1–5 | `chart-1…5` | `#007aff #ff9500 #34c759 #af52de #ff2d55` | `#0a84ff #ff9f0a #30d158 #bf5af2 #ff375f` |
| Blok kode | `code-bg` / `code-fg` | `#1c1c1e` / `#f2f2f7` | `#0d0d0f` / `#f2f2f7` |
| Peringatan (isi) | `warning` | `#ff9500` | `#ff9f0a` |
| Peringatan (teks) | `warning-text` | `#a84b00` | `#ff9f0a` |
| Sukses (isi) | `success` | `#34c759` | `#30d158` |
| Sukses (teks) | `success-text` | `#187034` | `#30d158` |

Aturan: status memakai warna sistem di atas, tidak ada warna status lain. Nama lama yang ganda digabung di 14.1-b; `--muted-foreground` wajib terdefinisi.

### 2.2 Kontras (nilai dihitung, WCAG 2.x)
Nilai murni Apple tidak semuanya lolos 4.5:1 untuk teks, sehingga dokumen ini memakai varian:

| Pasangan | Rasio | Keputusan |
|---|---|---|
| Putih di atas `#007aff` (light) | 4.02 | Isi tombol primary memakai `primary` `#0066d6` → 5.42 |
| Putih di atas `#0a84ff` (dark) | 3.65 | Sama: `primary` `#0066d6` |
| `#007aff` sebagai teks di atas putih | 4.02 | Teks/tautan memakai `accent-link` `#0062cc` → ≥ 5.2 |
| `#0a84ff` sebagai teks di atas `#2c2c2e` | 3.82 | `accent-link` dark `#4da3ff` → 5.31 |
| Label sekunder Apple light `.6` | 3.44 | `.75` → 5.15 di atas putih, 4.61 di atas `surface` |
| Merah `#ff3b30` sebagai teks di atas putih | 3.55 | `destructive-text` `#bc1b11` → 6.36 |
| Hijau `#34c759` / oranye `#ff9500` sebagai teks di atas putih | 2.22 / 2.20 | `success-text` `#187034` → 6.17; `warning-text` `#a84b00` → 5.72 |
| Merah `#ff453a` sebagai teks di atas `#2c2c2e` | 4.09 | `destructive-text` dark `#ff7a72` → 5.49 |

- WAJIB: teks yang harus dibaca ≥ 4.5:1 (≥ 3:1 untuk teks ≥ 18.66px tebal dan untuk ikon/garis penting).
- JANGAN: memakai `tertiary` atau `accent`/`destructive`/`success`/`warning` (varian isi) sebagai warna teks.
- Pasangan di tabel di atas dihitung ulang oleh `apps/ui/src/design-tokens.test.ts` *(baru, 14.1-b)*; bila hasil hitung berbeda dari tabel, test yang benar dan tabel ini diperbarui di commit yang sama (catat di §11).
- Teks di atas `surface-2` memakai `foreground`; label sekunder tidak dipakai di atasnya.

### 2.3 Tipografi
- **Font:** Inter Variable (`@fontsource-variable/inter`, OFL), `font-feature-settings: "cv11","ss01"`, `-webkit-font-smoothing: antialiased`. Fraunces dihapus; heading memakai Inter semibold. Mono: JetBrains Mono (`@fontsource-variable/jetbrains-mono`) dengan cadangan `ui-monospace, "Cascadia Code"`.
- **Skala (token `--text-*`):**

| Token | Ukuran/berat |
|---|---|
| `large-title` | 26 / 600 |
| `title` | 20 / 600 |
| `headline` | 15 / 600 |
| `toolbar-title` | 14 / 500 (hanya judul `AppToolbar` halaman chat; mockup `.ttl`) |
| `body` | 14 / 400 |
| `callout` | 13 / 400 |
| `footnote` | 12 / 400 |
| `caption` | 11 / 400 |

Teks percakapan tetap memakai `--chat-*` (16px). WAJIB: hanya token di atas. JANGAN: `text-[Npx]`.

### 2.4 Spasi, radius, shadow, motion, z-index
- **Spasi:** kelipatan 4 (4/8/12/16/24/32). Penjajaran ikon dan teks secara optik.
- **Radius:** kontrol 6px, kartu 10px, popover/dialog 12px, pill 999px (berlaku sampai 14b.6). **[14b.6]** Tiga radius: **kontrol 8px**, **kartu dan popover/dialog 12px**, **composer dan bubble pengguna 16px**; pill 999px. Token `xs/sm/md/lg/xl/2xl` lama diganti `control/card/composer`, dan sisa `border-radius` px mentah di CSS dihapus. JANGAN `rounded-[…]`.
- **Shadow:** dua token, `--shadow-popover` dan `--shadow-window`. Kartu biasa tanpa shadow (garis `border`).
- **Motion:** dua token, `--ease-standard` dengan durasi 150 ms (state kontrol) dan 250 ms (panel, sheet). Tanpa overshoot. JANGAN `transition-all` atau efek kartu/tombol terangkat atau membesar saat hover. **[4.1, A1]** Pengecualian pop up 14b.10e-3 dihapus: hover tombol = ganti latar saja; tekan = `button:active { transform: scale(.98) }` (global di `styles.css`).
- **z-index:** token berurutan: `content` < `sticky` < `sidebar-overlay` < `popover` < `dialog` < `toast`. **[14b.6]** JANGAN `z-[…]`; panel layar penuh pun memakai token.

### 2.5 Token tambahan 14b **[14b.6]**
- **Serif jawaban:** Source Serif 4 (aset lokal, lisensi OFL) hanya untuk teks jawaban asisten (`--font-answer`, leading 1,65). Chrome, label, dan bubble pengguna tetap Inter. Teks percakapan lain tetap `--chat-*`.
- **Hairline dan radius kontrol [4.1]:** utilitas `border-hairline` (0.5px `border`) dan `border-hairline-strong` (0.5px `border-strong`); token `--radius-control` 8px (`rounded-control`). Dipakai pertama di `Button` secondary.
- **Berat huruf:** 400, 500, dan 600. 500 (`font-medium`) hanya mengikuti mockup 14b (mis. judul kartu pertanyaan 15/500); selebihnya 400 atau 600. JANGAN 700 (`font-bold` menjadi 600).
- **Monospace:** hanya untuk kode, jalur, perintah, dan output tool. Bukan untuk label, lencana, atau judul.
- **Ukuran kontrol:** ikon kontrol 32 px (`rounded` token kontrol); target klik minimum 24 px; tombol kirim/stop composer 32 px.
- **Scrollbar global [4.1]:** tipis (lebar 8 px, track transparan, thumb `border-strong` radius 8 dengan batas 2 px transparan sehingga tampak 4 px, hover thumb `muted-foreground`, tanpa panah; `scrollbar-width` hanya di `@supports not selector(::-webkit-scrollbar)`), selalu di tepi paling kanan viewport dan tidak disembunyikan. Area gulir yang tertutup panel melayang memakai `padding-right` selebar panel, bukan menggeser kolom.
- **Baris aktivitas (K12):** header grup `callout` (13 px) dengan warna `muted-foreground`; output tool mono `footnote` (12 px); ikon garis 14 px. **[Revisi 2026-11-04, R4b]** Ukuran teks baris aktivitas memakai `--chat-body-size`, sans (bukan serif), warna abu-abu (`muted-foreground`); output tool tetap mono. **[Revisi 2026-11-10, 14b 7.1]** Mockup 14b menang (G5): teks baris aktivitas 13 px (`callout`), bukan `--chat-body-size`.
- **Lebar kolom chat [Revisi 2026-11-04, R6]:** satu token `--chat-column-width` untuk pesan, dock, goal bar, todo bar, composer chat, dan prosa. Tanpa `max-w-3xl` atau `max-w-[768px]` di berkas chat selain token itu. Composer landing mengikuti keputusan sub-fase 14b.3 (tabel komparasi di rencana-14b.md).
- **Motion:** konstanta di `lib/motion.ts` (150 ms state kontrol, 250 ms panel/sheet, `--ease-standard`, spring tanpa overshoot). Semua animasi framer-motion memakainya dan menghormati `prefers-reduced-motion`; animasi putar/denyut memakai `motion-safe`.
- **Token tak terdefinisi dilarang:** setiap `var(--x)` yang dipakai harus terdefinisi (`--fg-dim` dan `--glow` dihapus atau didefinisikan). Dijaga `design-tokens.test.ts`.

### 2.6 Padanan token mockup 14b → Works [4.1]
Mockup (`mockup-14b.html`, `docs/design/mockup-14b-spec/_root.md`) memakai nama sendiri; kode memakai kolom kanan. Nilai warna sama; tidak ada token baru kecuali hairline dan radius kontrol.

| Mockup | Works (utilitas Tailwind / variabel) |
|---|---|
| `--surface-2` (#fff) | `background` |
| `--surface-1` (#f2f2f7), latar hover tombol | `surface` |
| `--surface-0` (#e5e5ea) | `surface-2` |
| `--text-primary` | `foreground` |
| `--text-secondary`, `--text-muted` | `muted-foreground` (`--muted`) |
| `--border` | `border` (hairline: `border-hairline`) |
| `--border-strong` | `border-strong` (`border-hairline-strong`) |
| `--border-stronger` | `border-emphasis` |
| `--text-accent` | `accent-link` |
| `--bg-accent` | `accent` 12% (`bg-accent/12`) atau `status-info-bg` |
| `--border-accent` (cincin fokus) | `accent` (`--accent`) |
| `--text-danger` / `--border-danger` / `--bg-danger` | `destructive-text` / `destructive` / `status-danger-bg` |
| `--text-success` / `--border-success` / `--bg-success` | `success-text` / `success` / `status-success-bg` |
| `--text-warning` / `--border-warning` / `--bg-warning` | `warning-text` / `warning` / `status-warning-bg` |
| `--font-sans` / `--font-voice` / `--font-mono` | `font-sans` / `font-serif` (jawaban, `--font-answer`) / `font-mono` |
| `--radius` (8px) | `rounded-control` (`--radius-control`) |
| `--pad-*`, `--gap-*` (8/12/16/24, 4/8/12/16/24) | skala spasi Tailwind (`2`, `3`, `4`, `6`; `1`, `2`, `3`, `4`, `6`) |

## 3. Tata letak jendela
- Struktur: **sidebar source list** (kiri) → **kolom konten** → inspector kanan opsional; **toolbar terpadu** per halaman (toggle sidebar, judul, aksi utama di kanan).
- Chat memakai tiga kolom (sidebar aplikasi, riwayat percakapan, percakapan), pola Mail/Notes.
- Ukuran jendela minimum **720 × 500**. Di bawah ~900px sidebar menjadi overlay; konten tidak boleh menggulir horizontal pada halaman.
- Mica (`backgroundMaterial:'mica'`) pada sidebar di Windows 11 bersifat **opsional** (irisan 14.3-e) dengan cadangan warna solid `surface`; Windows 10 tetap solid.
- HIG: [Windows](https://developer.apple.com/design/human-interface-guidelines/windows), [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars).

### 3.1 Peta informasi
- **Sidebar:** Chat, Inbox (dengan badge), Knowledge, Tasks; **Settings** di bagian bawah. `Ctrl+1…4` mengikuti urutan Chat, Inbox, Knowledge, Tasks.
- **Knowledge dan Tasks:** segmented control di toolbar, bukan tab bergaris bawah.
- **Settings** (daftar pane di kiri, gaya System Settings), urutan final:

| # | Pane | Isi | Datang di |
|---|---|---|---|
| 1 | General | pengaturan umum | ada |
| 2 | Appearance | tema System/Light/Dark, ukuran teks baca | 14.1 |
| 3 | Personal | About me, Persona | 15.4 |
| 4 | Models & keys | provider, kunci API, pool kunci | ada; pool 15.3 |
| 5 | Usage & budget | token, biaya, cache, budget, kuota pembelajaran | 15.3 |
| 6 | Approvals & safety | aturan persetujuan, smart approval | ada; 15.1 |
| 7 | Access | folder diizinkan, MCP | ada |
| 8 | Automation | jadwal, webhook, proactive check | ada; 15.5 |
| 9 | Connectors | plugin dan skill (pane Plugins & skills) | ada |
| 10 | Browser & vault | browser asli, brankas | 15.7 |
| 11 | Remote | Telegram, Tailscale | ada |
| 12 | Data & backups | backup, retensi | ada |
| 13 | Desktop | autostart, tray, pembaruan | ada |
| 14 | Diagnostics | diagnostik | ada |
| 15 | Developer | server MCP, `execute_code` | ada; 15.8 |

Pane yang belum punya isi **tidak dibuat** sebelum sub-fasenya; peta ini hanya menjaga urutan dan pengelompokan tidak berubah.

Implementasi per 14.3-g (`apps/ui/src/routes/settings.tsx`): daftar pane di kolom kiri (menjadi baris yang bisa digulir mendatar di layar sempit). Yang ada saat ini (urutan: Appearance, Models & keys, Usage, Personal, Approvals & safety, Access, Subagents, **Browser & vault** (15.7, posisi #9 di peta), Plugins & skills, **External agents** (15.12-f, di posisi Developer), Remote, **Developer** (15.8, posisi #12 di peta), Desktop, Data, Diagnostics): Appearance, **Models & keys** (provider dan kunci API dalam satu pane; `?section=keys` lama diarahkan ke sini), **Usage** (15.3-f), **Personal** (15.4-e: About me dan Persona), **Approvals & safety** (15.1-f), Access, **Subagents** (belum ada di peta; ditaruh di posisi Automation sampai 15.5), Plugins & skills, Remote dan Desktop (hanya di aplikasi desktop), Data, Diagnostics. General dan Automation belum dibuat karena belum punya isi. `settings-panes.test.tsx` menjaga urutannya terhadap tabel ini.

**[14b.4]** Urutan dan pengelompokan pane diperbarui: pane baru **Automations** (Webhooks, Proactive checks, Tool hooks), Learning dan Memory curator pindah ke Personal, Token budget ke Usage, aturan lebar-baca per pane di §3.2. Tes urutan ikut diperbarui di sub-fase itu.

### 3.2 Struktur 14b **[14b.2 – 14b.11]**
- **Sidebar gabungan [14b.2]:** tiga keadaan `expanded | rail | hidden` (`Ctrl+\` bersiklus). Urutan: logo W, New chat (berlabel), Search, Inbox (badge), Knowledge, Tasks, Recents (bagian Starred di atas; grup per kanal Desktop, WhatsApp, Telegram, Email dan Scheduler/Webhook bila ada), lalu Settings di bawah. Kolom riwayat terpisah dihapus. Di bawah ±900 px sidebar menjadi overlay. Menu ⋯ baris: Star, Rename, Archive, Delete. **Ukuran baku [G1, N14b-24]** (mockup 14b `#sidebar-kanal`): lebar 280 px expanded (diubah dari 240 px, 11.1f) dan 56 px rail; header = logo "W" 24 px (kotak aksen) + kata Works (rail: logo saja); New chat berikon `+` saja (tanpa chevron; New incognito chat ada di menu ⋯ toolbar chat, Archived chats di Settings › Data); baris navigasi 34 px (teks 14 px), baris riwayat 30 px (teks 13 px), label grup dan tanggal 12 px. Ikon kanal WhatsApp dan Telegram buatan sendiri di `components/icons/channel-icons.tsx` (`icon-sm`, `currentColor`); ikon lucide `MessageCircle` dan `Send` tidak boleh mewakili kanal.
- **Peta halaman [14b.11]:** **Inbox** adalah satu-satunya tempat keputusan (Approve / Deny / Answer). **Knowledge** = Memory + Skills & tools (Installed / Catalog / Waiting / Sources). **Tasks** = Scheduled, Reminders, Workflows, Activity (Audit log hanya di Developer mode). Tab Search di Knowledge dihapus; pencarian ada di modal Search sidebar.
- **Settings [14b.4]:** modal besar di atas chat (daftar pane kiri; di bawah 900 px daftar lalu detail), `/settings?section=` tetap sebagai deep link, tutup kembali ke halaman asal. Toggle **Developer mode** menyembunyikan pane Developer, kartu kompresi, token/commit di Diagnostics, dan Tasks › Audit log.
- **Session rail [14b.5]** (dulu "inspector"): panel kartu **melayang** di kanan atas. Ia tidak memindahkan atau mempersempit kolom chat; area gulir diberi `padding-right` selebar rail (K3). Urutan ikon toolbar chat (sesuai `chat-toolbar-actions.tsx`, 22.0): **Globe · Folder · Terminal · ⋯ · Session rail**. Toggle **Hide/Show session rail** adalah ikon terakhir bilah ikon kanan atas (`aria-pressed`). Side chat tidak punya tombol luar: lewat menu ⋯ dan Ctrl+;. Posisi Export: perlu konfirmasi pemilik. Tertutup bawaan, pilihan diingat. Kartu: Environment, Context, Connectors, Changes, Background tasks, Files, Sources (paling bawah), Subagents; header kartu = label + chevron + ringkasan abu di kanan; kartu kosong disembunyikan.
- **Side chat [14b.10c]:** tab seperti browser, tiap tab menyimpan konteks percakapan sebelum tab dibuka dan tidak memengaruhi main chat kecuali dikirim lewat "Send to main chat"; tab tersimpan otomatis per percakapan. Tata letak: kiri, kanan (bawaan), atas, bawah (bisa diubah ukurannya), Fill, Split, mengapung di dalam Works, dan jendela OS (satu tab per jendela, hanya Electron). Tombol panel: + (tab baru), Perbesar (membuka menu mode), X (tutup). Aksi jawaban dan timestamp (side chat dan main chat) hanya tampil saat hover atau fokus; jawaban yang berjalan menampilkan strip aktivitas tanpa tombol batal. `Ctrl+;` membuka, `Ctrl+W` menutup tab, `Esc` kembali ke composer. **Chapters:** aksi Pin as chapter di jawaban, pembatas chapter, daftar Chapters melayang (menciut jadi tombol bila kolom < 860 px).
- **Dock bawah chat [14b.16]:** footer sticky di area gulir (K1); kartu pertanyaan dan izin tampil **inline di kolom chat** (K2), bukan di dock.

## 4. Komponen
- **Tombol:** `primary` (isi `primary`, putih), `secondary`, `plain`, `destructive`. WAJIB: paling banyak **satu** primary per tampilan. Bawaan `type="button"`; disabled = opasitas 40%; ada state `active:`.
- **Pilihan:** segmented control untuk 2–5 pilihan setara pada satu tampilan; tab hanya bila isi tiap tab berbeda jenis dan banyak. Toggle untuk pengaturan yang langsung berlaku; checkbox untuk pilihan yang dikirim bersama form.
- **Kontrol formulir resmi [14b.17]:** menu pilihan = `Select`/`Combobox` (`components/ui/select`); toggle nyala/mati yang langsung berlaku = `Switch`/`SwitchRow`; pilihan yang dikirim bersama form atau dicentang dalam daftar = `Checkbox`; tanggal dan jam = `DateTimeField`/`TimeField`; berkas = `FilePickButton`; dialog masukan teks = `PromptDialog`. JANGAN `<select>`, `NativeSelect` (sudah dihapus), atau `<input type="checkbox|datetime-local|time|file">` di luar `components/ui`. Dikunci tiga lapis: ESLint `no-restricted-syntax`, `raw-buttons.test.tsx`, dan `controls-gate.test.tsx` (`Checkbox` hanya di daftar berkas pengecualian beralasan; toggle baru memakai `SwitchRow`); sapuan Electron `kontrol-seragam` memeriksa tiap layar.
- **Lapisan:** popover untuk aksi ringan terikat pada pemicunya; sheet/dialog untuk keputusan yang memblokir; inspector untuk detail berdampingan. JANGAN dialog bersarang.
- **Menu:** menu (DropdownMenu, navigasi panah) untuk daftar aksi; context menu untuk aksi pada objek. JANGAN menu buatan sendiri.
- **Kartu:** satu `Card` (`kit.tsx`); JANGAN bingkai dalam di dalam kartu.
- **Daftar/tabel:** baris dengan hover `surface-2`, seleksi memakai `accent` pada latar lembut, separator `border`.
- **Form:** label di atas kontrol (satu kolom) atau di kiri pada panel Settings; penjajaran konsisten; pesan bantu di bawah kontrol.
- Tombol berikon wajib `aria-label`; kontrol toolbar memakai `ToolbarButton`/`IconButton`, bukan `<button>` mentah di luar `components/ui`.
- HIG: [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus), [Components](https://developer.apple.com/design/human-interface-guidelines/components).

### 4.1 Kontrak komponen 14b (K1–K12) **[14b.6 – 14b.16]**
Sub-fase yang membangun komponen menulis tesnya; sub-fase sesudahnya wajib memakai komponen itu, bukan varian sendiri. Bukti layout/ukuran/posisi/uji-hit hanya dari `test:ui-sweep` (Chromium nyata); vitest memeriksa struktur dan semantik. Rincian dan irisan penutup: [rencana-14b.md §6](rencana-14b.md).

| K | Nama | Aturan (dapat diperiksa) | Komponen |
|---|---|---|---|
| K1 | Dock bawah chat | Footer **sticky** di dalam area gulir, selebar kolom pesan, dengan gradasi pudar. Isi dari atas: tombol bulat panah-bawah "jump to latest" di tengah tepi atas; maksimal satu strip pemberitahuan (**tidak** termasuk "Reconnecting…": sejak revisi 2026-11-04 teks itu menjadi baris aktivitas di kolom chat, sesudah jawaban sebelumnya, R4d); chip "Works is waiting for your answer ↑" bila kartu aktif di luar layar; baris goal/todo ringkas; composer. **Tanpa slot kartu** dan **tanpa `position:absolute`** yang menimpa elemen alur. Padding gulir dari tinggi dock terukur | `ChatDock` |
| K2 | `QuestionCard` | Inline di segmen pesan asisten (`botMessageId`; setelah muat ulang di bubble sementara `awaiting_input`). Jenis dari `kind` (`question`/`approval`/`plan`), bukan teks header. Tanpa batas tinggi kartu dan tanpa gulir bersarang; hanya blok detail (`code`/`diff`/`command`/`path`) ≤ 320 px; footer keputusan di bawah detail. Opsi = baris bernomor (angka 1–N memilih); `Ctrl+Enter` = opsi utama. Pertanyaan biasa dengan 2 opsi = dua tombol mendatar; **kartu izin selalu baris bernomor**. Izin hanya **Allow once / Allow for this chat / Deny** (tanpa Skip, tanpa "Always"); pertanyaan biasa boleh Skip. Mengetik di composer saat kartu terbuka: pertanyaan = jawaban bebas, izin = Deny + arahan. Keadaan Sending, "Couldn't send · Retry", Expired, Cancelled. Setelah dijawab ciut di tempat ("Answered · … · Show"). Tanpa Pin. `role="group"` + `aria-labelledby`; fokus ke opsi pertama kecuali composer sedang diketik | `QuestionCard`, `PlanCard` |
| K3 | Panel melayang | Session rail, side chat, dan panel berkas tidak memindahkan/mempersempit kolom chat lewat `transform`; area gulir diberi `padding-right`. Kolom chat tidak pernah `left < 0` atau `right > viewport`. Gutter Explain dihapus, diganti popover pada teks terpilih | `SessionRail`, `SessionRailCard` |
| K4 | Ketahanan render | Fitur sekunder dibungkus `FeatureBoundary` ("This part could not be shown"). Root route punya `errorComponent` dan `notFoundComponent`. Dilarang efek tanpa dependensi yang memanggil `setState` dengan nilai turunan layout; ukuran dibaca dari `offsetLeft/offsetWidth`, bukan rect bertransform; pengukuran ulang maksimal sekali per `requestAnimationFrame`. Lint `react-hooks/exhaustive-deps` = error | `FeatureBoundary`, `NotFoundPage` |
| K5 | `ChatBlock` | Satu bingkai: ikon jenis + judul, jenis sebagai teks sekunder sentence case sekali, aksi di kanan saat hover. Blok besar/interaktif tampil sebagai pratinjau + "Open" ke panel artifact; tabel > 12 baris dilipat "Show more" (tanpa gulir bersarang). Berat huruf 400/600; gambar menjaga rasio (maks 320 px tinggi); web-app: "From <source>", batas waktu muat, baris izin; tema Mermaid hanya token terdefinisi | `ChatBlock`, `WebAppFrame` |
| K6 | Teks tampil dibuat klien | Backend mengirim `kind`/`code`/`id` + data; teks tampil Inggris dibuat klien dari satu peta (`lib/tool-descriptions.ts`). Item aktivitas dibangun dari `kind` + `summary`. Teks tampil tidak boleh menjadi kunci logika | peta `lib/tool-descriptions.ts` |
| K7 | Daftar panjang | Daftar > 10 item memakai `ListToolbar` ("Search …" selebar daftar, menu filter/urut di kanan, hitungan abu "12 of 143"). Daftar tool = `ToolList`: grup terlipat per sumber, subgrup "Read-only tools" / "Write tools", kontrol per grup dan per tool, nama tanpa awalan server, tanpa deretan lencana, tinggi ≤ 60% viewport | `ListToolbar`, `ToolList` |
| K8 | Kontrol formulir | `Checkbox` rata `items-start`; `Select`/`Combobox` bertoken (pengganti `<select>`); `Switch`; `VariableRow`; `PathPicker` (IPC terbatas, cadangan input teks di web); `PromptDialog` (pengganti `window.prompt`); satu pola reorder (drag + keyboard); `errorFrom` mengurai 422 per kolom. Input satu baris sejajar (selisih ≤ 1 px) | `components/ui/*` |
| K9 | Status dan galat | `describeError` memetakan `code` ke "apa yang terjadi + apa yang bisa dilakukan". Galat aksi = toast dengan aksi; galat muat = inline; galat chat = kotak kecil di bawah jawaban (teks ≤ 3 baris) + Retry; galat kolom = teks kecil di bawah input. `Toaster` mengikuti tema | `describeError`, `Toaster` |
| K10 | Token dan lint | Lint **error** untuk hex/rgb di komponen (pengecualian terdaftar), `text-[…]`, `rounded-[…]`, `z-[…]`, `<button>` mentah di luar `components/ui`, `window.prompt/alert/confirm`, `<select>` mentah. Tiga radius (8/12/16). Skala z bertoken | `eslint.config.js`, `styles.css` |
| K11 | Gerbang uji 14b | Sapuan lebar (K3), uji hit dock (K1) dan kartu (K2), sapuan konsol, pemeriksa a11y bawaan, uji manual Electron. **Kait uji wajib:** `data-chat-column`, `data-question-card`, `data-options`, `data-dock`, `data-hit` (setiap kontrol dock, pemilih mode, Attach, aksi pesan, tombol keputusan kartu), `data-page-scroll`; komponen pengganti membawa kait yang sama. Sapuan **gagal** bila selektor yang diwajibkan skenario cocok 0 elemen | alat 14b.T |
| K12 | Agentic activity stream | Narasi asisten selalu terbuka dan memutus grup. Tool call berurutan tanpa teks = satu grup dengan label kalimat kerja (progresif saat berjalan "Searching the web…", lampau saat selesai "Ran 3 commands"). Izin dan pertanyaan tidak pernah masuk grup. Status grup diturunkan dari anggota (ada yang berjalan → berjalan; ada error → "· N failed"). Item berjalan terbuka, selesai OK tertutup ±600 ms kemudian, error tetap terbuka. Durasi hanya bila ≥ 1 s. Satu kartu per `kind` (Shell, Read, Edit, Search, MCP, generik, error); baris identik berurutan digabung "(×N)". Ikon garis, tanpa emoji/kaomoji. `aria-expanded` di header; hanya perubahan status yang diumumkan. Layar lain (Activity di Tasks, kartu subagen) memakai kartu yang sama. **[Revisi 2026-11-04, R4b/R4c]** Acuan visual satu-satunya: `mockup-14b.html` `#activity-stream` (baris 791–938) dan Claude.ai. **Accordion per aksi:** tiap aksi adalah item accordion sendiri (`<details>`, chevron, kartu rincian), bukan satu grup besar di atas teks; narasi memutus grup (posisi sisip dari backend, R4a). Baris galat bisa diklik dan membuka kartu foldable. Baris "Thought for Ns" (ikon `Sparkles`) foldable dengan desain yang sama. Ukuran teks = `--chat-body-size`, sans (§2.5) | `ActivityGroup`, `components/activity/*` |

## 5. Menu dan keyboard
- **Struktur menu baku** (`apps/desktop/src/app-menu.mjs`, berbasis `role`; **[14b.2, G2]** menu dan UI membaca satu registri: `apps/desktop/src/app-commands.json`; perintah bertanda `menu` wajib muncul di menu, dijaga tes): File (New Chat `Ctrl+N`, Settings `Ctrl+,`, Close Window), Edit (role baku, Search `Ctrl+K`), View (Cycle Sidebar `Ctrl+\`, zoom, Full Screen; DevTools hanya bila `!app.isPackaged`), Go (Go to Chat/Inbox/Knowledge/Tasks `Ctrl+1…4`), Window, Help (About Works, Check for Updates).
- WAJIB: setiap perintah menu punya padanan di UI, dan sebaliknya.
- Shortcut baru: ikuti konvensi (`Ctrl` untuk perintah, `Ctrl+Shift` untuk varian, tidak menimpa shortcut sistem/teks), daftarkan di registry (14.4-d), tulis di tabel di bawah. Tampilan lewat `formatShortcut()` tunggal ("Ctrl+Shift+N"); JANGAN "Mod+".

| Shortcut | Aksi | Cakupan |
|---|---|---|
| `Ctrl+N` | New chat | global |
| `Ctrl+,` | Buka Settings | global |
| `Ctrl+1` … `Ctrl+4` | Chat, Inbox, Knowledge, Tasks | global |
| `Ctrl+\` | Putar sidebar: expanded, rail, hidden | global |
| `Ctrl+K` | Search: percakapan dan memori (modal di `__root.tsx`) | global |
| `Ctrl+Shift+A` | Buka arsip percakapan (sudah ada) | Chat |
| `/` | Fokus ke composer (sudah ada) | Chat |
| `Ctrl+/` | Bantuan shortcut (sudah ada; dialog pindah ke `__root.tsx` di 14.4-d) | global |
| `Esc` | Hentikan respons / tutup popover dan dialog | lapisan teratas |
| `Ctrl+;` | **[14b.10c]** Buka side chat | Chat |
| `Ctrl+W` | **[14b.10c]** Tutup tab side chat yang aktif | side chat |
| `1` … `N`, `Ctrl+Enter` | **[14b.16]** Pilih opsi ke-N pada kartu pertanyaan; `Ctrl+Enter` menjalankan opsi utama (atau Next/Submit) | kartu terfokus |

Baris bertanda "sudah ada" diambil dari `useShortcut(...)` di `apps/ui/src` per 2026-10-23. 14.4-d menyatukannya di satu registry dan memperbaiki tabel ini bila kode berbeda (catat di §11).
- HIG: [Menus](https://developer.apple.com/design/human-interface-guidelines/menus), [Keyboards](https://developer.apple.com/design/human-interface-guidelines/keyboards).

## 6. Interaksi dan feedback
- **State:** setiap kontrol punya hover, pressed (`active:`), disabled, selected. **[4.1, A1, keputusan pemilik L1; mencabut O3 14b.10e-3]** Fokus keyboard memakai `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }` (hanya keyboard, bukan klik mouse pada tombol; `:focus:not(:focus-visible)` tanpa outline). Tanpa `--accent-glow`; dijaga `a11y-14-5-a.test.tsx`. Komposer (`.composer-input`) tetap tanpa outline di isian karena pembungkusnya yang menjadi permukaan. ~~[Revisi 2026-11-04, N14b-53] tanpa cincin fokus~~ dicabut oleh A1 (4.1).
- **Loading:** `Spinner` (`role="status"`); JANGAN teks "Loading…" polos. Tampilan dengan daftar memakai skeleton bila memuat > 300 ms.
- **Empty state:** `EmptyState` = ikon + satu kalimat + satu aksi. JANGAN teks putus-putus.
- **Error:** pesan menjelaskan apa yang terjadi dan apa yang bisa dilakukan; bukan kode mentah.
- **Konfirmasi destruktif:** judul berupa pertanyaan spesifik ("Remove API key?"), tombol berupa kata kerja spesifik ("Remove"), default fokus ke Cancel. Utamakan **undo** dibanding konfirmasi bila operasinya bisa dibatalkan.
- **[14b.12] Render dan galat (K4, K9):** fitur sekunder dibungkus `FeatureBoundary`; galat memakai `describeError(code)` yang menjelaskan apa yang terjadi dan apa yang bisa dilakukan. Galat **aksi** = toast dengan aksi (Undo/Retry); galat **muat** = inline di tempatnya; galat **chat** = kotak kecil (≤ 3 baris) di bawah jawaban dengan Retry; galat **kolom formulir** = teks kecil di bawah input (422 per kolom). Status giliran yang berhenti, gagal, terputus, atau melewati batas waktu ("Took longer than 15 min") tampil sebagai kotak galat kecil + Retry.
- **[14b.9] Keadaan tidak menyesatkan:** Stop menandai kartu yang berjalan `cancelled` dengan teks "Stopped" (proses shell ikut dimatikan, 14c-1). Kartu izin yang melewati batas waktu menjadi "Expired — the command was not run". Sambung ulang stream tampil sebagai strip "Reconnecting…" di dock.
- HIG: [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback).

## 7. Ikon dan gambar
- Lucide menggantikan SF Symbols. Ukuran mengikuti teks: **16** (toolbar/tombol), **14** (teks kecil), **20** (judul). `svg.lucide { stroke-width: 1.75 }`.
- Ikon dekoratif `aria-hidden`; ikon yang berfungsi sebagai tombol punya label.
- **[14b.6f] Tabel ikon aktivitas dan navigasi** (Lucide; satu ikon per makna di seluruh aplikasi; tanpa emoji atau kaomoji; `size-3` dihapus, ukuran hanya 14/16/20):

| Makna | Ikon Lucide |
|---|---|
| Shell / perintah | `Terminal` |
| Baca berkas | `FileText` |
| Edit / tulis berkas | `Pencil` / `FilePlus` |
| Pencarian web / berkas | `Search` |
| Ambil URL / browser | `Globe` |
| Tool MCP | `Plug` |
| Memori | `Brain` |
| Preferensi tersimpan | `SlidersHorizontal` |
| Subagen | `Bot` |
| Tugas latar | `Layers` |
| Berpikir (reasoning) | `Sparkles` |
| Berhasil / gagal | `Check` / `X` (ikon + teks, bukan warna saja) |
| Sedang menunggu / kedaluwarsa | `Clock` / `ClockAlert` |
| Buka / lipat grup | `ChevronRight` (lipat) / `ChevronDown` (terbuka) |
| Session rail | `PanelRight` |
- Ikon aplikasi: master SVG 1024, turunan `.ico` 16–256 dan PNG tray 16/32 khusus; pilihan ikon adalah keputusan pemilik (D7).
- HIG: [App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons), [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols).

## 8. Aksesibilitas
- Kontras sesuai §2.2; target sentuh/klik ≥ 24 × 24 px (disarankan 32).
- Fokus terlihat dan urutannya logis; dialog dan layar penuh memakai focus trap (`hooks/use-modal-panel-focus.ts`); `Esc` menutup.
- Setiap kontrol punya nama aksesibel (label, `aria-label`, atau `useId` + `htmlFor`).
- `prefers-reduced-motion`: motion dikurangi menjadi perubahan opasitas atau tanpa animasi. Mode kontras tinggi OS tidak boleh merusak batas kontrol.
- HIG: [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility).

## 9. Copy
- **Teks UI bahasa Inggris** (keputusan pemilik 2026-10-20); pesan galat backend boleh tetap seperti sekarang.
- Sentence case untuk label dan judul ("New chat", bukan "New Chat" pada label biasa); judul menu mengikuti konvensi menu Windows/macOS.
- Elipsis "…" pada perintah yang membuka input lanjutan ("Rename…").
- Kata kerja spesifik pada tombol ("Remove", "Save", bukan "OK"/"Yes").
- JANGAN string Indonesia yang tampil ke pengguna; test pemindai (14.5-d) menjaganya.
- **[14b.B2 / 14b.6f] Teks tampil dibuat klien (K6):** backend mengirim `kind`/`code`/`id` + data, bukan kalimat. Teks tampil Inggris dibuat klien dari satu peta; pemindai string Indonesia mencakup jalur tampil (`src` penuh, hasil API yang ditampilkan), dan lapisan `i18n` diratakan menjadi string Inggris. Pesan galat tool untuk model boleh Inggris; UI menampilkan dari `code`.
- **Tulisan di UI aktivitas:** label grup berupa kalimat kerja ("Searching the web…" lalu "Searched the web"); durasi hanya bila ≥ 1 s; placeholder berupa contoh nyata tanpa "e.g.".

## 10. Checklist review (jawab ya/tidak di setiap PR UI)
1. Hanya token §2 yang dipakai (tanpa hex, `text-[Npx]`, `rounded-[`, palet mentah, `transition-all`)?
2. Tampilan benar di **light dan dark** (screenshot kedua tema)?
3. Teks yang harus dibaca lolos 4.5:1 (§2.2)?
4. Paling banyak satu tombol primary per tampilan?
5. Semua kontrol berikon punya nama aksesibel, dan fokus terlihat?
6. Semua state ada (hover, active, focus, disabled, loading, empty, error)?
7. Konfirmasi destruktif memakai judul pertanyaan, tombol kata kerja, default Cancel?
8. Semua teks bahasa Inggris, sentence case, elipsis tepat?
9. Setiap perintah baru punya shortcut yang terdaftar (bila perlu) dan padanan menu?
10. Berfungsi pada lebar 720, 1280, 1920 tanpa scroll horizontal halaman?
11. Motion memakai token 150/250 ms dan menghormati reduced motion?
12. Memakai komponen bersama (`Button`, `IconButton`, `ToolbarButton`, `Card`, `EmptyState`, `Spinner`, `ConfirmDialog`) bukan `<button>` mentah?
13. Kasus tak tercakup aturan dicatat di §11?
14. `npm run typecheck`, `lint`, dan `test` di `@works/ui` hijau (termasuk `design-tokens.test.ts`)?
15. **[14b.T]** Komponen yang menyentuh dock, kartu pertanyaan, Session rail, atau pesan membawa kait uji K11 (`data-chat-column`, `data-question-card`, `data-options`, `data-dock`, `data-hit`, `data-page-scroll`), dan `npm run test:ui-sweep -- --tier quick` lulus tanpa kegagalan baru?
16. **[14b.6]** Komponen memakai komponen bersama K1–K12 (§4.1), bukan varian sendiri; dan tanpa berat huruf 500/700, `z-[…]`, `window.prompt/alert/confirm`, atau `<select>` mentah?
17. **[14b.9 / 14b.16]** Setiap keadaan kartu/aktivitas yang disentuh ada (berjalan, selesai, error, menunggu, kedaluwarsa, dibatalkan, terputus), tampil sebagai teks (bukan warna saja), dan menghormati reduced motion?

**Penegakan otomatis:** ESLint `no-restricted-syntax` di `apps/ui` (dinyalakan bertahap: 14.1-f warna palet mentah dan `text-[Npx]` jadi error, `rounded-[` dan `transition-all` warn; 14.2-f `rounded-[` jadi error, `<button>` di luar `components/ui` warn; 14.5-e `transition-all` jadi error) dan `design-tokens.test.ts`.

**Cara preview UI dengan data** (diverifikasi 2026-10-23: halaman Settings menampilkan provider "Google Gemini", rute peran, dll. dari backend, bukan galat):
1. Jalankan backend: konfigurasi `works-backend-dev` di `.claude/launch.json` (relatif terhadap akar repo; folder data relatif mengikuti direktori kerja server) (`services/agent/main.py`, port 8000, `WORKS_API_TOKEN=preview-dev-token`, data terpisah di `.preview-data/` yang diabaikan git, sehingga data nyata di `%APPDATA%\Works` tidak tersentuh). Token dev ini hanya untuk localhost.
   `.claude/launch.json` dikecualikan git (`.git/info/exclude`), jadi konfigurasinya dicatat di sini; tambahkan ke `configurations` bila belum ada:
   ```json
   {
     "name": "works-backend-dev",
     "runtimeExecutable": "services/agent/.venv/Scripts/python.exe",
     "runtimeArgs": ["services/agent/main.py"],
     "env": { "WORKS_API_TOKEN": "preview-dev-token", "WORKS_DATA_DIR": ".preview-data", "NO_PROXY": "127.0.0.1,localhost" },
     "port": 8000
   }
   ```
2. Jalankan UI: konfigurasi `works-ui-dev` (Vite, port 5173).
3. Buka UI lewat `http://127.0.0.1:5173/` (bukan `localhost`: keduanya diizinkan CORS, tetapi navigasi pane pratinjau ke `localhost:5173` pernah ditolak). UI mencari backend lewat `getConnection()` (`apps/ui/src/lib/api.ts`): `window.works` (Electron) → `localStorage["works.connection"]` → `VITE_WORKS_API_BASE` → `http://127.0.0.1:8000`. Token tidak pernah masuk build, jadi isi sekali di konsol browser: `localStorage.setItem("works.connection", JSON.stringify({apiBase:"http://127.0.0.1:8000", token:"preview-dev-token"}))`, lalu muat ulang.
4. Rute memakai hash: `http://127.0.0.1:5173/#/settings`, `#/chat`, `#/knowledge`, `#/tasks`. Tanpa kunci provider, chat menampilkan `SetupBanner` yang membuka Settings > Models & keys (wizard `#/setup` sudah dihapus, commit `ff75cfdd`).
5. Untuk screenshot light/dark: setel `data-theme` setelah 14.1-c, atau emulasi `prefers-color-scheme` di pane pratinjau; lebar 720/1280/1920 lewat `resize_window`.

**Alat bantu audit:** skill `vectorlab-ux-skills:ux-audit`, `a11y-enforcer:a11y-check`, `a11y-enforcer:contrast`.

## 11. Keputusan
| Tanggal | Kasus | Aturan HIG / dasar | Alasan |
|---|---|---|---|
| 2026-10-20 | Teks UI bahasa Inggris | Keputusan pemilik | Sudah tercatat di `docs/PLAN.md` |
| 2026-10-23 | Arah desain Apple HIG desktop, aksen systemBlue, Windows saja, Inter dan Lucide | Keputusan pemilik | Pengecualian sah §Sumber kebenaran |
| 2026-10-23 | Isi tombol primary, teks tautan, dan teks status memakai varian lebih gelap/terang (§2.2) | WCAG 2.x 1.4.3 (4.5:1); HIG Accessibility | Nilai sistem Apple gagal 4.5:1 untuk teks (hitung di §2.2). Aksen `#007aff`/`#0a84ff` tetap dipakai untuk fokus, seleksi, dan ikon. Perlu ditinjau pemilik di PR 13.2 karena menyentuh tampilan aksen |
| 2026-10-23 | Utilitas Tailwind `accent` (`text-accent`, `bg-accent/10`, `border-accent`) di-alias ke `accent-link`; systemBlue murni (`--accent`) hanya untuk cincin fokus (`ring`) | WCAG 1.4.3 | 31 pemakaian `text-accent` di kode adalah teks; alias menjaga kontras tanpa mengubah komponen (14.1-b) |
| 2026-10-23 | Isi tombol `destructive` memakai `#d70015` (bukan `#ff3b30`) | WCAG 1.4.3 | Putih di atas `#ff3b30` hanya 3.55:1; `#d70015` 5.38:1. `#ff3b30` tetap untuk ikon/titik (`status-danger`) |
| 2026-10-23 | Token `--accent-2` dihapus; `--fg-dim` digabung ke `--muted`; `--success`/`--warning`/`--info` menjadi alias `status-*-text` | Satu fakta di satu tempat | Warna aksen kedua dilarang (§1) |
| 2026-10-23 | Teks status di atas tint transparan (badge/banner: `status-*-bg` 12%) wajib ≥ 4.5:1 di atas background dan surface. Varian teks danger/info/success dipertajam (`#bc1b11`/`#ff7a72`, `#005ab8`/`#5aaaff`, `#187034`) dan tint diturunkan dari 16% ke 12% | WCAG 1.4.3 | Audit sub-fase 14.1: 6 pasangan gagal 4.0–4.4:1; ditambahkan ke `design-tokens.test.ts` |
| 2026-10-23 | Latar tingkat 3 light `#e5e5ea`; token `surface-2` | Palet sistem Apple (systemGray5) | Lampiran desain hanya menetapkan tingkat 1–2 untuk light |
| 2026-10-23 | Windows: bilah judul bawaan disembunyikan (`titleBarStyle:'hidden'` + `titleBarOverlay` 48 px); toolbar halaman (`.app-toolbar`) adalah wilayah geser dan menyisakan ruang untuk tombol jendela asli lewat `env(titlebar-area-*)` | Konvensi platform Windows; HIG Windows/Toolbars | Satu baris toolbar terpadu seperti aplikasi macOS. Boleh dibatalkan (revert) bila geser/klik rusak setelah 2 percobaan (plan 14.3-d) |
| 2026-10-23 | Irisan 14.3-e (mica untuk sidebar Windows 11) **dilewati** atas keputusan pemilik | Plan 14.3-e menandainya opsional | Efek kosmetik yang tidak bisa dinilai tanpa Windows 11 dan perlu cadangan solid; sidebar tetap berlatar `surface`. Dapat diambil lagi nanti sebagai irisan terpisah |
| 2026-10-23 | Mica bersifat opsional | Konvensi platform Windows | Tidak semua mesin Windows 11 mendukung; harus punya cadangan solid |
| 2026-10-24 | Ikon aplikasi: opsi A, huruf W putih di atas systemBlue (D7, dipilih pemilik). Master `apps/desktop/assets/icon.svg`; `icon.ico` 16–256 dan `tray-16/32.png` dihasilkan `scripts/make-icon.mjs`; ukuran ≤ 32 px memakai W lebih tebal dan lebar | Keputusan pemilik; HIG App icons | Menggantikan W oranye; selaras dengan aksen tunggal systemBlue |
| 2026-10-24 | Pane Settings: satu tombol primary per pane (aksi kepala pane: Add provider, Allow folder, New profile, Install, Back up now). Submit per kartu, simpan per baris, dan aksi baris memakai `variant="secondary"` | apple-design §4 (satu primary per tampilan); gerbang Fase 14 | Audit UI menemukan 12 primary di Models & keys dan 2-3 di Access, Subagents, dan Data. Dijaga `components/settings/primary-buttons.test.ts` |
| 2026-10-26 | Pane **External agents** menempati posisi Developer di peta §3.1 (setelah Plugins & skills, sebelum Remote); Developer belum dibuat | Peta §3.1; HIG Settings | Delegasi agent coding berhubungan dengan skill/plugin, bukan pengaturan desktop; Developer baru dibuat bila ada isi lain. Pane tanpa tombol primary (sakelar, "Check again" dan aksi baris secondary) |
| 2026-10-26 | Pane **Browser & vault** (15.7) di posisi #9 peta §3.1 (setelah Subagents/Automation, sebelum Plugins & skills): kartu Browser (sakelar mati-bawaan, status, daftar situs) dan kartu Vault (daftar tanpa nilai, form simpan). Satu primary ("Save to vault"); "Add site", "Remove", "Delete" secondary. Kolom password `type="password"` dan dikosongkan setelah dikirim | apple-design §4, §6 (konfirmasi destruktif berjudul pertanyaan) | Nilai brankas tidak boleh tersisa di state UI; hapus entri meminta konfirmasi |
| 2026-10-26 | Pane **Developer** (15.8) di posisi #12 peta §3.1 (setelah Remote, sebelum Desktop): kartu "Works as an MCP server" (sakelar mati-bawaan yang baru bisa dinyalakan setelah token dibuat, alamat, token tampil sekali dengan tombol "I have copied it"). Tanpa tombol primary; "Create/Replace/Delete token" secondary dengan konfirmasi destruktif berjudul pertanyaan | apple-design §4, §6 | Token tidak boleh tersisa di state setelah ditutup; kartu lain (Tools, execute_code) ditambahkan di 15.8-b/c/g |
| 2026-10-26 | Pane **Developer** memuat kartu **Tools**, **Run code**, dan **Import from another agent** selain server MCP (15.8-b sampai 15.8-g). Kartu Tools: daftar semua tool dengan lencana sumber/tingkat izin/status, filter, "Add MCP server" memakai ulang `McpForm` pane Access, "Create tool" mengirim form lewat jalur create_tool (hanya masuk antrean; persetujuan di Knowledge > Tools), "Withdraw" dengan konfirmasi berjudul pertanyaan. Semua teks Inggris; deskripsi tool bawaan dari peta Inggris di backend | apple-design §4, §6, §9 | Satu tempat untuk meninjau kemampuan agent tanpa menambah pane; tanpa tombol primary di pane ini |
| 2026-10-28 | Mode pengerjaan (18.6): segmented control Manual/Plan/Auto di atas composer (selalu terlihat, dengan petunjuk satu kalimat); Auto meminta konfirmasi sekali (`ConfirmDialog`, tombol "Turn on Auto", default fokus Cancel); kartu Rencana memakai kartu pertanyaan yang ada dengan isi rencana di blok yang bisa digulir (`max-h-[45vh]` lewat kelas utilitas, bukan judul semibold); izin di depan jadwal sebagai bagian "Permissions" di form job (pemisah garis, bukan kartu di dalam kartu) dengan semua tombolnya `secondary` karena form job sudah punya satu primary | apple-design §4 (segmented control, satu primary), §6 (konfirmasi) | Mode adalah pilihan setara 3 pada satu tampilan; peringatan Auto sekali per pemasangan (localStorage) |
| 2026-10-31 | Pane **Subagents** (20.3): tombol **Import profiles…** (secondary) membuka pratinjau berkas dengan Cancel dan satu tombol 'Import N profiles' (secondary; pane ini sudah punya primary 'New profile'); mengganti profil yang ada meminta konfirmasi berjudul pertanyaan ('Replace N existing profiles?'); pemilih skill berupa daftar kotak centang yang bisa digulir. **Diagnostics**: kartu 'Capabilities' dengan satu tombol secondary 'Export capabilities…' | apple-design §4 (satu primary per tampilan), §6 (konfirmasi) | Impor tidak pernah menghapus; ekspor tidak memuat rahasia |
| 2026-10-31 | Pane **Subagents**: kartu **Suggested profiles** (20.3 tahap C) di atas daftar profil: setiap usulan menampilkan nama, id, alasan (teks polos, karena buatan model), profil mirip, peringatan, dan tiga aksi secondary **Create** / **Edit then create** / **Dismiss**; tombol kartu **Forget dismissed** (secondary) meminta konfirmasi berjudul pertanyaan. Tanpa tombol primary (pane sudah punya 'New profile'). Inbox menampilkan usulan sebagai item 'Suggested profile' yang membuka pane ini. Profil yang dibuat dari usulan selalu mulai mati | apple-design §4 (satu primary per tampilan), §6 (konfirmasi), §9 (copy) | Usulan adalah keputusan pemilik: tidak ada tombol yang membuat dan menyalakan sekaligus |
| 2026-11-02 | Radius tiga nilai: kontrol 8, kartu/popover/dialog 12, composer/bubble 16 [14b.6] | HIG Components; keputusan pemilik D3 (rencana-14b) | Menggantikan 6/10/12; audit 2 mencatat bingkai artifact seragam di 10 px, nilai itu pindah ke 12 |
| 2026-11-02 | Gutter Explain dihapus; catatan Explain menjadi penanda pada teks dan popover [14b.5] | K3/K4; HIG Popovers | Akar crash React #185 (`ChatExplainGutter` memberi umpan balik layout di lebar 1488–1712 px). Pemilik 2026-10-31: **tanpa hotfix 1.9.x**, diperbaiki di 14b |
| 2026-11-02 | Inspector berganti nama **Session rail**, melayang, dengan toggle Hide/Show di ikon pertama kanan atas [14b.5] | Revisi pemilik 2026-10-31 (pola Claude) | Kolom chat tidak berpindah atau menyempit; `padding-right` selebar rail |
| 2026-11-02 | Kartu izin tanpa Skip; label Allow once / Allow for this chat / Deny; tanpa "Always"; mengetik di composer = Deny + arahan [14b.16] | Keputusan pemilik; pola kartu izin Claude | Skip pada izin tidak punya makna aman; "Always" diganti aturan Approvals di Settings |
| 2026-11-02 | Kartu pertanyaan dan izin tampil inline di kolom chat dan menciut di tempat setelah dijawab; Pin dihapus; chip "waiting for your answer" di dock [14b.16] | Revisi pemilik 2026-11-01 (pola widget pertanyaan Claude.ai), K1/K2 | Kartu di atas composer menutupi composer dan memicu tombol setinggi 0 px (I6.2) |
| 2026-11-02 | Aktivitas agen tampil sebagai grup berlabel kalimat kerja dengan kartu per jenis tool (K12); ikon garis, tanpa emoji/kaomoji/skin; Stop hanya di composer [14b.9] | Audit activity stream disetujui pemilik 2026-11-01 | Kaomoji/skin ditolak pemilik; kategori 4 (output mengalir, Stop membunuh proses, steer, dll.) setelah 1.10.0 |
| 2026-11-02 | Teks tampil dibuat klien dari `kind`/`code`/`id`; hanya berat huruf 400/600; serif (Source Serif 4) hanya untuk jawaban [14b.6] | K6; keputusan visual D pemilik | Teks tampil yang sekaligus menjadi kunci logika menyebabkan kartu izin ditolak diam-diam bila label diganti (diuji pada 1.9.8) |
| 2026-11-03 | 14b.10e: tanpa kalimat peringatan "can make mistakes"; toast sukses/info/loading dihapus (galat berkode dan Undo tetap; Settings tidak berubah); tanpa outline/cincin/cahaya fokus di semua komponen; tombol memakai hover pop up; tile lampiran persegi seragam 80 px; latar dan composer side chat sama dengan main chat | Revisi pemilik (6 butir, O1–O3 dijawab) | disetujui pemilik |
| 2026-11-04 | Switch memakai token sendiri `switch-on` (= `accent`) dan `switch-off` | WCAG 1.4.11 (kontras komponen non-teks ≥ 3:1); keputusan pemilik | `bg-accent` adalah alias `accent-link`, sehingga bulatan putih di atas trek gelap hanya 2,63:1; `border-strong` ±1,85:1 di gelap. Aturan §2.1 "aksen bukan isi tombol/teks" tidak berlaku: ini isi komponen non-teks. Mode kontras tinggi: `--accent` gelap `#409cff` dengan bulatan putih bisa di bawah 3:1 (diukur, tidak menghalangi) |
| 2026-11-04 | Kontrol formulir resmi dikunci gerbang (§4): `NativeSelect` dihapus, `Checkbox` dibatasi pada 7 berkas pengecualian, input bawaan checkbox/tanggal/jam/berkas dilarang di luar `components/ui` [14b.17g] | Keputusan pemilik 2026-11-04 (N14b-21); HIG Components | Tampilan kontrol seragam di semua layar; mencegah kemunduran ke kontrol bawaan peramban |
| 2026-11-04 | Revisi audit 14b (R0, dokumen): §2.5 teks baris aktivitas = `--chat-body-size` sans abu-abu; K12 dan mockup acuan = accordion per aksi, narasi memutus grup; K1 "Reconnecting…" pindah ke kolom chat sebagai baris aktivitas; satu token `--chat-column-width`; urutan toolbar chat Session Rail · Side chat · ⋯ (Globe, Terminal, Folder menyusul lewat sub-fase Folder kerja); tanpa cincin fokus (N14b-53 ditutup) | Keputusan pemilik 2026-11-04 ([rencana-revisi-audit-14b.md](rencana-revisi-audit-14b.md), N14b-43, 53, 69, 80, 83, 86, 67) | Kode mengikuti setelah irisan R4b, R4d, R6, R8 di-merge; sampai saat itu kode lama berlaku |
| 2026-11-06 | G1: sidebar sesuai mockup (240/56 px, logo W, ikon +, baris 34/30 px); ikon WhatsApp dan Telegram buatan sendiri (`components/icons/`); `scrollbar-width`/`scrollbar-color` dihapus dari `*` | Keputusan pemilik 2026-11-04 (N14b-24, N14b-25); N14b-36 | Pengecualian Lucide hanya untuk dua ikon kanal tanpa padanan Lucide bermerek; properti `scrollbar-width` di `*` mematikan `::-webkit-scrollbar*` di Chromium sehingga panah muncul |
| 2026-11-10 | 7.6: composer chat radius 20 (token `--radius-3xl`), hairline-strong, urutan bar + · Mode · Model · Mic · Send, pill 28 px bulat (Plan `accent-link`, Auto `warning-text`), placeholder "Reply to Works…" | Mockup 14b `chat-changes` `.cmp` (sumber kebenaran) | Mockup 20 px melebihi tiga radius 8/12/16; radius ke-4 hanya untuk composer chat |
| 2026-11-10 | Urutan pane Settings mengikuti mockup `mockup-14b.html` (8.2a): grup General / Models / Safety / Work / Devices; Developer di akhir; Connectors = pane Plugins & skills; Coding agents = External agents; Usage & budget; Data & backups; Desktop tampil sebagai item grup Devices di aplikasi desktop | Mockup 14b sumber kebenaran (brief 8.2a, keputusan pemilik 2026-11-10) | Peta §3.1 lama tidak cocok dengan mockup; tabel §3.1 diselaraskan. Notifications dan Automations belum punya pane (P9 dan 8.2e) |
| 2026-11-08 | 4.1 token global: fokus keyboard 2px `accent` offset 2, tekan `scale(.98)`, hover tombol tanpa pop up; hairline, `--radius-control`, scrollbar sesuai `.thin`; tabel padanan §2.6 | Keputusan pemilik L1/A1 (rencana-perbaikan-pasca-audit-14b); WCAG 2.4.7 | Mencabut O3 (14b.10e-3) dan efek pop up; mockup 14b sumber kebenaran |
| 2026-11-13 | 11.1f: sidebar expanded 280 px (mencabut 240 px dari 2.6/G1); badge Inbox expanded = pil tint `bg-accent/12` + `text-accent`, rail = lingkaran solid 16 px; judul Works 14/600; breakpoint chat wide 1560, medium 1048 (jendela 1520–1559 kini medium) | Keputusan pemilik 2026-11-13; mockup `sidebar-kanal` (mockup `sidebar` 240 px bertentangan, dicatat) | Label filter kanal tidak terpotong; mockup sidebar-kanal sumber kebenaran |
| 2026-11-16 | Lapisan i18n dihapus (14b.18, L8.8): teks Inggris ditulis langsung; impor `.../i18n` atau `useI18n()` = error lint (`works/no-i18n-layer`); `localeCompare(b, "id")` di tabel artifact menjadi `"en"`; tanggal dan angka memakai "en-US" | Keputusan pemilik (teks UI Inggris); §9 | Lapisan hanya berisi kamus Inggris (konteks tetap `en`); potret teks sebelum = sesudah membuktikan tampilan tidak berubah |
| 2026-11-10 | Berat huruf 500 diizinkan di gelombang 5 | Keputusan pemilik; mockup 14b sumber kebenaran (preseden 6.6, judul kartu 7.2) | Mockup memakai 500 untuk judul kartu pertanyaan; tes `design-tokens.test.ts` kini hanya melarang 700 |
| 2026-11-18 | Pane Usage (14c-3): segmented control `[By model | By tool]` di kepala kartu tabel (memakai ulang `SegmentedControl` pane); tabel By tool: Tool, Calls, Tokens, Cost, urut menurut biaya; panggilan tanpa tool "(no tool)"; panggilan tanpa harga diberi lencana "No price". Tooltip `.usage` (chat): ringkasan Input/Output tetap, lalu pemisah hairline dan daftar panggilan (nomor, nama tool ramah atau "(answer)", token · biaya), maksimal 5 baris lalu "+N more" | HIG segmented-controls, popovers; keputusan pemilik (pilihan "Segmen By model / By tool" dan "Daftar di tooltip") | Satu kontrol untuk dua pengelompokan data yang sama; rincian dimuat saat tooltip dibuka. Bukti: `docs/status/komparasi/bukti/14c-3/` |
| 2026-11-18 | 22U U-0 lapis dasar: (1) `Button` bawaan `secondary`; `variant="primary"` ditulis eksplisit, paling banyak satu per berkas tampilan (dialog dan kartu pertanyaan adalah tampilan sendiri); kartu per baris (Approve, Run now, Save/Search di Memory, submit form tab) diturunkan ke secondary, kepala tampilan (Add memory, Install a skill, New scheduled task) tetap primary. (2) Pembantu `lib/format-when.ts`: `formatWhen()` relatif di bawah 7 hari ("just now", "5 min ago", "3 h ago", "yesterday", "3 days ago"; masa depan "in 2 h", "tomorrow"), sesudahnya "Nov 17" (tahun hanya bila bukan tahun ini; opsi `time` menambah "3:05 PM"); `formatClock()` untuk jam saja; semua en-US, tanpa detik; `toLocale*String()` tanpa locale dilarang test. (3) Garis tipis: `border-hairline`/`-strong` menggantikan `border border-border`/`border-[0.5px]`; elemen yang juga punya `hover:border-*`/`focus:border-*` tetap `border border-border` (utilitas hairline tidak berlapis, akan menimpa keadaan itu). (4) Tinggi input 32 px (`inputClass` h-8). (5) `describeError` hanya satu, di `lib/describe-error` (mengembalikan `{title, hint}`; `unauthorized` = "Session token rejected"). (6) Teks segmen terpilih (varian pane) memakai `foreground`, bukan `accent`. (7) Area klik ≥ 24 px lewat `min-h-6` (segmen) dan pseudo-elemen `before:-inset-*` (Switch, chip sitasi). (8) Label tanpa `uppercase tracking-wide`. (9) Status memuat memakai `Spinner` berlabel; "…" menggantikan "..." | apple-design §4, §6, §8, §9; audit UI 2026-11-17 (L-01..L-10, X-03, X-05, C-07, I-04, T-02) | Satu cara untuk tiap hal yang sebelumnya ditulis lima cara; keputusan primary per tampilan mengikuti aturan 2026-10-24 (aksi kepala tampilan primary, aksi baris dan submit kartu secondary) dan disetujui pemilik 2026-11-19 (daftar primary dipertahankan/diturunkan apa adanya; tombol baris Inbox memakai `size="page"` 30 px menggantikan `h-8 text-footnote` buatan tangan) |
| 2026-11-19 | Badge Inbox sidebar (expanded) dan pil "New" di palet Settings: tint `bg-accent/8` (bukan /12); badge di baris Inbox aktif memakai `bg-surface` | Hasil `test:ui-sweep --tier kontras` (WCAG 1.4.3): teks `accent-link` di atas tint /12 hanya 4,36-4,37:1, di baris aktif 3,6-3,91:1; perbaikan minimal opsi A yang direkomendasikan, bentuk pil tidak berubah | Setelah ubah: 0 di bawah ambang di semua skenario, terang dan gelap. Bukti: `docs/status/komparasi/bukti/22u-0/kontras.txt` |
| 2026-11-19 | 22U U-menu: (1) `Ctrl+W` dengan side chat aktif menutup tab side chat dan jendela utama tetap terlihat; tanpa side chat `Ctrl+W` = Close Window. Diuji `Ctrl+W` OS nyata di Electron, tidak ada bentrok, tanpa perbaikan (D-01). (2) Label registri `toggle-sidebar` = "Show or Hide Sidebar" (D-03); perilaku tetap memutar expanded, rail, hidden. (3) Menu, tray, dan context menu memakai title case seragam: "Close Window", "Check for Updates…", "Waiting for You (N)", "No Suggestions", "Add to Dictionary" (D-04). (4) Pemeriksa ejaan `en-US` + `id` (KT-12, D-05) | HIG Menus (judul menu title case), Keyboards; §5, §9 | Satu kapitalisasi di semua menu OS. Label menu bukan teks UI di dalam jendela, jadi §9 sentence case tidak berlaku. Bukti: `docs/status/komparasi/bukti/22u-menu/` |
| 2026-11-19 | 22U U-panes-a: (1) Appearance: ukuran pengaturan "Small / Medium / Large" (bukan "Big"); angka px tetap di deskripsi (KT-7). (2) Approvals: aksi kepala kartu Rules = satu primary "Add rule" yang membuka form (tertutup bawaan); submit form "Save rule" dan "Cancel" secondary; teks Smart approval memakai nama peran pane Models ("Fast tasks, titles and risk check"). (3) Data: "Keep audit log for (days)" dan "Old tool versions to keep" di tombol "Advanced" (terlipat bawaan) pada kartu Data cleanup; "Back up now" tetap satu-satunya primary | apple-design §4 (satu primary), §3 teks; audit UI 2026-11-17 (S-04, S-10, S-14, KU-1, KU-2, KT-7) | Form yang jarang dipakai dan angka retensi lanjutan tidak perlu tampil sepanjang waktu; pola "Advanced" sama dengan dialog Configure di Access |

## Tautan HIG (14 area audit, semua halaman diperiksa ada pada 2026-10-23)
| # | Area | Tautan |
|---|---|---|
| 1 | Struktur dan hierarki macOS | https://developer.apple.com/design/human-interface-guidelines/designing-for-macos |
| 2 | Menu | https://developer.apple.com/design/human-interface-guidelines/menus |
| 3 | Jendela | https://developer.apple.com/design/human-interface-guidelines/windows |
| 4 | Sidebar | https://developer.apple.com/design/human-interface-guidelines/sidebars |
| 5 | Toolbar | https://developer.apple.com/design/human-interface-guidelines/toolbars |
| 6 | Keyboard | https://developer.apple.com/design/human-interface-guidelines/keyboards |
| 7 | Dark Mode | https://developer.apple.com/design/human-interface-guidelines/dark-mode |
| 8 | Warna | https://developer.apple.com/design/human-interface-guidelines/color |
| 9 | Tipografi | https://developer.apple.com/design/human-interface-guidelines/typography |
| 10 | Ikon aplikasi | https://developer.apple.com/design/human-interface-guidelines/app-icons |
| 11 | Ikon antarmuka (SF Symbols → Lucide) | https://developer.apple.com/design/human-interface-guidelines/sf-symbols |
| 12 | Aksesibilitas | https://developer.apple.com/design/human-interface-guidelines/accessibility |
| 13 | Komponen | https://developer.apple.com/design/human-interface-guidelines/components |
| 14 | App Store (belum relevan, lihat audit A0) | https://developer.apple.com/app-store/review/guidelines/ |

Halaman yang dirujuk di §4–§6 (juga diperiksa ada): `buttons`, `segmented-controls`, `popovers`, `sheets`, `alerts`, `context-menus`, `feedback`, dengan jalur yang sama di `human-interface-guidelines/`.
| 2026-11-19 | 22U U-settings: header pane Settings memuat satu kalimat penjelas di bawah judul (footnote, muted; tinggi min. 52 px, bertambah bila membungkus); daftar pane menggulir sendiri ke pane aktif; lencana "New" berlaku satu rilis (`newIn`, Notifications = 1.10 sehingga hilang di 1.11); di peramban remote rute Settings = "Settings are only on the computer" + Back | Rencana 22U (KT-4, S-01, S-17, W-01); HIG Settings | Tinggi header yang bertambah tidak digambar mockup 14b; ditinjau pemilik di PR. Bukti: `docs/status/komparasi/bukti/22u-settings/` (Electron 30/30, terang+gelap, 720/1280/1920) |
| 2026-11-19 | 22U U-inbox: pertanyaan pilihan tunggal (tanpa multi-pilih, urutan, atau isian bebas) dijawab di Inbox lewat tombol label opsi, dibaca dari `pending-question` yang sama dengan chat; selebihnya tetap "Open chat". Kalimat izin job: "Always allow `perintah` for this job" / "Always allow changes in <folder> for this job", tanpa regex mentah. Baris Done tanpa opasitas, judul `muted-foreground` (≥ 4,5:1, dijaga `inbox-done-contrast.test.ts`). Isi halaman `max-w-3xl` (768 px). Anak kalimat judul bagian dihapus | apple-design §3.2 (Inbox satu-satunya tempat keputusan), §2.2, §9; audit UI 2026-11-17 (I-01, I-02, I-03, I-05, I-06, K-07) | Memakai endpoint jawaban chat yang ada; tanpa perubahan backend |
| 2026-11-19 | 22U U-panes-b: pane Subagents menaruh batas angka (per task, items per call, batas token, skill budget) di tombol "Advanced limits" yang tertutup bawaan; baris profil = Edit + menu ⋯ (Duplicate…, Delete); id profil tidak tampil (nilai awal Duplicate dari nama); `TriangleAlert` menggantikan karakter ⚠. Pane Browser: tautan Playwright ke "Knowledge › Skills & tools", "incognito" menggantikan "private chats" | rencana-fase-22 KU-1, KU-2, S-11, S-12, S-13; §4 (baris daftar), §7 (ikon) | Peringatan "risky tool mix" pada Researcher tidak diubah; penyebab dilaporkan di PR |
| 2026-11-19 | 22U U-knowledge: Knowledge satu halaman `/knowledge?tab=memory|skills&view=installed|catalog|waiting|sources` (segmen Memory | Skills & tools di toolbar, sub-tab sebagai segmen `pane` kedua di badan halaman); `/skills-tools` dan `?tab=catalog` dialihkan. Waiting = satu daftar antrean berlabel jenis (lencana tunggal Skill/Tool/Plugin, sisanya teks abu) dengan satu primary `Add…` (menu Skill…/Plugin… membuka dialog formulir). Installed · N hanya skill, plugin, tool buatan Works, server MCP. Memory: satu primary `Add memory` di baris `ListToolbar` (cari saat mengetik, filter Type), importance hanya di form ubah. Label baris kata benda, tombol kata kerja; `Check for updates` menggantikan `Refresh list` + `Check for updates`; nama tool ramah, id di rincian | apple-design §4 (satu primary), §9; audit UI 2026-11-17 (KT-10/11/13/17, N-01..N-07, KU-1) | Pilihan bentuk (menu+dialog, segmen kedua, lencana tunggal) belum ditetapkan rencana: dipilih rekomendasi, disetujui pemilik apa adanya 2026-11-19 (lima pilihan: menu Add… lalu dialog, sub-tab segmen kedua, satu lencana jenis, ListToolbar dengan filter Type, nama tool mono). Bukti: `docs/status/komparasi/bukti/22u-knowledge/` |
| 2026-11-19 | 22U U-desktop-panes: pane Desktop dan Notifications. (1) Lipatan memakai pola yang sudah ada di dialog Configure (access-section): tombol `secondary` `size="sm"` dengan `aria-expanded`, terlipat bawaan: "Customize" di Notifications (grup Delivery, Quiet hours, kategori kejadian), "Advanced" di Desktop (catatan Pyodide). (2) Sakelar dan pemilih jam di grup yang mati karena sakelar utama "Desktop notifications" mati diberi `disabled` sungguhan (tidak bisa difokus atau diubah lewat keyboard), bukan hanya diredupkan; sakelar utama dan Telegram tetap aktif; tombol "Send a test notification" pindah dari Desktop ke Notifications dan ikut mati bersama sakelar utama. (3) Label jam "10:00 PM" lewat `formatClock`, nilai tetap "HH:MM" ("22:00"). (4) Desktop: "Works 1.x for Windows"; autostart satu sinyal (sakelar dengan teks status; lencana dan catatan "moved" dihapus); Quit punya kartu sendiri, terpisah dari tombol perawatan | apple-design §4 (satu sakelar utama, lipatan), §8 (disabled bukan hanya visual), §9; audit UI 2026-11-17 (DK-01..03, NT-01..03, KT-3, KT-15, KU-2) | Pola lipatan diambil dari preseden yang ada. Disetujui pemilik 2026-11-19 (lewat main chat): tombol tes notifikasi ikut `disabled` saat sakelar utama mati, dan pola lipatan "Customize"/"Advanced". Bukti: `docs/status/komparasi/bukti/22u-desktop-panes/` |
| 2026-11-19 | 22U U-tasks: (1) tab Notifications dihapus, `/tasks?tab=notifications` dialihkan ke `/inbox`; `tab=audit` tanpa Developer mode dinormalkan di URL ke `scheduled` (K-06). (2) Baris Scheduled: Run now + Pause/Resume (secondary) dan menu ⋯ "More actions for <nama>" berisi Edit…, History, Delete… (Delete berwarna `destructive-text`, tetap konfirmasi). (3) Activity: satu baris chip status + Mark read, satu baris cari + menu "Type" (menggantikan baris chip kategori berhitungan); persetujuan berlabel "Approval" (tanpa "Needs approval" yang berulang); ringkasan "Approve run_shell: npm test" ditampilkan "Run a command: npm test" lewat `toolLabel` (K6, id tool tidak tampil). (4) Reminders: form tertutup sampai tombol primary "New reminder" ditekan (kartu kepala, seperti Scheduled); Workflows: "New workflow" primary. (5) Bug dialog New scheduled task: akar penyebab = `Checkbox` memakai `<input class="sr-only">` (position:absolute) tanpa leluhur `relative`, sehingga fokus saat klik menggulir akar `h-dvh overflow-hidden`. Perbaikan di irisan: pembungkus `relative` di dalam `PageShell` pada `routes/tasks.tsx`. Perbaikan di sumber (`relative` pada `<label>` di `components/ui/checkbox.tsx`) di luar irisan ini; disarankan untuk irisan lintas halaman | apple-design §4 (satu primary per tampilan; baris daftar paling banyak dua tombol, KU-1), §6, §9; rencana 22U baris U-tasks | Bukti sebelum/sesudah: `docs/status/komparasi/bukti/22u-tasks/` (akar tergulir 466 px sebelum, 0 sesudah di terang+gelap, 720/1280/1920) |
| 2026-11-19 | 22U U-chat: landing punya 4 chip contoh (Research a topic, Write code in my folder, Set a daily reminder, Draft an email) yang mengisi composer tanpa mengirim; menu ⋯ chat berlabel "Chat actions" dengan pemisah kelompok (Side chat/Background tasks/Plan/Chapters/Set goal, Run in background/Shorten history/Keep awake, Export/Rename/Branch from here/Archive, incognito); bar jawaban "Answer actions"; kartu rail kosong disembunyikan (Files; Sources bila tak ada sumber dan pencarian web aktif); dialog ekspor: rentang pesan terlipat ("Choose a range…"), bawaan seluruh chat; kartu rencana "Affects", kartu izin berlabel "Approval"; modal Search "Search chats and memories…" dengan `aria-modal`; lencana mode toolbar hanya Plan dan Auto | Keputusan pemilik 2026-11-19 (set chip B, aturan 2 GU2); KT-5, KT-6, KT-9, KU-1; audit C-01/03/05/06/08, E-01, Q-01, K-04, K-08 | Isi chip tidak ada di mockup; pemilik memilih set kemampuan Works. Kamus §3 menggantikan Compact dan Fork di menu |
| 2026-11-19 | 22.6-a: kartu izin pasang server (dialog "Approve MCP server?") memuat baris `Advisories:` dari cek OSV: "No known advisories", "N advisory/advisories" + baris `id · severity · ringkasan`, atau "Not checked" + "The advisory service could not be reached. The version is pinned." (K-13). Versi `MAL-` tidak punya kartu: Approve ditolak server dan toast "This package was not installed" menjelaskan. Server tanpa npx/uvx: tanpa baris. Tidak ada tombol atau warna baru. |
| 2026-11-19 | 22.3-a Answer length: baris di kartu Messages pane Chat (setelah Tool activity), segmen `pane` tiga nilai Brief / Standard / Detailed membaca dan menulis preferensi `response_length` lewat `/api/memory/preferences`. Tanpa preferensi tampil Standard (bawaan = Works memutuskan, kebiasaan terpelajar tetap berlaku sampai pemilik memilih). Memilih menulis nilai eksplisit dan menghapus sumber chat. Keterangan "Set from a chat …" tampil di bawah baris hanya bila nilai berasal dari chat; waktu lewat `formatWhen` ("on Nov 12", relatif tanpa "on"). Fitur memori mati: kontrol tidak menulis dan deskripsi menjelaskannya. Nilai keempat (Terse) menyusul di 22.3-c. Mockup menampilkan kutipan pesan sumber di keterangan; tidak dipakai karena API tidak mengembalikan teks pesan. |
| 2026-11-19 | Pane Models & keys ringkas (22.2-r, mockup disetujui): segmented control `[Providers & models \| Roles \| API keys]` di puncak pane (satu segmen tampil, bawaan Providers & models); kartu Models = daftar model dikelompokkan per provider (grup terlipat), baris = id, peran, harga, chevron, detail accordion satu terbuka sekaligus, kolom cari selalu ada dan membuka otomatis grup yang berhasil; API keys = satu kartu dikelompokkan per kegunaan, "Add another key" dan `secret:` di "Advanced" terlipat; "Add provider" primary hanya di segmen Providers & models | apple-design §4 (segmented control 2–5 pilihan setara; satu primary per tampilan; daftar baris maks. dua tombol, KU-1); HIG Segmented controls, Disclosure controls | Keputusan pemilik 2026-11-19 (tujuh jawaban di PR 705). Mengganti satu kartu per model yang membuat pane ±5.500 px pada 25 model. Bukti: `docs/status/komparasi/bukti/22-mk-mockup/` |
| 2026-11-19 | 22.6-b Henti darurat (K-V5, M-80): (1) pane Automations membuka dengan kartu "Pause automations" (judul + `Switch`, satu kalimat penjelas yang berganti saat dijeda: "Paused since 2:00 PM." (jam hari ini lewat `formatClock`, hari lain lewat `formatWhen`); saat dijeda tiap baris otomasi yang terdampak (jadwal aktif di kartu "Scheduled tasks", baris webhook, baris Proactive) mendapat lencana `warn` "Paused", jadwal yang sudah jatuh tempo menulis "Was due … · runs once after you resume"; saat berjalan tanpa lencana), di atas Webhooks, Proactive checks, dan Tool hooks. (2) Menu tray: butir bercentang "Pause Automations" (`type: checkbox`) sebelum Quit, dipisah garis; keadaan dibaca dari backend tiap 30 dtk dan saat jendela kehilangan fokus. (3) Form Webhooks, Proactive checks, dan Tool hooks tertutup bawaan: tombol `secondary` `size="sm"` dengan `aria-expanded` di header kartu ("Add webhook", "Customize", "Add hook"; tombol kirim form tool hooks menjadi "Save hook"); satu kalimat deskripsi per kartu; catatan "moved from …" dihapus (S-15, S-03, KU-1). |
| 2026-11-19 | 22.U-sa-1 Subagents ringkas (kerangka dan daftar): segmented control `pane` `[Profiles \| Settings]` (pilihan diingat per sesi, `sessionStorage`); Profiles = aksi pane satu primary "New profile" + menu ⋯ (Import profiles…, Restore built-in profiles…, Forget dismissed suggestions…), strip "Suggested by Works" hanya bila ada usulan (Create + ⋯ Edit then create…/Dismiss), kolom cari + segmen All/Active + hitungan, baris lipat satu per profil (satu terbuka sekaligus; baris terbuka mendapat ⋯ Make default/Duplicate…/Delete…); Settings = sakelar, Default profile, Run in parallel, "Advanced" untuk lima batas, baris `disabled` (bukan disembunyikan) saat sakelar mati. **Profil mati:** opasitas 70% hanya pada avatar, nama, dan sakelar; teks abu "model · tool" tetap penuh | apple-design §4 (segmented control, satu primary, baris maks. dua kontrol), §2.2, §8; audit-subagents-ringkas §7 | Keputusan pemilik 2026-11-19 (8 pilihan). Butir 5 direvisi: 70% seluruh baris mengukur 2,85:1 terang / 3,37:1 gelap untuk teks abu; pemilik memilih A. Catatan alat: `test:ui-sweep --tier kontras` melewati elemen beropasitas < 1, jadi baris redup tak terukur olehnya. Bukti: `docs/status/komparasi/bukti/22-sa/` |
| 2026-11-19 | 22U U-menu-b (D-02, diputuskan pemilik): menu Help memuat "Keyboard Shortcuts" (Ctrl+/, membuka dialog yang sama dengan shortcut), separator, lalu About Works dan Check for Updates…; menu View memuat "Side Chat" (Ctrl+;). Side Chat dari menu tidak berbuat apa-apa di luar rute chat (sama dengan Ctrl+; sekarang). Tidak ada butir Knowledge baru (sudah ada Go to Knowledge, Ctrl+3). Entri `app-commands.json` dengan `"handler": "ui"` hanya muncul di menu: `GLOBAL_SHORTCUTS` melewatinya karena tombolnya sudah didaftarkan UI (root, chat); menu mengirim peristiwa `works:app-command`. |
| 2026-11-19 | 22.U-sa-2 Subagents ringkas (form dasar + Advanced): form profil (satu bentuk untuk Edit, New, dan Edit then create di bawah baris usulan) menampilkan Name, Description, Instruction, Model, Tools; tombol `secondary` "Advanced" (terlipat bawaan, `aria-expanded`) membuka ID (hanya profil baru atau usulan, dibuat dari nama sampai pemilik mengubahnya), Icon (tidak untuk usulan), Skills, Time limit, Steps, Result length. Peringatan risky mix tetap di dalam form (di bawah Tools, `role=alert`) dan penandanya `TriangleAlert` di baris. Advanced membuka sendiri bila penyebab tombol submit mati ada di dalamnya (ID tak sah, angka tak sah) | apple-design §4 (pola lipatan "Advanced" yang sama dengan Settings dan dialog Configure), §6 (alasan tombol mati tidak boleh tersembunyi), §9; audit-subagents-ringkas §4 dan §7 butir 6, 7 | Keputusan visual semuanya sudah ditetapkan mockup dan audit §7; tidak ada pilihan baru. Bukti Electron: `docs/status/komparasi/bukti/22-sa/` (`form-*`, `risky-*`, `usulan-form*`, `sa2-profil-baru-*`, `hasil-sa2.json`; terang+gelap, 720/1280/1920; 0 gagal; teks baris mati terukur >= 5,15:1 terang / 5,27 gelap) |
| 2026-11-19 | 22.6-d Batas belanja (M-102, K-17): (1) banner dock "Monthly budget reached. Automatic tasks are waiting; chat still works." dengan tombol `secondary` "Raise limit…" (membuka Settings › Usage & budget) dan tombol tutup, memakai ulang `ChatNotice` sehingga tetap satu strip di dock (K1); prioritas strip: Reconnecting > offline > budget > konteks penuh; (2) pane Usage: baris Spent dari tabel biaya per panggilan, peringatan kuning "82% of the monthly budget is used." (>= 80%) dan kalimat 100% sesuai mockup, keterangan baris "Per month" sesuai mockup, catatan "moved here from Data" dan "belum ditegakkan" dihapus; kolom "Per month" tetap kolom isian + Save (mockup menggambar tombol "Change"; perbedaan diterima karena perilaku sama dan tanpa dialog baru); (3) biaya 2 desimal, 4 desimal hanya bila positif dan di bawah $0.01 (S-09); (4) kartu "Tool result compression (preview)" hanya di Developer mode (S-08); (5) urutan jeda 22.6-b dan batas: kedua keadaan dilaporkan, `paused` menang di UI, balasan kanal, dan webhook, `budget_exceeded` tetap tercatat di `audit_log`; (6) batas 0 sama dengan kosong (tanpa batas) | HIG alerts/status (strip non-modal), aturan satu strip K1; keputusan pemilik 2026-11-19 (urutan jeda dan batas, pilihan 3); mockup-fase-22 (Usage & budget, banner Chat) | Nol sebagai batas yang memblokir semuanya tidak berguna dan bertabrakan dengan "0 = tanpa batas" pada anggaran per tugas. Bukti Electron: `docs/status/komparasi/bukti/22-6d/` |
| 2026-11-19 | 22.3-b Coding rules: kartu "Coding rules" di pane Coding agents (setelah kartu agen, sebelum Runs): satu baris "Keep changes small" + segmen `pane` Off / Lite / Full / Ultra (bawaan Off), deskripsi satu kalimat per level + "Applies to coding tasks only.", catatan kaki "Rules text from Ponytail (MIT License).". Disimpan otomatis (toast "Saved"), tanpa tombol primary | apple-design §4 (kartu pane), §6 (kontrol segmented seperti Answer length 22.3-a) | Persis mockup-fase-22 (kartu Coding rules); tidak ada pilihan visual baru. Letak kartu di atas Runs (mockup menaruhnya di atas Limits, yang di UI sekarang masih baris di kartu agen); pane ini dirombak 23-g |
| 2026-11-20 | 22.2-r Models & keys ringkas (implementasi): (1) segmen aktif ada di URL (`?section=models&seg=pm\|roles\|keys`); `?section=keys` lama membuka segmen API keys; Search settings membawa segmen entrinya (kartu Roles = `roles`, API keys = `keys`, sisanya `pm`); pane Models & keys keluar dari `LONG_PANES` karena satu segmen tampil sekaligus. (2) Kartu Providers: baris = Edit (atau Replace key bila semua kunci ditolak) + menu ⋯ (Re-enable keys, Delete…); "Add provider" = satu-satunya primary. (3) Kartu Models: grup per provider terlipat (bawaan: semua terbuka bila total <= 8, selain itu grup pertama dan grup yang memuat baris terbuka), 8 baris lalu "Show all N models", accordion satu terbuka, form model baru di atas daftar; "Reads images" ikut tombol Save changes (tidak lagi tersimpan seketika); Provider model yang sudah ada tidak bisa diganti (mockup: field mati). (4) Kartu Model catalog berupa kerangka dengan Refresh dan sakelar mati (`disabled`) sampai 22.2-e mengisi logikanya. (5) API keys: satu kartu dikelompokkan AI models / Web search / Coding agents, "Add key" membuka kolom tempel, "Advanced" (tombol secondary, terlipat) memuat Add another key dan Storage; token Telegram tidak tampil. (6) Peran `light` bernama "Fast tasks" (teks Smart approval di Approvals ikut) | apple-design §4 (segmented control, satu primary, baris daftar maks. dua tombol), §6; mockup-fase-22 (Models & keys), keputusan pemilik 2026-11-19 | Tinggi bawaan segmen Providers & models di Electron: 789 px (3 model), 821 px (10 dan 25 model) pada 720/1280/1920, terang dan gelap (batas 1.150). Bukti: `docs/status/komparasi/bukti/22-2r/` (skrip `apps/desktop/test/22-2r-models-keys-interaksi.mjs`) |
| 2026-11-20 | 22.2-d Sheet Add provider: dialog 3 langkah (Choose provider: pencarian + "N of M", grup On this computer lalu Cloud, lencana Local/Free tier → Connect: alamat untuk lokal atau kunci + "Get a key from …", galat probe inline → Choose models: kotak centang, "No price"/"Free"); satu primary per langkah di footer sheet (tampilan sendiri), primary pane tetap "Add provider"; "Advanced…" dan Edit provider membuka form lama di sheet yang sama (Edit terisi, Back hanya dari Advanced); banner "Finish setup" membuka sheet lewat `?section=models&add=1`; Esc dan Cancel menutup tanpa menyimpan | apple-design §4 (Sheets: keputusan yang memblokir; satu primary per tampilan), §6 (galat kolom inline); mockup-fase-22 | Probe hanya mengembalikan id model, jadi tiga model pertama tercentang tanpa label "suggested" dan harga cloud "No price" sampai katalog 22.2-e. Lencana Local netral (belum ada tone info). Bukti Electron: `docs/status/komparasi/bukti/22-2d/` (skrip `apps/desktop/test/22-2d-sheet-provider-interaksi.mjs`, terang+gelap, 720/1280/1920, semua pemeriksaan lulus) |
