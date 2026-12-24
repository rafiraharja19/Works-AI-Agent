# T4: Models & keys tanpa tab dan pane Google

Branch `t4-models-keys` (dari `main` 6286b02e). Berhenti sesudah butir 1 karena compact pertama terjadi sebelum butir 6. Belum ada PR, CI, atau Electron.

## Selesai

**Butir 1, halaman provider.** `/settings?section=models&provider=<id>`, jejak `Settings › Models & keys › <nama>`, Esc naik satu tingkat.
- Isi: kartu API keys (`ProviderKeysRow` selalu terbuka, ganti kunci per baris, impor, reset, hapus), model provider itu (baris akordeon yang sama), katalog Ollama (hanya halaman Ollama), pengaturan provider (`ProviderForm` tertanam, tombol LM Studio), lalu Remove paling bawah dengan konfirmasi (tidak untuk provider bawaan).
- Baris daftar Providers kini membuka halaman; tombol Edit dan menu ⋯ di daftar pindah ke halaman. `ProviderSheet` tinggal untuk Add provider.
- Ganti kunci memakai `PUT /api/secrets/{nama}` yang sudah ada (`env:NAMA` dan `secret:nama` membaca rahasia GUI yang sama). Vault tidak diubah.

## Sisa

- Butir 2: kunci non-provider ("Other keys" di mockup), hapus segmented "Models and keys", alihkan `?section=keys` dan `seg=`, indeks pencarian (`lib/settings-index.ts`, `SOURCE_PANE`; parser mungkin ikut mengindeks kartu halaman provider yang tak terjangkau dari daftar: periksa), onboarding, `setup-banner.tsx`, `inspector/sources-card.tsx` ("Add search key"), `inspector/environment-card.tsx`, `app-sidebar.tsx`, `model-picker.tsx`, `diagnostics-section.tsx`, `external-agents-section.tsx`, `lib/desktop-commands.ts`, teks "See the API keys tab" di `ProviderForm`. `access-section.tsx` menyebut "API keys tab" tetapi wilayah worker lain.
- Butir 3: pane Google sendiri; alihkan `seg=google` (`email-card.tsx`, teks di `lib/describe-error.ts`); tes urutan pane di `routes/settings-panes.test.tsx` akan berubah.
- Butir 4: `components/ui/radio-group.tsx` garis tepi `border-emphasis`.
- Butir 5: gerbang penuh dan PR. Butir 6: Electron, screenshot, `ci-ok`. Skrip lama `apps/desktop/test/22-2r-*.mjs` dan `22-2d-*.mjs` memakai radiogroup "Models and keys" dan tombol Edit.

## Beda dari mockup (perlu dicatat di PR)

- "Its key is deleted from this computer" tidak dipakai: `provider_admin.delete_provider` tidak menghapus rahasia. Perilaku lama dipertahankan.
- Model tetap akordeon di halaman provider; halaman model, halaman role, dan halaman "Add provider" belum dibuat (Add provider tetap dialog tiga langkah).
- Kartu "Provider settings" memuat semua kolom form lama (ID, Type, Base URL, referensi kunci, rotasi, batas harian); mockup tidak menggambarnya.
