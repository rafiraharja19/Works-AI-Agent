# Status: Fase 25d.2 Composer lipat dan buka (UI)

- Status: selesai (PR #797 di-merge 2026-11-28)
- Diperbarui: 2026-11-28 07:08 WIB (worker Antigravity `orca_session_id:cb7e981f`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25d-2-composer` di `D:\Works-AI-Agent\fase-25d-2-composer`
- Rujukan: [rencana-fase-25d.md](../design/rencana-fase-25d.md) (baris 25d.2), [mockup-fase-25d.html](../design/mockup-fase-25d.html) (tab D1), [works-design.md](../design/works-design.md) (§8, §13, Lampiran A §11)

## Ringkasan perubahan
1. **Keadaan `collapsed` pada composer (`apps/ui/src/components/chat-composer.tsx`, `apps/ui/src/components/composer-editor.tsx`):**
   - Sesuai KD-2: `collapsed` aktif bila editor kosong, tanpa lampiran, tidak merekam suara, tidak ada menu `/`/hint artefak/dialog saran, dan (tidak fokus atau baru saja mengirim). Draf maupun lampiran selalu menjaga composer tetap terbuka.
   - Tampilan lipat berupa satu strip **44 px** berurutan: `+` (Attach), placeholder klikabel (`[data-composer-strip-placeholder]`), Mode, Model, Mic, dan Send (atau Stop saat streaming) dalam satu baris; radius seragam **16 px** (`rounded-2xl`, KB-10) di main chat, landing, dan side chat (`variant="side"`).
   - Membuka saat klik strip/area composer, fokus keyboard dari luar, paste, drop berkas, atau ketikan pertama (editor tetap terpasang di DOM sehingga karakter pertama tidak hilang).
   - Fokus programatik saat mount dan pasca-kirim mempertahankan `document.activeElement` di editor tanpa membuka strip lipat, sehingga setelah kirim composer melipat kembali ke 44 px dengan fokus keyboard tetap di editor.
   - `ComposerEditor` kini meneruskan prop opsional `onFocus` dan `onBlur`.
2. **Transisi & pengurangan gerak (`apps/ui/src/styles.css`):**
   - `.composer-body` bertransisi `grid-template-rows: 0fr ↔ 1fr` + `opacity: 0 ↔ 1` selama **180 ms ease-out** dua arah; padding `.composer-shell` dan opasitas `.composer-strip-placeholder` ikut bertransisi 180 ms ease-out.
   - Transisi mati otomatis saat `prefers-reduced-motion: reduce` maupun `:root[data-motion="reduced"]`.
   - Aturan responsif `@media (max-width: 767px)` mengecualikan `[data-composer-controls] button` agar strip composer di lebar 720 px tetap 44 px seragam dengan 1280 px dan side chat.
3. **Pengujian & dokumentasi:**
   - Menambah suite unit test `apps/ui/src/components/chat-composer-collapse.test.tsx` (10 skenario: idle lipat + radius 16 px, klik & fokus keyboard buka, ketikan pertama tidak hilang, kirim lipat + fokus tetap, draf tetap besar, lampiran tetap besar, paste & drop membuka, streaming tampil Stop, side chat `variant="side"`, aturan CSS transisi & `prefers-reduced-motion`).
   - Memperbarui ekspektasi radius composer di `apps/ui/src/components/chat-landing-state.test.tsx` (`rounded-3xl` → `rounded-2xl`, KB-10).
   - Memperbarui `docs/design/works-design.md` (§8 baris Composer dan Lampiran A §11).

## Hasil uji
- **Typecheck & ESLint `@works/ui`:** 0 error.
- **Vitest `@works/ui`:** `chat-composer-collapse.test.tsx` (10/10), `chat-composer-layout.test.tsx`, `chat-composer-side.test.tsx`, `chat-composer-steer.test.tsx`, `chat-composer-compact.test.tsx`, `chat-composer-learn.test.tsx`, `chat-composer-model.test.tsx`, `chat-landing-state.test.tsx`, `chat-dock.test.tsx`, `chat-mode-picker.test.tsx`, `chat-goal-bar.test.tsx`, `chat-width-gate.test.tsx`, `inbox-background.test.tsx`, `question-card-keys.test.tsx`, `chat-bubble.test.tsx`, dan `design-tokens.test.ts` seluruhnya lulus.
- **Uji interaksi Electron nyata (`apps/desktop/test/25d-2-composer-interaksi.mjs`, satu sesi, 3 tema `light` / `dark` / `tasku-light`, lebar 1280 & 720 + cek 720×600):**
  - **19/19 cek lulus, 0 gagal** (hasil lengkap di [hasil.json](komparasi/bukti/fase-25d-2/hasil.json)).
  - Bukti tangkapan layar di `docs/status/komparasi/bukti/fase-25d-2/`:
    - Main idle lipat (`44 px`, radius `16 px`, 1 baris kontrol): `25d-2-light-1280-idle.png`, `25d-2-dark-1280-idle.png`, `25d-2-tasku-light-1280-idle.png`, `25d-2-light-720-idle.png`.
    - Main terbuka (`92 px`, fokus/ketik/draf): `25d-2-light-1280-focus.png`, `25d-2-light-1280-typing.png`, `25d-2-light-1280-draft.png`, `25d-2-dark-1280-open.png`, `25d-2-tasku-light-1280-open.png`, `25d-2-light-720-open.png`.
    - Pasca-kirim lipat kembali (`44 px`) dengan fokus tetap di editor: `25d-2-light-1280-sent.png`.
    - Drop berkas membuka & tetap besar saat blur (`184 px`, 1 lampiran): `25d-2-light-1280-attach.png`.
    - Side chat idle lipat (`44 px`, radius `16 px`) & terbuka saat klik/ketik (`92 px`): `25d-2-light-1280-side-idle.png`, `25d-2-light-1280-side-open.png`.
    - Viewport `720×800` dan `720×600`: 0 horizontal scroll.

## Perbandingan dengan mockup D1 & penyimpangan
- Semua keadaan D1 (`idle`, `focus`, `typing`, `sent`, `draft`, `attach`, `side`) serta tinggi strip (`44 px`), radius (`16 px`), transisi (`grid-template-rows` + `opacity` 180 ms ease-out, mati pada reduced motion), dan urutan kontrol (`+`, placeholder, Mode, Model, Mic, Send/Stop) cocok dengan mockup D1.
- Bayangan kotak tambahan (`.cmp.open { box-shadow: ... }` di mockup) sengaja tidak dipasang karena `works-design.md` §13 #6 dan `design-tokens.test.ts` hanya mengizinkan token bayangan pada elemen melayang (`--shadow-popover` / `--shadow-window`).
- Menu `/` composer (30.2) dan `model-picker.tsx` (25d.3) tidak disentuh.

## Checklist `works-design.md` §13
1. Satu primary per permukaan: Ya (tombol Send memakai token `--color-send`).
2. Baris ≤ 2 tombol: Ya (baris kontrol composer sesuai §8 & D1).
3. Semua warna dari token §2, tanpa hex lepas: Ya (`design-tokens.test.ts` lulus).
4. Ukuran huruf dari skala §3: Ya (`text-body`, `text-footnote`).
5. Radius dan garis dari §4: Ya (`rounded-2xl` 16 px, `border-hairline-strong`).
6. Bayangan hanya pada benda melayang: Ya.
7. Keadaan kosong, memuat/streaming, gagal/blocked, nonaktif ada: Ya.
8. Gelap, terang, tasku-light, dan 720 px benar: Ya (19/19 cek Electron lulus).
9. Keyboard dan pembaca layar menjangkau semuanya: Ya (editor tetap fokus/tabbable; strip placeholder `aria-hidden="true"`).
10. Teks mengikuti §10: Ya.
11. Komponen bersama dipakai (tanpa `<button>` mentah): Ya (ESLint 0 error).
