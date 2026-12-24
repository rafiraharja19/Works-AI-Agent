# T4: Models & keys tanpa tab dan pane Google

Branch `t4-models-keys` (sudah di-merge dengan `origin/main`). Butir 1 (+ hapus kunci) dan butir 2 selesai. Sesi 2 berhenti sesudah butir 2 karena compact pertama. Belum ada PR, CI, build UI, atau Electron.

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

## Sisa

- Butir 3: pane Google sendiri. Pindahkan `GoogleSection` dari bawah halaman Models (ditandai `shortcut:` di `providers-section.tsx`), alihkan `at=google` dan `seg=google` ke `section=google` (`routes/settings.tsx`), perbarui `email-card.tsx` dan teks di `lib/describe-error.ts`, `lib/settings-index.ts` (`SOURCE_PANE` `google-section`), tes urutan pane di `routes/settings-panes.test.tsx`.
- Butir 4: `components/ui/radio-group.tsx` garis tepi `border-emphasis`.
- Butir 5: gerbang penuh (termasuk build UI), PR ke `main` dengan daftar beda di bawah, kawal `ci-ok`. JANGAN merge.
- Sesi 3: Electron dan screenshot. Skrip lama `apps/desktop/test/22-2r-*.mjs` dan `22-2d-*.mjs` memakai radiogroup "Models and keys" dan tombol Edit.
- `access-section.tsx` masih menyebut "API keys tab" (wilayah worker lain): ganti sesudah PR mereka masuk.

## Beda dari mockup (perlu dicatat di PR)

- Model tetap akordeon; halaman model, halaman role, halaman per kunci, dan halaman "Add provider" belum dibuat (kunci diisi di barisnya, Add provider tetap dialog tiga langkah).
- Kartu "Provider settings" memuat semua kolom form lama (ID, Type, Base URL, referensi kunci, rotasi, batas harian); mockup tidak menggambarnya.
- Judul kartu peran tetap "Roles"; katalog Ollama tetap di halaman daftar.
- Other keys juga menampilkan kunci AI bawaan yang belum dipakai provider (Groq, Anthropic) dan form "Add key" di balik Advanced, supaya fungsi lama tidak hilang.
- Kartu Google masih di bawah halaman Models sampai butir 3.
- Cek "kunci dipakai bersama" hanya melihat provider: kunci yang juga dirujuk server MCP ikut terhapus saat provider dihapus.

