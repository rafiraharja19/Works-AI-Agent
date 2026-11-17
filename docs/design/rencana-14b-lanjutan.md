# Rencana lanjutan 14b: gerbang §3.6 → rilis 1.10.0 → Fase 14c (1.11.0)

Disetujui pemilik 2026-11-06. Dikerjakan setelah [rencana perbaikan pasca-audit 14b](rencana-perbaikan-pasca-audit-14b.md) selesai (kecuali L0). Status: [docs/status/rencana-14b-lanjutan.md](../status/rencana-14b-lanjutan.md).

> Catatan 2026-11-14: keputusan pemilik P4 ([rencana-p11-2-perbaikan.md](rencana-p11-2-perbaikan.md)) menghapus chip saran di landing. L0.1/L4.1 tidak memuat chip lagi; landing hanya sapaan + composer (dikerjakan 11.2g).

## 1. Context
- Rencana 14b asli (`rencana-14b.md`) menyimpan sub-fase sesudah 9f dalam format lama:
  - irisan besar;
  - kolom "Keputusan akhir" kosong;
  - acuan visual hanya berupa ID temuan.
- Rencana ini menggantinya dengan format rencana pasca-audit:
  - sub-phase kecil untuk Sonnet medium/high;
  - urutan dari fondasi ke permukaan;
  - acuan visual dari mockup;
  - logika backend berurutan;
  - semua keputusan diambil di depan.
- Cakupan:
  - penutupan gerbang §3.6;
  - sisa 14b sampai rilis **1.10.0**;
  - Fase **14c** (item yang ditunda ke setelah 1.10.0) sampai rilis **1.11.0**.
- Dikerjakan **setelah** rencana pasca-audit selesai (P11 lulus), kecuali tahap L0 (mockup), yang boleh mulai lebih awal karena hanya mengubah dokumen.

## 2. Aturan kerja
Sama persis dengan bagian berikut di `rencana-perbaikan-pasca-audit-14b.md`; tidak diulang di sini:
- "Aturan kerja tiap sub-phase";
- "Peta warna mockup → Works";
- alat gerbang 1.2;
- lembar spesifikasi 0.5.

Tambahan:
1. Id sub-phase rencana ini berawalan `L` (contoh L3.2). Branch `fase-14b-l<id>-<slug>`.
2. Tiap permukaan yang belum ada di mockup digambar dulu di L0 dan disetujui pemilik sebelum sub-phase UI-nya jalan. Sesudah L0, lembar spesifikasi dibangun ulang dengan `scripts/mockup-spec.mjs`.
3. Isi rencana lama yang sudah dikerjakan rencana pasca-audit tidak dikerjakan lagi (lihat bagian 4).
4. Komponen dan konstanta dari P4 pasca-audit wajib dipakai: hairline, radius 8, IconButton, Switch, Menu, Segmented, kartu rail, motion 4.7, skala z 4.8.

## 3. Keputusan pemilik (2026-11-06)
| # | Topik | Keputusan |
|---|---|---|
| L1 | Fokus dan hover | Ikut mockup: fokus keyboard 2px `--border-accent` offset 2; hover = latar abu; tekan = 0,98. O3 dicabut |
| L2 | Side chat | Panel kanan 380px + Expand 640px (mockup) sebagai bawaan. Menu tata letak (kiri/kanan/atas/bawah, Fill, Split, mengapung) tetap. Jendela OS (10c PR 2) tetap direncanakan, dengan tinjauan keamanan |
| L3 | Pasca 1.10.0 | Satu Fase 14c, rilis 1.11.0, urut fondasi: AS-40, AS-39, AS-43, AS-44, AS-41, AS-42, AS-38 |
| L4 | Fondasi | Motion (8a), skala z + composer-muted (19a/19b), PathPicker (14a) pindah ke P4/3.9 pasca-audit |
| L5 | Permukaan tanpa mockup | Digambar dulu di mockup (L0), lalu pemilik menyetujui screenshot |
| L6 | Kolom "Keputusan akhir" tabel R0 | Bila mockup mengaturnya, mockup yang dipakai. Bila tidak, "usulan gabungan" dijadikan keputusan (tabel 6), dan pemilik menyetujuinya bersama rencana ini |
| L7 | Notifikasi | Mengikuti K14: Inbox untuk keputusan, Notifications untuk preferensi. Butir 11c "Notifications digabung ke Inbox" diganti |
| L8 | AS-45 s.d. AS-48 | Tetap tidak dikerjakan (arsitektur makro), hanya dicatat |

