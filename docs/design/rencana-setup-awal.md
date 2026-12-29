# Rencana Set up awal Works

> **Status: DISETUJUI pemilik 2026-12-22** (rencana dan mockup). Belum ada kode fitur. Mockup: [mockup-setup-awal.html](mockup-setup-awal.html).
> Bagian dari Fase 36; memperluas 36.0b dan 36.6 di [rencana-fase-27-36.md](rencana-fase-27-36.md).

## 1. Masalah

Pengguna baru sekarang hanya melihat `SetupBanner` bila belum ada provider siap. Folder, mode izin, notifikasi, bahasa, dan tim harus dicari sendiri di Settings.

Wizard `/setup` lama dihapus 2026-11-15 (`ff75cfdd`, L4.2) karena temuan audit P7.1: khusus Gemini, folder diketik tanpa pemilih, dan sidebar penuh tetap tampil. Rencana ini tidak menghidupkan kode lama itu.

## 2. Acuan Orca

Sumber: `stablyai/orca` @ `e356bd35`, dibaca dari kode, aplikasinya tidak dijalankan.

| Lapis | Berkas Orca | Perilaku yang ditiru |
|---|---|---|
| Wizard | `src/renderer/src/components/onboarding/*`, `src/shared/onboarding/*` | Overlay modal, garis langkah bisa diklik, Kembali/Lanjut, `Ctrl+Enter` (diabaikan saat mengetik), "Atur nanti", konfirmasi lewati, kemajuan tersimpan, langkah terpenuhi dilewati |
| Status | `src/main/persistence/applying-settings/onboarding-normalization.ts` | `flowVersion`, `closedAt`, `outcome`, `lastCompletedStep`; data lama tanpa status dianggap pengguna lama |
| Checklist | `components/setup-guide/*`, `components/feature-wall/setup/*` | Cincin progres di sidebar, daftar kiri dan rincian kanan, membuka langkah pertama yang belum, bisa disembunyikan |
| Tur | `components/contextual-tours/*`, `src/shared/feature-education/contextual-tours/*` | Panel 320 px dekat target, UI tetap bisa diklik, sekali per tur, satu tur informasi per sesi, tidak berjalan saat dialog terbuka |

Sengaja berbeda: bahasa menjadi langkah pertama (Orca hanya tombol di pojok), dan akhir wizard membuka chat (Orca membuka "Add project"). Telemetry dan penawaran bintang GitHub Orca tidak diambil (pagar I5).

## 3. Keputusan

| # | Keputusan | Status |
|---|---|---|
| SA-1 | Tiga lapis: wizard, checklist, tur | Disetujui 2026-12-22 |
| SA-2 | Saat pemilih bahasa muncul, wizard, sidebar, chat, dan Settings sudah diterjemahkan | Disetujui 2026-12-22 |
| SA-3 | Dikerjakan langsung setelah Fase 35, sebelum irisan Fase 36 lainnya | Disetujui 2026-12-22 |
| SA-4 | Checklist di sidebar sampai selesai atau disembunyikan, lalu tetap ada di Settings; menggantikan letak di Diagnostics | Disetujui 2026-12-22 |
| SA-5 | Notifikasi menjadi langkah terakhir dan Tim langkah kelima, supaya langkah wajib di depan dan akhir wizard ringan (urutan akhir Orca) | Disetujui 2026-12-22 |
| SA-6 | Status set up disimpan di backend (`app_settings`), bukan `localStorage`, supaya ikut cadangan | Disetujui 2026-12-22 |
| SA-7 | Full access tidak ditawarkan di wizard; hanya disetel di Settings setelah 31d | Disetujui 2026-12-22 |
| SA-8 | Pulihkan dari berkas cadangan masuk langkah 1 lewat irisan sendiri | Disetujui 2026-12-22 |
| SA-9 | Langkah 2 berisi layanan AI dan agen eksternal, semuanya dengan logo | Permintaan pemilik 2026-12-22 |
| SA-10 | Agen eksternal tidak dihitung sebagai layanan AI: selama Fase 37 dan 40 belum selesai, chat Works tetap memerlukan provider | Disetujui 2026-12-22 |
| SA-11 | Langkah 2 satu halaman panjang yang bisa digulir: agen eksternal, kunci API, model lokal | Permintaan pemilik 2026-12-22 |

## 4. Isi wizard

