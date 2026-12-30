# Works Design: acuan desain UI Works

> **Status: DISETUJUI pemilik 2026-11-24.** Satu-satunya tempat aturan desain UI Works ditulis, untuk `apps/ui` dan UI `apps/desktop` (menu, jendela, tray). Disusun dari dua mockup yang sudah disetujui: `mockup-14b.html` (19 seksi, rilis 1.10.0) dan `mockup-fase-22.html` (Fase 22). Bagian Apple HIG yang masih berlaku dipindah ke Lampiran A. `apple-design.md` **dipensiunkan** (keputusan pemilik 2026-11-24).

## 0. Kedudukan

| Urutan | Sumber | Dipakai untuk |
|---|---|---|
| 1 | **Dokumen ini** (§1–§14 + Lampiran A) | Token, skala, komponen, pola, teks, aksesibilitas, menu dan keyboard, aturan mockup, log keputusan |
| 2 | Mockup yang disetujui pemilik untuk irisan itu | Tata letak dan isi layar tertentu |
| 3 | Halaman Apple HIG (tautan di Lampiran A) | Hanya bila dokumen ini dan mockup tidak mengatur; hasilnya dicatat di log keputusan |

**Pensiun `apple-design.md`.** Berkas lama sudah dipensiunkan dan dihapus pada irisan 25.0; kedua tes UI (`desktop-commands.test.ts`: tabel shortcut Lampiran A `A5`; `settings-panes.test.tsx`: urutan pane Lampiran A `A3.1`) serta rujukan aktif sudah dipindah ke dokumen ini. Keputusan desain baru dicatat di Lampiran A §11 dokumen ini.

Alur saat aturan tidak ada di sini: cari di dokumen ini → mockup terkait → halaman HIG → implementasikan hanya dengan token §2 (butuh token baru: tambah dulu ke §2) → catat di log keputusan. Tanya pemilik hanya bila menyentuh identitas (warna aksen, nama, ikon), menghapus fitur, atau bertentangan dengan keputusan pemilik yang tercatat. Penyimpangan dari Apple yang disengaja ada di §14.

## 1. Prinsip (dipetakan dari pola kedua mockup)

1. **Alat yang tenang.** Permukaan abu-abu terkelompok, kartu putih datar di atasnya, garis rambut 0,5 px. Bayangan hanya untuk benda yang melayang.
2. **Satu primary per permukaan.** Satu tombol biru per pane, sheet, atau dialog. Sisanya secondary atau plain.
3. **Paling banyak dua tombol per baris.** Aksi utama baris + menu ⋯. Aksi jarang dan berbahaya masuk ⋯.
4. **Ungkap bertahap.** Yang jarang dipakai terlipat: "Advanced", accordion satu terbuka, grup terlipat dengan hitungan, "Show all N".
5. **Keputusan bernomor.** Kartu izin dan pertanyaan memakai baris bernomor (kbd 1, 2, 3) yang bisa dipilih dengan keyboard.
6. **Tiga suara huruf.** Geist untuk antarmuka, Source Serif 4 untuk jawaban agent, JetBrains Mono untuk id, path, perintah, dan kunci.
7. **Keadaan jujur.** Setiap komponen punya keadaan kosong, memuat, gagal, nonaktif, dan selesai yang digambar, bukan hanya keadaan bahagia.
8. **Kalimat awam dulu, teknis di belakang.** Kalimat satu baris yang menjelaskan akibat; rincian teknis di "Advanced" atau panel terbuka.

## 2. Warna

Latar dan kontras mengikuti pola Orca, disetujui pemilik 2026-12-23 ([mockup-kontras-baru.html](mockup-kontras-baru.html), [mockup-settings-baru.html](mockup-settings-baru.html)). Token warna dan font terpasang di E1; bentuk kartu dan komponen menyusul di E2–E6, daftar periksanya di [pemasangan-desain-baru.md](pemasangan-desain-baru.md). Kolom "Token" adalah nama di `apps/ui/src/styles.css` (`--color-scrim` bernilai dari `--overlay`).

| Token | Terang | Gelap | Dipakai di mana |
|---|---|---|---|
| `--bg` | `#ffffff` | `#0a0a0a` | Latar aplikasi |
| `--bg-elev` | `#ffffff` | `#171717` | Permukaan terangkat; latar jendela Activity gelap |
| `--bg-elev-2` | `#f5f5f5` | `#262626` | Latar dalam, trek, meter, latar kode inline |
| `--card`, `--pop` | `#ffffff` | `#171717` | Kartu, popover, jendela Activity |
| `--grouped-bg` | `#ffffff` | `#0a0a0a` | Latar halaman Settings dan halaman berkartu |
| `--grouped-card` | `#ffffff` | `#171717` | Kartu di atas `--grouped-bg` |
| `--selected` | `#eaeaea` | `#353535` | Baris terpilih |
| `--shell` | `#f5f5f5` | `#2a2a2a` | Sidebar kiri, sidebar Settings, kotak jawaban di jendela Activity; di tema terang juga latar kartu Session rail (K4) |
| `--shell-hover` | `#efefef` | `#303030` | Baris sidebar saat disorot |
| `--shell-selected` | `#eaeaea` | `#353535` | Baris sidebar aktif, badge di sidebar |
| `--chat-bg` | `#ffffff` | `#151515` | Kanvas percakapan |
| `--chat-fg` | `#272727` | `#d6d6d6` | Teks percakapan |
| `--chat-surface` | `#ffffff` | `#1e1e1e` | Composer dan kartu di dalam percakapan (K3) |
| `--fg` | `#0a0a0a` | `#f0f0f0` | Teks utama, judul |
| `--muted` | `#696969` | `#acacac` | Teks kedua, catatan, label bagian, baris Recents yang sudah dibaca |
| `--border` | `#e5e5e5` | `rgba(255,255,255,.08)` | Garis kartu dan pemisah (hiasan, bukan batas kontrol) |
| `--border-strong` | `#e5e5e5` | `rgba(255,255,255,.16)` | Tepi jendela mengambang, kartu K4 |
| `--border-emphasis` | `#8e8e93` | `#737373` | Garis input dan kontrol |
| `--ctl-line` | `#8e8e93` | `#7a7a7a` | Garis kontrol di dalam jendela Activity |
| `--status-info-text` | `#005ab8` | `#5aaaff` | Titik belum dibaca, teks info |
| `--accent` | `#007aff` | `#e5e5e5` | Fokus, switch (gelap: §2.1) |
| `--primary` | `#0066d6` | `#e5e5e5` | Isi tombol primary |
| `--accent-link` | `#0062cc` | `#e5e5e5` | Tautan, teks aksen |
| `--destructive-text` | `#bc1b11` | `#ff7a72` | Teks bahaya |
| `--status-success-text` / `--status-warning-text` | `#187034` / `#a84b00` | §2.1 | Teks status |
| `--color-scrim` | `rgba(0,0,0,.4)` | `rgba(0,0,0,.72)` | Scrim dialog |

Warna status (latar lembut dan warna penuh) dan token gelap yang tidak ada di tabel ini memakai §2.1. Diperiksa di E1: `tasku-light` tetap hangat (token `--shell*` dan `--chat-*` dengan nilai krem sendiri; `--muted` digelapkan ke `#6a6257` agar 4,5:1 di atas `--shell-selected`). Mode kontras tinggi (`data-contrast="more"`) tidak dilunakkan: `--chat-fg` = `--fg`, `--shell` = `--bg-elev`. Blok kode tetap gelap di kedua tema. Terminal tidak diubah.

### 2.0 Ketajaman dan kontras (pemilik 2026-12-23)

- **Urutan ketajaman.** Teks chat tidak boleh lebih tajam daripada teks utama sidebar: kontras `--chat-fg` di atas `--chat-bg` ≤ kontras `--fg` di atas `--shell`. Tangga teks: judul tebal > teks sidebar dan kartu > teks baca panjang (chat) > teks `--muted`.
- **Teks minimal 4,5:1**, termasuk `--muted` di atas baris terpilih (terang 4,56; gelap 5,40).
- **Garis kontrol minimal 3:1** terhadap latar di belakangnya (input, saklar mati, kotak jawaban). Di tema terang `#8e8e93` hanya 2,99 di atas `#f5f5f5`, jadi kontrol berbatas garis diletakkan di atas putih (3,26).
- **Belum dibaca:** judul `--fg` tebal 600 dan titik `--status-info-text`. Baris yang sudah dibaca memakai `--muted` berat 400.
- **Kontrol sidebar tanpa garis tepi**; keadaan dibedakan dengan latar `--shell-hover` dan `--shell-selected`.

| Pasangan | Terang | Gelap |
|---|---|---|
| `--chat-fg` di atas `--chat-bg` | 14,94 | 12,56 |
| `--fg` di atas `--shell` | 18,16 | 12,60 |
| `--muted` di atas `--shell` | 5,04 | 6,32 |
| `--muted` di atas `--card` | 5,49 | 7,90 |
| `--border-emphasis` di atas `--card` | 3,26 | 3,78 |
| `--ctl-line` di atas `--shell` | (di atas putih 3,26) | 3,34 |

Aturan:
- Warna status selalu tiga serangkai: teks gelap di atas latar lembut, garis atau titik dengan warna penuh. Teks status tidak pernah memakai warna penuh di atas putih.
- Tema gelap lewat `data-theme` dan `prefers-color-scheme`, keduanya didukung. Tidak ada warna yang hanya didefinisikan di blok gelap.
- Gelap: nilai latar lembut dinaikkan sedikit (.18–.2) agar terbaca; seragamkan ke **.18** di aplikasi.

### 2.1 Palet Tema Gelap Orca Dark & Matriks Kontras WCAG 2.x (Fase 28.0 — disetujui pemilik 2026-12-09)

> **Status: DISETUJUI pemilik 2026-12-09 (diterapkan di 28.1).** Ruang lingkup §2.1 hanya blok tema gelap (`:root, :root[data-theme="dark"]` dan blok gelap `data-contrast="more"` di `apps/ui/src/styles.css`, butir G1). Tema terang diatur tabel §2 (diubah 2026-12-23).

#### 2.1.1 Palet Orca Dark (monokrom penuh) dan sumbernya

Seluruh nilai referensi di bawah diekstrak langsung dari aplikasi Orca yang terpasang pada mesin kerja ini (**Orca `1.4.297`**, berkas `C:\Users\user\AppData\Local\Programs\orca\resources\app.asar.unpacked\out\renderer\assets\client-B8lHIa83.css`, selektor `.dark` dan `.dark, .native-chat-appearance[data-native-chat-scheme=dark]`; diperiksa 2026-12-08). Tidak ada nilai yang dikarang.

| Kelompok | Token Orca Dark | Nilai mentah | Keterangan / asal selektor |
|---|---|---|---|
| Permukaan | `--background` | `#0a0a0a` | Latar aplikasi utama (`.dark`) |
| Permukaan | `--card`, `--popover`, `--sidebar` | `#171717` | Kartu, popover, sidebar utama (`.dark`) |
| Permukaan | `--editor-surface` | `#1e1e1e` | Permukaan editor/kode (`.dark`) |
| Permukaan | `--secondary`, `--muted`, `--sidebar-accent` | `#262626` | Permukaan elevasi tingkat 2, tombol sekunder, sorot item (`.dark`) |
| Permukaan | `--worktree-sidebar` | `#2a2a2a` | Sidebar sekunder/worktree (`.dark`) |
| Permukaan | `--worktree-sidebar-accent` | `#353535` | Item terpilih/sorot di worktree sidebar (`.dark`) |
| Permukaan | `--accent` | `#404040` | Permukaan aksen/terpilih netral (`.dark`) |
| Permukaan | `--floating-surface` | `#000000b8` (`rgba(0,0,0,0.72)`) | Lapisan melayang/scrim (`.dark`) |
| Permukaan | `--dialog-surface` | `#171717f5` (`rgba(23,23,23,0.96)`) | Permukaan dialog (`.dark`) |
| Teks | `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--accent-foreground`, `--sidebar-foreground` | `#f0f0f0` | Teks utama monokrom lembut (`.dark`) |
| Teks | `--muted-foreground` | `#acacac` | Teks sekunder (`.dark`) |
| Teks | `--chat-hint-mix` | `67%` `--foreground` di atas `--background` (`≈ #a4a4a4`) | Teks petunjuk redup di chat (`.dark`) |
| Tombol primer | `--primary` / `--primary-foreground` | `#e5e5e5` / `#171717` | Tombol primer monokrom terang berteks gelap (`.dark`) |
| Garis & fokus | `--border`, `--sidebar-border` | `#ffffff12` (`rgba(255,255,255,0.071)`) | Garis pemisah dekoratif sangat halus (`.dark`) |
| Garis & fokus | `--menu-border-default` / `--menu-separator-default` | `#ffffff17` / `#ffffff1a` | Garis tepi & pemisah menu (`.dark`) |
| Garis & fokus | `--floating-border-default` | `#ffffff24` (`rgba(255,255,255,0.141)`) | Garis panel melayang (`.dark`) |
| Garis & fokus | `--input` | `#ffffff26` (`rgba(255,255,255,0.149)`) | Garis kotak input (`.dark`) |
| Garis & fokus | `--ring` / `--sidebar-ring` | `#737373` / `#525252` | Cincin fokus / batas penekanan netral (`.dark`) |
| Status | `--destructive` / `--destructive-foreground` | `#ff6568` / `#450a0a` | Aksi destruktif (`.dark, .native-chat-appearance[data-native-chat-scheme=dark]`) |
| Status | `--status-success` | `#86efac` | Status berhasil (`.dark, .native-chat-appearance[data-native-chat-scheme=dark]`) |
| Status | `--status-warning` | `#eab308` | Status peringatan (`.dark, .native-chat-appearance[data-native-chat-scheme=dark]`) |
| Info / penanda | `--unread`, `--terminal-pane-locate` | `var(--color-blue-400)` (`#60a5fa`) | Penanda biru terbatas untuk status belum dibaca / lokasi pane (`.dark`) |

#### 2.1.2 Pemetaan ke token Works (blok tema gelap `apps/ui/src/styles.css`)

Kolom **Nilai usulan (target 28.1)** adalah acuan tunggal hasil keputusan pemilik 2026-12-09 (`K28-1` Opsi A, `K28-2` Opsi B, `K28-3` Opsi A, `K28-4` Opsi A, `K28-5` Opsi C; rincian di §2.1.4). Seluruh opsi yang tidak dipilih sudah disingkirkan dari tabel ini.

| Token Works (`styles.css` dark) | Nilai Orca Dark | Nilai saat ini | Nilai usulan (target 28.1) |
|---|---|---|---|
| `--bg` | `#0a0a0a` (`--background`) | `#1c1c1e` | `#0a0a0a` |
| `--bg-elev` | `#171717` (`--card`, `--sidebar`) | `#2c2c2e` | `#171717` |
| `--bg-elev-2` | `#262626` (`--secondary`, `--muted`) | `#3a3a3c` | `#262626` |
| `--card` | `#171717` (`--card`) | `#2c2c2e` | `#171717` |
| `--pop` | `#171717` (`--popover`) | `#111113` | `#171717` |
| `--pop-hl` | `#262626` (`--secondary`) / `#353535` (`--worktree-sidebar-accent`) | `#26262a` | `#262626` (hover); permukaan `selected` memakai `#353535` (K28-3 Opsi A) |
| `--grouped-bg` | `var(--bg)` | `var(--bg)` | `var(--bg)` (`#0a0a0a`) |
| `--grouped-card` | `var(--card)` | `var(--card)` | `var(--card)` (`#171717`) |
| `--fg` | `#f0f0f0` (`--foreground`) | `#ffffff` | `#f0f0f0` |
| `--muted` | `#acacac` (`--muted-foreground`) | `rgba(235, 235, 245, 0.6)` | `#acacac` |
| `--tertiary` | `67%` `--foreground` (`--chat-hint-mix`, `≈ #a4a4a4` di `#0a0a0a`) | `rgba(235, 235, 245, 0.3)` | `rgba(240, 240, 240, 0.67)` (setara Orca `--chat-hint-mix`; efektif ≈ `#a4a4a4`–`#b2b2b2`; lulus AA teks normal ≥ 4.5:1 & non-teks ≥ 3:1 di seluruh permukaan gelap; K28-5 Opsi C) |
| `--border` | `#ffffff12` (`rgba(255,255,255,0.071)`) | `rgba(84, 84, 88, 0.6)` | `rgba(255, 255, 255, 0.08)` (pemisah dekoratif) |
| `--border-strong` | `#ffffff24`–`#ffffff26` (`--floating-border-default` / `--input`) | `rgba(84, 84, 88, 0.9)` | `rgba(255, 255, 255, 0.16)` (garis kartu & tombol sekunder) |
| `--border-emphasis` | `#737373` (`--ring`) | `#8e8e93` | `#737373` (≥ 3:1 di semua permukaan; K28-4 Opsi A) |
| `--switch-on` | `#e5e5e5` (`--primary`) | `var(--accent)` (`#0a84ff`) | `var(--accent)` (`#e5e5e5`; K28-1 Opsi A) |
| `--switch-off` | `#737373` (`--ring`) | `#8e8e93` | `#737373` (≥ 3:1 di `#0a0a0a` & `#171717`; K28-4 Opsi A) |
| `--switch-knob` | `#171717` (`--primary-foreground`) | `#ffffff` | `#171717` (K28-1 Opsi A; `#ffffff` gagal 1.26:1 di atas `#e5e5e5`) |
| `--accent` | `#e5e5e5` (aksen aktif) | `#0a84ff` | `#e5e5e5` (K28-1 Opsi A, monokrom penuh) |
| `--accent-link` | `#e5e5e5` (monokrom) | `#4da3ff` | `#e5e5e5` + garis bawah permanen (K28-1 Opsi A) |
| `--accent-foreground` | `#171717` (`--primary-foreground`) | `#000000` | `#171717` |
| `--accent-rgb` | `229, 229, 229` | `10, 132, 255` | `229, 229, 229` (K28-1 Opsi A) |
| `--accent-soft-bg` | `rgba(255, 255, 255, 0.12)` | `rgba(10, 132, 255, 0.18)` | `rgba(255, 255, 255, 0.12)` (K28-1 Opsi A) |
| `--primary` | `#e5e5e5` (`--primary`) | `#0066d6` | `#e5e5e5` (K28-1 Opsi A) |
| `--primary-foreground` | `#171717` (`--primary-foreground`) | `#ffffff` | `#171717` (K28-1 Opsi A) |
| `--destructive` | `#ff6568` (`--destructive`) | `#d70015` | `#ff6568` (K28-2 Opsi B, ikuti Orca Dark) |
| `--destructive-foreground` | `#450a0a` (`--destructive-foreground`) | `#ffffff` | `#450a0a` (K28-2 Opsi B, 5.62:1 di atas `#ff6568`) |
| `--destructive-text` | `#ff6568` (`--destructive`) | `#ff7a72` | `#ff7a72` (dipertahankan; 4.84–7.80:1 di `#0a0a0a`–`#353535`, 5.75–6.57:1 di pil `bg-destructive/15`) |
| `--status-success` / `-text` / `-bg` | `#86efac` / — / 10% | `#30d158` / `#30d158` / `rgba(48,209,88,0.18)` | Dipertahankan (semua ≥ 6.31:1 di atas tint `.18` pada `#0a0a0a`/`#171717`) |
| `--status-warning` / `-text` / `-bg` | `#eab308` / mix 70% / 10% | `#ff9f0a` / `#ff9f0a` / `rgba(255,159,10,0.18)` | Dipertahankan (≥ 6.20:1 di atas tint `.18`) |
| `--status-danger` / `-text` / `-bg` | `#ff6568` | `#ff453a` / `#ff7a72` / `rgba(255,69,58,0.18)` | Dipertahankan (≥ 5.75:1 di atas tint `.18`) |
| `--status-info` / `-text` / `-bg` | `#60a5fa` (`--unread`) | `#0a84ff` / `#5aaaff` / `rgba(10,132,255,0.18)` | Dipertahankan (≥ 5.96:1 di atas tint `.18`) |
| `--status-pro-*` | — | `rgba(191,90,242,0.2)` / `#da8fff` / `#bf5af2` | Dipertahankan (≥ 6.20:1) |
| `--overlay` | `#000000b8` (`--floating-surface`) | `rgba(0, 0, 0, 0.6)` | `rgba(0, 0, 0, 0.72)` (selaras `--floating-surface`) |
| `--disabled-fg` / `--disabled-bg` | — | `#98989f` / `#2c2c2e` | `#9e9e9e` (netral achromatic) / `#171717` (`6.69:1`) |
| `--code-bg` / `--code-fg` | `#1e1e1e` (`--editor-surface`) / `#f0f0f0` | `#0d0d0f` / `#f2f2f7` | `#111111` / `#f0f0f0` (`16.57:1`) |
| `--chart-1..5` | Tailwind blue 300–800 | `#0a84ff`, `#ff9f0a`, `#30d158`, `#bf5af2`, `#ff375f` | Dipertahankan (multi-seri grafik butuh pembeda rona) |
| `data-contrast="more"` dark (`--muted`, `--border`, `--border-strong`, `--border-emphasis`, `--disabled-fg`) | — | `#d1d1d6`, `#98989d`, `#b5b5ba`, `#e5e5ea`, `#d1d1d6` | Dinetralkan tanpa tint biru: `#d4d4d4`, `#9e9e9e`, `#b8b8b8`, `#e5e5e5`, `#d4d4d4` |

