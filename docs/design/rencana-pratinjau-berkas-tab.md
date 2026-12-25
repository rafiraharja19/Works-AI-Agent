# Rencana Pratinjau berkas di tab (34.18)

> **Status: DISETUJUI pemilik 2026-12-23** (rencana dan mockup). Belum ada kode fitur. Mockup: [mockup-pratinjau-berkas-tab.html](mockup-pratinjau-berkas-tab.html).

## 1. Masalah

[ARCHITECTURE.md](../ARCHITECTURE.md) §15.2 menjanjikan tab `file-preview` ("Pratinjau berkas / diff read-only di tab"). Di `main` (`1ae76d6c`) jenis tab, ikon, dan menu "Open file" sudah ada, tetapi isinya masih teks "This tab view will be enabled in a future update." (`workspace-tab-viewport.tsx`). Tidak ada irisan di PLAN yang mengisinya.

Penampil markdown, teks/kode, PDF, gambar, Office, CSV, notebook, dan media sudah ada, tetapi hanya di modal `chat-file-preview-panel.tsx`. Sumbernya hanya berkas chat, `ai-generated/`, dan checkpoint. Berkas biasa di disk belum bisa dibaca untuk pratinjau.

## 2. Acuan Orca

Sumber: `stablyai/orca` @ `2309103a`, dibaca dari kode; aplikasinya tidak dijalankan. Path di bawah relatif ke `src/renderer/src/`.

| Perilaku | Berkas Orca |
|---|---|
| Satu tab sementara (nama miring) per grup; pratinjau berikutnya menggantikannya; klik dua kali menahannya; tab yang disematkan tidak diganti; bisa dimatikan di setelan | `store/slices/editor/tabs/replaceable-preview-tab.ts`, `tabs/editor-preview-tab-setting.ts`, `components/tab-bar/editor-tabs/EditorFileTab.tsx` |
| Bagian atas: path (klik = salin, klik kanan = menu), muat ulang, pilihan tampilan, daftar isi, menu titik tiga (lokasi berkas, Copy Path, Copy Relative Path, Reload from Disk, Word Wrap, Front Matter) | `components/editor/panel/header/*`, `view-mode/EditorViewToggle.tsx` |
| Berubah di disk: tab tanpa suntingan dimuat ulang; tooltip "auto-reload paused" bila pemantau berhenti | `components/editor/external-changes/*` |
| Berkas dihapus: isi terakhir dipertahankan, nama tab dicoret | `external-changes/editor-deleted-file-reload.ts`, `EditorFileTab.tsx` |
| Galat baca: kartu "Unable to load file" dengan Retry | `components/editor/loading/EditorFileLoadErrorView.tsx` |
| Markdown di atas 600 KB tampil sebagai source, dengan pilihan memaksa sampai 1 MB; teks dan biner maksimal 50 MB; biner dikenali dari byte NUL di 8 KB pertama | `src/shared/editor/markdown/rich-markdown-size-limit.ts`, `src/main/filesystem/local-file-io/filesystem-file-content-inspection.ts`, `src/shared/file-preview/binary-buffer.ts` |
| Biner: "Open with default app" | `components/editor/document-media/BinaryFileDefaultAppButton.tsx` |
| Akses: folder terdaftar, atau path absolut yang ditunjuk pengguna; sumber daya dokumen hanya dari folder dokumen itu | `src/main/ipc/filesystem/access/local-file-access-resolution.ts` |

## 3. Keputusan