## 4. Peta rencana lama → rencana ini
| Rencana lama | Nasib |
|---|---|
| §3.6 gerbang audit pemilik | Ditutup oleh pasca-audit P11.2 (demo + uji ulang pemilik). Temuan baru dari demo itu menjadi sub-phase L-G (bagian L-G) |
| 14b.3a–3c | L4.1–L4.3 |
| 14b.4a, 4b, 4c, 4d | Sudah di pasca-audit 8.1–8.3 (modal, pane, Developer, Remembers, switch luar folder) |
| 14b.4e | L3.1 (bersama ikon subagen) |
| 14b.4f, 4g, 4h | L3.2, L3.3, L3.4 |
| 14b.4 Export (N14b-29) | L3.15 |
| 14b.13a, 13b | Komponen L2.1, L2.2; pemakaian L3.5 |
| 14b.13c | L4.8 |
| 14b.13d, 13e, 13f | L3.6, L3.7, L3.8 |
| 14b.14a | Pasca-audit 3.9 (A4); pemakaian lanjutan L3.13 |
| 14b.14b–14g | L3.9–L3.14 (14g PromptDialog sudah terpenuhi, tidak diulang) |
| 14b.11a, 11b, 11d, 11e | L4.4–L4.7 |
| 14b.11c | Pasca-audit 8.4/8.5 (L7) |
| 14b.15a, 15b | Pasca-audit 6.6 (kartu + sorotan baris Agent) |
| 14b.15c, N14b-14, N14b-5 | L1.1, L1.2, L2.9, L5.2 |
| 14b.12a–12f | L2.5–L2.8, L6.1–L6.5 |
| 14b.7a, 7b | L2.10, L7.1 |
| 14b.8a | Pasca-audit 4.7 (A2) |
| 14b.8b, 8c | L7.2, L7.3 |
| 14b.10c PR 2 (jendela OS) | L1.6, L5.5 |
| 14b.10c PR 3 (Chapters) | Pasca-audit 3.4/7.7; ekspor bab di L3.15 |
| 14b.10d | L1.7, L5.6 |
| 14b.18 | L8.5–L8.8 (paling akhir sebelum rilis) |
| 14b.19a, 19b | Pasca-audit 4.8 (A3) |
| 14b.19c, 19d, 19e, N14b-35 | L8.1–L8.4 |
| 14b.20 | Seluruhnya di pasca-audit P3/P5/P6. O2 (buka berkas dari kartu Output) di L5.7 |
| 14b.R + N14b-8/9 | L9 |
| §14.2 butir 4 (AS-38 s.d. 44) | L10 (Fase 14c) |

## 5. Tahap dan sub-phase

### L0 — Mockup permukaan yang belum ada (dokumen saja; boleh mulai lebih awal)
Pola visual untuk semua gambar baru mengikuti seksi mockup yang ada:
- modal `settings` (`.card/.ch/.r/.tg/.chip/.note/.warn/.toast`);
- `inbox` (`.item/.lst/.ln/.seg/.chips/.pill`);
- `sidebar-kanal`.

Tiap sub-phase L0 menambah satu seksi baru di `mockup-14b.html` dengan tombol `.ctl` per keadaan, dan render terang + gelap. Setelah itu pemilik menyetujui screenshot. Model: Sonnet medium.

- **L0.1 `landing`**:
  - sapaan di tengah (h1 26/600);
  - composer di tengah (`.cmp` radius 20, lebar `--chat-column-width`) yang turun ke bawah saat pesan pertama (hanya posisi vertikal, 250ms `--ease-standard`, lebar tetap);
  - chip saran h 32 radius 8;
  - keadaan "tanpa kunci": kartu peringatan (L0.4) dengan tombol "Open Models & keys";
  - halaman `#/pair` kosong: langkah "Open Settings › Remote on your computer" + tombol Back.
- **L0.2 `settings-lanjutan`**: tambahan pane di modal Settings.
  - "Search settings" di atas nav (input 30px, hasil berupa baris `.it` dengan sorotan `--bg-accent` 1,5 dtk di target);
  - ToolList: grup per sumber terlipat; subgrup Read-only / Write; nama ber-ellipsis + tooltip; kontrol per grup; hitungan "3 of 113 selected" 12px muted; tinggi maks 60%;
  - daftar MCP ringkas (nama, titik status 7px, satu pill) + filter chips Connected / Needs sign-in / Error / Pending;
  - dialog Configure (satu baris berlabel per variabel, input rahasia, pill Set/Missing, Remove, "Add variable…" di Advanced);
  - daftar kunci (nama, "…abcd" mono, menu ⋯ Replace/Remove, "Add key…");
  - daftar urutan model (pegangan seret, Space ambil/lepas, panah pindah) + Combobox tambah dengan filter Free/Paid/Vision;
  - pembuat aturan (baris aturan dengan pilihan Allow/Ask/Deny, "Command starts with/contains/exactly", pratinjau kecocokan);
  - penanda belum disimpan + dialog "Leave without saving?";
  - pemilih ikon subagen: kisi 10×5 ikon 28px + 5 tint semantik;
  - Settings › Chat "Tool activity" Collapsed/Expanded.
- **L0.3 `halaman`**:
  - halaman Skills & tools (tab Installed / Catalog / Waiting / Sources, memakai ListToolbar);
  - baris Catalog satu baris (URL/SHA hanya di detail) + filter;
  - Knowledge (Memory + Skills & tools; form "Add…" terlipat);
  - Tasks (segmented: Scheduled, Reminders, Workflows, Activity; maksimal 5 segmen; Audit log hanya di Developer mode).
  - Lanjutkan pola seksi `inbox` (Skills & tools, Activity, Workflows).
