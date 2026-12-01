# Status: Fase 25d.3 Logo provider di menu model (UI)

- Status: selesai (PR #796 di-merge 2026-11-28)
- Diperbarui: 2026-11-28 07:05 WIB (worker Antigravity `orca_session_id:b8f4ee7b`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25d-3-logo-provider` di `D:\Works-AI-Agent\fase-25d-3-logo-provider`
- Rujukan: [rencana-fase-25d.md](../design/rencana-fase-25d.md) (baris 25d.3), [mockup-fase-25d.html](../design/mockup-fase-25d.html) (tab D4), [works-design.md](../design/works-design.md) (Lampiran A & §13)

## Ringkasan perubahan
1. **Komponen `ProviderLogo` (`apps/ui/src/components/provider-logo.tsx`, `apps/ui/eslint.config.js`):**
   - SVG lokal 16×16 px (`icon-md`, `rounded-sm` 4 px) tanpa permintaan jaringan untuk 16 `provider_id` preset Works (`gemini`, `openai`, `anthropic`, `ollama`, `openrouter`, `groq`, `deepseek`, `mistral`, `xai`, `lmstudio`, `cerebras`, `together`, `fireworks`, `llamacpp`, `jan`, `vllm`).
   - Provider tanpa SVG khusus dirender dengan huruf awal kapital di dalam kotak 16×16 px berwarna deterministik (palet gelap jenuh kontras ≥ 4.5:1 dengan teks putih).
   - Helper `providerGroupLabel()` memetakan `provider_id` dikenal ke label grup ramah (`Google Gemini`, `OpenAI`, `Anthropic`, `Ollama (local)`, dst.) dan mempertahankan nama provider kustom apa adanya.
   - `src/components/provider-logo.tsx` didaftarkan ke `COLOR_LITERAL_FILES` di `apps/ui/eslint.config.js` bersama `file-type-icon.tsx` untuk warna merek SVG lokal.
2. **Menu model (`apps/ui/src/components/model-picker.tsx`):**
   - Daftar model dikelompokkan per `provider_id` menggunakan `DropdownMenuGroup` dan `DropdownMenuLabel` (judul grup kecil kapital redup 10 px bawaan 25d.1).
   - Baris model menampilkan `<ProviderLogo />` di kiri nama `item.id` dan tanda centang `Check` di kanan saat aktif; `provider_id` mentah per baris dihapus. Nama ramah model tetap tidak diubah (urusan Fase 29.11).
   - Daftar model dibungkus wadah `[data-model-picker-list]` dengan `max-h-[300px] overflow-y-auto overflow-x-hidden`; separator dan tautan `Manage models…` (`text-accent-link`) berada di luar area gulir sehingga selalu terlihat.
   - Gaya kartu dropdown bawaan 25d.1 (`bg-pop`, padding `3px`, baris `5×8 px`, teks `12px`) dan pengecualian lebar menu model (`w-72 max-w-[90vw]`) dipertahankan.
3. **Tes unit (`apps/ui/src/components/provider-logo.test.tsx`, `apps/ui/src/components/model-picker.test.tsx`):**
   - `provider-logo.test.tsx`: 16 SVG lokal dikenal (tanpa `<img>`), normalisasi huruf besar/kecil, cadangan huruf awal berkotak warna untuk provider tanpa SVG, cadangan `?` untuk id kosong/simbol, dan pemetaan label grup.
   - `model-picker.test.tsx`: pengelompokan per provider, hilangnya `provider_id` mentah per baris, logo SVG vs cadangan huruf awal, wadah gulir `max-h-[300px]` dengan `Manage models…` di luar area gulir, serta alur pilih model & Auto.

## Hasil uji
- **Typecheck & ESLint `@works/ui`:** 0 error.
- **Vitest `@works/ui`:** `provider-logo.test.tsx` (5/5), `model-picker.test.tsx` (4/4), `design-tokens.test.ts` (125/125), `dropdown-menu.test.tsx` (4/4), dan seluruh suite Vitest UI lulus.
- **Uji interaksi Electron nyata (`apps/desktop/test/25d-3-logo-provider-interaksi.mjs`, satu sesi, 3 tema `light` / `dark` / `tasku-light`):**
  - **15/15 cek lulus, 0 gagal, 0 console error** (rincian di [hasil.json](komparasi/bukti/fase-25d-3/hasil.json)).
  - Bukti tangkapan layar di `docs/status/komparasi/bukti/fase-25d-3/`:
    - `25d-3-light-model-menu.png` & `25d-3-light-model-menu-scrolled.png`
    - `25d-3-dark-model-menu.png` & `25d-3-dark-model-menu-scrolled.png`
    - `25d-3-tasku-light-model-menu.png` & `25d-3-tasku-light-model-menu-scrolled.png`
  - Terukur pada ketiga tema: latar kartu `--pop`, padding `3px`, 10 baris berlogo SVG lokal `16×16 px`, 1 provider tanpa SVG (`acme-proxy` → `acme-chat-1`) tampil dengan cadangan huruf awal `A` di kotak `16×16 px` berwarna `rgb(43, 138, 62)` tanpa `<svg>`, tinggi wadah gulir `300 px` (`scrollHeight: 483 px`), tombol `Manage models…` tetap terlihat di luar area gulir, memilih `acme-chat-1` memperbarui model percakapan, serta viewport `720×800` dan `720×600` bebas horizontal scroll.

## Perbandingan dengan D4 & penyimpangan
- Semua elemen inti tab D4 terpenuhi: pengelompokan per provider dengan judul grup kecil, logo 16×16 px di kiri nama model, cadangan huruf awal untuk provider tanpa SVG, hilangnya `provider_id` mentah per baris, batas tinggi gulir 300 px, dan `Manage models…` selalu terlihat.
- Penyimpangan kecil yang sesuai spec:
  - Lebar menu model tetap `w-72` (288 px, `max-w-[90vw]`) mengikuti pengecualian 25d.1 (mockup D4 menggambar 256 px) agar id model panjang tetap terbaca.
  - Item bawaan paling atas tetap berlabel `Auto` + subteks `"Works picks the model for each task"` sesuai perilaku pemilih model Works saat ini (nama ramah model dan label default tetap urusan fase 29.11).

## Checklist `works-design.md` §13
1. Hanya satu primary di permukaan ini? Ya (menu dropdown tanpa tombol primary).
2. Baris ≤ 2 tombol? Ya (satu aksi per baris menu).
3. Semua warna dari token §2, tidak ada hex lepas? Ya (warna merek SVG lokal di `provider-logo.tsx` terdaftar di `COLOR_LITERAL_FILES` seperti `file-type-icon.tsx`).
4. Ukuran huruf hanya dari skala §3? Ya (`text-footnote`, `text-caption`, `text-micro`).
5. Radius dan garis dari §4? Ya (`rounded-sm`, `rounded-item`, `rounded-lg`, hairline).
6. Bayangan hanya pada benda melayang? Ya (`shadow-popover` bawaan `DropdownMenuContent`).
7. Keadaan kosong, memuat, gagal, nonaktif ada? Ya (tetap mempertahankan `disabled`, `busy`, fallback `Auto`, dan `notify.error`).
8. Gelap dan 720 px benar? Ya (diverifikasi di `light`, `dark`, `tasku-light`, `720×800`, `720×600`).
9. Keyboard dan pembaca layar menjangkau semuanya? Ya (`DropdownMenu` Radix + `aria-hidden` pada logo dekoratif).
10. Teks mengikuti §10? Ya (bahasa Inggris, sentence case, `Manage models…`).
11. Komponen bersama dipakai (bukan `<button>` mentah)? Ya (`UnstyledButton`, `DropdownMenu*`).