| # | Keputusan | Status |
|---|---|---|
| PB-1 | Tab hanya untuk membaca. Penyunting, simpan otomatis, dan penyelesaian bentrok Orca tidak diambil | Disetujui 2026-12-23; direvisi 2026-12-24: Word, Excel, dan CSV boleh diedit lewat 34.19 ([rencana-office-asli-edit.md](rencana-office-asli-edit.md)) |
| PB-2 | Tab sementara seperti Orca, bawaan menyala. Klik tautan dan kartu Files memakai tab sementara; Browse dan path yang diketik membuka tab tetap | Disetujui 2026-12-23 |
| PB-3 | Folder kerja dan folder izin terbuka langsung. Berkas di luar itu harus dipilih pemilik lewat dialog Windows. Lebih ketat dari Orca, supaya path dari jawaban AI atau skrip di UI tidak bisa membaca berkas mana pun | Disetujui 2026-12-23 |
| PB-4 | Jalur terlarang dan berkas rahasia (`forbidden_reason`: `.env`, kunci, sertifikat, data Works, profil browser) tidak ditampilkan walau dipilih sendiri. Lebih ketat dari Orca | Disetujui 2026-12-23 |
| PB-5 | Berkas dibaca proses utama Electron; backend hanya memutuskan boleh atau tidak. Tidak ada rute isi berkas baru, dan perangkat remote tidak mendapat fitur ini | Disetujui 2026-12-23 |
| PB-6 | Penampil di modal dipecah menjadi komponen bersama. Modal tetap ada dan mendapat tombol "Open in tab" | Disetujui 2026-12-23 |
| PB-7 | Warna isi mengikuti tema aktif kecuali pemilik memilih lain lewat "Preview theme" (Same as Works, Light, Dark); warna kode tetap mengikuti tema kode pilihan di Settings (jalur `CodeView`) | Disetujui 2026-12-23; diubah 2026-12-24 (34.18e) |

## 4. Perilaku

- **Tampilan:** Markdown = Source, Preview. CSV = Source, Table. Kode dan teks = Source. "Changes" muncul bila agen mengubah berkas itu di percakapan ini (data checkpoint).
- **Bawaan:** Markdown membuka Preview, CSV membuka Table. Tautan dengan nomor baris (`src/a.ts:5`) selalu membuka Source, menggulir ke baris itu, dan menyorotnya.
- **Muat ulang otomatis:** hanya untuk tab yang terlihat; tab lain diperiksa saat dibuka. Posisi gulir dan hasil pencarian dipertahankan.
- **Pintasan saat fokus di tab berkas:** `Ctrl+F` cari, `Enter`/`Shift+Enter` berpindah hasil, `Esc` menutup, `Ctrl+Shift+V` mengganti Preview/Source.
- **Markdown:** tautan relatif membuka tab; tautan web mengikuti aturan 34.8; gambar relatif hanya dari folder dokumen itu; HTML tetap lewat sanitizer yang ada.
- **Setelah restart:** tab berkas dibaca ulang saat dilihat. Berkas pilihan dialog tetap boleh karena catatannya disimpan proses utama, bukan `localStorage`.
- **Tanpa jalur disk** (lampiran, hasil agen): memakai sumber yang ada; menu lokasi berkas disembunyikan.
- **720 px:** label "Add to chat" menjadi ikon; Outline mengambang di atas isi.

## 5. Irisan

Urutan: `34.18a 🔒 → 34.18b-1 → 34.18b-2 → 34.18c → 34.18d`. Tiga irisan yang disetujui dipecah menjadi empat, supaya alat baca tidak bercampur dengan perubahan model tab. 34.18b lalu dipecah menjadi b-1 dan b-2 (pemilik 2026-12-24). 34.18e ditambahkan sesudah 34.18d (pemilik 2026-12-24).

