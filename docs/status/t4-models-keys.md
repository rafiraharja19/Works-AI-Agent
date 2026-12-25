# T4: Models & keys tanpa tab dan pane Google

Branch `t4-models-keys` (sudah di-merge dengan `origin/main`). Butir 1 (+ hapus kunci) dan butir 2 selesai. Sesi 2 berhenti sesudah butir 2 karena compact pertama. Sesi 3 di bawah.

## Selesai

**Butir 1, halaman provider.** `/settings?section=models&provider=<id>`, jejak `Settings › Models & keys › <nama>`, Esc naik satu tingkat.
- Isi: kartu API keys (`ProviderKeysRow` selalu terbuka, ganti kunci per baris, impor, reset, hapus), model provider itu (baris akordeon yang sama), katalog Ollama (hanya halaman Ollama), pengaturan provider (`ProviderForm` tertanam, tombol LM Studio), lalu Remove paling bawah dengan konfirmasi (tidak untuk provider bawaan).
- Baris daftar Providers kini membuka halaman; tombol Edit dan menu ⋯ di daftar pindah ke halaman. `ProviderSheet` tinggal untuk Add provider.
- Ganti kunci memakai `PUT /api/secrets/{nama}` yang sudah ada (`env:NAMA` dan `secret:nama` membaca rahasia GUI yang sama). Vault tidak diubah.

**Hapus provider juga menghapus kuncinya** (`673ea7ff`). UI memakai `DELETE /api/secrets/{nama}` yang sudah ada, hanya untuk kunci tersimpan yang tidak dibaca provider lain; bila dipakai bersama, kunci tetap dan teks konfirmasi menyebutnya. Gagal menghapus kunci = toast bahwa kunci masih ada di Other keys. Vault tidak diubah.

**Butir 2, satu halaman** (`5fa453a9`).
- Segmented "Models and keys" dihapus. Urutan: Roles, Providers, Models, katalog Ollama (bila ada), Other keys, Model catalog, Google.
- "Other keys" hanya kunci yang tidak dibaca provider mana pun; kunci provider ada di halaman provider.
- Alamat lama: `section=keys` dan `seg=keys` menjadi `?section=models&at=keys`; `seg=google` menjadi `at=google`; `seg=pm|roles` dibuang. `at=` menggulir ke bagiannya.
- Tautan masuk diperbarui: `sources-card`, `external-agents-section`, `email-card`, `setup-banner`, teks `ProviderForm`. Indeks Search settings tidak lagi memakai segmen dan tidak mengindeks kartu halaman provider.
- Verifikasi: Vitest `components/settings`, `components/inspector`, `routes`, `settings-index`, a11y, `text-sweep`, `design-tokens` lulus; typecheck bersih; eslint 0 error.

## Sesi 3

- Pane Google sendiri (`section=google`, grup Models, ikon kunci, badge New 1.13); `at=google` dan `seg=google` dialihkan; isi `GoogleSection` tidak diubah (`7ae7f6ee`).
- `radio-group.tsx` memakai `border-emphasis`; teks "API keys tab" di `access-section.tsx` diganti.
- Gerbang lokal: Vitest 1063/1063 (routes, settings, ui, inspector, text-sweep, primary-buttons, design-tokens, a11y), typecheck bersih, eslint 0 error, build UI exit 0.
- Sisa: screenshot Electron, `ci-ok` di PR. JANGAN merge.

## Beda dari mockup (perlu dicatat di PR)

- Model tetap akordeon; halaman model, halaman role, halaman per kunci, dan halaman "Add provider" belum dibuat (kunci diisi di barisnya, Add provider tetap dialog tiga langkah).
- Kartu "Provider settings" memuat semua kolom form lama (ID, Type, Base URL, referensi kunci, rotasi, batas harian); mockup tidak menggambarnya.
- Judul kartu peran tetap "Roles"; katalog Ollama tetap di halaman daftar.
- Other keys juga menampilkan kunci AI bawaan yang belum dipakai provider (Groq, Anthropic) dan form "Add key" di balik Advanced, supaya fungsi lama tidak hilang.
- Pane Google: isi kartu lama dipertahankan (judul kartu, tombol "Save client" di dalam kartu, kartu Checklist), tanpa judul dan subjudul pane "Google / Sign-in and Drive…" (pane lain juga tidak punya).
- Cek "kunci dipakai bersama" hanya melihat provider: kunci yang juga dirujuk server MCP ikut terhapus saat provider dihapus.


## Sesi 4: koreksi sebelum merge (berhenti karena compact kedua)

