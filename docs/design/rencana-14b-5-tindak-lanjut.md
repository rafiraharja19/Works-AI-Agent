# 14b.5 tindak lanjut audit: N14b-27, N14b-28, N14b-29

Asal: `docs/status/komparasi/14b-5.md` (2026-11-04) dan keputusan pemilik pada hari yang sama. Dokumen ini memuat bukti dan rencana perbaikan; hanya N14b-28 yang sudah dikerjakan.

| Temuan | Keputusan pemilik | Status |
|---|---|---|
| N14b-27 kartu Session rail tidak dibungkus `FeatureBoundary` | Buktikan dengan uji dan buat rencana; hasil harus sama seperti irisan 5b | **Terbukti.** Rencana di §1. Belum dikerjakan |
| N14b-28 Collapse all / Expand all | Kerjakan | **Dikerjakan,** [PR 233](https://github.com/rafiraharja19/Works-AI-Agent/pull/233) (belum di-merge, CI berjalan) |
| N14b-29 Globe, Folder, Export di bilah ikon | Audit dan telusuri; pemilik sudah merencanakannya | **Ditelusuri dan diputuskan.** Temuan di §3; spesifikasi diputuskan pemilik (pakai usulan), rencana kerja di §3; belum dikerjakan |

## 1. N14b-27: kartu Session rail yang melempar galat

### Bukti (diuji 2026-11-04)
Uji komponen dengan komponen asli: `SessionRail` berisi kartu saudara dan `ConnectorsCard`; backend dipalsukan membalas `GET /api/mcp/servers` dengan 200 tetapi `servers` berupa objek, bukan daftar (kontrak melenceng), sehingga `.filter` di kartu melempar saat render. Pembungkus root meniru `errorComponent`. Berkas uji tersimpan di `docs/status/komparasi/bukti/14b-5-n14b-27.test.tsx.txt`.

| Uji | Hasil | Arti |
|---|---|---|
| "BUKTI (keadaan sekarang)": galat satu kartu menjatuhkan thread dan kartu lain | **Lulus** | Masalah nyata: seluruh halaman diganti layar galat root; thread dan kartu saudara hilang |
| "YANG DIINGINKAN (sama dengan 5b)": hanya kartu yang gagal diganti catatan, thread dan kartu lain hidup | **Gagal** (`Unable to find role "alert"`) | Perilaku 5b belum berlaku untuk Session rail |

Tujuh kartu di `routes/chat.tsx` (Environment, Context, Connectors, Sources, Changes, Background tasks, Files) semuanya tanpa pembungkus. Hanya artifact, panel artifact, dan penanda Explain yang dibungkus (`FeatureBoundary`, `components/feature-boundary.tsx`).

### Perilaku yang harus sama dengan 5b
`feature-boundary.test.tsx` menetapkan: bagian yang gagal diganti catatan singkat `role="alert"` dengan teks persis "This part could not be shown."; saudara tetap hidup; `resetKey` yang berubah mencoba render ulang; galat dicatat ke `console.error` dengan label.

### Rencana perbaikan (satu PR kecil, `fase-14b-5-rail-boundary`)
| Langkah | Berkas | Tes |
|---|---|---|
| `SessionRail` membungkus **tiap anak** dengan `FeatureBoundary` (label `rail-card`) memakai `Children.toArray` (anak null dilewati, kunci stabil). Satu tempat menutup ketujuh kartu dan kartu yang kelak ditambahkan | `components/inspector/session-rail.tsx` | Tes pada langkah berikut |
| Prop opsional `resetKey` pada `SessionRail`, diisi `conversationId` dari `routes/chat.tsx`: pindah percakapan mencoba kartu lagi | `session-rail.tsx`, `routes/chat.tsx` | Ganti `resetKey` memulihkan kartu yang gagal |
| Pasang uji bukti sebagai tes tetap (hapus kasus "BUKTI" lama, simpan kasus "YANG DIINGINKAN") dan tambahkan: kartu gagal tidak menghapus kartu lain; catatan memakai teks 5b; `console.error` dipanggil dengan label | `components/inspector/session-rail-boundary.test.tsx` | Merah di keadaan sekarang, hijau sesudah |
| Mutasi tangan: cabut pembungkus; tes harus merah | — | — |
| Dokumen: tutup N14b-27 di `rencana-14b.md` (baris 5b), `status/fase-14b.md`, dan laporan 14b-5 | docs | — |

Tidak termasuk: memperbaiki penyebab galat kartu (mis. validasi bentuk respons `/api/mcp/servers`); pembungkus hanya membatasi dampak.

## 2. N14b-28: Collapse all / Expand all (dikerjakan)
[PR 233](https://github.com/rafiraharja19/Works-AI-Agent/pull/233): dua item di menu ⋯ ("Collapse all activity", "Expand all activity"), dinonaktifkan bila percakapan tidak punya aktivitas. Perintah lewat `lib/activity-collapse.ts` (nomor urut + mode); `ActivityGroup` dan `ActivityRow` menyetel pilihan manual, grup yang berjalan ikut menutup, grup baru sesudah perintah memakai aturan biasa. Typecheck 0 galat, lint 0 galat, `npm test` 868 lulus, build berhasil; mutasi tangan membuat dua tes merah. **Belum diuji di Electron nyata.** Catatan: mockup `#as` meletakkan ikon "Collapse all" juga di header kartu aktivitas; itu belum dikerjakan dan bisa diputuskan terpisah.

## 3. N14b-29: Globe, Folder, Export

### Hasil penelusuran
- **Tidak pernah ada di kode.** Sebelum 14b.5c (`55b4ae7^`), toolbar chat hanya memuat `ChatFileChanges` dan satu tombol "files" (`PanelRightOpen`). Tidak ada ikon Globe, Folder, maupun Export. Setelah 5c, bilah hanya berisi `SessionRailToggle` dan `ConversationMenu`.
- **Hanya urutannya yang tertulis,** di `rencana-14b.md` baris 5c dan `apple-design.md:155`: "toggle, Globe, Folder, Export, ⋯". Tidak ada dokumen di repo (rencana, PLAN, mockup `mockup-14b.html`, audit) yang menjelaskan **apa yang dilakukan** tiap ikon. Pencarian di folder Downloads Anda juga tidak menemukan spesifikasinya. Satu-satunya pemakaian "Globe" lain adalah ikon jenis tool "Ambil URL / browser" di `apple-design.md:233`.
- **Fungsi yang sudah ada dan dapat dipetakan:** kartu Sources (sumber web) dan kartu Files (berkas) di Session rail; Export percakapan lewat `ChatExportDialog` yang kini hanya terjangkau dari menu baris sidebar ("Export conversation", 14b.2b); Export artifact dokumen di `chat-artifact-document.tsx`.

### Keputusan pemilik (2026-11-04): pakai usulan
| Ikon | Fungsi | Pemakai fungsi saat ini |
|---|---|---|
| Globe | Buka rail dan fokus ke kartu **Sources** (sumber web percakapan) | `components/inspector/sources-card.tsx` |
| Folder | Buka rail dan fokus ke kartu **Files** | `components/inspector/files-card.tsx` |
| Export | Buka `ChatExportDialog` untuk percakapan aktif | `components/chat-export-dialog.tsx` (kini hanya dari menu baris sidebar) |

Urutan bilah ikon kanan atas: toggle Session rail, Globe, Folder, Export, ⋯ (sesuai `apple-design.md:155`).

### Rencana kerja (belum dikerjakan; satu PR `fase-14b-5-ikon-toolbar`)
Hal yang tidak ditentukan pemilik saya isi dengan bawaan yang paling kecil risikonya; pemilik boleh mengoreksi di tinjauan PR.

| Langkah | Berkas | Tes |
|---|---|---|
| `InspectorCard` menerima prop `cardId` (atribut `data-rail-card`) dan `forceOpen` oleh sinyal fokus; fungsi `focusRailCard(id)` membuka rail, membuka kartu bila tertutup, menggulirkannya ke tampilan, dan memindahkan fokus ke header kartu | `components/inspector/session-rail.tsx` | Fokus kartu: rail tertutup → terbuka; kartu tertutup → terbuka; fokus di header |
| Tiga `IconButton` di `AppToolbar actions` setelah `SessionRailToggle`, sebelum `ConversationMenu`: Globe (tooltip dan `aria-label` "Sources"), Folder ("Files"), Export ("Export conversation"). Ukuran `sm`, tooltip, urutan tetap | `routes/chat.tsx` | Urutan ikon dan nama aksesibel |
| Globe dan Folder **disembunyikan** bila kartu tujuannya kosong (tanpa sumber web / tanpa berkas); Export dinonaktifkan tanpa percakapan tersimpan atau saat incognito | `routes/chat.tsx` | Tampil/sembunyi menurut data; Export nonaktif tanpa percakapan |
| Export memakai `ChatExportDialog` yang sama dengan sidebar: ekstrak logika `buildConversationExport` + unduh dari `sidebar-recents.tsx` ke fungsi bersama (`lib/conversation-export.ts` bila sudah ada) supaya satu sumber; dialog dibuka dari halaman chat | `sidebar-recents.tsx`, `chat-export-dialog.tsx`, `routes/chat.tsx` | Dialog terbuka; format terpilih menghasilkan unduhan yang sama dengan jalur sidebar |
| Layar sempit (rail melayang di atas isi): klik Globe/Folder membuka rail sebagai overlay dengan latar peredam (perilaku `railOpen && !railDocked` yang ada) | `routes/chat.tsx` | Overlay muncul dan menutup lewat latar |
| Dokumen: `apple-design.md` §3.1 (fungsi tiap ikon), `rencana-14b.md` (tutup N14b-29), `status/fase-14b.md`, laporan 14b-5 | docs | — |

Verifikasi: typecheck, lint, `npm test`, build; Electron nyata terang dan gelap pada lebar 720, 1280, dan 1712 px; klik tiap ikon, Tab/Enter, fokus kembali ke ikon setelah dialog Export ditutup. Mutasi tangan: cabut `focusRailCard` dari Globe; tes harus merah.