- **L0.4 `keadaan`**:
  - kartu peringatan tunggal (pola `.status` chat-changes: hairline danger/warning, radius 10, padding 8px 12px, 13px, tombol 12px) dalam tiga penempatan:
    - kotak di bawah jawaban (≤ 3 baris + Retry);
    - toast (`.toast`);
    - banner "backend offline" di atas kolom chat;
  - halaman 404 (ikon, satu kalimat, "Go to Chat");
  - skeleton riwayat dan pembukaan percakapan;
  - satu Spinner;
  - EmptyState (ikon 30px `--surface-1`, kalimat 13px, aksi);
  - keadaan gagal gambar/artifact;
  - DockHint (strip tunggal K1).
- **L0.5 `splash`**:
  - loader logo W (path dari `apps/desktop/assets/icon.svg`): rotateY + lompat + bayangan, 6 bingkai statis + deskripsi waktu;
  - reduced motion = pulse;
  - splash Electron terang/gelap dengan fade ke UI.
- **L0.6 `side-chat-tata-letak`**:
  - menu tata letak tab (kiri/kanan/atas/bawah, Fill, Split, mengapung) memakai `.menu` 250px;
  - tiap posisi digambar dengan gaya v3 (tab 30px, panel `--surface-2`, hairline);
  - tombol Expand 640px;
  - item "Open in window" (jendela OS).
- **L0.7 `export`**: dialog Export percakapan (format Markdown/PDF/HTML, pilihan "Use chapters as headings", rentang pesan), memakai pola modal kecil 480px.
- **L0.8 Lembar spesifikasi** (Haiku medium): jalankan ulang `scripts/mockup-spec.mjs`; commit hasilnya.

**Titik berhenti L0:** pemilik menyetujui L0.1–L0.7.

### L-G — Revisi gerbang §3.6
Bila uji ulang pemilik di pasca-audit P11.2 menemukan temuan baru:
- main chat menulisnya sebagai sub-phase L-G.n dengan format yang sama;
- pemilik menyetujui;
- dikerjakan sebelum L1.

Tanpa temuan, gerbang §3.6 dinyatakan tertutup di `rencana-14b.md` §3.6 dan PLAN.

### L1 — Fondasi backend dan desktop

#### L1.1 Identitas subagen (N14b-14, backend) — Sonnet high
- **Berkas:** `store/subagents.py`, sumber daftar ikon tunggal (berkas JSON bersama UI di `apps/ui/src/lib/subagent-icons.json`, dibaca backend), `ensure_defaults`, tes.
- **Logika:**
  1. Daftar 50 nama ikon Tabler garis (yang sudah dipakai app diutamakan) dan 5 tint semantik (`accent`, `pro`, `warning`, `success`, `neutral`).
  2. Validasi field `icon` dan `tint` terhadap daftar itu.
  3. Pemetaan bawaan per peran untuk 30 profil bawaan diterapkan lewat `ensure_defaults`, hanya bila nilainya masih `bot`/`neutral` (pilihan pemilik tidak ditimpa).
  4. Profil buatan pemilik memakai bawaan `bot`/`neutral`.
- **Selesai bila:** tes validasi; 30 profil di DB sementara mendapat ikon yang berbeda dari bawaan sesuai peran.

#### L1.2 Keadaan sesi dari server (N14b-5) — Sonnet high
- **Berkas:** router baru, store terkait, tes.
- **Logika:**
  1. Sesi memetakan sumber lima data yang hilang setelah muat ulang (subagen, tugas latar, todos, goal, preferensi tersimpan). Untuk tiap data dicatat tabel/endpoint mana yang sudah menyimpannya, ditulis di PR.
  2. Endpoint `GET /api/conversations/{id}/session-state` menggabungkan data yang sudah tersimpan di server.
  3. Data yang hanya hidup di klien (tanpa tabel) → **titik berhenti**: sesi menulis usulan skema, dan pemilik memutuskan migrasinya.
- **Selesai bila:** tes endpoint; muat ulang di demo memulihkan data yang sudah ada di server.

#### L1.3 Field `task` di frame `subagent_activity` (keputusan tabel 6 baris 87) — Sonnet medium
- **Logika:** tambahkan judul tugas (maks 120 karakter, dipotong) ke frame dan ke event run yang tersimpan (0067). UI lama mengabaikan field tak dikenal.
- **Selesai bila:** tes frame.

#### L1.4 Kode galat terstruktur (12a, baris 84/44) — Sonnet medium
- **Logika:** pastikan backend mengirim `code` stabil pada kasus `budget_exceeded`, `interrupted`, `timeout`, `provider_unavailable`, `rate_limited`. Sesi menginventaris kode yang sudah ada, menambah yang belum, dan mendokumentasikan semuanya di `services/agent/docs`.
- **Selesai bila:** tes per kode.

#### L1.5 Notifikasi OS satu jalur (12f) — Sonnet medium
- **Berkas:** `apps/desktop/src/notifications.mjs`, `waiting-count.mjs`, `lib/chat-notifications.ts`.
- **Logika:** Web Notification dihapus. Semua notifikasi lewat IPC Electron. Badge taskbar = jumlah item Inbox terbuka. Preferensi diambil dari pane Notifications (pasca-audit P9).
- **Selesai bila:** `units.test.mjs`.