| # | Langkah | Memakai yang sudah ada | Yang baru |
|---|---|---|---|
| 1 | Bahasa + tema + bahasa jawaban (31e.10) | `lib/appearance.ts`, `response_language` | Kamus dan pemilih 36.0b; tebakan dari bahasa Windows |
| 2 | Sambungkan AI dan agen | `POST /api/providers/probe`, `/quick-add`, `/local/status`, `/local/start`, preset; katalog agen `apps/desktop/src/agent-catalog.mjs`; `ProviderLogo` | Satu halaman gulir: agen eksternal (§4b), kunci API, lalu model lokal; kunci yang belum diuji diperiksa saat Lanjut |
| 3 | Folder kerja | `POST /api/permissions/folders`, `desktop:pick-folder` | — |
| 4 | Mode izin | `work_mode.set_last_mode` (chat baru mewarisi mode terakhir) | Contoh tindakan per mode |
| 5 | Tim pertama | Draf tim 35.6d, templat 35.8b, avatar 35.6f | — |
| 6 | Notifikasi + desktop | `desktop/src/settings.mjs` (`notifications`, `notifySound`, `keepRunningOnClose`, `autostart`) | Notifikasi uji di dalam wizard |

Semua langkah boleh dilewati. Bila AI belum siap setelah wizard, `SetupBanner` tetap tampil.

## 4b. Agen eksternal di langkah 2

Enam agen ditampilkan: Claude Code, Codex, Antigravity, Gemini CLI, Hermes, dan OpenClaw. Agen lain dari katalog tetap ada di menu tab terminal.

| Keadaan | Tampilan | Tindakan |
|---|---|---|
| Belum terpasang | "Belum terpasang" | Buka halaman pemasangan resmi; Works tidak memasang otomatis |
| Terpasang, belum masuk | "Perlu masuk" | Masuk lewat CLI agen itu sendiri di tab terminal; Works tidak meminta atau menyimpan token |
| Siap | "Siap" | Sakelar untuk memakai agen di Works |

- Arti sakelar hari ini: Claude Code bisa menerima tugas kode dari Works; agen lain tampil di menu tab terminal. Setelah Fase 37 (Claude Code, Codex, Antigravity) dan Fase 40 (Hermes, OpenClaw), sakelar yang sama menjadikannya mesin chat, dan teks langkah ini diperbarui di fase itu.
- Status "masuk" hanya ditampilkan untuk agen yang punya cara cek resmi. Agen lain hanya menampilkan "Terpasang".
- Bila agen aktif tetapi layanan AI belum siap, wizard memberi tahu bahwa chat Works belum bisa menjawab.
- Langkah 2 dilewati hanya bila layanan AI sudah siap dan minimal satu agen aktif.

**Logo.** Dipakai dari `apps/ui/src/assets/logos/` lewat `ProviderLogo`. Groq, DeepSeek, Cerebras, Together AI, dan Fireworks AI kini memakai ikon generik; logonya ditambahkan dari lobe-icons (MIT), sumber yang sudah dipakai untuk LM Studio dan Tavily, dengan baris baru di `PROVENANCE.md`.

**Tata letak (SA-11).** Tidak ada tab. Agen eksternal di atas, lalu kunci API, lalu model lokal. Tepi bawah memudar selama masih ada isi di bawahnya. Memilih provider menggulir ke kolom kunci; kunci yang ditolak saat Lanjut juga menggulir ke sana. Checklist membuka langkah ini langsung di bagian yang dituju.

## 5. Checklist

Centang dihitung dari keadaan nyata, bukan dari klik pengguna.

| Kelompok | Tugas | Selesai bila |
|---|---|---|
| Siapkan | Sambungkan AI | `setup_status().ready` |
| Siapkan | Pilih folder kerja | Ada folder diizinkan |
| Siapkan | Buat tim pertama | Ada tim selain Umum |
| Siapkan | Nyalakan notifikasi | Notifikasi hidup dan notifikasi uji pernah dikirim |
| Berikutnya | Kirim pesan pertama | Ada satu jawaban selesai |
| Berikutnya | Pakai Works dari HP | Ada perangkat terpasang, atau Telegram/WhatsApp tersambung |
| Berikutnya | Sambungkan Google | Akun Google tersambung |
| Berikutnya | Impor data browser | Ada catatan impor di `audit_log` |
| Berikutnya | Tambahkan agen coding | Claude Code atau Codex diaktifkan |
| Berikutnya | Jadwalkan satu tugas | Ada jadwal |
| Berikutnya | Buat cadangan | Ada berkas cadangan buatan pengguna |

## 6. Tur

| Tur | Pemicu pertama | Langkah |
|---|---|---|
| Sidebar | Wizard ditutup | Tim, checklist |
| Tab dan split | Tombol tab baru atau split | Tab baru, split |
| Side chat | Side chat dibuka | 1 |
| Kartu izin | Kartu izin pertama | 1 |
| Inbox | Inbox dibuka | 1 |