**Selesai di kode** (satu commit "lima koreksi"):
1. Jarak antarkelompok: pembungkus `div` di sekitar kartu dibuang, `id` pindah ke `PaneCard`. Diukur di Electron (1280 dan 720): semua jarak 40 px.
2. Pane Google memakai `inputClass` (bergaris `border-emphasis`).
3. `bg-surface` dibuang dari kepala grup kartu Models dan baris Import keys / Reset cooldowns.
4. Kartu kunci tanpa kunci menulis "No key" (tes di `providers-keys.test.tsx`, merah dulu).
5. Baris daftar Providers memakai `ChevronRight`.

**Belum: revisi pemilik "garis pemisah kartu".** Isi pesannya: pemisah horizontal di kartu harus menjorok kiri-kanan (works-design.md §4.1 K1) di semua kartu Models & keys, halaman provider, dan pane Google (Roles, Models, Model catalog, API keys, Models from provider, Provider settings, Google sign-in, Google Drive, Checklist); perbaiki di komponen baris bersama bila penyebabnya di sana; tambah tes yang menolak pemisah penuh; sorot hover tetap selebar kartu; potongan gambar diperbesar kartu Other keys dan Providers di dua tema disimpan sebagai `models-garis.png`. Pantau CI paling sering 3 menit sekali (kuota GitHub API).

Keadaan:
- Penyebab bukan `Row` bersama (sudah `mx-5`), melainkan baris tulisan tangan `border-t-[0.5px] border-border px-3.5` di `providers-section.tsx`, `keys-section.tsx`, dan `local-model-catalog.tsx`.
- Rencana: ekspor `CARD_LINE = "mx-5 border-t border-border"` dari `components/kit.tsx`, ganti `border-t-[0.5px] border-border px-3.5`, sejajarkan isi tak bergaris ke `px-5`/`mx-5`, buang `bg-surface` di baris itu. Baris tombol: hover selebar kartu lewat pembungkus `card-link` dengan `UnstyledButton` sebagai anak langsung (`styles.css`). Footer `ProviderForm` di dialog tetap penuh (K5).
- Tes sudah ditulis dan **merah**, sementara `describe.skip`: helper `apps/ui/src/test/card-lines.ts`, blok "card separators are inset (K1)" di `models-keys-pane.test.tsx` dan `local-model-catalog.test.tsx`. Buang `.skip` dulu. Tes halaman daftar masih gagal mencari tombol "Advanced" (bukan karena garis): perbaiki langkah tesnya.
- Ukuran di Electron sebelum perbaikan (jarak garis kiri/kanan, px): kebanyakan kartu 1/1; kartu Providers sudah 21/21, padahal pemilik melaporkannya penuh. Periksa dengan potongan gambar diperbesar dan laporkan apa adanya.

Sesudah revisi: gerbang (Vitest `routes`, `components/settings`, `components/ui`, `settings-index`, `design-tokens`, `text-sweep`, `primary-buttons`, `a11y`; typecheck; eslint; build UI), ambil ulang gambar, perbarui `models-gelap.png` dan `models-terang.png` (yang ada sudah usang), buat `models-garis.png`, hapus baris "1 key" di badan PR #1126, push, kawal `ci-ok`. JANGAN merge.

Alat (di luar repo): `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/alat/`.
- `shots.mjs <outdir>`: jalankan dengan `NO_PROXY=127.0.0.1,localhost` sesudah `npm run build`; data dan kunci palsu di `WORKS_DATA_DIR` sementara; mencetak baris `measure` (jarak garis dan antarkelompok) serta potongan `*-garis-*.png`.
- `python -I gabung.py <shotsdir> <out.png> dark|light`: menyusun lembar.
- `body.md`: badan PR saat ini.

## Sesi 5: garis pemisah kartu selesai

- `CARD_LINE` dan `CardButton` di `components/kit.tsx`; baris tulisan tangan di `providers-section.tsx`, `keys-section.tsx`, dan `local-model-catalog.tsx` memakainya. `Row` bersama dan pane Google sudah menjorok.
- Tes "card separators are inset (K1)" aktif lagi; langkah "Advanced" gagal karena tiruan `GET /api/secrets` tidak ada.
- `origin/main` digabung. Vitest terfokus 977/977, typecheck lulus, eslint 0 galat (14 peringatan `react-refresh`), build UI lulus.
- Electron (gelap dan terang): semua garis terukur 21/21 px (border 1 px + 20 px), jarak antarkelompok 40 px, tanpa gulir horizontal. Sorot hover tidak diukur di Electron.
- Gambar di `chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/`: `models-gelap.png`, `models-terang.png`, `models-garis.png`.
- Sisa: persetujuan gambar dan merge oleh pemilik.
- CI pertama (`26219577`) merah: `pane-card.test.tsx` mencocokkan daftar selektor hover K2. Selektor tambahan dipindah ke aturan CSS sendiri; 21 berkas tes pembaca `styles.css` 396/396.