#### L1.6 IPC jendela side chat (10c-5) — Sonnet high
- **Logika:** IPC `side-chat:open-window`, `set-on-top`, `send-to-main`. Argumen hanya id tab (divalidasi format). Rute `side-chat-window`. Tab kembali ke panel saat jendela ditutup.
- **Titik berhenti:** tinjauan keamanan IPC oleh pemilik.
- **Selesai bila:** `units.test.mjs` dan `e2e.mjs`.

#### L1.7 WebAppFrame Electron (10d-1, 10d-2) — Sonnet high
Logika seperti rencana lama 10d. Urutannya:
1. tes merah dulu;
2. dokumen iframe `app://works/webapp-frame.html` dengan CSP sendiri;
3. `postMessage`;
4. `sandbox="allow-scripts"` tanpa `allow-same-origin`;
5. header CSP remote disamakan.
- **Titik berhenti:** tinjauan keamanan ulang.

(Nomor L1.8–L1.11 sengaja kosong: dicadangkan untuk kebutuhan backend yang ditemukan L2–L7.)

### L2 — Komponen dasar
Satu komponen per sub-phase, dengan tes unit dan aksesibilitas. Model: Sonnet medium.

- **L2.1 ListToolbar** (13a, acuan L0.2/L0.3): input "Search …" selebar daftar, menu filter/urut (komponen Menu 4.4), hitungan 12px muted.
- **L2.2 ToolList** (13b, acuan L0.2):
  - deskripsi dari `lib/tool-descriptions.ts` (baru);
  - nama 120 karakter ber-ellipsis;
  - tes cari/filter/tinggi.
- **L2.3 ReorderList** (14d, acuan L0.2):
  - seret + keyboard (Space ambil, panah pindah, Space lepas, Esc batal);
  - simpan otomatis + toast Undo;
  - pengumuman `aria-live`.
- **L2.4 Simpan otomatis dan penjaga** (14f): `lib/use-dirty.ts`; toggle tersimpan otomatis; Save hanya untuk teks panjang; penjaga saat meninggalkan pane/modal; tombol primary nonaktif disertai alasan.
- **L2.5 Kartu peringatan + DockHint** (12/45, acuan L0.4):
  - satu komponen diturunkan dari `ChatStreamStatus`, dengan tiga penempatan;
  - DockHint = strip tunggal K1 untuk pemberitahuan ringan;
  - kartu hanya untuk peringatan yang butuh tindakan.
- **L2.6 Skeleton, Spinner, EmptyState, keadaan gagal** (12e, acuan L0.4).
- **L2.7 `describeError` + `errorFrom` 422** (12a, 12b):
  - satu peta `code` → judul + saran, dipakai toast dan kotak galat;
  - 422 `detail[]` per kolom;
  - jatuh ke kode mentah bila tak dikenal.
- **L2.8 Toaster** (12c): tema dan token; durasi 4 dtk (Undo 5 dtk); hanya galat + Undo (O1/O2).
- **L2.9 SubagentAvatar** (15c, acuan seksi `subagen` `.av`): 22px radius 6, tint dari L1.1; animasi "bekerja" (`.run` berdenyut 1,4 dtk) mati saat reduced motion.
- **L2.10 Logo loader** (7a, acuan L0.5):
  - `components/ui/logo-loader.tsx`;
  - path W sebagai konstanta + tes kesamaan dengan `icon.svg`;
  - `role="status"`;
  - hanya untuk muat halaman penuh.

### L3 — Settings
Berurutan, berkas pane berbeda. Model: Sonnet medium, kecuali disebut lain.

- **L3.1 Pemilih ikon/tint subagen** (4e + N14b-14, acuan L0.2): di dialog New/Edit profile; memakai L1.1 dan L2.9.
- **L3.2 Alias dan section tak dikenal** (4f): `?section=keys` dan `mod+shift+o` dihapus; section tak dikenal → pane pertama dengan URL dinormalkan.
- **L3.3 Nama ramah** (4g):
  - kapabilitas model berupa daftar terstruktur;
  - ID mentah (`model_id`, `provider_id`, `env:`, ID MCP/subagen/plugin, `worktree_id`) diganti nama ramah;
  - ID asli hanya di detail.