Tur tidak pernah menutupi tombol Allow/Deny dan tidak mengubah fokus dari kartu izin.

## 7. Irisan

Urutan (setelah 36.0a, Settings layar penuh): `36.0b → 36.0c → 36.6 → 36.6c 🔒 → 36.6c2 🔒 → 36.6d → 36.6e → 36.6f ∥ 36.6g 🔒 → 36.6h`, setelah Fase 35 dan sebelum 36.1. Temuan keamanan masuk audit 36.9.

| Irisan | Isi | Berkas utama | Selesai bila | Uji |
|---|---|---|---|---|
| 36.0b | Fondasi bahasa: kamus, `t()`, pemilih di Appearance, pencarian Settings dua bahasa | `apps/ui/src/i18n/*` *(baru)*, `appearance-section.tsx` | Ganti bahasa berlaku tanpa muat ulang | Vitest: kunci id/en lengkap |
| 36.0c *(baru)* | Terjemahan sidebar, chat, dan Settings (SA-2); boleh dipecah per area | Komponen area itu | Tidak ada teks English tersisa di tiga area saat bahasa Indonesia | Vitest + pemeriksaan teks lepas |
| 36.6 *(diperluas)* | Status set up di `app_settings` + API; checklist di sidebar dan Settings › Mulai di sini | `store/app_settings.py`, `routers/inbox.py`, `components/setup-guide/*` *(baru)* | Centang cocok dengan §5; sembunyi/tampil tersimpan | Python + Vitest |
| 36.6c 🔒 *(baru)* | Kerangka wizard + langkah 1–2: buka/lanjut/lewati, pengguna lama, kunci API | `components/onboarding/*` *(baru)* | Sesuai mockup; kunci tidak masuk log atau status set up | Vitest + Python |
| 36.6c2 🔒 *(baru)* | Bagian agen eksternal di langkah 2 (§4b) + lima logo provider | `components/onboarding/*`, `external_agents.py`, `assets/logos/*`, `provider-logo.tsx` | Tiga keadaan agen benar; setiap provider dan agen yang tampil punya logo; tidak ada token agen yang dibaca | Vitest (provenance) + Python + Electron |
| 36.6d *(baru)* | Langkah 3, 4, dan 6 | `components/onboarding/*` | Pilihan sama dengan nilai di Settings | Vitest + Electron |
| 36.6e *(baru)* | Langkah 5: templat dan draf tim | `components/onboarding/*`, `components/bots/*` | Draf ditinjau sebelum disimpan | Vitest |
| 36.6f *(baru)* | Tur: mesin panel + lima tur §6 | `components/tours/*` *(baru)* | Aturan sekali per tur dan satu per sesi terpenuhi | Vitest + Electron |
| 36.6g 🔒 *(baru)* | Pulihkan dari berkas cadangan luar: dialog di main process, salin ke `backups/`, lalu `restore_bundle` | `apps/desktop/src/*`, `routers/backups.py` | Berkas rusak ditolak; renderer tidak mengirim path bebas | Python + Electron |
| 36.6h *(baru)* | Uji pemasangan bersih: komputer baru, tutup di tengah, pengguna lama, dua bahasa, 720 px | Dokumen | Semua skenario tercatat | Electron oleh worker |

Ketergantungan: 36.6e memerlukan 35.8b. Bila 35.8b belum selesai, langkah 5 hanya menampilkan "Tulis kebutuhan".

## 8. Risiko

- **Pengguna lama melihat wizard.** Bila status belum ada tetapi sudah ada provider, chat, atau folder, set up langsung ditandai selesai dan tur tidak otomatis.
- **Kunci API setelah pemulihan.** Cadangan tidak membawa rahasia (`routers/backups.py`), jadi langkah 2 tetap tampil.
- **Cadangan luar hari ini belum didukung.** API pemulihan hanya menerima nama berkas di folder `backups/`; karena itu 36.6g terpisah dan bertanda keamanan.
- **Terjemahan besar.** 36.0c menyentuh banyak komponen; kerjakan saat tidak ada irisan UI lain yang terbuka.
- **Langkah berubah di versi berikutnya.** `flowVersion` memetakan kemajuan lama; wizard yang sudah ditutup tidak dibuka ulang.

## 9. Tidak termasuk

Telemetry, akun Works, video tur, tur untuk halaman remote di HP, dan pemasangan otomatis Ollama atau CLI.