#### 2.1.3 Matriks kontras WCAG 2.x

**Rumus perhitungan (WCAG 2.x, sama dengan `apps/ui/src/design-tokens.test.ts`):**
1. Komposisi alfa sRGB bila warna depan memiliki opasitas $\alpha < 1$: $C_{\text{out}} = \alpha \cdot C_{\text{fg}} + (1 - \alpha) \cdot C_{\text{bg}}$ untuk setiap kanal $R, G, B \in [0, 255]$.
2. Linearisasi tiap kanal $c = C / 255$: $C_{\text{lin}} = c / 12.92$ bila $c \le 0.04045$, selain itu $((c + 0.055) / 1.055)^{2.4}$. *(Catatan: `design-tokens.test.ts` memakai ambang WCAG 2.0 `0.03928`; seluruh angka di bawah diverifikasi menghasilkan rasio identik hingga 2 desimal pada kedua ambang.)*
3. Luminansi relatif: $L = 0.2126 R_{\text{lin}} + 0.7152 G_{\text{lin}} + 0.0722 B_{\text{lin}}$.
4. Rasio kontras: $CR = (\max(L_1, L_2) + 0.05) / (\min(L_1, L_2) + 0.05)$.
5. Ambang kelulusan **WCAG 2.x AA**: teks normal **≥ 4.5:1**; teks besar (≥ 18.66 px tebal atau ≥ 24 px normal) dan komponen UI/grafik non-teks (batas input, switch, ikon informatif, fokus) **≥ 3.0:1**.

**A. Teks di atas lima permukaan gelap Orca Dark (`selected` = `#353535`, K28-3 Opsi A)**

| Peran teks | Nilai | `background` (`#0a0a0a`) | `surface` (`#171717`) | `surface-2` (`#262626`) | `hover` (`#262626`) | `selected` (`#353535`) | Status AA |
|---|---|---|---|---|---|---|---|
| Teks utama (`--fg`) | `#f0f0f0` | **17.37:1** | **15.73:1** | **13.28:1** | **13.28:1** | **10.76:1** | Lulus AA (semua) |
| Teks sekunder (`--muted`) | `#acacac` | **8.72:1** | **7.90:1** | **6.67:1** | **6.67:1** | **5.40:1** | Lulus AA (semua) |
| Teks redup (`--tertiary`, nilai lama) | `rgba(235,235,245,0.3)` | 2.37:1 | 2.47:1 | 2.46:1 | 2.46:1 | 2.33:1 | **Gagal** (< 3:1 & < 4.5:1; alasan K28-5) |
| Teks redup (`--tertiary`, K28-5 Opsi C) | `rgba(240,240,240,0.67)` *(efektif ≈ `#a4a4a4` / `#a8a8a8` / `#adadad` / `#adadad` / `#b2b2b2`)* | **7.95:1** | **7.57:1** | **6.77:1** | **6.77:1** | **5.80:1** | Lulus AA teks normal (≥ 4.5:1) & non-teks (≥ 3:1) di semua permukaan gelap *(melonggarkan larangan lama A2.2 khusus tema gelap)* |
| Teks nonaktif (`--disabled-fg`) | `#9e9e9e` | **7.39:1** | **6.69:1** | **5.65:1** | **5.65:1** | **4.58:1** | Lulus AA (semua) |

**B. Tombol (primer, sekunder, destruktif — K28-1 Opsi A & K28-2 Opsi B)**