- **L3.4 Tool activity Collapsed/Expanded** (4h, acuan L0.2): disimpan di `app_settings`; mengatur keadaan awal accordion activity (pasca-audit 7.1).
- **L3.5 Pakai ToolList** di Subagents dan Developer › Tools (13b).
- **L3.6 Daftar MCP + filter** (13d): detail di sheet.
- **L3.7 Cari/filter daftar** (13e): Skills, Plugins, aturan Approvals, Browser sites, Vault, Webhooks, Tool hooks (bila > 10 baris), Tasks. Satu sub-phase per 2–3 daftar bila berkasnya berbeda: L3.7a, L3.7b, L3.7c.
- **L3.8 Search settings** (13f): `lib/settings-index.ts` (indeks label pane/kartu/opsi), melompat ke target, lalu menyorot.
- **L3.9 Dialog Configure MCP** (14b, acuan L0.2): tombol disembunyikan bila server tidak butuh env. **Sonnet high** (rahasia).
- **L3.10 Daftar kunci** (14c): ref `env:` hanya di Developer mode. **Sonnet high**.
- **L3.11 Urutan model + Combobox** (14d): memakai L2.3; "No price set" bisa ditindaklanjuti; "Order by cost" di ⋯.
- **L3.12 Pembuat aturan izin** (14e): aturan diubah menjadi regex (tes tabel); regex mentah hanya di mode lanjutan. **Sonnet high**.
- **L3.13 Pakai simpan otomatis dan PathPicker** di pane terkait (14f, 14a): Access, Plugins, Skills, Developer, folder izin job, impor agent. Pecah per 3 pane: L3.13a, L3.13b.
- **L3.14 Navigasi pane panjang** (14g): navigasi dalam pane/kartu terlipat; hint tidak diulang; lencana Read only netral.
- **L3.15 Dialog Export** (N14b-29, acuan L0.7): `lib/chat-export.ts`; chapters (pasca-audit 3.4) menjadi heading; item Export di menu ⋯ (K13).

### L4 — Halaman

- **L4.1 Landing** (3a, acuan L0.1):
  - `chat-landing-state.tsx`, `chat-suggestions.tsx`;
  - kartu "Can help/Limits" dan catatan monospace dihapus;
  - transisi composer memakai konstanta 4.7.
  - **Selesai bila:** snapshot terang/gelap; reduced motion tanpa animasi.
- **L4.2 Hapus wizard setup** (3b):
  - hapus `/setup`, `setup-page.tsx`, `lib/setup-flag.ts`;
  - `index.tsx` selalu ke `/chat`;
  - SetupBanner memakai kartu L2.5.
  - **Selesai bila:** tanpa kunci → banner tampil (tes).
- **L4.3 Pair kosong** (3c).
- **L4.4 Skills & tools** (11a, acuan L0.3): menggantikan Developer › Tools, Knowledge › Skills, Settings › Plugins & skills, dan Knowledge › Catalog. Tautan lama dialihkan. **Sonnet high** (banyak berkas): pecah L4.4a (kerangka + tab Installed), L4.4b (Catalog/Waiting/Sources).
- **L4.5 Form MCP satu tempat** (11b): hanya di Connectors.
- **L4.6 Knowledge** (11d): Memory + Skills & tools; tab Search dihapus.
- **L4.7 Tasks** (11e):
  - Activity memuat run subagen dan agent coding;
  - editor langkah workflow dan detail audit terstruktur.
  - Pecah L4.7a (segmen + Activity), L4.7b (editor workflow + audit).
- **L4.8 Catalog ringkas** (13c).
  - **Selesai bila:** 143 item di seed (L9.1 menambah katalog ke seed lebih awal bila perlu); halaman < 3 viewport.

### L5 — Chat lanjutan

- **L5.1 Ringkasan giliran** (keputusan tabel 6 baris 92):
  - "Worked for Ns" saja bila grup aktivitas ada;
  - token dan biaya di tooltip `.usage` action row (pasca-audit 7.5), dengan "$0" + "Price not set for this model" bila `cost_usd` NULL;
  - durasi dari angka backend.
- **L5.2 Pulihkan keadaan sesi** (N14b-5): UI membaca L1.2 saat percakapan dibuka.
- **L5.3 Baris delegasi menampilkan "Profil · tugas"** (memakai L1.3) dan avatar L2.9.
- **L5.4 Menu tata letak side chat** (L2, acuan L0.6): menyesuaikan visual menu dan posisi lain ke gaya v3, tanpa mengubah perilaku.
- **L5.5 Jendela OS side chat** (memakai L1.6; acuan L0.6 "Open in window"): composer varian side.
- **L5.6 WebAppFrame UI** (memakai L1.7).
  - **Uji:** widget interaktif berjalan di Electron terang/gelap; `fetch` keluar gagal.
- **L5.7 Buka berkas dari kartu Output** (O2): memakai IPC `openFolder`/`openPath` pasca-audit 3.9; hanya jalur di dalam folder kerja atau folder izin.

### L6 — Keadaan, galat, notifikasi

- **L6.1 NotFound + `errorComponent` per route** (12d): percakapan tak dikenal → landing, dan parameter `c` dibersihkan.
- **L6.2 Pakai skeleton, EmptyState, banner offline** (12e):
  - "Reconnecting…" hanya sebagai baris aktivitas giliran yang putus;
  - banner offline hanya bila backend tak terjangkau di luar giliran;
  - keduanya tidak tampil bersamaan.
- **L6.3 Kotak galat chat** memakai `describeError`: judul mengikuti penyebab; timeout "Took longer than 15 min" + Retry.
- **L6.4 Peringatan Auto ke `app_settings`** (baris 45 Auto): baca `works.auto-mode-warned` sekali, tulis lewat endpoint B3d, lalu hapus kuncinya. Tanpa migrasi.
- **L6.5 Umpan balik perintah slash lewat DockHint** (baris 56): `/model`, `/goal`, `/learn`, `/bg` tanpa argumen dan `/compact` yang sibuk; tanpa toast.