| Irisan | Isi | Berkas utama | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|---|
| 34.18a 🔒 | **Baca dan pantau berkas.** IPC `file:read`, `file:watch`, `file:unwatch`, `file:pick`; keputusan akses dari backend (akar folder + `forbidden_reason`); izin berkas pilihan dialog disimpan proses utama; perbarui §15.2 dan `security-model.md` | `apps/desktop/src/file-preview-ipc.mjs` *(baru)*, `path-ipc.mjs`, `main.mjs`, `preload.cjs`, `apps/ui/src/lib/api.ts`, `services/agent/routers/admin.py` | Berkas di folder kerja terbaca; kasus di §6 ditolak | `units.test.mjs`, pytest, tinjauan keamanan | S-h |
| 34.18b-1 | **Isi tab: teks.** Pecah penampil dari modal; bagian atas, pilihan tampilan (menu, bukan segmen), menu, keadaan memuat/galat/biner/besar/dihapus, muat ulang otomatis; kode, teks, Markdown, CSV | `components/file-preview/*` *(baru)*, `chat-file-preview-panel.tsx`, `workspace-tab-viewport.tsx` | Sesuai mockup; modal tidak berubah perilaku | Vitest, Electron terang + gelap, 1280 dan 720 | S-l |
| 34.18b-2 | **Isi tab: gambar, PDF, Office** (butuh cara baca byte); daftar dan tombol cabut izin berkas pilihan (audit 34.18a T6, butuh IPC baru) | `file-preview-ipc.mjs`, `preload.cjs`, `components/file-preview/*` | Sesuai mockup | Vitest, Electron | S-m |
| 34.18c | **Tab sementara dan pembuka.** `isPreview` di model dan penyimpanan tab; tautan berkas di chat, kartu Files, Changed files, tombol "Open in tab" di modal; loncat ke baris; tampilan Changes | `lib/workspace/{types,model,persistence}.ts`, `workspace-tab-pill.tsx`, `workspace-tab-context-menu.tsx`, `files-card.tsx`, `chat-file-changes.tsx`, `lib/file-preview.ts` | Klik beruntun memakai satu tab; klik dua kali menahannya; tata letak lama tetap terbaca | Vitest, Electron | S-m |
| 34.18d | **Alat baca.** Cari di berkas, Outline, tautan dan gambar relatif di Markdown, front matter, word wrap | `components/file-preview/*`, `code-view.tsx` | Sesuai mockup | Vitest, Electron | S-m |
| 34.18e | **Tema pratinjau.** Submenu radio "Preview theme" di menu tab berkas; `localStorage` `works.filePreviewTheme`, berlaku untuk semua tab berkas; hanya area isi (termasuk Outline dan kotak cari) yang berganti. PDF memakai penampil Chromium dan tidak mengikuti pilihan ini | `components/file-preview/*`, `styles.css`, `lib/use-code-theme.ts` | Bar, menu, sidebar, dan modal chat tidak berubah; isi terbaca di kedua tema | Vitest, Electron | S-l |

Saklar untuk mematikan tab sementara masuk 36.3 (Appearance › Workspace & Tabs).

## 6. Keamanan (34.18a)

| Ancaman | Penanganan |
|---|---|
| UI yang disusupi meminta path sembarang | Proses utama hanya menerima path di dalam akar dari backend atau berkas yang dipilih lewat dialog. Batas (audit 34.18a T1): UI bisa menambah folder izin atau folder kerja lewat API yang sudah ada, jadi akar bisa diperluas tanpa dialog; `forbidden_reason` tetap berlaku |
| Symlink, junction, `..` | Jalur nyata diselesaikan lebih dulu, lalu diperiksa; ukuran dan isi dibaca dari satu handle yang sama |
| UNC, perangkat, nama khusus Windows (`CON`, `NUL`) | Ditolak sebelum berkas disentuh (`validatePath` diperluas untuk nama khusus) |
| Rahasia ikut terbaca atau terkirim | PB-4; "Add to chat" hanya menaruh chip dan tidak mengirim |
| Isi berkas berisi instruksi untuk AI | "Add to chat" tetap dibungkus `<attached_content>` sebagai data (34.10b) |
| Skrip di Markdown, HTML, SVG | Tidak dijalankan; `.html` tampil sebagai Source, SVG lewat elemen gambar |
| Berkas atau pemantau terlalu banyak | Batas 50 MB dan hanya tab terlihat yang dipantau |

## 7. Risiko dan yang belum terverifikasi

- `CodeView` menggambar semua baris sekaligus dan modal memotong teks di 200.000 karakter. 34.18b harus mengukur berkas besar; bila berat, potongan itu dipertahankan dengan tombol "Show more".
- Cara chat sekarang menampilkan path berkas di teks jawaban belum ditelusuri; 34.18c menentukannya di awal.
- Dampak (graphify): `openFilePreview` dipakai lampiran, hasil berkas, kartu Files, checkpoint, dan artefak; `WorkspaceTabViewport` dipakai split view dan halaman chat.

## 8. Tidak termasuk

Penyuntingan (kecuali Word, Excel, dan CSV di 34.19), pohon folder seperti File Explorer Orca, git blame, review notes, ekspor PDF dari tab, dan pratinjau halaman `.html`. Tab "Bot settings" yang juga masih kosong adalah pekerjaan terpisah.
