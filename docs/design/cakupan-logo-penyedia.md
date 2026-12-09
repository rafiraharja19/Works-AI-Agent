# Cakupan pemakaian logo penyedia (Fase 30.5b)

Dokumen ini mendaftar semua tempat UI yang menampilkan nama penyedia/model dan apakah `ProviderLogo` (`apps/ui/src/components/provider-logo.tsx`) dipasang di sana. Dasar batas: `docs/design/rencana-fase-27-36.md` C1 dan baris 30.5 ("di kiri nama pada mention, kartu, dan heading"), `docs/PLAN.md` Fase 30, kontrak `docs/contracts/ui-design.md`, dan mockup v5.3 di vault (`providerLogo(...)` dipakai di menu model dan kartu penyedia). Tidak ada fitur atau layar baru; hanya penempatan logo pada elemen yang sudah menampilkan nama penyedia. Nomor baris mengacu pada `origin/main` d95a79d1.

## (a) Sudah memakai logo

| # | File:baris | Komponen | Konteks |
|---|---|---|---|
| A1 | `components/model-picker.tsx:120` | `ModelPicker` | Judul grup per penyedia di menu model komposer |
| A2 | `components/settings/providers-section.tsx:243` | `ProvidersSection` | Kartu penyedia di Settings → Models & keys |
| A3 | `components/settings/usage-section.tsx:361` | `UsageSection` | Tabel harian: penyedia di samping id model |
| A4 | `components/inspector/environment-card.tsx:67` | `EnvironmentCard` | Baris model di kartu Environment (inspector) |

## (b) Menampilkan nama penyedia tanpa logo, beserta klasifikasi (c)

| # | File:baris | Elemen | Klasifikasi | Alasan |
|---|---|---|---|---|
| B1 | `components/settings/providers-section.tsx:635` | Judul grup penyedia di daftar model (Settings → Models) | MASUK | Heading nama penyedia; 30.5 menyebut heading. Grup membawa `provider_id`. |
| B2 | `components/settings/keys-section.tsx:263` | Baris penyedia di kartu Keys | MASUK | Kartu nama penyedia; `provider.id` tersedia. |
| B3 | `components/settings/keys-section.tsx:415` | Baris kunci bawaan `gemini_api_key`, `groq_api_key`, `anthropic_api_key` | MASUK | Nama penyedia di kartu kunci; dipetakan ke id penyedia lewat tabel kecil. |
| B4 | `components/settings/key-import-dialog.tsx:165` | Judul dialog "Import {provider} keys" | MASUK | Heading dialog yang memuat nama penyedia. |
| B5 | `components/settings/usage-section.tsx:284` | Ringkasan per model: nama penyedia sebagai `hint` | MASUK | Sama dengan A3 tetapi di ringkasan bulanan; memakai prop `icon` `PaneRow` yang sudah ada. |
| B6 | `components/settings/provider-quick-add.tsx:216` | Daftar preset penyedia (langkah 1 "Add provider") | MASUK | Daftar nama penyedia; id yang tidak dikenal tampil sebagai huruf awal netral. Tinggi baris tidak berubah (ikon 16 px sebaris teks). |
| B7 | `components/settings/provider-quick-add.tsx:232` | Judul langkah "Connect {provider}" | DI LUAR PLAN | Judul sheet berupa string pada API sheet bersama; memasang logo berarti mengubah API komponen sheet. Cukup logo di daftar B6. |
| B8 | `components/settings/local-model-catalog.tsx:826` | Judul kartu "Get Ollama models" | DI LUAR PLAN | `PaneCard.title` bertipe `string`; memasang logo berarti mengubah API `kit.tsx` yang dipakai semua pane. |
| B9 | `components/settings/keys-section.tsx:415` (`tavily_api_key`, `brave_api_key`, `claude_code_oauth_token`) | Layanan pencarian web dan token agen | DI LUAR PLAN | Bukan penyedia model; tidak ada di `KNOWN_PROVIDER_LOGOS`, logo layanan tidak tercakup 30.5 ("Semua penyedia"). |
| B10 | `components/settings/providers-section.tsx:457` | Combobox "Provider" di form tambah/ubah penyedia | TIDAK PERLU | Kontrol form dengan teks pilihan; opsi bukan kartu/heading/mention. |
| B11 | `components/settings/chat-section.tsx:124`, `local-model-catalog.tsx` (kalimat status/catatan), `keys-section.tsx:199,279,295` (konfirmasi, label aksesibilitas), `providers-section.tsx:225,247,272,309` | Nama penyedia di dalam kalimat, tooltip, `aria-label`, konfirmasi | TIDAK PERLU | Teks berjalan atau label aksesibilitas; logo di dalam kalimat tidak berguna. |
| B12 | `components/model-picker.tsx` (tombol pemicu) | Tombol menampilkan nama model saja | TIDAK PERLU | Tidak menampilkan nama penyedia. |

### Tempat yang disebut pemilik tetapi tidak menampilkan nama penyedia

Pencarian (`provider`, `provider_id`, `providerId`, nama penyedia literal) di `components/` dan `routes/` di luar Settings tidak menemukan nama penyedia/model/konektor di: popover mention, chat block, header percakapan, penanda agen di transkrip, Inbox, Tasks, Knowledge, side chat, kartu artefak/sumber. Tidak ada elemen untuk diberi logo; menambahkan nama penyedia di sana berarti fitur baru, jadi TIDAK PERLU. Satu-satunya tempat non-Settings dengan nama penyedia adalah A1 dan A4.

## Ringkasan

- MASUK (diimplementasikan di PR ini): B1–B6.
- DI LUAR PLAN (hanya dicatat): B7, B8, B9.
- TIDAK PERLU: B10–B12 dan semua tempat non-Settings.