### L7 — Splash, motion, kinerja

- **L7.1 Splash Electron** (7b, acuan L0.5):
  - `theme.mjs`, `csp.mjs`;
  - SVG inline + keyframe;
  - CSP aman;
  - fade tanpa kilatan.
  - **Uji:** `units.test.mjs` `splashHtml`; build `win-unpacked`.
- **L7.2 Sapuan motion** (8b): semua animasi memakai konstanta 4.7 dan menghormati reduced motion. `rg transition-all` = 0. Daftar animasi diambil dari mockup.
- **L7.3 Virtualisasi thread** (8c):
  - tinggi terukur per jenis pesan, termasuk accordion activity;
  - skenario `long-300` < 5.000 node DOM;
  - uji gulir 300 pesan di build produksi.
  - **Sonnet high.**
- **L7.4 Animasi pudar judul saat menunggu input** (baris 90): konstanta di `lib/motion.ts`, `motion-safe`; reduced motion = penanda statis.

### L8 — Kebersihan (paling akhir sebelum rilis)

- **L8.1 Pesan lint radius dan komentar font** (19c).
- **L8.2 Skenario sapuan `kontras-render`** (19e).
- **L8.3 Tautan markdown tema gelap memakai token `accent-link`** (N14b-35). **Selesai bila:** kontras ≥ 4,5:1.
- **L8.4 Penutup dokumen token + koreksi laporan 14b.6** (19d).
- **L8.5–L8.8 Perataan i18n** (18a–18d, `rencana-14b-18-perataan-i18n.md`):
  - L8.5 persiapan + potret teks;
  - L8.6a–e codemod, lima PR per kelompok folder (berurutan);
  - L8.7 kasus tangan;
  - L8.8 hapus lapisan + lint + bandingkan potret.
  - **Selesai bila:** potret teks sebelum dan sesudah identik.

### L9 — Rilis 1.10.0
- **L9.1 Bukti merah N14b-8 dan seed katalog N14b-9**: reproduksi merah-lalu-hijau untuk M6.1, S7.1, P3.2, atau ditutup dengan alasan tertulis; ±143 item katalog masuk seed.
- **L9.2 Sapuan penuh** `--scope all`: semua lebar, tema, skala, `--fullscreen`. **Selesai bila:** `ui-sweep-known.json` kosong; bukti tersimpan di `docs/status/komparasi/bukti/`.
- **L9.3 Ulang semua uji manual Electron** (daftar gabungan dari tiap sub-phase): semua lulus atau tercatat sebagai tindak lanjut yang disetujui pemilik.
- **L9.4 Versi dan penerbitan**: CHANGELOG, prosedur PLAN §7.2, penerbitan R2 (izin tetap).
  - **Titik berhenti:** konfirmasi auto-update oleh pemilik.
- **L9.5 Penutup**: status audit (semua ID → DIPERBAIKI + PR), `docs/status/fase-14b.md` selesai, memori proyek.
  - **L9.5b Pembersihan disk C dan D** (permintaan pemilik 2026-11-16): inventaris dulu, hapus kemudian. Daftar kandidat dengan ukuran ke `docs/status/l9-5-bersih.md`: worktree selesai di `.claude/worktrees/` dan `D:\VSCode\Works-*`, folder data uji `works-ui-sweep-*` dan sejenisnya di Temp, `node_modules`/`.venv`/build/`out` milik worktree yang sudah dihapus, cache build. **Disk C: tidak ada berkas yang dihapus tanpa izin pemilik per kandidat.** Disk D: hanya kandidat yang aman menurut aturan worktree di `CLAUDE.md`; sisanya ditanyakan. Worktree dilepas dengan `git worktree remove` tanpa `--force`. Tidak menyentuh DB nyata, kunci API, `D:\VSCode\TaskuBuddyWebDevelopment`, checkout utama, maupun folder terkunci (dilaporkan saja).
  - **L9.5c Pembersihan branch repo**: daftar branch lokal dan remote di `docs/status/l9-5-bersih.md` beserta status (sudah merge ke `main`, PR tertutup/terbuka, dipakai worktree, commit belum di-push). Hapus hanya branch yang sudah merge ke `main`, tanpa PR terbuka, tidak dipakai worktree, dan tanpa commit unik. Penghapusan branch remote hanya setelah pemilik menyetujui daftarnya. `main` dan branch integrasi yang masih aktif tidak disentuh; tanpa force push.
  - **Selesai bila:** laporan ruang yang dibebaskan (C dan D) dan daftar branch terhapus/tersisa tercatat; semua yang tersisa punya alasan.