| Pasangan | Warna depan | Warna latar | Rasio | Ambang AA | Status |
|---|---|---|---|---|---|
| Tombol primer (K28-1 Opsi A) | `#171717` | `#e5e5e5` | **14.23:1** | 4.5:1 (teks) | Lulus AA |
| Isi tombol primer vs `background` / `surface` | `#e5e5e5` | `#0a0a0a` / `#171717` | **15.72:1** / **14.23:1** | 3.0:1 (non-teks) | Lulus AA |
| Tombol sekunder (di atas `surface-2` / `card`) | `#f0f0f0` | `#262626` / `#171717` | **13.28:1** / **15.73:1** | 4.5:1 (teks) | Lulus AA |
| Tombol destruktif normal (K28-2 Opsi B) | `#450a0a` | `#ff6568` | **5.62:1** | 4.5:1 (teks) | Lulus AA |
| Tombol destruktif `hover` (`bg-destructive/90`) di `bg` / `surface` / `surface-2` | `#450a0a` | `#ff6568` 90% di `#0a0a0a` / `#171717` / `#262626` | **4.67:1** / **4.74:1** / **4.82:1** | 4.5:1 (teks) | Lulus AA |
| Tombol destruktif `active` (`bg-destructive/80`) di `bg` / `surface` / `surface-2` | `#450a0a` | `#ff6568` 80% di `#0a0a0a` / `#171717` / `#262626` | 3.83:1 / 3.96:1 / 4.11:1 | 4.5:1 (teks) | **Gagal AA** *(lihat tabel E #5)* |
| Isi tombol destruktif (`--destructive`) vs `bg` / `surface` / `surface-2` / `selected` | `#ff6568` | `#0a0a0a` / `#171717` / `#262626` / `#353535` | **6.89:1** / **6.24:1** / **5.27:1** / **4.27:1** | 3.0:1 (non-teks) | Lulus AA |
| Teks bahaya (`--destructive-text`) di `bg` / `surface` / `surface-2` / `selected` | `#ff7a72` | `#0a0a0a` / `#171717` / `#262626` / `#353535` | **7.80:1** / **7.07:1** / **5.97:1** / **4.84:1** | 4.5:1 (teks) | Lulus AA |
| Teks destruktif memakai `--destructive` (`#ff6568`) di `bg` / `surface` / `surface-2` / `selected` | `#ff6568` | `#0a0a0a` / `#171717` / `#262626` / `#353535` | **6.89:1** / **6.24:1** / **5.27:1** / 4.27:1 | 4.5:1 (teks) | Lulus di `#0a0a0a`–`#262626`; **Gagal** di `#353535` *(lihat tabel E #6; tetap pakai `--destructive-text` per A2.2)* |

**C. Ikon, Switch, batas kontrol, dan border fokus/galat (non-teks 3:1 — WCAG 1.4.11)**

| Pasangan | Warna elemen | Latar | Rasio | Ambang AA | Status |
|---|---|---|---|---|---|
| Ikon sekunder (`--muted` `#acacac`) di `bg` / `surface` / `surface-2` / `selected #353535` | `#acacac` | `#0a0a0a` / `#171717` / `#262626` / `#353535` | **8.72** / **7.90** / **6.67** / **5.40:1** | 3.0:1 | Lulus AA |
| Garis pemisah Orca mentah (`--border` `#ffffff12`) | `#ffffff12` | `#0a0a0a` / `#171717` | 1.15:1 / 1.21:1 | 3.0:1 (bila kontrol) | **Gagal** untuk batas kontrol (hanya sah untuk pemisah dekoratif) |
| Garis input Orca mentah (`--input` `#ffffff26`) | `#ffffff26` | `#0a0a0a` / `#171717` | 1.47:1 / 1.57:1 | 3.0:1 | **Gagal** WCAG 1.4.11 untuk batas input |
| Batas kontrol & fokus (`--border-emphasis`, K28-4 Opsi A) | `#737373` | `#0a0a0a` / `#171717` / `#262626` | **4.18** / **3.78** / **3.19:1** | 3.0:1 | Lulus AA *(catatan: cincin fokus global tetap nonaktif per KC-1 / §14)* |
| Border galat input (`border-destructive`, K28-2 Opsi B) | `#ff6568` | `#0a0a0a` / `#171717` / `#262626` / `#353535` | **6.89** / **6.24** / **5.27** / **4.27:1** | 3.0:1 | Lulus AA |
| Switch trek nyala (`--switch-on` `#e5e5e5`) di `bg` / `surface` | `#e5e5e5` | `#0a0a0a` / `#171717` | **15.72:1** / **14.23:1** | 3.0:1 | Lulus AA |
| Switch trek mati (`--switch-off` `#737373`, K28-4 Opsi A) di `bg` / `surface` | `#737373` | `#0a0a0a` / `#171717` | **4.18:1** / **3.78:1** | 3.0:1 | Lulus AA |
| Switch knob putih lama (`#ffffff`) di atas trek monokrom (`#e5e5e5`) | `#ffffff` | `#e5e5e5` | 1.26:1 | 3.0:1 | **Gagal** (tidak terbaca; alasan ubah ke `#171717`) |
| Switch knob gelap (`#171717`, K28-1 Opsi A) di atas trek nyala (`#e5e5e5`) & mati (`#737373`) | `#171717` | `#e5e5e5` / `#737373` | **14.23:1** / **3.78:1** | 3.0:1 | Lulus AA |

**D. Tautan & teks status di atas tint (`0.18` / `0.15` / `0.10` alfa)**

| Pasangan | Warna depan | Latar / tint | Rasio | Ambang AA | Status |
|---|---|---|---|---|---|
| Tautan monokrom (K28-1 Opsi A `#e5e5e5`) di `bg` / `surface` / `surface-2` | `#e5e5e5` | `#0a0a0a` / `#171717` / `#262626` | **15.72** / **14.23** / **12.01:1** | 4.5:1 | Lulus AA *(wajib garis bawah permanen per WCAG 1.4.1 karena kontras terhadap teks `#f0f0f0` hanya 1.11:1)* |
| Teks di atas `--accent-soft-bg` (K28-1 Opsi A `#f0f0f0` di `rgba(255,255,255,0.12)`) | `#f0f0f0` | di atas `#0a0a0a` / `#171717` | **13.04:1** / **11.11:1** | 4.5:1 | Lulus AA |
| Status `success` (`#30d158` di `rgba(48,209,88,0.18)`) | `#30d158` | di atas `#0a0a0a` / `#171717` | **7.29:1** / **6.31:1** | 4.5:1 | Lulus AA |
| Status `warning` (`#ff9f0a` di `rgba(255,159,10,0.18)`) | `#ff9f0a` | di atas `#0a0a0a` / `#171717` | **7.17:1** / **6.20:1** | 4.5:1 | Lulus AA |
| Status `danger` (`#ff7a72` di `rgba(255,69,58,0.18)`) | `#ff7a72` | di atas `#0a0a0a` / `#171717` | **6.51:1** / **5.75:1** | 4.5:1 | Lulus AA |
| Status `info` (`#5aaaff` di `rgba(10,132,255,0.18)`) | `#5aaaff` | di atas `#0a0a0a` / `#171717` | **6.78:1** / **5.96:1** | 4.5:1 | Lulus AA |
| Status `pro` (`#da8fff` di `rgba(191,90,242,0.20)`) | `#da8fff` | di atas `#0a0a0a` / `#171717` | **7.07:1** / **6.20:1** | 4.5:1 | Lulus AA |
| Pil destruktif (`#ff7a72` di `bg-destructive/15` = `rgba(255,101,104,0.15)`, K28-2 Opsi B) | `#ff7a72` | di atas `#0a0a0a` / `#171717` / `#262626` | **6.57:1** / **5.75:1** / **4.81:1** | 4.5:1 | Lulus AA |
| Hover baris destruktif (`#ff7a72` di `bg-destructive/10` = `rgba(255,101,104,0.10)`, K28-2 Opsi B) | `#ff7a72` | di atas `#0a0a0a` / `#171717` / `#262626` | **7.06:1** / **6.22:1** / **5.20:1** | 4.5:1 | Lulus AA |

**E. Ringkasan pasangan yang gagal & usulan perbaikan untuk 28.1**

| # | Pasangan yang gagal | Rasio | Penyebab | Perbaikan untuk 28.1 |
|---|---|---|---|---|
| 1 | Orca `--input` (`#ffffff26`) & `--border` (`#ffffff12`) dipakai sebagai batas kontrol interaktif | 1.15–1.57:1 (< 3:1) | Opasitas putih terlalu tipis untuk WCAG 1.4.11 | Pakai `#737373` (K28-4 Opsi A: 3.19–4.18:1) untuk `--border-emphasis`; batasi `--border` (`rgba(255,255,255,0.08)`) hanya untuk pemisah dekoratif. |
| 2 | `--switch-knob` putih (`#ffffff`) di atas `--switch-on` monokrom (`#e5e5e5`) | 1.26:1 (< 3:1) | Knob putih menyatu dengan trek terang | Ubah `--switch-knob` dark menjadi `#171717` (14.23:1 di trek nyala, 3.78:1 di trek mati `#737373`) dan sesuaikan `design-tokens.test.ts` agar membandingkan `--switch-knob` terhadap `--switch-on` (bukan `#ffffff` tetap). |
| 3 | `--tertiary` lama (`rgba(235,235,245,0.3)`) di semua permukaan Orca Dark | 2.33–2.47:1 (< 3:1) | Opasitas 0.30 di atas latar hitam pekat terlalu redup | Naikkan ke `rgba(240,240,240,0.67)` (K28-5 Opsi C, setara Orca `--chat-hint-mix`: efektif ≈ `#a4a4a4`–`#b2b2b2`, **5.80–7.95:1** di `#0a0a0a`–`#353535`). Lulus AA untuk teks normal (≥ 4.5:1) maupun ikon/non-teks (≥ 3:1) di semua permukaan gelap, sehingga larangan lama A2.2 memakai `--tertiary` untuk teks normal dilonggarkan khusus tema gelap (tema terang tetap mengikuti A2.2). |
| 4 | Tautan monokrom `#e5e5e5` tanpa garis bawah di samping teks `#f0f0f0` | 1.11:1 (< 3:1 WCAG 1.4.1) | Tautan tidak bisa dibedakan hanya dari warna | Terapkan garis bawah permanen (`underline underline-offset-2`) pada tautan teks inline sesuai K28-1 Opsi A. |
| 5 | Keadaan `active` tombol destruktif (`active:bg-destructive/80` di `button.tsx`: `#450a0a` di atas `#ff6568` 80% pada `#0a0a0a`/`#171717`/`#262626`) akibat K28-2 Opsi B | 3.83–4.11:1 (< 4.5:1) | Alfa 80% melarutkan `#ff6568` ke latar gelap sehingga kontras terhadap teks gelap `#450a0a` turun di bawah AA | Tanpa mengubah token pilihan pemilik (`#ff6568`/`#450a0a`): di `button.tsx`, jaga alfa `active` tombol destruktif minimal `/90` (≥ 4.67:1) atau andalkan `scale-[.98]` tanpa menurunkan alfa di bawah 90%. Pastikan juga tidak ada komponen memakai `text-white` di atas `bg-destructive` (`#ffffff` di `#ff6568` hanya 2.87:1). |
| 6 | Token isi `--destructive` (`#ff6568`) bila dipakai langsung sebagai warna teks di atas permukaan `selected` (`#353535`) | 4.27:1 (< 4.5:1) | Merah koral terang kehilangan kontras di atas abu `selected` | Tegakkan aturan A2.2: teks bahaya wajib memakai `--destructive-text` (`#ff7a72`: 4.84:1 di `#353535`, 5.97–7.80:1 di `#0a0a0a`–`#262626`), bukan `--destructive`. |

#### 2.1.4 Keputusan pemilik (2026-12-09)

Keputusan di bawah ditetapkan pemilik pada **2026-12-09** dan menjadi acuan tunggal saat mengubah blok gelap `apps/ui/src/styles.css`, `apps/ui/src/design-tokens.test.ts`, dan penyesuaian terkait pada irisan 28.1.

1. **K28-1 — Arah aksen & tombol primer tema gelap (`--primary`, `--accent`, `--accent-link`, `--switch-on`):**
   - **[DIPILIH 2026-12-09] Opsi A — Monokrom penuh ala Orca Dark:** tombol primer `#e5e5e5` berteks `#171717` (14.23:1), Switch nyala `#e5e5e5` ber-knob `#171717` (14.23:1), tautan `#e5e5e5` bergaris bawah permanen, tint lembut `rgba(255,255,255,0.12)`; warna kromatik hanya muncul pada status (`success`/`warning`/`danger`/`info`/`pro`), aksi destruktif, dan grafik. *(Catatan: melonggarkan aturan "aksen tunggal biru" §2 khusus tema gelap; tema terang tetap `systemBlue`.)*
   - **[Tidak dipilih] Opsi B — Permukaan & teks monokrom Orca Dark, aksen biru Works dipertahankan:** `--primary` `#0066d6`, `--accent` `#0a84ff`, `--accent-link` `#4da3ff`.
   - **[Tidak dipilih] Opsi C — Hibrida:** tombol primer `#e5e5e5`/`#171717`, tautan `#4da3ff`, Switch nyala `#0a84ff`.

2. **K28-2 — Warna tombol destruktif (`--destructive` / `--destructive-foreground`):**
   - **[Tidak dipilih] Opsi A — Pertahankan Works:** `#d70015` berteks `#ffffff` (5.38:1).
   - **[DIPILIH 2026-12-09] Opsi B — Ikuti Orca Dark:** `--destructive` `#ff6568` berteks `--destructive-foreground` `#450a0a` (5.62:1). Pil `bg-destructive/15` + `--destructive-text` `#ff7a72` tetap lulus AA (5.75–6.57:1) dan border galat `border-destructive` lulus AA (4.27–6.89:1); untuk keadaan tekan `active:bg-destructive/80` yang turun ke 3.83–4.11:1, terapkan perbaikan §2.1.3 E #5 pada 28.1 tanpa mengubah nilai token pilihan pemilik.

3. **K28-3 — Permukaan baris/item `selected` (sidebar, daftar, dropdown):**
   - **[DIPILIH 2026-12-09] Opsi A — `#353535` (dari Orca `--worktree-sidebar-accent`):** beda jelas dari `hover` (`#262626`) dan seluruh teks sekunder (`5.40:1`), nonaktif (`4.58:1`), serta `--destructive-text` (`4.84:1`) lulus WCAG AA.
   - **[Tidak dipilih] Opsi B — `#404040` (dari Orca `--accent`):** menggagalkan `--disabled-fg` (`3.87:1`).

4. **K28-4 — Batas kontrol interaktif (`--border-emphasis` dan `--switch-off`):**
   - **[DIPILIH 2026-12-09] Opsi A — `#737373` (langsung dari Orca `--ring`):** tetap tenang secara visual dan lulus WCAG 1.4.11 ≥ 3:1 di seluruh permukaan (`4.18:1` di `#0a0a0a`, `3.78:1` di `#171717`, `3.19:1` di `#262626`).
   - **[Tidak dipilih] Opsi B — `#8a8a8a`.**

5. **K28-5 — Token `--tertiary` di tema gelap:**
   - **[Tidak dipilih] Opsi A — `rgba(240, 240, 240, 0.45)`:** lulus ≥ 3:1 untuk ikon/teks besar (3.51–4.10:1), tetapi gagal AA teks normal (< 4.5:1).
   - **[Tidak dipilih] Opsi B — `rgba(240, 240, 240, 0.30)`:** gagal < 3:1 di seluruh permukaan.
   - **[DIPILIH 2026-12-09] Opsi C — `rgba(240, 240, 240, 0.67)` (setara Orca `--chat-hint-mix`, 67% foreground):** efektif ≈ `#a4a4a4` di `#0a0a0a` (**7.95:1**), `#a8a8a8` di `#171717` (**7.57:1**), `#adadad` di `#262626` (**6.77:1**), dan `#b2b2b2` di `#353535` (**5.80:1**). Lulus WCAG 2.x AA untuk teks normal (≥ 4.5:1) maupun ikon/non-teks (≥ 3:1) di semua permukaan gelap, sehingga larangan lama A2.2 memakai `--tertiary` untuk teks normal dilonggarkan khusus tema gelap (tema terang tetap terlarang sesuai A2.2).

## 3. Tipografi

| Token | Ukuran / tinggi baris / tebal | Dipakai untuk |
|---|---|---|
| `meta` | 11 px / 1.35 / 400 | Label seksi nav, kepala grup daftar, badge, lencana kecil |
| `hint` | 12 px / 1.45 / 400 | Teks kedua baris, hint, hitungan, "N of M", catatan kartu |
| `control` | 13 px / 1.45 / 400 | Isi baris, tombol, menu, chip, input, segmented |
| `base` | 14 px / 1.45–1.5 / 400 | Teks dasar halaman, bubble pengguna, popover |
| `title` | 15 px / 1.35 / 600 | Judul kartu, judul sheet, judul kartu pertanyaan (500) |
| `voice` | 16 px serif / 1.65 / 400 | Jawaban agent di chat |
| `section` | 17 px / 1.35 / 600 | Judul bagian di dalam pane (mis. "Popular MCPs") |
| `pane` | 24 px / 1.3 / 600 | Judul halaman tingkat pertama (Settings dan halaman utama), token `--settings-pane-title` |
| `pane-desc` | 14 px / 1.45 / 400, `--muted` | Deskripsi di bawah judul halaman tingkat pertama |
| `row` | 14 px / 500 (catatan 12,5 / 400) | Label baris isian di kartu K1 dan K2 |
| `display` | 26 px / 1.25 / 600 | Halaman induk (landing, judul mockup) |
| `mono` | 12 px | id model, path, perintah, kunci tersamar "…abcd" |

Tebal hanya 400, 500, 600. Tidak ada huruf kapital semua; tidak ada letter-spacing kecuali label meta (.04em bila perlu).

Font antarmuka adalah **Geist** (`@fontsource-variable/geist`, lisensi OFL-1.1), menggantikan Inter; bawaan setelan font ikut diganti (`apps/ui/src/lib/local-fonts.ts`). Font jawaban chat (Source Serif 4) dan kode (JetBrains Mono) tidak berubah.

## 4. Spasi, ukuran, radius, garis, bayangan

**Spasi** (paling sering di kedua mockup): 2, 4, 6, **8**, 10, 12, 14, 16, 24 px. Jarak antar kelompok kartu K1/K2 40 px; jarak antar kartu lain 12 px.

| Ukuran | Nilai |
|---|---|
| Baris kartu K1/K2 | `padding 9px 0` di dalam kartu berisi `0 20px`, `min-height 44px` |
| Kepala kartu | `padding 10px 14px` |
| Kepala grup | `padding 7px 14px`, latar `surface`, teks 13 tebal + hitungan 12 |
| Tombol | `padding 5–6px 12px`, tinggi 28–32 px |
| Input | `padding 6px 10px`, tinggi 32–36 px |
| Target sentuh dan klik minimum | 28 px (desktop), 44 px untuk baris |
| Kolom pane Settings | `max-width 720px` (N-4, semua pane terpusat) |
| Kolom chat | `--chat-column-width` (± 680 px) |
| Nav Settings | 256 px (`w-64`, layar penuh) |

**Radius:** 4 (kode inline), 6 (item menu, tombol dalam segmented), **8** (kontrol, callout, input, baris sidebar), 10 (kotak ikon 40 px), **12** (kartu K4, sheet, popover), **14** (kartu K1–K3, jendela Activity), **16** (dialog, keputusan pemilik 2026-12-10; composer 16 juga, keputusan pemilik 2026-11-24), 999 (badge, chip, switch). Bingkai ponsel 28 hanya di mockup.

**Garis:** tepi dan pemisah kartu K1–K4 1 px (mengikuti mockup 2026-12-23); garis lain 0,5 px. `border` untuk pemisah, `border-strong` untuk kontrol, `border-emphasis` untuk input.

**Bayangan:** kartu datar tanpa bayangan. Benda melayang (menu, popover, sheet, dialog, toast, panel `/`): `0 8px 28px rgba(0,0,0,.18)` terang, `.5` gelap. Segmented aktif: `0 1px 2px rgba(0,0,0,.15)`.

**Lapisan (z-index):** isi 0 · dock composer 2 · menu dan popover 3 · scrim + sheet/dialog 4 · bar atas lengket 5–6.

### 4.1 Anatomi kartu K1–K8 (pemilik 2026-12-23)

Acuan gambar: [mockup-kartu-baru.html](mockup-kartu-baru.html). Warna mockup itu sedikit berbeda (latar `#f2f2f7` terang); yang berlaku tabel §2. "Menjorok" = garis pemisah berhenti sejauh padding kartu dari tepi.

| Kategori | Judul | Garis | Ukuran |
|---|---|---|---|
| **K1** kartu isian | 15/600 dan deskripsi 12,5 `--muted`, **di luar** kartu | antar isian menjorok 20 px; baris pertama tanpa garis | radius 14, garis 1 px, isi `0 20px`, baris min 44 px (`9px 0`), judul ke kartu 12 px, antar kelompok 40 px |
| **K2** daftar yang bisa diklik | sama dengan K1 | sama dengan K1; sorotan `--fg` 5% penuh sampai tepi kartu dan garis di sebelahnya disembunyikan | sama dengan K1 |
| **K3** kartu di percakapan | 15/600 **di dalam**, jenis 12 `--muted` | header dan footer **penuh**; antar butir menjorok 14 px; sel grid: garis tegak menjorok 10 px atas-bawah | radius 14, latar `--chat-surface`, header dan footer `10px 14px` |
| **K4** kartu ringkas panel kanan | tombol lipat 13/600 **di dalam** (`aria-expanded`) | antar sumber menjorok 12 px | radius 12, garis `--border-strong`, isi `0 12px`, baris 12–12,5 px; **tema terang: latar `--shell`**, sorotan/ikon/chip di dalamnya `--shell-selected` (tema lain `--chat-surface`) |
| **K5** garis struktur (toolbar, header panel, footer dialog, pemisah sidebar) | tidak berubah | **penuh** | batang `8px 12px` |
| **K6** tabel, diff, kode, log | tidak berubah | **penuh**, 1 px per sel | tidak berubah |
| **K7** tanpa kartu (baris datar, banner, chip) | tidak berubah | tidak berubah | tidak berubah |
| **K8** dialog dan popover | di header mengambang (tidak berubah) | header dan footer **penuh** | radius 16, header dan footer `10px 16px` |

**Pengecualian K3, kartu usulan Bot baru (pilihan pemilik 2026-12-25, [mockup B](mockup-kartu-usulan-bot.html)):** tanpa kepala, kaki, dan garis pemisah. Satu baris (avatar 36, nama 15/600 dan deskripsi 13, tombol tinggi 32 di kanan), tautan instruksi di bawahnya, isi `12px 14px`; radius 14, garis 1 px, latar `--chat-surface`.

Judul halaman 24/600 dengan deskripsi 14 `--muted` hanya di halaman tingkat pertama (N-2).

## 5. Gerak

- Tekan: `transform: scale(.98)`.
- Durasi: 150 ms untuk transform dan opacity, 250 ms untuk buka-tutup tinggi (accordion, panel).
- Kurva: `cubic-bezier(.2,0,0,1)` (`--ease-standard`).
- Spinner 14 px, 0,8–1 s linear. Ikon status yang butuh perhatian bersiklus 2,4 s (`--duration-status-attention`), geser garis "bekerja" 0,9 s (`--duration-status-working`, `--ease-linear`); hanya `transform` (§9 "Ikon status").
- `prefers-reduced-motion: reduce` mematikan semua animasi dan transisi.

## 6. Ikon

- Aplikasi memakai **lucide-react**; mockup 14b memakai Tabler sebagai pengganti visual yang setara. Mockup baru boleh memakai Tabler atau glif, tetapi nama ikon di spesifikasi irisan harus nama lucide.
- Ukuran 16 px di baris dan tombol, 14 px di chip dan badge, 18–20 px di nav.
- Ikon tanpa teks wajib `aria-label`. Chevron: ▸ terlipat, ▾ terbuka; ⋯ untuk menu baris.
- Logo pihak ketiga hanya bila sumber dan izinnya tercatat di `apps/ui/src/assets/logos/PROVENANCE.md`; selain itu kotak monogram 40 px radius 10 (KB-5).

## 7. Tata letak

- **Jendela:** sidebar (riwayat, Inbox, Knowledge, Tasks, Settings) · kolom chat · Session rail melayang di kanan. Side chat bertab dari kanan (menciut bila kolom < 860 px). Activity adalah jendela mengambang di depan isi apa pun (§9), bukan bagian panel sesi.
- **Settings (36.0a: mengisi seluruh jendela, menggantikan sidebar):** sidebar 256 px `--shell` berkelompok + pane `--grouped-bg` berkolom 720 px: judul 24 px, deskripsi 14 px, lalu kelompok K1/K2 (§4.1).
- **Pane panjang:** satu halaman berisi kartu berurutan (N-4); isi yang butuh halaman sendiri dibuka lewat baris (N-1). Tidak dibagi dengan segmented control.
- **Lebar uji:** 720, 1280, 1920. Di bawah 760 px nav menjadi strip mendatar di atas. Grid kartu 5 kolom jatuh ke 3 di bawah 900 px.
- **Chat:** bubble pengguna kanan (latar `surface`, radius 16), jawaban serif tanpa bubble, baris aktivitas 13 px abu-abu di antaranya, dock di bawah (chip, strip, composer).
- **Lebar composer dan letak mode (34.17f, revisi 38.2i):** New chat (termasuk layar pertama Bot) selalu selebar kolom chat. Percakapan juga 100% selama hanya satu panel terlihat, berapa pun jumlah tab, termasuk saat streaming. Dengan dua panel atau lebih (isi apa pun): 70%, 100% saat fokus atau berisi, tetap 70% saat giliran berjalan. Tombol mode tepat di kanan lampiran (lipat dan terbuka); model, suara, kirim di kanan.
- **Chip perintah (38.2a):** perintah slash yang akan dijalankan digambar di composer sebagai chip (ikon + nama, tinggi 20 px termasuk garis (tidak melebihi tinggi baris pada ukuran teks kecil), ikon 13 px, huruf `--text-body`, sejajar garis dasar teks, radius 8 (token `--radius-control`), latar 10% dan garis 16% dari warna teks, 600). Draf tetap teks biasa; chip satu kesatuan (hapus, panah, pilih, salin). Teks yang tidak akan dijalankan tetap teks.

## 8. Komponen

Setiap komponen mencantumkan keadaan yang wajib digambar di mockup.

| Komponen | Bentuk | Keadaan wajib |
|---|---|---|
| Button | secondary (garis kontrol, latar kartu) bawaan; `primary` isi biru, satu per permukaan; `plain` teks tautan; `danger` teks merah | biasa, hover, fokus, tekan, nonaktif (opacity .4), sibuk ("Checking…") |
| Icon button ⋯ | tombol secondary berisi ⋯, `aria-haspopup="menu"` | tertutup, menu terbuka |
| Badge | pil 11 px: netral, good, warn, bad, info | — |
| Status dot | titik 8 px + teks 13 px. Untuk kesehatan koneksi dan provider; **bukan** status percakapan (pakai Status icon) | ok, peringatan, gagal, nonaktif |
| Status icon | `components/ui/status-icon` (`StatusIcon`), 16 px di baris, lencana tanpa latar 15 px (Team, rail) atau 13 px (Bot) di avatar; aturan di §9 "Ikon status" | minta izin, bertanya, gagal, belum dibaca, bekerja, diam (tanpa ikon), gerak dikurangi |
| Switch | 32×18, aksen saat nyala | nyala, mati, nonaktif |
| Switch sm | 28×16, knob 12, untuk menu dan rail (`size="sm"`) | nyala, mati, nonaktif |
| Segmented control | hanya pemilih kanal Recents (`SegmentedControl`, garis bawah, N-3; impor dijaga tes). Pemilih satu nilai = menu (`Select`) | tiap nilai terpilih |
| Menu pilihan | satu tombol berisi nilai sekarang + chevron bawah (`ChevronDown`, satu ikon untuk semua `Select` dan `Combobox`); daftar opsi terbuka di bawahnya, opsi terpilih bertanda centang (`Select`, `components/ui/select`) | tertutup, terbuka, nonaktif |
| Input / Textarea / Select | garis `border-emphasis`, radius 8 | kosong + placeholder, terisi, galat inline, nonaktif |
| Card | anatomi per kategori di §4.1; aksi kelompok di kanan judul; `pnote` 12 px di kaki | isi, kosong (`empty` 28 px tengah) |
| Row | label + sub 12 px + kanan (badge, nilai, ≤ 2 tombol) | biasa, galat (sub merah), nonaktif |
| Group head | tombol lebar penuh, chevron, nama tebal, hitungan | terlipat, terbuka, saat cari (terbuka otomatis, tidak bisa ditutup) |
| Accordion row | kepala tombol `aria-expanded`, detail di bawahnya; satu terbuka sekaligus | tertutup, terbuka |
| Show all N | baris tombol di kaki grup | lebih sedikit, semua |
| Callout | radius 8, latar status lembut, teks status; bisa berisi tombol di kanan | info, warn, bad |
| Progress bar | trek 6 px `surface-2`, isi aksen, `role="progressbar"` + nilai; teks 12 px "42% · 8.0 of 19 GB · 24 MB/s · about 8 min left" | berjalan, gagal, selesai |
| Spinner | 14 px, `role="status"` + label | — |
| Empty state | teks 13 px tengah + aksi plain | kosong, hasil cari kosong ("No … matches “q”. Clear search") |
| Menu | popover radius 12, item 13 px, item bahaya merah dengan "…" | — |
| Sheet | lebar ≤ 520, kepala (judul + "Step N of M · …"), isi gulir, kaki (Back / spacer / Cancel / primary) | tiap langkah, galat, sibuk |
| ConfirmDialog | `alertdialog`, lebar ≤ 400, fokus bawaan Cancel, primary di kanan; disabled + callout bila tidak boleh | biasa, tidak boleh |
| Kartu pertanyaan / izin | radius 12, kepala (judul 15/500 + kalimat 13), blok kode bila ada, baris opsi bernomor (`kbd` 20 px); opsi bisa membuka panel di dalam kartu | menunggu, panel terbuka, dijawab (ciut jadi baris aktivitas), kedaluwarsa, dibatalkan |
| Activity stream | baris 13 px abu-abu berlabel kalimat kerja, kartu Shell/Edit/MCP/galat, kaki "Changed N files" | selesai, berjalan, menunggu izin, dihentikan, menyambung ulang |
| Composer | radius 28 (`rounded-composer`, 38.2m), garis kontrol, + kiri bawah, kontrol dan kirim bulat 36 px; New chat selalu terbuka dengan baris pilihan di bawahnya (radius bawah 28, latar `surface`, sedikit lebih sempit; Select project + This computer; Plugins dan Skills menyusul di 38.2p; layar pertama Bot tanpa baris ini); di percakapan, saat idle/baru kirim lipat satu strip 44 px (+, placeholder, Mode, Model, Mic, Send/Stop), buka halus 180 ms ease-out (`grid-template-rows` + `opacity`); dock di atasnya (chip, strip peringatan) | lipat (idle/baru kirim), fokus/buka, mengetik, draf, lampiran, berjalan (Stop/Steer), panel `/` terbuka, side chat |
| Chip | pil garis kontrol 12 px; `on` latar aksen lembut | mati, nyala, terbuka |
| Toast | kartu melayang 330 px, judul tebal + kalimat kecil | — |
| Pesan kanal | bubble ponsel (saya biru, bot `surface`), tombol inline Telegram, balas angka WhatsApp | sesuai irisan |

Baris sakelar di menu dan popover (menu ⋯, rail) memakai `Switch size="sm"` (28×16); `Switch` bawaan 32×18 hanya untuk Settings dan panel lebar.

## 9. Pola

- **Daftar panjang:** cari selalu ada dengan hitungan "N of M"; kelompok terlipat; 5 baris terbaru lalu "Show all N" (N-5 untuk daftar di halaman rincian); saat cari, grup yang punya hasil terbuka otomatis.
- **Detail:** klik baris membuka halaman rincinya (N-1); accordion hanya untuk isi singkat yang tetap di halaman itu, satu terbuka sekaligus; "Save changes" + ⋯ di kaki detail.
- **Tambah:** "New ..." di akhir daftar yang ditambahnya (N-7); untuk alur bertahap, sheet "Step N of M".
- **Berbahaya:** di ⋯ dengan teks merah dan "…", selalu ConfirmDialog.
- **Izin:** kartu bernomor di kolom chat, juga di Inbox dan rail bila datang dari latar.
- **Progres panjang:** progres di baris itu sendiri, kepala kartu menampilkan "1 downloading"; satu proses berat sekaligus.
- **Advanced:** satu tombol lipat "Advanced ▾" di kaki kartu, berisi pilihan jarang dan rincian teknis.

### Navigasi panel (kontrak, pemilik 2026-12-23)

Mockup acuan: [mockup-navigasi-teams-bots.html](mockup-navigasi-teams-bots.html) (disetujui pemilik 2026-12-23). Aturan ini berlaku untuk pengaturan, panel, dan halaman rincian. Setiap panel, halaman pengaturan, dan halaman rincian baru atau yang diubah wajib memenuhinya (lihat `ui-design.md` butir 7).

- **N-1 Satu daftar.** Halaman pertama sebuah bagian langsung menampilkan semua isinya, dikelompokkan bila bertingkat. Setiap baris dapat diklik dan membuka tujuannya dalam satu klik.
- **N-2 Satu jejak.** Posisi hanya ditunjukkan oleh satu jejak di header, misalnya `Settings › Teams & bots › Marketing › Scribe`. Setiap induk dapat diklik. Dilarang mengulang posisi lewat judul halaman kedua, tombol "Back to ...", atau pemilih. Pengecualian: halaman **tingkat pertama** menampilkan judul 24 px dan deskripsi; halaman rincian hanya jejak.
- **N-3 Tanpa tombol tab (pemilik 2026-12-24).** Tab, segmen, dan dropdown tidak dipakai untuk berpindah halaman atau bagian. Tombol segmen juga tidak dipakai untuk memilih nilai atau menyaring daftar (Theme, Answer style, Permission mode, dan sejenisnya): pakai **menu pilihan**, satu tombol berisi nilai sekarang (§8). Pilihan Source / Preview / Table di tab berkas juga memakai menu. **Tetap:** pemilih kanal Recents (36.0f) dan bilah tab workspace (tab chat, terminal, browser), serta deretan lembar di bawah berkas Excel (34.19), dan sakelar Works / This PC di resource manager (36.10). Kode lama yang masih memakai tab atau segmen diganti bertahap ([rencana irisan T1–T6](audit-navigasi-halaman.md#7-rencana-irisan-tanpa-tombol-tab-pemilik-2026-12-24)); kode baru atau yang diubah tidak menambahnya.
- **N-4 Satu halaman panjang.** Rincian ditampilkan sebagai kartu berurutan dalam satu halaman, bukan dipecah ke tab. Isi terpusat di kolom maksimal 720 px.
- **N-5 Daftar terkendali.** Daftar yang bisa memanjang di dalam halaman rincian menampilkan 5 baris terbaru dengan "Show all <jumlah>" dan "Show less". Tidak ada area gulir di dalam halaman.
- **N-6 Urutan tetap.** Identitas, isi atau anggota, pengaturan, catatan, riwayat, lalu tindakan yang merusak selalu paling bawah.
- **N-7 Aksi tambah di tempatnya.** "New ..." berada di akhir daftar yang ditambahnya.
- **N-8 Jendela sempit.** Di bawah 768 px jejak menjadi panah kembali, induk langsung, dan halaman aktif.
- **N-9 Kembali tanpa kehilangan.** Kembali memulihkan posisi gulir dan saringan. Editan yang belum disimpan tidak hilang tanpa peringatan. Tautan langsung dan pencarian membuka halaman, menggulir ke bagiannya, dan memindahkan fokus keyboard.

**Batas berlaku:** pengaturan, panel, dan halaman rincian. Halaman kerja yang memang butuh daftar dan rincian berdampingan atau memilih banyak baris (misalnya Inbox dan Tasks) mengikuti N-2, N-5, N-7, N-8, dan N-9; bentuk lainnya diputuskan pemilik setelah audit navigasi 2026-12-23.

**Titik putus N-8:** kode Settings (`apps/ui/src/routes/settings.tsx`) memakai `md:` Tailwind, yaitu 768 px. Angka ini sama dengan N-8.

### Jendela Activity (pemilik 2026-12-23)

Acuan: [mockup-activity-mengambang.html](mockup-activity-mengambang.html). Sidebar Items di [mockup-tim-bot-suplemen.html](mockup-tim-bot-suplemen.html) (K1, K2) **digantikan** oleh jendela ini.

- **AC-1** Satu jendela mengambang di semua tab, di depan isi apa pun (kanan atas, lebar 380 px, radius 14, tepi `--border-strong`, bayangan `0 16px 48px rgba(0,0,0,.45)`). Latar gelap `#171717`, kotak jawaban `#2a2a2a`; terang putih dan `#f5f5f5`.
- **AC-2** Bagian berurutan: Needs you, Working, Stale (terlipat), Done. Bagian kosong disembunyikan.
- **AC-3** Item digabung di sini. Tiap baris berlabel asal: Item, Permission, Chat, Agent, atau Schedule.
- **AC-4** Dibuka dari chat Bot: langsung tersaring ke Team Bot itu. Dari tab lain: semua Team.
- **AC-5** Ditutup dengan X, Escape, atau klik di luar.
- **AC-6** Tombolnya ikon berangka: jumlah yang menunggu dari semua Team. Ikonnya `StatusIcon` keadaan tertinggi di antara baris "Needs you"; tanpa yang menunggu, ikon Activity biasa tanpa angka. Angka berada di samping ikon (ikon 16 px, jarak 4 px, warna sama dengan ikon, tabular, maksimum "99+"), tanpa lingkaran; tinggi tombol 28 px, lebar mengikuti isi. Label lengkap (jumlah per keadaan) ada di tooltip dan `aria-label`.
- **AC-7** Panel sesi tidak ikut terbuka dan hanya berisi kartu sesi.

### Ikon status (36.0h, pemilik 2026-12-23)

Acuan: [mockup-ikon-status-sidebar.html](mockup-ikon-status-sidebar.html) dan [rencana-ikon-status-sidebar.md §3](rencana-ikon-status-sidebar.md). Dipakai di Team, rail, Bot, Recents, arsip, tab workspace, dan jendela Activity. Prioritas dari atas; Team dan rail mengambil yang tertinggi dari Bot-nya.

| Keadaan | Ikon lucide | Token | Label | Gerak |
|---|---|---|---|---|
| Minta izin | `Shield` terisi | `--status-warning-text` | Needs your approval | melompat kecil dua kali |
| Bertanya | `CircleQuestionMark` terisi | `--status-warning-text` | Has a question for you | miring kiri dan kanan |
| Gagal atau budget habis | `TriangleAlert` terisi | `--status-danger-text` | Failed / Budget limit reached | bergetar mendatar |
| Belum dibaca | titik 8 px | `--status-info-text` | Unread | titik membesar sekali |
| Bekerja | tiga garis tebal membulat (lebar 70%, tebal 17% kotak; [mockup-ikon-working.html](mockup-ikon-working.html) Skenario 3) | `--status-success-text` (lencana avatar: `--status-success`, lebih cerah, juga kontras tinggi) | Working | garis bergeser 21% kiri dan kanan bergantian, siklus 0,9 s |
| Diam | tanpa ikon | — | — | — |

- Lencana di sudut avatar (38.2j, pemilik 2026-12-29): tanpa latar bulat, kotaknya sebesar gambar ikon (Team dan rail 15 px, Bot 13 px), menonjol 3 px (Team dan rail) atau 4 px (Bot) di kanan dan bawah avatar. Tanda tanya dan tanda seru di dalam ikon tetap sewarna latar baris.
- Tooltip dan `aria-label` memuat jumlah ("2 need your approval"). Keadaan terbaca dari bentuk, bukan warna saja.
- Siklus 2,4 s (bergerak ±0,9 s lalu diam), hanya `transform`, berlangsung sampai chat dibuka atau dijawab. Team yang terbuka: ikon Team diam, hanya ikon Bot yang bergerak.
- `data-motion="reduced"` dan `prefers-reduced-motion`: semua diam; garis "bekerja" berselang (tengah ke kiri, bawah ke kanan) agar tidak mirip ikon menu. Ini juga cara pengguna menghentikan gerak (WCAG 2.2.2).
- Judul percakapan tidak memudar atau berkedip. Titik warna tab pilihan pengguna tidak berubah.

## 10. Teks

- Bahasa antarmuka Inggris, kalimat biasa (sentence case), satu gagasan per kalimat.
- Agent disebut "Works". Istilah mengikuti kamus istilah ramah (`rencana-fase-22.md` §3).
- Tombol = kata kerja ("Download", "Set Up", "Save rule and allow"); "…" hanya bila membuka langkah berikutnya.
- Angka dengan satuan ("19 GB", "42s", "$0.30 / $2.50"); hitungan "N of M"; waktu relatif ("2 days ago").
- Galat menyebut apa yang terjadi dan langkah berikutnya dalam satu atau dua kalimat.
- Tidak ada kalimat kosong (mis. "What this model can do.") dan tidak mengulang judul.

## 11. Aksesibilitas

- Fokus tanpa cincin atau penanda pengganti (penyimpangan WCAG 2.4.7 yang disengaja atas keputusan pemilik 2026-11-27, KC-1 / T7 pilihan B; lihat §14 dan Lampiran A §11). Urutan fokus papan ketik tetap logis.
- Kontras teks minimal 4.5:1 (nilai dihitung di Lampiran A A2.2).
- `aria-expanded` pada lipatan, `role="radiogroup"` pada segmented, `aria-haspopup="listbox"` dan `aria-expanded` pada menu pilihan, `role="switch"` pada switch, `role="progressbar"` dengan nilai, `alertdialog` pada konfirmasi.
- Semua alur bisa dengan keyboard: panah di daftar dan menu `/`, Enter memilih, Esc menutup lapisan teratas.

## 12. Aturan mockup

1. Satu berkas HTML per fase (`docs/design/mockup-<fase>.html`), token dan komponen disalin dari mockup terakhir, tanpa dependensi selain font dan ikon CDN.
2. Bingkai mockup: bar atas lengket dengan tab tampilan + tombol tema; catatan (`mk-note`) menyebut irisan dan keputusan; `mk-flag` untuk hal yang perlu konfirmasi; chip keadaan per tampilan.
3. Setiap keadaan bisa dibuka lewat hash (`#v=…&state=…&w=720&theme=dark&bare=1`) untuk tangkapan layar.
4. Wajib digambar: terang dan gelap, lebar 720 dan 1280, semua keadaan §8 yang relevan.
5. Tiap pilihan visual ditanyakan ke pemilik sebelum digambar (pilihan ganda, rekomendasi pertama). Nomor umpan balik N = foto N.
6. Diperiksa dengan tangkapan layar (Edge headless atau tab Orca) sebelum PR.

**Mockup tanpa tombol tab (disetujui pemilik 2026-12-24).** [mockup-tasks-memory-skills-tanpa-tab.html](mockup-tasks-memory-skills-tanpa-tab.html) dan [mockup-settings-tanpa-tab.html](mockup-settings-tanpa-tab.html). Untuk Memory dan Skills & tools, [mockup-memory-skills.html](mockup-memory-skills.html) **tetap acuan rinci** (dengan alamat lama dan fungsi lama); mockup tanpa tab hanya menyamakan gayanya.

**Gaya 2026-12-23 pada mockup lain.** [mockup-navigasi-teams-bots.html](mockup-navigasi-teams-bots.html), [mockup-memory-skills.html](mockup-memory-skills.html), dan mockup Activity mengikuti token, font, dan anatomi kartu baru **tanpa mengubah susunannya**.

## 13. Checklist review UI (jawab ya/tidak)

1. Hanya satu primary di permukaan ini?
2. Baris ≤ 2 tombol?
3. Semua warna dari token §2, tidak ada hex lepas?
4. Ukuran huruf hanya dari skala §3?
5. Radius dan garis dari §4?
6. Bayangan hanya pada benda melayang?
7. Keadaan kosong, memuat, gagal, nonaktif ada?
8. Gelap dan 720 px benar?
9. Keyboard dan pembaca layar menjangkau semuanya?
10. Teks mengikuti §10?
11. Komponen bersama dipakai (bukan `<button>` mentah)?
12. Navigasi panel memenuhi N-1 sampai N-9, atau pengecualiannya disetujui pemilik dan dicatat?
13. Font antarmuka Geist; serif jawaban dan mono kode tidak berubah?
14. Judul 24 px dan deskripsi hanya di halaman tingkat pertama?
15. Setiap kartu masuk satu kategori K1–K8 dan mengikuti ukuran serta garis §4.1?
16. Teks chat tidak lebih tajam daripada teks sidebar (§2.0), di terang dan gelap?
17. Teks ≥ 4,5:1 dan garis kontrol ≥ 3:1, dihitung terhadap latar tempatnya berada?
18. Belum dibaca = judul tebal + titik biru; kontrol sidebar tanpa garis tepi?
19. Panel kanan tanpa kolom latar atau garis kiri: kartunya langsung di atas kanvas chat, terbaca lewat garis tepi?
20. Activity memenuhi AC-1 sampai AC-7?
21. Tidak ada tombol tab atau segmen di luar pengecualian N-3; pilihan nilai memakai menu pilihan?

## 14. Penyimpangan dari Apple HIG yang disengaja

| Works | Apple HIG |
|---|---|
| Jawaban agent memakai serif 16 px | Sistem sans di seluruh UI |
| Kartu izin bernomor di dalam kolom chat | Alert modal |
| Paling banyak dua tombol per baris, sisanya ⋯ | Tidak dibatasi |
| Garis 1 px di kartu, 0,5 px di pemisah lain | Pemisah sistem |
| Menu pilihan untuk memilih nilai, tanpa segmented control (N-3) | Segmented control untuk 2–5 pilihan setara |
| Geist + JetBrains Mono | SF Pro + SF Mono |
| Progres unduhan di baris daftar | Jendela progres terpisah |
| Tanpa cincin fokus (`:focus, :focus-visible { outline: none }`) dan tanpa penanda fokus pengganti (keputusan pemilik 2026-11-27, KC-1 / T7 pilihan B; penyimpangan WCAG 2.4.7 disengaja — pengguna papan ketik tidak melihat elemen yang sedang fokus) | Cincin fokus sistem terlihat (`outline` aksen, WCAG 2.4.7) |

## Lampiran A: aturan yang dipindah dari apple-design.md (2026-11-24)

Disalin apa adanya dari `apple-design.md` (nomor bagian lama dipertahankan dengan awalan A agar rujukan "§11", "§5", "§3.1" tetap bisa dicari). Bila isi lampiran ini berbeda dengan §1–§14 di atas, §1–§14 yang dipakai. Token §2.1, §2.3, §2.4 lama tidak disalin karena digantikan §2–§5 dokumen ini.

#### A2.2 Kontras (nilai dihitung, WCAG 2.x)
Nilai murni Apple tidak semuanya lolos 4.5:1 untuk teks, sehingga dokumen ini memakai varian:

| Pasangan | Rasio | Keputusan |
|---|---|---|
| Putih di atas `#007aff` (light) | 4.02 | Isi tombol primary memakai `primary` `#0066d6` → 5.42 |
| Putih di atas `#0a84ff` (dark) | 3.65 | Sama: `primary` `#0066d6` |
| `#007aff` sebagai teks di atas putih | 4.02 | Teks/tautan memakai `accent-link` `#0062cc` → ≥ 5.2 |
| `#0a84ff` sebagai teks di atas `#2c2c2e` | 3.82 | `accent-link` dark `#4da3ff` → 5.31 |
| Teks kedua | lihat §2.0 | Diganti 2026-12-23: `--muted` `#696969` / `#acacac` |
| Merah `#ff3b30` sebagai teks di atas putih | 3.55 | `destructive-text` `#bc1b11` → 6.36 |
| Hijau `#34c759` / oranye `#ff9500` sebagai teks di atas putih | 2.22 / 2.20 | `success-text` `#187034` → 6.17; `warning-text` `#a84b00` → 5.72 |
| Merah `#ff453a` sebagai teks di atas `#2c2c2e` | 4.09 | `destructive-text` dark `#ff7a72` → 5.49 |

- WAJIB: teks yang harus dibaca ≥ 4.5:1 (≥ 3:1 untuk teks ≥ 18.66px tebal dan untuk ikon/garis penting).
- JANGAN: memakai `tertiary` (di tema terang; di tema gelap Orca Dark 28.1 dilonggarkan per §2.1.4 `K28-5` Opsi C karena `rgba(240, 240, 240, 0.67)` mencapai 5.80–7.95:1 ≥ 4.5:1 di seluruh permukaan gelap) atau `accent`/`destructive`/`success`/`warning` (varian isi) sebagai warna teks.
- Pasangan di tabel di atas dihitung ulang oleh `apps/ui/src/design-tokens.test.ts` *(baru, 14.1-b)*; bila hasil hitung berbeda dari tabel, test yang benar dan tabel ini diperbarui di commit yang sama (catat di §11).
- Teks di atas `surface-2` memakai `foreground`; label sekunder tidak dipakai di atasnya.

#### A2.5 Token tambahan 14b **[14b.6]**
- **Serif jawaban:** Source Serif 4 (aset lokal, lisensi OFL) hanya untuk teks jawaban asisten (`--font-answer`, leading 1,65). Chrome, label, dan bubble pengguna memakai Geist. Teks percakapan lain tetap `--chat-*`.
- **Hairline dan radius kontrol [4.1]:** utilitas `border-hairline` (0.5px `border`) dan `border-hairline-strong` (0.5px `border-strong`); token `--radius-control` 8px (`rounded-control`). Dipakai pertama di `Button` secondary.
- **Berat huruf:** 400, 500, dan 600. 500 (`font-medium`) untuk label baris kartu K1/K2 (§3) dan yang sudah ditunjukkan mockup 14b (mis. judul kartu pertanyaan 15/500); selebihnya 400 atau 600. JANGAN 700 (`font-bold` menjadi 600).
- **Monospace:** hanya untuk kode, jalur, perintah, dan output tool. Bukan untuk label, lencana, atau judul.
- **Ukuran kontrol:** ikon kontrol 32 px (`rounded` token kontrol); target klik minimum 24 px; tombol kirim/stop composer 32 px.
- **Scrollbar global [4.1]:** tipis (lebar 8 px, track transparan, thumb `border-strong` radius 8 dengan batas 2 px transparan sehingga tampak 4 px, hover thumb `muted-foreground`, tanpa panah; `scrollbar-width` hanya di `@supports not selector(::-webkit-scrollbar)`), selalu di tepi paling kanan viewport dan tidak disembunyikan. Area gulir yang tertutup panel melayang memakai `padding-right` selebar panel, bukan menggeser kolom.
- **Baris Team dan Bot di side panel (38.2s):** ukuran tidak berubah. Ukuran pilihan pemilik (Team 45 px, Bot 40 px, celah 2 px, avatar 35 / 35 px, menjorok 0 px tanpa garis kiri, avatar ke teks 8 px, huruf 15 / 14 / 13 px) dicoba lalu dikembalikan pada 2026-12-30; tersedia sebagai titik awal "Large" di 38.2t ([mockup-ukuran-panel-samping.html](mockup-ukuran-panel-samping.html)).
- **Area gulir side panel (38.2l):** thumb tampak 2 px (kelas `sidebar-scroll`: jalur 6 px, `scrollbar-gutter: stable`, warna dan hover sama dengan scrollbar global, kecuali tema `light` yang memakai `muted` 50% karena `border-strong` nyaris sewarna sidebar); Recents memakai garis `OverlayScroll` 2 px dengan warna yang sama seperti thumb daftar Team (bukan aksen; `OverlayScroll` di tempat lain tetap aksen). Side panel terlipat tidak menampilkan scrollbar, tetapi tetap bisa digulir. **[Revisi 2026-12-30, 38.2s]** Tanpa tepi memudar (keputusan pemilik): isi terpotong rapi di tepi bawah area dan tetap bisa digulir sampai habis; kelas `scroll-fade` dihapus.
- **Baris aktivitas (K12):** header grup `callout` (13 px) dengan warna `muted-foreground`; output tool mono `footnote` (12 px); ikon garis 14 px. **[Revisi 2026-11-04, R4b]** Ukuran teks baris aktivitas memakai `--chat-body-size`, sans (bukan serif), warna abu-abu (`muted-foreground`); output tool tetap mono. **[Revisi 2026-11-10, 14b 7.1]** Mockup 14b menang (G5): teks baris aktivitas 13 px (`callout`), bukan `--chat-body-size`.
- **Lebar kolom chat [Revisi 2026-11-04, R6]:** satu token `--chat-column-width` untuk pesan, dock, goal bar, todo bar, composer chat, dan prosa. Tanpa `max-w-3xl` atau `max-w-[768px]` di berkas chat selain token itu. Composer landing mengikuti keputusan sub-fase 14b.3 (tabel komparasi di rencana-14b.md).
- **Motion:** konstanta di `lib/motion.ts` (150 ms state kontrol, 250 ms panel/sheet, `--ease-standard`, spring tanpa overshoot). Semua animasi framer-motion memakainya dan menghormati `prefers-reduced-motion`; animasi putar/denyut memakai `motion-safe`.
- **Token tak terdefinisi dilarang:** setiap `var(--x)` yang dipakai harus terdefinisi (`--fg-dim` dan `--glow` dihapus atau didefinisikan). Dijaga `design-tokens.test.ts`.

#### A2.6 Padanan token mockup 14b → Works [4.1]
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

### A3. Tata letak jendela
- Struktur: **sidebar source list** (kiri) → **kolom konten** → inspector kanan opsional; **toolbar terpadu** per halaman (toggle sidebar, judul, aksi utama di kanan).
- Chat memakai tiga kolom (sidebar aplikasi, riwayat percakapan, percakapan), pola Mail/Notes.
- Ukuran jendela minimum **720 × 500**. Di bawah ~900px sidebar menjadi overlay; konten tidak boleh menggulir horizontal pada halaman.
- Mica (`backgroundMaterial:'mica'`) pada sidebar di Windows 11 bersifat **opsional** (irisan 14.3-e) dengan cadangan warna solid `surface`; Windows 10 tetap solid.
- HIG: [Windows](https://developer.apple.com/design/human-interface-guidelines/windows), [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars).

#### A3.1 Peta informasi
- **Sidebar:** Chat, Inbox (dengan badge), Memory, Skills & tools, Tasks; **Settings** di bagian bawah. `Ctrl+1…4` = Chat, Inbox, Memory, Tasks.
- **Knowledge dan Tasks:** tanpa tab atau segmen (N-3, 2026-12-24). Memory dan Skills & tools menjadi dua baris sidebar; Tasks satu halaman. Kode lama diganti bertahap.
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

#### A3.2 Struktur 14b **[14b.2 – 14b.11]**
- **Sidebar gabungan [14b.2]:** tiga keadaan `expanded | rail | hidden` (`Ctrl+\` bersiklus). Urutan: logo W, New chat (berlabel), Search, Inbox (badge), Knowledge, Tasks, Recents (bagian Starred di atas; grup per kanal Desktop, WhatsApp, Telegram, Email dan Scheduler/Webhook bila ada), lalu Settings di bawah. Kolom riwayat terpisah dihapus. Di bawah ±900 px sidebar menjadi overlay. Menu ⋯ baris: Star, Rename, Archive, Delete. **Ukuran baku [G1, N14b-24]** (mockup 14b `#sidebar-kanal`): lebar 280 px expanded (diubah dari 240 px, 11.1f) dan 56 px rail; header = logo "W" 24 px (kotak aksen) + kata Works (rail: logo saja); New chat berikon `+` saja (tanpa chevron; New incognito chat ada di menu ⋯ toolbar chat, Archived chats di Settings › Data); baris navigasi 34 px (teks 14 px), baris riwayat 30 px (teks 13 px), label grup dan tanggal 12 px. Ikon kanal WhatsApp dan Telegram buatan sendiri di `components/icons/channel-icons.tsx` (`icon-sm`, `currentColor`); ikon lucide `MessageCircle` dan `Send` tidak boleh mewakili kanal.
- **Peta halaman [14b.11]:** **Inbox** adalah satu-satunya tempat keputusan (Approve / Deny / Answer). **Knowledge** = Memory + Skills & tools (Installed / Catalog / Waiting / Sources). **Tasks** = Scheduled, Reminders, Workflows, Activity (Audit log hanya di Developer mode). Tab Search di Knowledge dihapus; pencarian ada di modal Search sidebar.
- **Settings [36.0a, mengganti modal 14b.4]:** halaman yang mengisi seluruh jendela dan menggantikan sidebar aplikasi; kepala 48 px ("Back to app" di sidebar Settings, posisi pane di isi) yang bisa menggeser jendela; daftar pane kiri 256 px; di bawah 768 px daftar pane menjadi panel samping (jejak mengikuti N-8). Fokus awal di Search settings; Escape berurutan: menu atau dialog, pencarian, panel samping, lalu kembali ke halaman asal. `/settings?section=` tetap sebagai deep link. Mockup: [mockup-settings-fullscreen.html](mockup-settings-fullscreen.html). Toggle **Developer mode** menyembunyikan pane Developer, kartu kompresi, token/commit di Diagnostics, dan Tasks › Audit log.
- **Session rail [14b.5]** (dulu "inspector"): panel kartu **melayang** di kanan atas. Ia tidak memindahkan atau mempersempit kolom chat; area gulir diberi `padding-right` selebar rail (K3). Urutan ikon toolbar chat (sesuai `chat-toolbar-actions.tsx`, 22.0): **Globe · Folder · Terminal · ⋯ · Session rail**. Toggle **Hide/Show session rail** adalah ikon terakhir bilah ikon kanan atas (`aria-pressed`). Side chat tidak punya tombol luar: lewat menu ⋯ dan Ctrl+;. Posisi Export: perlu konfirmasi pemilik. Tertutup bawaan, pilihan diingat. Kartu: Environment, Context, Connectors, Changes, Background tasks, Files, Sources (paling bawah), Subagents; header kartu = label + chevron + ringkasan abu di kanan; kartu kosong disembunyikan.
- **Side chat [14b.10c]:** tab seperti browser, tiap tab menyimpan konteks percakapan sebelum tab dibuka dan tidak memengaruhi main chat kecuali dikirim lewat "Send to main chat"; tab tersimpan otomatis per percakapan. Tata letak: kiri, kanan (bawaan), atas, bawah (bisa diubah ukurannya), Fill, Split, mengapung di dalam Works, dan jendela OS (satu tab per jendela, hanya Electron). Tombol panel: + (tab baru), Perbesar (membuka menu mode), X (tutup). Aksi jawaban dan timestamp (side chat dan main chat) hanya tampil saat hover atau fokus; jawaban yang berjalan menampilkan strip aktivitas tanpa tombol batal. `Ctrl+;` membuka, `Ctrl+W` menutup tab, `Esc` kembali ke composer. **Chapters:** aksi Pin as chapter di jawaban, pembatas chapter, daftar Chapters melayang (menciut jadi tombol bila kolom < 860 px).
- **Dock bawah chat [14b.16]:** footer sticky di area gulir (K1); kartu pertanyaan dan izin tampil **inline di kolom chat** (K2), bukan di dock.

### A4. Komponen
- **Tombol:** `primary` (isi `primary`, putih), `secondary`, `plain`, `destructive`. WAJIB: paling banyak **satu** primary per tampilan. Bawaan `type="button"`; disabled = opasitas 40%; ada state `active:`.
- **Pilihan:** menu pilihan (`Select`) untuk memilih satu nilai; tombol segmen dan tab tidak dipakai (N-3 dan pengecualiannya). Toggle untuk pengaturan yang langsung berlaku; checkbox untuk pilihan yang dikirim bersama form.
- **Kontrol formulir resmi [14b.17]:** menu pilihan = `Select`/`Combobox` (`components/ui/select`); toggle nyala/mati yang langsung berlaku = `Switch`/`SwitchRow`; pilihan yang dikirim bersama form atau dicentang dalam daftar = `Checkbox`; tanggal dan jam = `DateTimeField`/`TimeField`; berkas = `FilePickButton`; dialog masukan teks = `PromptDialog`. JANGAN `<select>`, `NativeSelect` (sudah dihapus), atau `<input type="checkbox|datetime-local|time|file">` di luar `components/ui`. Dikunci tiga lapis: ESLint `no-restricted-syntax`, `raw-buttons.test.tsx`, dan `controls-gate.test.tsx` (`Checkbox` hanya di daftar berkas pengecualian beralasan; toggle baru memakai `SwitchRow`); sapuan Electron `kontrol-seragam` memeriksa tiap layar.
- **Lapisan:** popover untuk aksi ringan terikat pada pemicunya; sheet/dialog untuk keputusan yang memblokir; inspector untuk detail berdampingan. JANGAN dialog bersarang.
- **Menu:** menu (DropdownMenu, navigasi panah) untuk daftar aksi; context menu untuk aksi pada objek. JANGAN menu buatan sendiri. Semua kartu dropdown memakai gaya kartu dropdown di A11 (2026-11-27).
- **Kartu:** satu `Card` (`kit.tsx`); JANGAN bingkai dalam di dalam kartu.
- **Tema pratinjau berkas [34.18e, 2026-12-24]:** isi tab berkas mengikuti tema aktif kecuali pemilik memilih "Light" atau "Dark" di menu ⋯ › Preview theme. Hanya wadah isi (termasuk Outline dan kotak cari) yang mendapat `data-theme`; bar tab, bar jalur, banner, menu, sidebar, dan modal pratinjau di chat tetap mengikuti Works. Token wadah memakai blok yang sama di `styles.css`, bukan salinan. PDF (penampil Chromium) tidak mengikuti.
- **Daftar/tabel:** baris dengan hover `surface-2`, seleksi memakai `accent` pada latar lembut, separator `border`.
- **Form:** label di atas kontrol (satu kolom) atau di kiri pada panel Settings; penjajaran konsisten; pesan bantu di bawah kontrol.
- Tombol berikon wajib `aria-label`; kontrol toolbar memakai `ToolbarButton`/`IconButton`, bukan `<button>` mentah di luar `components/ui`.
- HIG: [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus), [Components](https://developer.apple.com/design/human-interface-guidelines/components).

#### A4.1 Kontrak komponen 14b (K1–K12) **[14b.6 – 14b.16]**
Sub-fase yang membangun komponen menulis tesnya; sub-fase sesudahnya wajib memakai komponen itu, bukan varian sendiri. Bukti layout/ukuran/posisi/uji-hit hanya dari `test:ui-sweep` (Chromium nyata); vitest memeriksa struktur dan semantik. Rincian dan irisan penutup: [rencana-14b.md §6](rencana-14b.md).

| K | Nama | Aturan (dapat diperiksa) | Komponen |
|---|---|---|---|
| K1 | Dock bawah chat | Footer **sticky** di dalam area gulir, selebar kolom pesan, dengan gradasi pudar. Isi dari atas: tombol bulat panah-bawah "jump to latest" di tengah tepi atas; maksimal satu strip pemberitahuan (**tidak** termasuk "Reconnecting…": sejak revisi 2026-11-04 teks itu menjadi baris aktivitas di kolom chat, sesudah jawaban sebelumnya, R4d); chip "Works is waiting for your answer ↑" bila kartu aktif di luar layar; baris goal/todo ringkas; composer. **Tanpa slot kartu** dan **tanpa `position:absolute`** yang menimpa elemen alur. Padding gulir dari tinggi dock terukur | `ChatDock` |
| K2 | `QuestionCard` | Inline di segmen pesan asisten (`botMessageId`; setelah muat ulang di bubble sementara `awaiting_input`). Jenis dari `kind` (`question`/`approval`/`plan`), bukan teks header. Tanpa batas tinggi kartu dan tanpa gulir bersarang; hanya blok detail (`code`/`diff`/`command`/`path`) ≤ 320 px; footer keputusan di bawah detail. Opsi = baris bernomor (angka 1–N memilih); `Ctrl+Enter` = opsi utama. Pertanyaan biasa dengan 2 opsi = dua tombol mendatar; **kartu izin selalu baris bernomor**. Izin hanya **Allow once / Allow for this chat / Deny** (tanpa Skip, tanpa "Always"); **[26.4, mockup-fase-25-34 A1]** kartu yang boleh dibuatkan aturan menampilkan **Allow / Always allow… / Deny** (lihat A11 2026-12-03); pertanyaan biasa boleh Skip. Mengetik di composer saat kartu terbuka: pertanyaan = jawaban bebas, izin = Deny + arahan. Keadaan Sending, "Couldn't send · Retry", Expired, Cancelled. Setelah dijawab ciut di tempat ("Answered · … · Show"). Tanpa Pin. `role="group"` + `aria-labelledby`; fokus ke opsi pertama kecuali composer sedang diketik | `QuestionCard`, `PlanCard` |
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

### A5. Menu dan keyboard
- **Struktur menu baku** (`apps/desktop/src/app-menu.mjs`, berbasis `role`; **[14b.2, G2]** menu dan UI membaca satu registri: `apps/desktop/src/app-commands.json`; perintah bertanda `menu` wajib muncul di menu, dijaga tes): File (New Chat `Ctrl+N`, Settings `Ctrl+,`, Close Window), Edit (role baku, Search `Ctrl+K`), View (Cycle Sidebar `Ctrl+B`, zoom, Full Screen; DevTools hanya bila `!app.isPackaged`), Go (Go to Chat/Inbox/Memory/Tasks `Ctrl+1…4`), Window, Help (About Works, Check for Updates).
- WAJIB: setiap perintah menu punya padanan di UI, dan sebaliknya.
- Shortcut baru: ikuti konvensi (`Ctrl` untuk perintah, `Ctrl+Shift` untuk varian, tidak menimpa shortcut sistem/teks), daftarkan di registry (14.4-d), tulis di tabel di bawah. Tampilan lewat `formatShortcut()` tunggal ("Ctrl+Shift+N"); JANGAN "Mod+".

| Shortcut | Aksi | Cakupan |
|---|---|---|
| `Ctrl+N` | New chat | global |
| `Ctrl+,` | Buka Settings | global |
| `Ctrl+1` … `Ctrl+4` | Chat, Inbox, Memory, Tasks | global |
| `Ctrl+B` | Putar sidebar: expanded, rail, hidden | global |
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

### A6. Interaksi dan feedback
- **State:** setiap kontrol punya hover, pressed (`active:`), disabled, selected. **[25c.2 / KC-1, keputusan pemilik 2026-11-27, T7 pilihan B; mencabut 4.1 / A1]** Cincin fokus `:focus-visible { outline: 2px solid var(--accent) }`, aturan fokus checkbox, dan kelas `ring-*`/`ring-offset-*` fokus dihapus di semua elemen (`:focus, :focus-visible { outline: none }`) tanpa penanda pengganti. Penyimpangan WCAG 2.4.7 yang disengaja (pengguna papan ketik tidak melihat elemen yang sedang fokus) dicatat di §14 dan Lampiran A §11; dijaga `a11y-14-5-a.test.tsx`. Pola `.input-field:focus` (`border-color`) di `styles.css` tetap tidak diubah. Tanpa `--accent-glow`. Komposer (`.composer-input`) tetap tanpa outline.
- **Loading:** `Spinner` (`role="status"`); JANGAN teks "Loading…" polos. Tampilan dengan daftar memakai skeleton bila memuat > 300 ms.
- **Empty state:** `EmptyState` = ikon + satu kalimat + satu aksi. JANGAN teks putus-putus.
- **Error:** pesan menjelaskan apa yang terjadi dan apa yang bisa dilakukan; bukan kode mentah.
- **Konfirmasi destruktif:** judul berupa pertanyaan spesifik ("Remove API key?"), tombol berupa kata kerja spesifik ("Remove"), default fokus ke Cancel. Utamakan **undo** dibanding konfirmasi bila operasinya bisa dibatalkan.
- **[14b.12] Render dan galat (K4, K9):** fitur sekunder dibungkus `FeatureBoundary`; galat memakai `describeError(code)` yang menjelaskan apa yang terjadi dan apa yang bisa dilakukan. Galat **aksi** = toast dengan aksi (Undo/Retry); galat **muat** = inline di tempatnya; galat **chat** = kotak kecil (≤ 3 baris) di bawah jawaban dengan Retry; galat **kolom formulir** = teks kecil di bawah input (422 per kolom). Status giliran yang berhenti, gagal, terputus, atau melewati batas waktu ("Took longer than 15 min") tampil sebagai kotak galat kecil + Retry.
- **[14b.9] Keadaan tidak menyesatkan:** Stop menandai kartu yang berjalan `cancelled` dengan teks "Stopped" (proses shell ikut dimatikan, 14c-1). Kartu izin yang melewati batas waktu menjadi "Expired — the command was not run". Sambung ulang stream tampil sebagai strip "Reconnecting…" di dock.
- HIG: [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback).

### A7. Ikon dan gambar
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

### A8. Aksesibilitas
- Kontras sesuai §2.2; target sentuh/klik ≥ 24 × 24 px (disarankan 32).
- Urutan fokus logis (penanda fokus tidak ada, penyimpangan disengaja: lihat baris 212); dialog dan layar penuh memakai focus trap (`hooks/use-modal-panel-focus.ts`); `Esc` menutup.
- Setiap kontrol punya nama aksesibel (label, `aria-label`, atau `useId` + `htmlFor`).
- `prefers-reduced-motion`: motion dikurangi menjadi perubahan opasitas atau tanpa animasi. Mode kontras tinggi OS tidak boleh merusak batas kontrol.
- HIG: [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility).

### A9. Copy
- **Teks UI bahasa Inggris** (keputusan pemilik 2026-10-20); pesan galat backend boleh tetap seperti sekarang.
- Sentence case untuk label dan judul ("New chat", bukan "New Chat" pada label biasa); judul menu mengikuti konvensi menu Windows/macOS.
- Elipsis "…" pada perintah yang membuka input lanjutan ("Rename…").
- Kata kerja spesifik pada tombol ("Remove", "Save", bukan "OK"/"Yes").
- JANGAN string Indonesia yang tampil ke pengguna; test pemindai (14.5-d) menjaganya.
- **[14b.B2 / 14b.6f] Teks tampil dibuat klien (K6):** backend mengirim `kind`/`code`/`id` + data, bukan kalimat. Teks tampil Inggris dibuat klien dari satu peta; pemindai string Indonesia mencakup jalur tampil (`src` penuh, hasil API yang ditampilkan), dan lapisan `i18n` diratakan menjadi string Inggris. Pesan galat tool untuk model boleh Inggris; UI menampilkan dari `code`.
- **Tulisan di UI aktivitas:** label grup berupa kalimat kerja ("Searching the web…" lalu "Searched the web"); durasi hanya bila ≥ 1 s; placeholder berupa contoh nyata tanpa "e.g.".

### A10. Checklist review (jawab ya/tidak di setiap PR UI)
1. Hanya token §2 yang dipakai (tanpa hex, `text-[Npx]`, `rounded-[`, palet mentah, `transition-all`)?
2. Tampilan benar di **light dan dark** (screenshot kedua tema)?
3. Teks yang harus dibaca lolos 4.5:1 (§2.2)?
4. Paling banyak satu tombol primary per tampilan?
5. Semua kontrol berikon punya nama aksesibel, dan urutan fokus logis (tanpa penanda fokus, lihat baris 212)?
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

### A11. Keputusan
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
| 2026-11-27 | Gaya kartu dropdown (acuan untuk semua DropdownMenu, daftar Select, dan menu pilihan lain) | Keputusan pemilik; mockup `mockup-fase-25d.html` tab D2 dan D7 | Kartu lama terlalu besar dan menyatu dengan latar. Kartu: latar `--pop` (terang `#f2f2f7`, gelap `#111113`, tasku-light `#e9dfc8`), garis 0,5 px `border-strong`, radius kartu, bayangan pop, padding 3 px. Baris: padding 5 × 8 px, teks 12 px, gap 8 px, radius 6 px, ikon 14 px redup, sorot `--pop-hl` (`#e5e5ea` / `#26262a` / `#ddd1b6`). Penjelasan dan shortcut 11 px redup; judul grup 10 px kapital redup; pemisah 0,5 px margin 3 × 4 px. Lebar bawaan min 160 px, `wide` 210 px. Kartu isi (penjelasan istilah, Style dashboard, kalender) tidak termasuk |
| 2026-12-03 | 26.0: filter kanal Recents memakai `SegmentedControl` varian `compact` (teks `caption`, ikon kanal `icon-sm` di depan teks, "All" tanpa ikon, tombol boleh menyusut, teks dipotong hanya bila tidak muat) | Keputusan pemilik (Fase 26, irisan 26.0) | Empat label ukuran `control` lebih lebar dari sidebar 280 px dan menggeser isi Recents |
| 2026-12-03 | 26.5: kartu rahasia `request_secret` di chat dan Inbox. Teks generik "Saved as secret:nama" / "Key not added." (K1); tautan "Get a key at <host>" hanya https, dibuka lewat jalur tautan eksternal (K2); nama yang sudah bernilai memberi peringatan dan tombol "Replace" bergaya danger (K3); tanpa UI desktop baru untuk permintaan dari kanal (K4). Di Inbox kartu disarangkan dalam baris item. Tombol Save/Replace memakai tepi sewarna isi | Keputusan pemilik K1-K4; mockup `mockup-fase-25-34.html` tab A2; §13 | Nilai rahasia hanya hidup di input. Mockup tidak menggambar penempatan di Inbox: menunggu persetujuan pemilik atas screenshot `docs/design/screenshots/fase-26-5/` |
| 2026-12-09 | Fase 30 (1): radius dialog tetap 16 px dan Switch tetap 32×18; mockup vault (10 px, 34×18) kalah | Keputusan pemilik (item 94) | Selisih ditutup di `mockup-acuan.md` |
| 2026-12-09 | Fase 30 (2): lebar sidebar 245 px (rentang 190-360, klik ganda reset, Bots dan Recents terbuka) mengikuti mockup vault, menggantikan KP-5 lama; tombol footer dialog dan tombol arsip Restore/Delete 32 px, dikecualikan dari aturan sentuh 40 px ≤ 720 px | Keputusan pemilik (item 94); mockup vault `mockup-works-unified.html` | Mockup vault sumber kebenaran; PR 30.6 |
| 2026-12-09 | Fase 30 (3): tile lampiran h-8 (32 px) berlatar `bg-surface-2` (satu tingkat di atas latar composer), tombol X 20 px, diterima sebagai pengecualian target sentuh | Keputusan pemilik (item 94) | Mengikuti mockup; pengecualian terbatas pada tile lampiran |
| 2026-12-09 | Fase 30 (4): ChatCalc, angka dinamis berwarna foreground utama; variabel yang bisa diklik: gelap hijau (token sukses, garis titik-titik), terang biru (`--accent-link`) | Keputusan pemilik (item 94; audit `R5`) | Penanda "bisa diklik" konsisten dengan mockup |
| 2026-12-09 | Fase 30 (5): kartu izin/RulePanel gelap, tombol Allow/Always allow/Deny berlatar sama dengan kartu | Keputusan pemilik (item 94) | Mengikuti mockup vault |
| 2026-12-09 | Fase 30 (6): B12, `-ml-2` di `ChatActionBar` dihapus mengikuti rencana walau `mockup-14b.html:1510` berbeda | Keputusan pemilik (item 94) | Rencana Fase 30 menang atas mockup 14b lama |
| 2026-12-09 | Fase 30 (7): New Chat, inspector mati total (`inspectorOff` di `routes/chat.tsx`) | Keputusan pemilik (item 94) | Sesi baru belum punya isi untuk inspector |
| 2026-12-09 | Fase 30 (8): batas lampiran 20 per pesan dan total 60 MB tetap; `MAX_SHELL_ARTIFACTS` tetap 5 dengan total 50 MB (PR #914); Side Chat memakai `gateAttachFiles` dari `upload-limits` (PR #915) | Keputusan pemilik (item 94) | Satu sumber batas lampiran di UI dan backend |
| 2026-12-09 | Fase 30 (9): logo pihak ketiga memakai dasar opsi B (pemakaian pribadi, tidak dipublikasikan); aturan wajib logo di `ui-design.md` butir 6; lisensi wajib ditinjau ulang sebelum rilis publik | Keputusan pemilik (item 90); `apps/ui/src/assets/logos/PROVENANCE.md`, `THIRD_PARTY_NOTICES.md` | Aplikasi tidak didistribusikan; teks lisensi MIT penuh sudah dimuat di `THIRD_PARTY_NOTICES.md` |
| 2026-12-23 | Kontrak navigasi panel (N-1 sampai N-9, §9): mockup `mockup-navigasi-teams-bots.html` disetujui pemilik dengan jejak satu baris, satu daftar, tanpa tab perpindahan, dan kolom 720 px. Penyesuaian aturan lama: §9 daftar panjang 8 → 5 baris; §9 detail klik baris membuka halaman, accordion hanya isi singkat; §9 tambah pindah ke "New ..." di akhir daftar; §4 tab tidak untuk berpindah bagian; §7 kolom Settings 600 → 720 px; Settings sempit 900 → 768 px (sesuai `md:` kode) | Keputusan pemilik 2026-12-23 | Kontrak ini menang atas aturan lama yang bertentangan; mockup lama tidak diubah |
| 2026-12-22 | 35.6f: dialog "Choose photo" mengunggah segera setelah berkas dipilih (bukan saat Create bot), sehingga penolakan server tampil di dialog; unggah lewat `FilePickButton` di bawah grid templat, bukan ubin di dalam grid; avatar Team belum memakai foto | works-design §8 (kontrol berkas resmi); rencana-tim-bot TB-11/TB-15 | Galat dapat diperbaiki di tempat; berkas yang tidak jadi dipakai disapu server setelah 24 jam |

| 2026-11-24 | Acuan desain Works baru (`works-design.md`) disusun dari mockup 14b dan Fase 22; `apple-design.md` dipensiunkan dan isinya yang masih berlaku dipindah ke Lampiran A; radius composer 16 px | Keputusan pemilik (item 4, PR rencana induk 25–34) | Works punya bahasa desain sendiri; Apple HIG hanya rujukan untuk kasus yang belum diatur |
| 2026-12-22 | Pane **Teams & bots** (35.7): pemilih Tim + segmented Team/Bots di kepala pane; tanda "Inherited from ..."/"Set on this bot" dengan Reset per nilai; simpan per nilai (blur/Enter), galat di bawah nilai dan ketikan dipertahankan, tanpa toast sukses; tanpa tombol primary; Permission mode hanya Manual/Plan/Auto (Full access yang sudah aktif tetap tampil dan bisa diturunkan, menyalakannya di Fase 31d) | apple-design §4, §6; keputusan pemilik | Nilai efektif dari server adalah buktinya |
### A. Tautan HIG (14 area audit, semua halaman diperiksa ada pada 2026-10-23)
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
| 2026-11-25 | 25.2 Start server lokal sekali klik (K9, KL-1): tombol secondary "Start Ollama" / "Start LM Studio server" muncul hanya bila programnya terpasang di lokasi resmi dan servernya mati. (1) Kartu galat chat (`WarningCard`, kode `network` atau `provider_unconfigured`, hanya bila preset itu terdaftar sebagai provider aktif) memakai slot `secondaryAction` di kiri "Try again" (dua tombol, tanpa primary baru); berhasil = giliran diulang otomatis; timeout/gagal = kalimat di baris detail kartu, "Try again" tetap ada. (2) Sheet Add provider langkah 2: tombol secondary kecil di bawah galat "Nothing is answering at this address…"; berhasil = probe diulang dan sheet lanjut ke langkah 3. Tombol sibuk "Starting…" (nonaktif). Teks dibuat klien dari `status` (K6). Preset lokal lain (llama.cpp, Jan, vLLM) tidak mendapat tombol. Deteksi Ollama (keputusan pemilik 2026-11-25): `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, lalu `InstallLocation` kunci Uninstall ber-AppId tetap `{44E83376-CE68-45EB-8FC1-393500EB558C}_is1` (HKCU lalu HKLM), path lokal absolut tanpa UNC/`..`. | §1.2 (satu primary), §1.3 (maks. dua tombol), K9 (galat chat = kotak kecil + aksi); §10 (tombol = kata kerja) | Memakai ulang `WarningCard` dan `Button` secondary; tidak ada token, ukuran, atau komponen baru selain slot aksi kedua. Bukti Electron: `docs/status/komparasi/bukti/fase-25-2/` |
| 2026-11-26 | 25.10 Dashboard gaya di atas composer (KD-1–KD-4, asal 22.3-e): chip ringkas `Aa <level> · </> Rules <level>` di baris sendiri di atas composer (slot `styleBar` di `ChatDock`, bukan strip K1 sehingga tetap muat bersama banner 22.6-d). Klik membuka `Popover` 380 px (`role="dialog"`, `Esc` menutup) berisi kontrol global Answer style (`Terse`/`Brief`/`Standard`/`Detailed` → `/api/memory/preferences/response_length`) dan Coding rules (`Off`/`Lite`/`Full`/`Ultra` → `/api/ui-settings`), tombol plain "Settings" ke pane Chat, plus statistik token keluaran per giliran dari `GET /api/usage/style` (This chat, Last 7 days, Saving + lencana `Estimated`, Cost saved). Bila rasio ukur Terse `null`, tampil "No estimate yet" secara jujur tanpa angka karangan. Sakelar "Show style dashboard" (bawaan nyala) di pane Chat (`PaneSwitch`, tersimpan di `localStorage` `works.styleDashboard` tanpa mengubah backend). | §8 (Popover, SegmentedControl, Switch), K1 (bukan strip pemberitahuan), K6 (teks klien), KD-1–KD-4; mockup-fase-22 (22.3-d0) | Memakai ulang `Popover`, `SegmentedControl`, `Button`, `UnstyledButton`, `PaneSwitch`, dan token `status-info-bg`/`status-info-text` (≥ 4.5:1 di light dan dark). Bukti Electron: `docs/status/komparasi/bukti/fase-25-10/` |
| 2026-11-26 | 25.4 Katalog model (`providers-section.tsx`, `provider-quick-add.tsx`): (1) Kartu "Model catalog" di bawah kartu Models hidup memakai `PaneCard`, `Row`, `Button` secondary "Refresh", `Spinner` "Updating", `Badge` warn "Old" (> 30 hari), `Switch` "Refresh automatically" (bawaan aktif), waktu via `formatWhen`, dan catatan harga OpenRouter bukan harga langsung; keadaan gagal tetap memakai salinan terakhir. (2) Detail baris model (`ModelDetail`) memuat pemilih "Price source" (`SegmentedControl` varian `pane`: Manual / models.dev / OpenRouter, hanya sumber yang punya entri) dan kalimat penjelas sumber; harga katalog ditampilkan sebagai harga efektif di baris dan placeholder kolom harga tanpa ditulis ke `provider_models` (harga manual selalu menang). (3) Langkah 3 sheet Add provider menampilkan harga katalog bila tersedia tanpa menuliskannya sebagai harga manual. | §4 (`SegmentedControl`, `Switch`, `PaneCard`, satu primary "Add provider"), K6 (teks dibuat klien dari status/kode), mockup-fase-22 disetujui 2026-11-19 | Memakai ulang komponen bersama tanpa token, radius, atau tombol primary baru. Bukti Electron: `docs/status/komparasi/bukti/fase-25-4/` |
| 2026-11-26 | 25.8 UI katalog Ollama & LM Studio (`local-model-catalog.tsx`, `provider-quick-add.tsx`, `providers-section.tsx`, `confirm-dialog.tsx`, `kit.tsx`): (1) Kartu "Get Ollama models" di bawah Models (hanya bila provider Ollama terhubung) dan bagian "Get more" di langkah 3 sheet Add provider memakai accordion yang sama dikelompokkan per kegunaan (`Coding`, `General`, `Small & fast`, `Vision`, `Embeddings`, `Cloud`), `aria-expanded`, satu baris spesifikasi terbuka sekaligus. (2) Tombol Download membuka `ConfirmDialog` (ukuran unduhan, ruang kosong sekarang & sesudah, fokus bawaan Cancel; tombol Download mati + callout bahaya bila ruang kurang, tanpa menampilkan huruf drive/path sesuai privasi backend); progres mengalir lewat SSE (`role="progressbar"` dengan persen, ukuran, kecepatan, sisa waktu, Cancel) dan bertahan saat sheet ditutup lalu dibuka ulang; selesai langsung terdaftar di Models tanpa peran. (3) Model cloud (`runs_on=cloud`): lencana `info` "Cloud" (`Badge` menambah varian `info` dari token `--info-bg`/`--info`), keterangan satu kalimat bahwa data dikirim ke Ollama, tombol "Add" (tanpa Download), dan langkah "Sign in to Ollama" bila `ollama_signin_required`; baris provider Ollama yang memiliki model cloud menampilkan lencana `Local` dan `Cloud`. (4) KL-4 LM Studio: tombol "Open LM Studio" (IPC desktop `local-app:open-lm-studio` ber-`assertTrusted`, jalur dipin, argumen renderer diabaikan) dan "Refresh models" hanya tampil di aplikasi desktop bila LM Studio terpasang. | §4 (satu primary "Add provider", `ConfirmDialog`, `PaneCard`), §8 (`Badge` token `info`), A8 (`aria-expanded`, `role="progressbar"`), K6 (teks klien), mockup 22.2-f0 disetujui 2026-11-24 | Memakai ulang `ConfirmDialog` (tambah prop opsional `children` dan `confirmDisabled`) dan token `--info-bg`/`--info` yang sudah teruji kontras >= 4.5:1 di `design-tokens.test.ts`. Bukti Electron: `docs/status/komparasi/bukti/fase-25-8/` |
| 2026-11-26 | 25.9 UI daftar kunci pool & sheet Import keys (`keys-section.tsx`, `key-import-dialog.tsx`, `settings-api.ts`, `describe-error.ts`): (1) Baris provider non-lokal di segmen API keys (grup AI models) dapat dibuka (`aria-expanded`) menjadi daftar kunci: titik status + teks klien (`Ready · in use`, `Ready`, `Cooling down · Ns`, `Disabled · key rejected`/`billing issue`), hint `…abcd`, jumlah panggilan dan token ringkas (tabular-nums), menu ⋯ berisi `Remove…` (`ConfirmDialog`); 8 baris awal lalu `Show all N keys` / `Show fewer`. (2) Kepala daftar memuat `Import keys` (secondary), `Reset cooldowns` (secondary, mati bila tidak ada kunci cooldown), dan catatan "Calls and tokens since Works started"; callout peringatan saat semua kunci kena batas (menyebut fallback peran dan sisa detik terpendek). (3) Sheet `Import keys` (`key-import-dialog.tsx`, dialog tersendiri dengan satu tombol primary `Import N keys` di footer): textarea satu kunci per baris dengan pratinjau langsung selaras pola backend 25.6 (ditemukan, duplikat, bukan kunci, total dari 50; callout bahaya bila melewati 50 dan tombol mati); state teks langsung dikosongkan saat ditutup atau selesai impor; hitung mundur tanpa `aria-live` agar pembaca layar tidak berisik. | §4 (satu primary per tampilan; dialog = tampilan sendiri), §6 (`ConfirmDialog`), A8 (aksesibilitas keyboard & pembaca layar), K6 (teks klien), mockup `mockup-fase-25-34.html` tab D1 | Aksi `Disable` satu kunci tidak ditampilkan di menu ⋯ karena backend 25.6 belum memiliki endpoint nonaktif per kunci (keputusan koordinator 2026-11-26, dicatat sebagai tindak lanjut terpisah); `Reset cooldowns` dan `Re-enable keys` memakai `POST /api/providers/{id}/keys/reset`. Bukti Electron: `docs/status/komparasi/bukti/fase-25-9/` |
| 2026-11-27 | 25c.1 Accordion terlipat, Edit provider, kunci Gemini `AQ.` (`providers-section.tsx`, `local-model-catalog.tsx`, `tool-list.tsx`, `key-import-dialog.tsx`, `provider_admin.py`): (1) KC-5: semua accordion grup di Settings (`Models`, `Get Ollama models`, `Subagents › New profile › Tools`) serta `ToolList` di Knowledge mulai terlipat; pencarian membuka grup yang cocok; grup Ollama yang sedang mengunduh tetap terlipat dengan spinner, nama model + persen, dan progress bar di judul grup. (2) Dialog Edit provider memindahkan sakelar `Enabled` ke baris paling atas dan memperbaiki teks batas kunci tambahan menjadi `up to 49`. (3) Impor kunci Gemini menerima `AIza[0-9A-Za-z_-]{35}` dan `AQ.[A-Za-z0-9_-]{20,}` di UI dan backend. | Keputusan pemilik KC-5, no. 1/11/16 (`rencana-fase-25c.md`), mockup `mockup-fase-25c.html` T1–T3 | Menghilangkan pembukaan paksa grup pertama/kecil/nonaktif yang memanjangkan pane Settings dan menyelaraskan pola kunci Gemini baru `AQ.`. Bukti Electron: `docs/status/komparasi/bukti/fase-25c-1/` |
| 2026-11-27 | 25c.3 Modal code block & pratinjau berkas diperluas (`chat-code-block.tsx`, `chat-file-preview-panel.tsx`): (1) Modal code block diperluas memakai `DialogPortal` + `DialogOverlay` + `DialogPrimitive.Content` (tanpa mengubah `ui/dialog.tsx` global) dengan `max-h-[calc(100vh-var(--window-controls-h)-16px)]` dan `top-[calc(50%+var(--window-controls-h)/2)] -translate-y-1/2` sehingga tepi atas berhenti 8 px di bawah strip tombol jendela 48 px (`--window-controls-h`). (2) Tombol tutup `×` menjadi `ToolbarButton` di ujung kanan header toolbar (dipisah garis tipis `w-px bg-border`), sejajar dan sewarna dengan `Edit`/`Download`/`Copy code`, menggantikan tombol `×` melayang bawaan Radix. (3) Modal pratinjau berkas diperluas (`chat-file-preview-panel.tsx`) memakai bingkai vertikal yang sama (`pt-[calc(var(--window-controls-h)+8px)]`, `max-h-[calc(100vh-var(--window-controls-h)-16px)]`, `w-[min(96vw,72rem)]`, `border-hairline-strong`, `shadow-popover`) agar siap dipakai ulang di 25c.4. | §4 (`rounded-lg`, `border-hairline-strong`, `shadow-popover`), §8 (`ToolbarButton`), A8 (aksesibilitas tutup & `Esc`), mockup `mockup-fase-25c.html` tab T4 | Tidak mengubah `ui/dialog.tsx` global maupun teks UI. Bukti Electron: `docs/status/komparasi/bukti/fase-25c-3/` (50/50 cek lulus di `light`, `dark`, `tasku-light`, lebar 720 & 1280, tinggi 800 & 600). |
| 2026-11-27 | 25c.2 Fokus tanpa cahaya (KC-1, no. 13; `styles.css`, `routes/settings.tsx`, `ui/checkbox.tsx`, `ui/select.tsx`, `subagent-icon-picker.tsx`, `a11y-14-5-a.test.tsx`): cincin `:focus-visible { outline: 2px solid var(--accent) }` global, `outline: 2px solid var(--accent)` di `.msg-highlight`, penanda fokus aksen `input:focus-visible + [data-checkbox-box]`, `focus:border-accent` di kolom Search settings, `ring-offset-*` di pemilih tint subagen, dan inline `outline: none` workaround di `ui/select.tsx` dihapus; diganti `:focus, :focus-visible { outline: none }` tanpa penanda fokus pengganti (pola `.input-field:focus` di `styles.css` tidak diubah). | Keputusan pemilik 2026-11-27 (KC-1, `rencana-fase-25c.md`), mockup `mockup-fase-25c.html` tab T7 pilihan B; **penyimpangan WCAG 2.4.7 disengaja** (mencabut 4.1 / A1) | Pemilik secara eksplisit memilih T7 pilihan B (tanpa penanda fokus sama sekali) setelah diberi tahu bahwa pengguna papan ketik tidak lagi melihat elemen yang sedang fokus (WCAG 2.4.7). Dicatat di §14 dan Lampiran A §11; dijaga `a11y-14-5-a.test.tsx`. Bukti Electron: `docs/status/komparasi/bukti/fase-25c-2/`. |
| 2026-11-27 | 25c.4 Pratinjau berkas dan artefak di tengah (`routes/chat.tsx`, `chat-file-preview-panel.tsx`, `lib/file-preview.ts`, `lib/chat-segments.ts`, `chat-office-preview.tsx`, hapus `chat-artifact-panel.tsx`): panel geser kanan warisan (`sheetOpen`, `ChatArtifactPanel`, teks `"This visual can't be shown."`) dihapus; satu pembuka tunggal `openFilePreview` (berkas dan artefak, siap dipakai ulang 25c.5) selalu membuka modal tengah berbingkai T4 dengan aksi per jenis T5 — PDF (`Page N / M`, `-`, `+`, `Download`, `Open`), Office (`Copy text`, `Download`, `Open in Word`/`Excel`/`PowerPoint`), Markdown (`Preview`/`Source`, `Copy`, `Download`), teks (`Copy`, `Download`), gambar (`zoom%`, `-`, `+`, `Copy`, `Download`), dan artefak (dirender penuh untuk seluruh jenis termasuk `options-card`, `Copy`, `Export`). | §4 (`rounded-xl`, `border-hairline-strong`, `shadow-popover`), §8 (`Button`, `IconButton`, `SegmentedControl`), K4 (`FeatureBoundary`), mockup `mockup-fase-25c.html` tab T5 & bingkai T4 | Memakai komponen bersama tanpa `<button>` mentah dan tanpa `max-w-3xl`. Bukti Electron: `docs/status/komparasi/bukti/fase-25c-4/` (68/68 cek lulus di `light`, `dark`, `tasku-light`, lebar 1280 & 720, tinggi 800 & 600). |
| 2026-11-27 | 25c.5 Session rail (`styles.css`, `inspector/session-rail.tsx`, `inspector/files-card.tsx`, `chat-file-changes.tsx`, `lib/checkpoint-preview.ts`, `routes/chat.tsx`): (1) utilitas `.border-rail` (`1px solid var(--border-strong)`) menggantikan `border-hairline` di `InspectorCard` sehingga bingkai kartu rail tegas di `light`, `dark`, dan `tasku-light`; (2) `FilesCard` "Created by AI" memuat berkas `existed=false` dari `checkpointsApi.list` per percakapan (berbagi cache query dengan `ChatFileChanges` dan menyegarkan otomatis saat giliran selesai tanpa muat ulang) serta memakai `FileTypeIcon`; (3) kartu `Changes` (`variant="card"`) menampilkan daftar berkas inline dengan badge `New`, hitungan `+N`/`−M` (`text-status-success-text`/`text-destructive-text`) di baris dan ringkasan header, serta tombol `Undo all`; klik berkas di `Changes` maupun `Created by AI` membuka modal tengah 25c.4 lewat `openFilePreview` tanpa lagi membuka dialog `File changes` lama dari kartu rail. | §2 (`--border-strong`, `--status-success-text`, `--destructive-text`), §4 (`rounded-xl`), §8 (`Badge`, `Button`, `UnstyledButton`, `FileTypeIcon`), mockup `mockup-fase-25c.html` tab T6 (audit no. 4, 6, 17) | Tidak mengubah backend, tidak mengubah `chat-file-preview-panel.tsx`, dan membiarkan `Processing`/Background tasks tetap untuk 25c.6. Bukti Electron: `docs/status/komparasi/bukti/fase-25c-5/` (24/24 cek lulus di `light`, `dark`, `tasku-light`, lebar 1280 & 720, tinggi 800 & 600). |
| 2026-11-27 | 25c.6 Background tasks (`inspector/files-card.tsx`, `inspector/background-tasks-card.tsx`, `lib/bg-command.ts`, `routes/chat.tsx`, `services/agent/routers/background.py`): (1) bagian `"Processing"` untuk pesan bot yang sedang streaming dihapus dari kartu `Files` (`FilesCard`); (2) rute `GET /api/background/processes?conversation_id=` dan `POST /api/background/processes/{process_id}/stop` (body `{conversation_id}`) mengekspos proses `process_manager` (`kind="shell"`) milik percakapan itu saja dengan penyensoran rahasia pada `command` dan penolakan 404 lintas percakapan; (3) `BackgroundTasksCard` menampilkan proses `run_shell` latar yang berjalan dengan spinner `Loader2` (`motion-safe:animate-spin`), perintah monospace, waktu jalan `tabular-nums`, dan tombol `Button` `secondary`/`sm` `"Stop"`, serta menghilangkannya saat selesai. | §2 (token warna), §4 (`border-rail`, `rounded-xl`), §8 (`Button` secondary `sm`), §10 (kata kerja `"Stop"`, satuan waktu), mockup `mockup-fase-25c.html` tab T6 keadaan latar (audit no. 8) | Memakai router `/api/background` yang sudah dimiliki kartu tanpa mengubah kontrak `GET /api/background` atau skema DB. Bukti Electron: `docs/status/komparasi/bukti/fase-25c-6/`. |
| 2026-11-27 | 25c.9 Audit Fase 25c & persiapan rilis 1.12.1: seluruh irisan 25c.1–25c.8 lolos checklist §13 (dengan penyimpangan WCAG 2.4.7 KC-1 tercatat di §11/§14/A6/A11), audit keamanan 25c.7 & 25c.6 lulus, dan verifikasi Electron nyata pada tiga tema (`light`, `dark`, `tasku-light`) untuk seluruh tab T1–T9 lulus 35/35 cek (0 galat konsol, 0 horizontal scroll). | §13 checklist UI, mockup `mockup-fase-25c.html` T1–T9, `docs/status/audit-fase-25c.md` | Audit baca-saja pasca-merge #780 sebelum rilis 1.12.1; temuan minor (berkas mati 25c.4, placeholder T3, tes jalur resume 25c.7) dicatat untuk tindak lanjut terpisah tanpa mengubah kode produksi. Bukti: `docs/status/komparasi/bukti/fase-25c-9/`. |
| 2026-11-27 | `fix-preview-biner` (irisan 2 backend, keputusan A1): (1) `rollback.diff_for` memperkuat deteksi biner (ekstensi biner dikenal, magic bytes `%PDF-`/PNG/JPEG/ZIP/GIF/RIFF/gzip/SQLite, dan validitas UTF-8 ketat berpotongan aman di batas multibyte) agar PDF tanpa byte NUL tidak lagi dikirim sebagai unified diff; (2) `quality_gate.gated_agentic_stream` mempertahankan artifact efek samping (`file`/`audio`/`image`) lintas pass `repair`, dan `stream_response.py`/`resume_response.py` menyimpan serta menggabungkan `earlier_artifacts` lintas multi-pause; (3) endpoint baca-saja baru `GET /api/checkpoints/{checkpoint_id}/content?conversation_id=` dengan penjagaan penuh 25c.7 (`_resolve`, anti symlink/junction, verifikasi `fstat`/`samestat` + `O_NOFOLLOW`, batas `MAX_UPLOAD_FILE_BYTES`, allowlist MIME, header `nosniff`/`CSP: sandbox`/`no-store`, desktop-only) agar modal pratinjau UI (irisan 3) dapat menampilkan berkas biner checkpoint meski tanpa salinan `ai-generated/`. | Keputusan pemilik 2026-11-27 item 38 (Opsi A1), `docs/status/investigasi-preview-berkas.md` §4 Irisan 2 & §5 | Tidak mengubah `_SHELL_ARTIFACT_EXTENSIONS` maupun batas 10 MB / 5 kartu; pratinjau UI checkpoint memakai endpoint baru pada irisan 3 terpisah. |
| 2026-11-27 | `fix-preview-checkpoint` (irisan 3 UI, keputusan A1 & B1): (1) `openCheckpointInPreview()` mengarahkan berkas pratinjau visual (`pdf`, `image`, `docx`, `xlsx`, `csv`, `pptx`, `audio`, `video`) saat `findMatchingFileArtifact` bernilai `null` ke `FilePreviewModal` memakai `GET /api/checkpoints/{id}/content?conversation_id=` (`downloadCheckpointFile`), dan berkas biner non-visual tidak lagi memanggil `checkpointsApi.diff`; (2) diff berkas teks dari rail `Changes`/`Files` ditampilkan lewat `DiffPreviewModal` khusus (`kind: "diff"`, memakai `ChatDiffView` dengan aksi `Copy` dan `Open` desktop), tanpa `ChatArtifactDocument` maupun toolbar `Download (Markdown/PDF/Word)` dan `Request revision`; (3) `invertRestoreDiff()` membalik header hunk `@@ -old +new @@` selaras dengan tanda baris `+`/`−`. | Keputusan pemilik 2026-11-27 item 38 (Opsi A1 & B1), `docs/status/investigasi-preview-berkas.md` §4 Irisan 3 & §6 | Hanya jalur UI modal pratinjau checkpoint; backend dan batas 10 MB / 5 kartu tidak diubah. |
| 2026-11-28 | 25d.1 Kartu dropdown seragam + ikon mode (`styles.css`, `lib/utils.ts`, `ui/dropdown-menu.tsx`, `ui/select.tsx`, pemanggil dropdown): (1) token baru `--pop`/`--pop-hl` di tiga tema (light `#f2f2f7`/`#e5e5ea`, dark `#111113`/`#26262a`, tasku-light `#e9dfc8`/`#ddd1b6`), `--radius-item: 6px`, dan `--text-micro: 0.625rem` (10 px); (2) gaya kartu dropdown D7 menjadi bawaan primitive `DropdownMenu` tanpa varian — `Content`/`SubContent` latar `bg-pop`, padding 3 px, `shadow-popover`, `wide` = 210 px (dari 250); `Item`/`SubTrigger`/`CheckboxItem`/`RadioItem` padding 5 × 8 px, teks 12 px (`text-footnote`), gap 8 px, radius 6 px (`rounded-item`), ikon 14 px redup (`icon-sm`), sorot `bg-pop-hl`; `Label` 10 px kapital redup (`text-micro uppercase`); `Separator` margin 3 × 4 px; `Shortcut` dan deskripsi 11 px (`text-caption`); (3) daftar `Select`/`Combobox` ikut gaya yang sama (`bg-pop`, `p-[3px]`, baris `px-2 py-[5px] text-footnote rounded-item`, sorot `bg-pop-hl`, deskripsi `text-caption`); (4) override ukuran/padding/latar/ikon per pemanggil dihapus (pengecualian lebar: attach `min-w-[200px]`, mode `w-[236px]`, model `w-72`); (5) menu mode menampilkan ikon `Hand`/`ListOrdered`/`Zap` di kiri tiap pilihan dan centang di kanan pilihan aktif. | Keputusan pemilik 2026-11-27 & 2026-11-28 ("semua kartu dropdown", D2/D3/D7), `docs/design/rencana-fase-25d.md` baris 25d.1, `docs/design/mockup-fase-25d.html` | Menyeragamkan 24 dropdown di 18 berkas serta seluruh daftar `Select` di tiga tema; menu `/` composer menyusul di 38.2, kartu isi (penjelasan istilah, Style dashboard, kalender) tidak termasuk. Bukti Electron: `docs/status/komparasi/bukti/fase-25d-1/`. |
| 2026-11-28 | 25d.2 Composer lipat dan buka (`chat-composer.tsx`, `composer-editor.tsx`, `styles.css`): (1) keadaan `collapsed` (KD-2) aktif bila editor kosong, tanpa lampiran, tidak merekam suara, dan (tidak fokus atau baru saja mengirim); draf atau lampiran selalu menjaga composer tetap besar; (2) tampilan lipat satu strip 44 px (+, placeholder, Mode, Model, Mic, Send/Stop saat streaming) dengan radius seragam 16 px (`rounded-2xl`, KB-10) di main chat, landing, dan side chat (`variant="side"`); (3) klik, fokus keyboard, paste, drop berkas, atau ketikan pertama membuka tanpa kehilangan karakter; (4) setelah kirim composer melipat kembali dengan fokus keyboard tetap di editor; (5) transisi dua arah `grid-template-rows` 0fr ↔ 1fr + `opacity` 180 ms ease-out, mati saat `prefers-reduced-motion` / `data-motion="reduced"`. | Keputusan pemilik 2026-11-27 (KD-2, KB-10, D1), `docs/design/rencana-fase-25d.md` baris 25d.2, `docs/design/mockup-fase-25d.html` tab D1 | Berlaku seragam di main chat, landing, dan side chat; fokus programatik saat mount/pasca-kirim mempertahankan fokus editor untuk ketikan langsung tanpa membuka strip. Bukti Electron: `docs/status/komparasi/bukti/fase-25d-2/`. |
| 2026-11-28 | 25d.7 Audit fase 25d dan persiapan rilis 1.12.3 (hanya dokumen dan versi): audit §13 pada berkas yang berubah di 25d.1–25d.6 tanpa temuan blokir; bukti tiga tema untuk tab D1–D8 di `docs/status/komparasi/bukti/fase-25d-7/`; temuan berperingkat di `docs/status/audit-fase-25d.md` (loose hex lama di `chat-code-block.tsx` dan fallback `chat-office-preview.tsx` dicatat sebagai temuan rendah, tidak diubah). |
| 2026-12-01 | 25d perbaikan R-4 (`styles.css`, `chat-code-block.tsx`, `chat-office-preview.tsx`, `eslint.config.js`, `design-tokens.test.ts`): sorotan baris dan hasil cari pada `chat-code-block.tsx` dipindah ke 6 token semantik `--code-match-*` / `--code-line-highlight-*` di tiga tema (nilai tampilan semula dipertahankan persis); hex cadangan `documentThemeCss()` di `chat-office-preview.tsx` diganti ke warna sistem CSS (`Canvas`/`CanvasText`/`GrayText`); kedua berkas dicabut dari `COLOR_LITERAL_FILES`. | §2 (semua warna dari token), §13 butir 3 (tanpa hex lepas), `docs/status/audit-fase-25d.md` R-4 (disetujui pemilik 2026-12-01 item 48) | Menutup temuan R-4 tanpa perubahan visual yang terlihat di `light`, `dark`, dan `tasku-light`. Bukti Electron: `docs/status/komparasi/bukti/fase-25d-fix-r4/`. |
| 2026-12-01 | `fix-25d-r23` Perbaikan R-2 & R-3 skrip uji Electron (PR #810; `apps/desktop/test/cdp.mjs`, `25d-5b-picker-modal.mjs`, `25d-1-dropdown-interaksi.mjs`, `25d-2-composer-interaksi.mjs`; tanpa perubahan desain atau kode aplikasi): fallback tangkapan layar CDP + jalur keluaran dapat diatur untuk `25d-5b`, serta `waitForPage` (retry start dingin) dan `waitForStableBox` (tunggu animasi selesai + 2 frame stabil) untuk `25d-1` & `25d-2`. | Persetujuan pemilik 2026-12-01 (item 48), `docs/status/audit-fase-25d.md` (R-2, R-3) | Terverifikasi 3 jalan berturut-turut per skrip (`25d-5b` 19/19, `25d-1` 23/23, `25d-2` 19/19); rincian di `docs/status/fase-25d-fix-r23.md`. |
| 2026-12-01 | 25d perbaikan S-1 (`save-menu.tsx`, `use-save-file.ts`, `chat-artifact-image.tsx`, `chat-export-dialog.tsx`, `lib/chat-export.ts`, `inspector/files-card.tsx`): ketiga tombol unduh yang sebelumnya hanya mengunduh lokal kini memakai `SaveMenu`/`SaveMenuItems` bersama (artefak gambar dengan decode `data:` URL tahan CSP, ekspor percakapan Markdown/HTML dengan penutupan dialog pasca-simpan, dan baris unggahan kartu Files); tanpa Drive perilaku unduh lokal tetap. | Keputusan pemilik 2026-12-01 (item 48), `docs/status/audit-fase-25d.md` S-1 | Tanpa perubahan visual atau warna hex baru; bukti Electron 3 tema (25/25 cek, 9 gambar): `docs/status/komparasi/bukti/fase-25d-fix-s1/`. |
| 2026-12-01 | `fix-provider-key-ditolak` (`providers/errors.py`, `provider_router.py`, `key_pool.py`, `secret_store.py`, `provider_admin.py`, `gemini_client.py`, `describe-error.ts`, `answer-retry.ts`, `provider-quick-add.tsx`): pemetaan galat stream dibedakan per penyebab (`provider_rejected` hanya untuk 401/403-key/400-key, `provider_permission_denied` untuk 403 izin/layanan/wilayah, `model_not_found` untuk 404, `provider_bad_request` untuk 400 non-kunci), perbaikan ref kunci Gemini + re-enable `env:` saat rahasia diubah, log diagnostik aman (status HTTP + kode upstream tanpa kunci), serta perbaikan Finish Setup `quick_add` untuk preset `gemini` bawaan dan `role="alert"` Step 3 dipindah ke atas footer agar tidak tersembunyi di bawah daftar panjang. | Persetujuan pemilik 2026-12-01 (item 48 + tambahan Finish Setup), `docs/status/fix-provider-key-ditolak.md` | Tanpa perubahan warna/token baru; bukti Electron 3 tema (13/13 skenario chat + Finish Setup 65 model -> Add 2 models, 16 gambar): `docs/status/komparasi/bukti/fix-provider-key-ditolak/`. |
| 2026-12-01 | `fix-picker-drive-modal` (`apps/desktop/src/main.mjs`, `drive-picker.mjs`, `services/agent/drive_picker.py`, `apps/ui/src/lib/files/google/picker.ts`): audit uji live membuktikan Google Picker di modal Electron selalu meminta Sign-in (tanpa cookie Google) dan Google memblokir login di browser tertanam (RFC 8252); Picker dikembalikan ke jalur resmi browser sistem (ADR §10 D-1 b1) dengan pesan jelas di halaman loopback, dan CSP Picker dipersempit tanpa wildcard `*.google.com` (R-1). | Keputusan pemilik 2026-12-01 (item 48), `docs/status/audit-fase-25d.md` (S-2a, R-1), `docs/ARCHITECTURE.md` §10 | Tanpa perubahan visual UI Works; 19/19 backend, 91/91 desktop, 11/11 UI Drive, skrip `25d-5b-picker-modal.mjs` dihapus + 0 galat CSP R-1; rincian di `docs/status/fix-picker-drive-modal.md`. |
| 2026-12-01 | `fase-25d-audit-pasca` Audit pasca-perbaikan Fase 25d (#805–#814, hanya dokumen): verifikasi keamanan (CSP R-1, `shell.openExternal`, redaksi token/kunci, IPC/preload), kebenaran (pemetaan galat Gemini, `Try again`, field Picker, penghapusan modal 25d.5b, Finish Setup `Add models`), konsistensi UI §13 (token `--code-*`, SaveMenu S-1, i18n Inggris), dan dokumen; hasil bersih siap build ulang `1.12.3` (0 blokir, 4 rekomendasi, 2 catatan). | Perintah pemilik 2026-12-01 (item 48), `docs/status/audit-fase-25d-pasca.md` | Tanpa perubahan kode aplikasi; terverifikasi 173/173 tes backend terkait, 91/91 desktop unit, typecheck & lint UI 0 galat, Vitest terfokus + `test-file-sources` lulus. |
| 2026-12-01 | `fix-25d-rec` Perbaikan REC-1 sampai REC-4 pasca-audit 25d (`services/agent/provider_admin.py`, `test_provider_key_errors.py`, `docs/releases/1.12.3.md`, `docs/PLAN.md`, `docs/status/*`, `docs/design/works-design.md`): selaraskan catatan rilis `1.12.3`, gabungkan baris duplikat 25d di `PLAN.md`, perbaiki `quick_add` preset `gemini` saat baris sudah memiliki `api_key_ref` non-default + tes regresi, dan rapikan status/angka uji dokumen. | Persetujuan pemilik 2026-12-01 (item 48), `docs/status/audit-fase-25d-pasca.md` (REC-1–REC-4) | Tanpa perubahan UI; rincian dan hasil tes di `docs/status/fix-25d-rec.md`. |
| 2026-12-01 | `fix-ci-cloud-runner` (`.github/workflows/ci.yml`, `.github/workflows/keamanan.yml`, `docs/design/ci-tests.md`): migrasi CI dari runner lokal (`CI_RUNNER=self`) ke GitHub cloud runner (`ubuntu-latest` untuk `changes`, `ui`, `ci-ok`, `gitleaks`, `audit`; `windows-latest` untuk `backend` 4 shard dan `desktop`/Electron dengan `TEMP`/`TMP` ke `runner.temp` dan `SPI_SETCLIENTAREAANIMATION` aktif) tanpa batasan timeout/shard buatan dan tanpa perubahan kode aplikasi atau UI. | Keputusan pemilik 2026-12-01 (item 51), `docs/status/fix-ci-cloud-runner.md` | Menghemat menit Windows (2x) pada job non-Windows (`changes`, `ui`, `ci-ok`, `keamanan.yml`) dan mempercepat CI lewat paralelisme 4 shard + pemisahan `ui`/`desktop`; sinyal tunggal `ci-ok` dipertahankan. |
| 2026-12-02 | `fix-model-catalog-cache` (`services/agent/model_catalog.py`, `services/agent/test_model_catalog.py`): membuang entri `_file_cache` untuk `str(target)` di `_atomic_write_json` setelah `os.replace` berhasil + tes regresi deterministik dengan `os.utime` tetap agar tulis berurutan berukuran sama pada tik mtime Windows yang sama tidak mengembalikan cache basi. | Persetujuan pemilik 2026-12-02 (item 54), `docs/status/fix-model-catalog-cache.md` | Tanpa perubahan UI; 12/12 `test_model_catalog` dan 1376/1376 backend shard 2/4 lulus. |
| 2026-12-02 | `fix-telegram-typing-flaky` (`services/agent/test_telegram_progress.py`): mengganti loop 30 tik `asyncio.sleep(0)` pada `test_typing_is_refreshed_while_the_turn_runs` dengan tunggu berbasis kondisi `wait_until` berbatas waktu 5 dtk agar deterministik lintas `asyncio.to_thread` di runner Windows, tanpa mengubah kode produksi. | Persetujuan pemilik 2026-12-02 (item 55), `docs/status/fix-telegram-typing-flaky.md` | Tanpa perubahan UI; 20/20 eksekusi beruntun `test_telegram_progress` dan 1303/1303 backend shard 3/4 lulus. |
| 2026-12-03 | 26.4 UI Always allow / Edit rule (`question-card.tsx`, `rule-panel.tsx`): kartu izin yang boleh dibuatkan aturan (ditentukan pratinjau server) menampilkan Allow / Always allow… / Deny, tanpa "Allow for this chat"; kartu lain tetap Allow once / Allow for this chat / Deny. "Always allow…" membuka panel Edit rule di dalam kartu (pola, segmen This folder / Everywhere, pratinjau Matches, Cancel + satu primary "Save rule and allow"). Simpan gagal membuka panel lagi tanpa Retry. Sesudahnya baris aktivitas "Allowed · Rule saved" dengan tautan ke Approvals & safety; baris ini hanya di memori UI (hilang saat muat ulang). | Mockup `mockup-fase-25-34.html` tab A1, §8, `rencana-fase-25-34.md` 26.4 (menggantikan "tanpa Always" pada K2 dan baris 2026-11-02) | Retry setelah simpan gagal akan mengirim Allow polos, bukan aturan |
| 2026-12-03 | 26c.0 kartu Connect connector/MCP (ADR `docs/ARCHITECTURE.md` §13, mockup `docs/design/mockup-fase-26c.html`): satu kartu per keadaan (`sign_in`, `missing_env`, `approve`, `install`) di chat dan Inbox, berpola `SecretCard`. Tombol utama netral gelap; berhasil dan dibatalkan melipat jadi baris aktivitas; gagal = kalimat tetap per kode + lipatan "Details" berisi kode, dengan Cancel dan Retry (malware tanpa Retry); `install` dua klik dengan ringkasan OSV sebelum "Approve and connect". Teks lengkap di ADR §13.6. | HIG Alerts, Buttons, Disclosure controls; §10 (kartu keputusan di tempat) | Keputusan pemilik 2026-12-03. Persetujuan dan pemasangan hanya lewat klik pemilik; pesan mentah server tidak ditampilkan. |
| 2026-12-03 | Fase 26c.0: pemilik menyetujui ADR §13 dan enam pilihan mockup kartu Connect, dengan koreksi "kartu lebih ramping": padding 12px, jarak 8px, tombol dan field 28px, lebar maksimum 560px (`docs/ARCHITECTURE.md` §13.7). | §4 (spasi grid 4/8; target klik minimum 28px) | Keputusan pemilik 2026-12-03: "menurut saya terlalu besar. kurangi sedikit". |
| 2026-12-08 | Fase 28.0 ⏸ (dokumen saja): mencatat palet Orca Dark monokrom penuh dari Orca `1.4.297` (`client-B8lHIa83.css`), pemetaan lengkap ke token gelap `apps/ui/src/styles.css`, matriks kontras WCAG 2.x terhitung (rumus sRGB/luminansi relatif), daftar 5 pasangan gagal + usulan perbaikan, serta 5 butir "Keputusan untuk pemilik" (`K28-1`–`K28-5`) di §2.1. Tanpa perubahan kode produk; menunggu persetujuan pemilik sebelum 28.1. | §2, Lampiran A A2.2, `docs/design/rencana-fase-27-36.md` §3 G1 & §5 Fase 28 (28.0 ⏸) | Tema terang dan `tasku-light` tidak diubah. Rincian progres: `docs/status/fase-28-0-kontras-wcag.md`. |
| 2026-12-09 | Fase 28.0 (finalisasi keputusan pemilik di §2.1, PR #886, dokumen saja): menetapkan `K28-1` Opsi A (monokrom penuh), `K28-2` Opsi B (`#ff6568`/`#450a0a`, 5.62:1), `K28-3` Opsi A (`#353535`), `K28-4` Opsi A (`#737373`), dan `K28-5` Opsi C (`--tertiary` = `rgba(240, 240, 240, 0.67)`, setara Orca `--chat-hint-mix`, efektif ≈ `#a4a4a4`–`#b2b2b2`, 5.80–7.95:1 di `#0a0a0a`–`#353535`). Melonggarkan larangan lama A2.2 memakai `--tertiary` untuk teks normal khusus tema gelap. | Keputusan pemilik 2026-12-09 (§2.1.4), WCAG 2.x AA (4.5:1 teks normal, 3:1 non-teks) | Acuan tunggal implementasi irisan 28.1 setelah PR #886 merge; tema terang dan `tasku-light` tetap tidak diubah. |
| 2026-12-10 | Fase 31.4 (Settings > Desktop, kartu Dependencies): **[DIPILIH]** tanpa dialog konfirmasi untuk Update, Update all, Apply update, dan Reset to built-in; klik itu tindakan eksplisit, UI tetap mengirim `confirm:true`, hasil tampil inline, `audit_log` tetap mencatat. Pratinjau diff (gutter + tanda +/−) tetap langkah tinjauan Aturan Prompt; Apply nonaktif sampai diff > 20 baris digulir habis. | Keputusan pemilik; §8 (dialog), butir 6 diff dan keamanan tinjauan manusia | Rincian: `docs/status/fase-31-4a-settings-desktop.md` (keputusan 5, 6, 9, 10). |
| 2026-12-10 | Fase 31.4: **[DIPILIH]** progres saat Update/Apply memakai bar INDETERMINATE (`role="progressbar"` tanpa nilai) + label + waktu berjalan, tanpa persen (backend tidak melaporkan kemajuan); gerak hanya `motion-safe`. | §5 Gerak (reduced motion), WCAG | Rincian: `docs/status/fase-31-4a-settings-desktop.md`. |
| 2026-12-10 | Fase 31.4: **[DIPILIH 2026-12-10]** logo Ponytail dan Caveman dipakai apa adanya (ilustrasi wajah/maskot upstream, `ponytail.svg` monokrom `currentColor`, `caveman.svg` berwarna), bukan ikon generik. Lisensi (MIT/Apache-2.0) dan tinjau ulang sebelum rilis publik: `THIRD_PARTY_NOTICES.md`, `apps/ui/src/assets/logos/PROVENANCE.md`. | `docs/contracts/ui-design.md` butir 6 (logo wajib) | Keputusan 7 di `docs/status/fase-31-4a-settings-desktop.md`. |
| 2026-12-10 | Fase 31.5 (menu tray): **[DIPILIH]** Usulan A: baris status "N running · N waiting" atau "Works: idle", Open Works, Waiting for You, Pause Automations (centang) + "Automations: active/paused", "Remote access: on/off" (disembunyikan bila belum diketahui), Close Window, Check for Updates…, Quit. Label hanya teks tetap + angka terverifikasi, tanpa teks data pengguna. | Keputusan pemilik; keamanan label tray | Rincian: `docs/status/fase-31-5-tray.md`. |
| 2026-12-10 | Fase 31.2 (ContextCard): **[DIPILIH]** sembilan keputusan mockup 31.2a, semua mengikuti rekomendasi: urutan kategori tetap sesuai kontrak data; kategori 0 disembunyikan; Attachments hanya bila token > 0; "Compact session" memanggil `onCompact` yang sama dengan "Shorten history"; limit null = hanya daftar + "About NNK tokens"; bar `role="img"` + `aria-label` ringkasan; System tools = `--muted` dan Attachments = `--muted` bergaris diagonal (tanpa token chart baru); baris "N items" teks saja; header ringkas bar kecil tetap. | Keputusan pemilik; §2 token warna, §11 aksesibilitas | Rincian: `docs/status/fase-31-2a-context-card.md`. |
| 2026-12-10 | Fase 31.1 dan 30.8a (data): **[DIPILIH]** Pin catatan Explain disimpan sebagai bendera `pinned` di JSON catatan per pesan (`message_explain_notes.notes`), TANPA migrasi skema; data lama terbaca `pinned: false`. Dan `used_tokens` kini berarti jumlah SEMUA sumber `breakdown` (sistem, tool, riwayat, lampiran, memori; sumber selain riwayat = baseline tanpa pesan baru), bukan lagi riwayat saja. | Keputusan pemilik; kontrak `docs/contracts/backend-db.md` | Rincian: `docs/status/fase-30-8a-pin-backend.md`, `docs/status/fase-31-1-konteks-rincian.md` (keputusan 1A, 2A). Dampak ambang notice 85%: audit 31 S2. |
| 2026-12-10 | Fase 31.10 K4 (pagar token/ukuran; sapuan temuan rendah 29 R1/R3/R4/R6/R9, 30 R7): **[DIPILIH]** (1) ukuran arbitrer literal (`h-[30px]`, `py-[9px]`, `border-t-[0.5px]`, ...) tidak diberi token baru: tiap ukuran yang sengaja dipakai terdaftar di satu daftar pusat `apps/ui/eslint-arbitrary-sizes.js` dengan alasan per entri, aturan lint `works/arbitrary-size` menolak yang tidak terdaftar, tes `arbitrary-sizes.test.ts` menolak entri yatim; (2) semua modal ad hoc berradius 16 px (`rounded-2xl`): `chat-branch-controls`, `key-import-dialog`, `chat-file-preview-panel`, kartu layar penuh `chat-artifact-diagram`, `chat-code-block` (sebelumnya 8/12 px); (3) **offset bawah toast 120 px** bila composer chat ada di halaman (`ui/app-toaster.tsx`, `--offset-bottom`) disahkan sebagai nilai resmi; offset dasar tetap 16 px; (4) tes pemaksa `dialog-description.test.ts` (tiap `Dialog`/`AlertDialog` punya Description; Archive dan Search chats memperoleh Description `sr-only`) dan `size-buttons.test.ts` tidak lagi meloloskan `square` tanpa `size`. `confirm.tsx` tetap punya cadangan `window.confirm` (29 R8 ditunda: empat tes Settings masih menstubnya). | Keputusan pemilik 2026-12-10 (sapuan temuan rendah, `sapuan-temuan-rendah.md`), `audit-fase-29.md` R1/R3/R4/R6/R9, `audit-fase-30.md` R7 | Token ukuran baru menggandakan skala tanpa manfaat; daftar pusat membuat tiap pengecualian terlihat dan bisa ditinjau. Radius 16 memakai token yang sudah ada. Bukti: `docs/design/screenshots/fase-31-10-k4/`. |
| 2026-12-11 | Fase 32.3 (PWA + kartu notifikasi): **[DIPILIH]** kartu "Notifications" tinggal di halaman Settings versi remote (HP) di bawah catatan "Settings are only on the computer", dengan empat keadaan (Off, On, Blocked, Needs install) dan satu tombol sekunder per keadaan; sidebar menampilkan Settings juga di peramban remote supaya kartu terjangkau, dan lapisan latar Settings tidak dirender di remote (menutupi catatan). Lencana "Notifications" (nada good) di baris perangkat Settings > Remote. Tidak ada logo pihak ketiga baru: Apple/iPhone/Android hanya disebut di kalimat. Ikon PWA 192/512 dirender dari `apps/desktop/assets/icon.svg`. |
| 2026-12-22 | 36.0a Settings layar penuh (pola Orca): halaman mengisi seluruh jendela dan menggantikan sidebar; sudut membulat, garis tepi, bayangan, jarak 16 px, overlay, `SettingsBackdrop`, dan tombol X dihapus | Permintaan dan persetujuan mockup oleh pemilik 2026-12-22; `mockup-settings-fullscreen.html` | Mencabut "modal layar penuh" 32.7. Bukti: `docs/design/screenshots/36-0a-settings-fullscreen/` |
| 2026-12-23 | Fase 35.5b (chat Boss dan papan Items): **[DIPILIH]** sidebar Items hanya di chat Boss, lebar 320 px (`ITEMS_RAIL_WIDTH_PX`, sama dengan mockup v3); rail sesi lain tetap 258 px. **[DIGANTIKAN AC-1–AC-7]**: sidebar Items dihapus, panel kanan hanya berisi kartu sesi. Pada 258 px judul dan pilihan terpotong. Pilihan jawaban dan judul kartu yang terbuka membungkus, tidak dipotong. Di bawah 1280 px sidebar menutupi chat. Klik Team membuka pengaturan Team; hanya klik Bot yang memindahkan workspace; panah membuka daftar Bot. | Mockup `docs/design/mockup-tim-bot-suplemen.html` (v3) | Rincian: `docs/status/fase-35-5b-bot-items.md`. |
| 2026-12-23 | Aturan desain baru: Geist menggantikan Inter; judul halaman 24 px di halaman tingkat pertama; kartu K1–K8 (§4.1); latar dan kontras Orca (§2); belum dibaca = tebal + titik biru; kontrol sidebar tanpa garis tepi | Persetujuan pemilik 2026-12-23; `mockup-settings-baru.html`, `mockup-kontras-baru.html`, `mockup-kartu-baru.html` | Pemasangan E1–E6: `pemasangan-desain-baru.md` |
| 2026-12-23 | Activity: satu jendela mengambang, Items digabung dengan label asal (§9) | Persetujuan pemilik 2026-12-23; `mockup-activity-mengambang.html` | Menggantikan sidebar Items `mockup-tim-bot-suplemen.html` K1, K2 |
| 2026-12-23 | E1 terpasang: token latar (`--shell*`, `--chat-*`, `--surface-fill`, `--code-inline-bg`) dan Geist. Tema terang dan `tasku-light`: panel kanan yang menempel menjadi kolom sewarna sidebar, digambar sebagai latar kanvas chat supaya scrollbar chat tetap terlihat; panel yang melayang (jendela sempit) tidak berubah. `--accent-link` gelap `#e5e5e5` dan overlay gelap `.72` dipertahankan (§2.1 K28-1 Opsi A) | §2, `mockup-kontras-baru.html`; keputusan koordinator 2026-12-23 | Bentuk kartu, penempatan judul, dan garis menjorok tetap E2–E3. Bukti: `docs/design/screenshots/desain-e1/` |
| 2026-12-23 | Tema terang dan `tasku-light`: kolom latar dan garis kiri di belakang Session rail **dihapus**; kartu rail langsung di atas kanvas chat, sama seperti tema gelap. Mengganti "panel kanan sewarna sidebar" (baris E1 di atas dan Keputusan 4 di `mockup-kontras-baru.html`) | Revisi pemilik atas PR #1091 | Tanpa warna atau bayangan baru; kartu tetap `--chat-surface` + `--border-strong` (latar kartu tema terang diganti baris berikutnya) |\n| 2026-12-23 | Tema terang: latar kartu Session rail = warna sidebar kiri (`--shell`); sorotan, latar ikon, dan chip di dalamnya `--shell-selected`. Kanvas tetap putih, kolom latar tidak kembali. `tasku-light`, gelap, kontras tinggi, dan composer tidak berubah | Revisi kedua pemilik atas PR #1091 | Satu aturan di `styles.css` (`[data-rail-slot]`), diuji di `design-tokens.test.ts` |
| 2026-12-22 | Fase 35.7b (halaman Bot): **[DIPILIH]** pemilik memutuskan irisan ini hanya notifikasi per Bot. Bagiannya diberi nama "Notifications" (mockup suplemen: "Access & alerts") dan hanya memuat kartu Notifications; tidak ada "Who can ask", kontrol mati, atau "coming soon". Lencana "Inherited from <Team>" tidak dipakai karena Team tidak punya setelan per jenis. |
| 2026-12-23 | Fase 35.7b (susunan halaman Bot): **[DIPILIH]** satu halaman panjang tanpa tab; bagian Automation (35.6c) nanti menjadi kartu di halaman ini, bukan tab. Memory dan History menampilkan 5 baris terbaru dengan "Show all N"/"Show less" (hanya bila lebih dari 5), tanpa gulir sendiri saat terlipat. Pencarian Settings ke bagian Bot saat belum ada Bot terbuka membuka daftar Bot dengan petunjuk. Muat ulang latar yang gagal memberi tanda singkat dengan Retry tanpa menghapus isi. | keputusan pemilik | Menggantikan sub-tab halaman Bot di mockup suplemen |
| 2026-12-23 | 36.0f: pemilih kanal Recents memakai desain D "Garis bawah" (`SegmentedControl` varian `underline`): teks "All" lalu ikon kanal berjarak sama rata, tanpa kotak dan tanpa latar; aktif berwarna teks utama dengan garis bawah 2 px; satu garis tipis di bawah baris. Varian `compact` dihapus | Persetujuan pemilik 2026-12-23; `mockup-pemilih-kanal-recents.html` opsi D | Mencabut keputusan 26.0 (2026-12-03): label per kanal terpotong di sidebar sempit |
| 2026-12-24 | Tanpa tombol tab di seluruh Works: tab dan segmen untuk berpindah halaman dihapus; segmen pemilih nilai menjadi menu pilihan; Source / Preview / Table memakai menu; Tasks satu halaman; kunci API tiap provider di halaman provider; Google menjadi pane Settings sendiri. Tetap: pemilih kanal Recents dan bilah tab workspace. Kode lama diganti bertahap (T1–T6) | Keputusan pemilik 2026-12-24; `mockup-tasks-memory-skills-tanpa-tab.html`, `mockup-settings-tanpa-tab.html` | Mengganti bunyi lama N-3 (segmen boleh untuk nilai dan saringan) dan usul audit navigasi yang mempertahankan segmen Tasks |
| 2026-12-24 | 37.3 dialog percaya folder: folder yang sudah dipercaya berjudul "Trusted folder" tanpa "If you trust it"; hanya bagian tengah dialog yang bergulir, judul dan tombol tetap terlihat | Koreksi koordinator sesudah memeriksa gambar; `mockup-percaya-folder.html` | Bukti: `docs/design/screenshots/fase-37-3-izin-cli/` |
| 2026-12-24 | Berkas Office di tab (34.19): warna asli di atas kertas putih, juga di tema gelap; deretan lembar Excel tetap di bawah tabel sebagai pengecualian N-3; berkas terbuka dalam mode baca dengan tombol Edit | Persetujuan pemilik 2026-12-24; `mockup-office-asli-edit.html` | Belum ada kode; irisan di `rencana-office-asli-edit.md` |
| 2026-12-25 | 34.19d edit Word di tab: tombol Edit, Save, Done; simpan hanya manual (tanpa autosave); spanduk bentrok dengan Reload, Save a copy, Overwrite; dialog Save changes saat tab ditutup; titik "belum disimpan" di tab; Quit menawarkan "Quit without saving" atau "Cancel"; bilah alat editor selalu terang, juga di tema gelap; menu bawaan editor dimatikan. Menunggu persetujuan screenshot pemilik | Syarat §9.7 `uji-pustaka-office-34-19a.md`; `rencana-office-asli-edit.md` | Editor `@docx-editor.dev` hanya untuk mode edit; `.docm` dan berkas bertanda tangan tetap hanya baca. Bukti: `docs/design/screenshots/34-19d/` |
| 2026-12-24 | Resource manager (36.10): tampilan Works dan This PC dipilih lewat sakelar berisi logo Works dan ikon desktop di kepala panel, sebagai pengecualian N-3 | Persetujuan pemilik 2026-12-24; `mockup-resource-manager.html` | Sudah ada: PR #1137, #1145, #1152; irisan di `rencana-resource-manager.md` |
| 2026-12-25 | 36.0h: satu komponen `StatusIcon` menggantikan titik Team dan Bot, lampu percakapan di Recents, titik "bekerja" di tab, dan judul yang memudar; tombol Activity tetap ikon berangka (AC-6) | Persetujuan pemilik 2026-12-23; `mockup-ikon-status-sidebar.html`, `rencana-ikon-status-sidebar.md` | Mencabut judul memudar L7.4 dan kedip lampu N14b-90; aturan di §9 "Ikon status" |
| 2026-12-25 | T6: **pemilih satu nilai = menu pilihan** (`Select`), tidak pernah segmen. Pengecualian yang disetujui: pemilih kanal Recents (garis bawah), deretan lembar Excel, sakelar Works/This PC di Resource manager. Compare versions di jendela sempit menyusun kedua versi ke bawah tanpa tab. Bukan segmen dan tetap: kartu pilihan bergambar, warna avatar, ikon subagent, chip variabel kalkulator, jawaban kuis/pertanyaan, alat gambar side chat | Keputusan pemilik (T6) | Melaksanakan keputusan 2026-12-24 "Tanpa tombol tab" |
| 2026-12-25 | 38.2h **penanda pesan pengguna**: garis kecil di tepi kanan setiap panel chat (maks 20), pratinjau tiga pesan sebelum/sesudah, kaca pembesar "Filter your messages", lompat ke pesan. Di kiri Session rail menempel (garis di `insw+8px` selebar 20 px, pratinjau `insw+28px`; mockup 14 px diubah karena menimpa isi chat 5-7 px pada split dan Session rail terbuka, keputusan koordinator 2026-12-25), di atas composer, tersembunyi bila area chat di bawah 512 px, tanpa saklar Settings. Tanpa cincin fokus: garis yang fokus melebar dan membuka pratinjau. | §11 aksesibilitas; [rencana](rencana-penanda-pesan.md), [mockup](mockup-penanda-pesan.html) | Disetujui pemilik 2026-12-24 (PP-1 sampai PP-4). Perilaku mengikuti Orca. |
| 2026-12-26 | 38.2i: composer 100% di New chat dan di percakapan satu panel; 70% (34.17f) hanya saat dua panel atau lebih tampil; tombol mode pindah ke kanan lampiran, urutan Tab ikut letak (mengganti urutan bar baris 2026-11-10: + · Mode · pengisi · Model · Mic · Send) | Keputusan pemilik 2026-12-26; mockup `mockup-composer-lebar.html` |
| 2026-12-26 | Sidebar kustom: saat ada item tersembunyi, Usage dan Resources masuk menu ⋯ (panel Resources dijangkarkan ke ⋯, titik peringatan memori di ⋯ dan baris menu); tanpa item tersembunyi kaki tetap Settings + Resources. Angka Inbox tetap mengikuti "Show counts" | Keputusan pemilik 2026-12-26; [rencana](rencana-sidebar-kustom.md) SB-14 sampai SB-16 | Satu pintu untuk tombol kaki begitu ⋯ tampil; menutup temuan audit 36.11d F1, F2, F3, F4, F5, F7 |
| 2026-12-29 | 38.2j: lencana status di sudut avatar Team dan Bot kehilangan latar bulatnya; kotak lencana sebesar gambar ikon | Permintaan pemilik 2026-12-29 | Lebih sedikit menutupi avatar; mengubah 36.0h |
| 2026-12-30 | 38.2j: ikon "bekerja" menjadi cincin berputar Orca berwarna hijau, tanpa garis tepi pada lencana | Keputusan pemilik 2026-12-30 | Menggantikan `LoaderCircle` abu 36.0h; kode bentuk dan gerak disalin dari Orca (MIT) |
| 2026-12-30 | 38.2k: ikon "bekerja" menjadi tiga garis tebal bergeser, hijau Works terang dan gelap | Keputusan pemilik 2026-12-30 (Skenario 3); `mockup-ikon-working.html` | Menggantikan cincin Orca 38.2j; kode dan catatan lisensinya dihapus |
| 2026-12-30 | 38.2m, 38.2p: composer radius 28 px dengan Send bulat 36 px; di New chat selalu terbuka, dengan baris pilihan di bawahnya (Select project, Plugins, Skills, This computer); berlaku setelah kodenya merge | Keputusan pemilik 2026-12-30; `mockup-composer-new-chat.html` | Menggantikan radius 16 dan 20 px untuk composer dan lipatan 25d.2 di New chat; percakapan tetap melipat |
| 2026-12-30 | 38.2r: saat composer terlipat, tombol mode hanya ikon (nama di tooltip dan label pembaca layar, warna mode tetap); saran pesan berikutnya tampil redup di kolom kosong dengan lencana Tab (`Tab`, panah kanan, atau klik mengisi kolom, tidak pernah mengirim; `Esc` menutupnya; layar sentuh memakai tombol "Use"); composer terlipat selebar 430 px atau kurang menyembunyikan pemilih model dan mikrofon selama saran tampil; sakelar "Suggest next message" di Settings › Chat; berlaku setelah kodenya merge | Permintaan pemilik 2026-12-30; `mockup-saran-pesan.html` | Mengecualikan aturan label mode selalu terlihat (18.6) hanya untuk keadaan terlipat |
| 2026-12-30 | 38.3 **Popular MCPs**: bagian di puncak halaman Catalog, di atas Recommended; kartu 3 kolom tetap tanpa pemilih, 1 kolom di bawah 768 px; lima entri (GitHub, Google Workspace, Context7, Fetch, Git); tersembunyi saat mencari atau memfilter | Keputusan pemilik 2026-12-30 (letak: koordinator) | Menggantikan menu 3/5/1 dan letak "pane Plugins" mockup D4: isinya hanya lima, lebar halaman sekitar 735 px, dan pane Plugins sudah pindah ke Skills & tools |
| 2026-12-30 | 38.2a: perintah di composer menjadi chip (ikon + nama) hanya di posisi yang dijalankan parser sekarang; mode yang dipilih dari menu menyisakan spasi supaya ikut menjadi chip | Rencana composer-slash-chip disetujui pemilik 2026-12-24; `mockup-composer-slash-chip.html` | Menu, gabungan, dan urutan kirim menyusul di 38.2b; chip pesan terkirim di 38.2c |
| 2026-12-30 | 38.2a: chip perintah ditipiskan dari 24 px menjadi 20 px (ikon 13 px, huruf 14 px) | Permintaan pemilik 2026-12-30 setelah melihat gambar PR #1254 | Menggantikan tinggi 24 px mockup; tinggi baris kotak pesan tidak berubah |
| 2026-12-30 | 36.5 **Activity insights**: satu baris di Usage & budget (sesudah tabel model/alat) membuka halaman sendiri (N-1, jejak `Usage & budget › Activity insights`); periode bawaan 30 hari; batang harian dengan tabel padanan, batang jam dan asal dengan angka tertulis, tabel Bot/Team dan hasil; tanpa biaya, token, atau jumlah persetujuan; "Open Activity" membuka jendela Activity di Chat | Keputusan pemilik 2026-12-30 (susunan B); [mockup](mockup-statistik-aktivitas.html), [rencana](rencana-statistik-aktivitas.md) | Pane tetap pendek; nama dibedakan dari jendela Activity |
| 2026-12-30 | 38.2s: tepi memudar di area gulir side panel dihapus; ukuran baris Team/Bot pilihan pemilik dicoba lalu dikembalikan ke ukuran sebelumnya | Keputusan pemilik setelah melihat gambar PR #1258 | Ukuran pilihan menjadi titik awal "Large" di 38.2t |
