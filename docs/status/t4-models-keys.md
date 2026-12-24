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