- **L9.6 Perbaikan bug kecil pasca-1.10.0** (laporan pemilik 2026-11-17, dikerjakan nanti; satu worktree per bug). Tiap bug: audit akar dulu (catat ke `docs/status/keputusan-l8/l9-6.md`), lalu perbaikan + tes, lalu uji Electron nyata (terang dan gelap).
  - **L9.6a Kanal asal chat Telegram/WhatsApp.** Gejala: chat yang dimulai dari Telegram atau WhatsApp masuk filter Recents "Desktop", bukan "Telegram"/"WhatsApp". Bahan: `conversations.origin_channel` (migrasi 0063) diisi dari `run_context.current_origin_channel()` saat percakapan dibuat (`conversations.py`, `store/chat_data.create_conversation`). Dugaan: gateway Telegram/WhatsApp membuat percakapan sebelum konteks run berkanal terpasang, sehingga jatuh ke bawaan `desktop`. Audit: telusuri jalur pembuatan percakapan di gateway Telegram, WhatsApp, dan email; cek apakah filter UI memakai `?channel=` dengan benar. Perbaikan: isi `origin_channel` eksplisit dari gateway. Data lama yang salah diisi ulang dari peta `telegram_conversations` / `whatsapp_conversations` (seperti isi ulang 0063) lewat migrasi baru, hanya baris `desktop` yang ada di peta. Tes backend untuk tiap kanal. Bukan perubahan UI.
  - **L9.6b Ikon taskbar masih Electron.** Gejala: ikon Works di taskbar Windows tampil logo Electron (dengan lencana merah). Bahan: `apps/desktop/src/main.mjs` (`iconPath` = `assets/icon.png`, `setAppUserModelId("com.works.desktop")`), `electron-builder.yml` (`icon: assets/icon.ico`). Audit: ikon di exe terpasang (resource `Works.exe`), ikon shortcut Start/taskbar, kecocokan AppUserModelId shortcut dengan aplikasi, dan apakah lencana/overlay (`setOverlayIcon`) menimpa ikon. Perbaikan menyentuh tampilan; hasil ditunjukkan ke pemilik sebelum merge.
  - **L9.6c Dialog "Approve MCP server?" meluap** (laporan pemilik 2026-11-17). Gejala: perintah panjang tanpa spasi (`docker run ... ghcr.io/...@sha256:...`) keluar dari kartu dialog di halaman MCP; teks Risk mengulang perintah yang sama. Bahan: `apps/ui/src/components/settings/access-section.tsx`, kemungkinan juga baris server MCP di belakang dialog (teks "Needs sign-in" tertumpuk). Audit: semua tempat yang menampilkan perintah/command panjang di halaman MCP. Perbaikan: perintah dalam blok kode monospace yang bisa dibungkus (`overflow-wrap: anywhere`) atau digulir di dalam kartu; teks Risk tidak mengulang perintah. Perubahan UI: pilihan tampilan ditanyakan ke pemilik, hasil ditunjukkan sebelum merge.
  - **Selesai bila:** chat baru dari Telegram/WhatsApp masuk filter yang benar dan data lama terkoreksi; taskbar menampilkan ikon Works pada aplikasi terpasang; dialog MCP tidak meluap di semua lebar; masuk rilis perbaikan berikutnya.

### L10 — Fase 14c, rilis 1.11.0 (L3)

> **Dipindah 2026-11-17** ke [rencana-fase-22.md](rencana-fase-22.md) §5 "14c" (irisan 14c-0 sampai 14c-9; 14c-9 = revisi pemilik 2026-11-17, baris aksi jawaban terakhir hanya saat hover). Isi di bawah hanya arsip; sumber pelaksanaan ada di sana.
Urutan dari fondasi ke permukaan. Model: Sonnet high, kecuali disebut lain.

#### L10.1 AS-40 Stop yang membunuh proses
- **Berkas:** `executor.py`, worker subagen, tes.
- **Logika:**
  1. Simpan handle proses per run.
  2. Saat `cancel_event`, matikan pohon proses Windows (`taskkill /T /F` lewat `subprocess` tanpa shell, atau Job Object), dengan batas 5 dtk.
  3. Worker subagen memeriksa `cancel_event` di antara langkah.
  4. Kartu `cancelled` kembali berbunyi "Stopped" (teks sementara 9b dihapus).
- **Uji:** perintah `ping -t` mati < 5 dtk; subagen berhenti.

#### L10.2 AS-39 Output tool mengalir
- **Logika:**
  1. Baca pipa bertahap (thread pembaca per stream).
  2. Gabungkan output tiap 50ms menjadi frame `tool_output` chunk, maksimal 8 KB per frame.
  3. Total tetap dibatasi seperti sekarang.
  4. Hasil akhir disimpan seperti sekarang.
  5. UI menambahkan chunk ke `.out` kartu activity.
- **Uji:** frame berurutan; batas.

#### L10.3 AS-43 Biaya per tool call
- **Logika:** tabel baru pencatatan per panggilan provider (migrasi; nomornya ditentukan saat itu) berisi run, giliran, tool, token, biaya. Agregat harian tetap. Tooltip `.usage` dan Usage menampilkan rincian.
- **Titik berhenti:** skema disetujui pemilik.

#### L10.4 AS-44 Izin kedaluwarsa proaktif
- **Logika:** penjadwal pembersih `pending_tool_calls` (interval 30 dtk). Saat kedaluwarsa, kirim pesan "not run" ke kanal asal; kartu menjadi Expired.
- **Uji:** waktu dipalsukan.

#### L10.5 AS-41 Retry per langkah
- **Logika:** checkpoint per langkah tool. Tombol Retry di kartu galat menjalankan ulang langkah yang sama dengan argumen yang sama, lewat izin yang sama (tier tidak naik).
- **Titik berhenti:** bila loop model tidak bisa dilanjutkan dari checkpoint tanpa perubahan arsitektur, sesi melapor.

#### L10.6 AS-42 Steer
- **Logika:** kanal masuk ke loop yang sedang berjalan. Arahan disisipkan setelah tool berikutnya selesai, dicatat sebagai pesan user bertanda `steer`. Tersedia lewat composer saat giliran berjalan.
- **Acuan visual:** gambar dulu di mockup (L0-14c.1) sebelum UI.

#### L10.7 AS-38 Progres di Telegram/WhatsApp
- **Logika:**
  1. Gateway pindah ke streaming.
  2. Satu gelembung progres disunting di tempat (batas laju per platform: Telegram 1 edit/dtk, WhatsApp mengikuti batas API yang dipakai).
  3. `typing` diperbarui.
  4. Tingkat detail per kanal di pane Notifications/Remote.
- Pecah L10.7a Telegram, L10.7b WhatsApp.

#### L10.8 Rilis 1.11.0
Seperti L9.2–L9.5, dengan cakupan 14c.

## 6. Keputusan tabel R0 (L6)
| Baris | Keputusan |
|---|---|
| 14b.3 / 43 lebar landing | Landing memakai `--chat-column-width`; hanya posisi vertikal yang beranimasi |
| 14b.3 / SetupBanner | Memakai kartu peringatan L2.5; tombol membuka Settings › Models & keys |
| 14b.3 / urutan 3b vs 12 | Kartu peringatan dibuat lebih dulu di L2.5, jadi L4.2 langsung memakainya (konflik urutan hilang) |
| 14b.10c / 46 hover | Ikut mockup: aksi tampil saat hover dan fokus, dan selalu di jawaban terakhir (`.msg.last .acts`) |
| 14b.10c / menu ⋯ jawaban | Satu menu More di action row berisi Read aloud, Fork, dan aksi lain. Chapters lewat tombol Pin (pasca-audit 7.5/7.7) |
| 14b.10c / Pin as chapter | Tombol di action row (pasca-audit 7.5) |
| 14b.10c / 46+N14b-12+16+92 | L5.1 |
| 14b.15 / 88 ikon | `SubagentAvatar` menggantikan `Bot` per profil; `Bot` hanya cadangan; `Layers` untuk tugas latar tetap |
| 14b.15 / 87 | Judul tugas di kartu rail; baris delegasi "Profil · tugas" lewat field `task` (L1.3) |
| 14b.12 / 45 vs K9 | Satu kartu peringatan, tiga penempatan K9 (L2.5) |
| 14b.12 / 45 Auto | L6.4 |
| 14b.12 / 61 | Satu komponen keadaan gagal (L2.6) |
| 14b.12 / 84 | L1.4 + L2.7 |
| 14b.12 / 56 | DockHint (L6.5); aturan "tanpa toast sukses/info" tetap |
| 14b.12 / 83 | Satu titik panggil `describeError` |
| 14b.12 / 44 timeout | L6.3 |
| 14b.12 / 86 | L6.2 |
| 14b.12 / K1 vs DockHint | DockHint = strip tunggal K1; kartu hanya untuk peringatan yang butuh tindakan; K1 di `apple-design.md` diperbarui di L2.5 |
| 14b.8 / 90 | L7.4 |
| 14b.R / 57 | Bukti sapuan di `docs/status/komparasi/bukti/` (L9.2) |
| 14b.18 / 94 | Tanpa kerja; ikut potret teks L8.5 |
| 14b.19 / 40 | Pemeriksa token pasca-audit 4.8 |
| 14b.20 / semua baris | Diputuskan lewat K9–K12 dan K16 pasca-audit. Menu OS Side chat (temuan R0 ID 67) tetap ada lewat registri G2 |

## 7. Ketergantungan
- Rencana pasca-audit P11 → L-G → L1.
- L0 boleh paralel dengan pasca-audit, karena hanya mengubah dokumen mockup. Sub-phase L0 berurutan (berkas mockup sama).
- L0 (disetujui) → L2–L7 yang memakainya.
- L1.1 → L2.9 → L3.1, L5.3.
- L1.2 → L5.2.
- L1.3 → L5.3.
- L1.4 → L2.7 → L6.3.
- L1.6 → L5.5.
- L1.7 → L5.6.
- L2.x → L3–L6.
- L8.5–L8.8 setelah semua sub-phase UI lain merge.
- L9 → L10 → L10.8.
- Lajur paralel:
  - A Settings: L3.x berurutan per pane.
  - B Halaman: L4.x.
  - C Chat: L5.x.
  - D Backend/desktop: L1.x, L10.x.
  - Paling banyak 3 sesi Electron bersamaan.

## 8. Verifikasi
- Sama dengan rencana pasca-audit, ditambah:
  - tinjauan keamanan pemilik untuk L1.6, L1.7, L3.9, L3.10, L3.12, L10.1, L10.3;
  - uji kinerja L7.3 di build produksi;
  - uji auto-update di L9.4 dan L10.8.
