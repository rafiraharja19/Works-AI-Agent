# Status: Fase 25d.1 Kartu dropdown seragam + ikon mode (UI)

- Status: selesai (PR #793 di-merge 2026-11-28)
- Diperbarui: 2026-11-28 06:35 WIB (worker Antigravity `orca_session_id:57cfcd90`, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25d-1-dropdown` di `D:\Works-AI-Agent\fase-25d-1-dropdown`
- Rujukan: [rencana-fase-25d.md](../design/rencana-fase-25d.md) (baris 25d.1), [mockup-fase-25d.html](../design/mockup-fase-25d.html) (tab D2, D3, D7), [works-design.md](../design/works-design.md) (Lampiran A §11 & §13)

## Ringkasan perubahan
1. **Token baru (`apps/ui/src/styles.css`, `apps/ui/src/lib/utils.ts`, `apps/ui/src/design-tokens.test.ts`):**
   - `--pop` dan `--pop-hl` untuk ketiga tema sesuai mockup D7:
     - `light`: `#f2f2f7` / `#e5e5ea`
     - `dark`: `#111113` / `#26262a`
     - `tasku-light`: `#e9dfc8` / `#ddd1b6`
   - `--radius-item: 6px` (`rounded-item`) untuk radius baris item dropdown & Select.
   - `--text-micro: 0.625rem` (`text-micro`, 10 px) untuk label grup kapital redup, terdaftar di `lib/utils.ts`.
2. **Primitive `DropdownMenu` (`apps/ui/src/components/ui/dropdown-menu.tsx`):**
   - Gaya kartu D7 menjadi bawaan tanpa varian: `Content` & `SubContent` memakai `bg-pop`, `p-[3px]`, `shadow-popover`; `wide` menjadi `210px` (dari `250px`).
   - `Item`, `SubTrigger`, `CheckboxItem`, `RadioItem`: `px-2 py-[5px]` (5 × 8 px), `text-footnote` (12 px), `gap-2` (8 px), `rounded-item` (6 px), `[&>svg]:icon-sm` (14 px) redup (kecuali centang `text-accent-link`), sorot `focus:bg-pop-hl`.
   - `Label`: `text-micro uppercase tracking-[0.04em] text-muted-foreground` (10 px kapital redup).
   - `Separator`: `mx-1 my-[3px] h-[0.5px] bg-border` (margin 3 × 4 px).
   - `Shortcut` dan `ItemText` deskripsi: `text-caption` (11 px).
3. **Daftar `Select` / `Combobox` (`apps/ui/src/components/ui/select.tsx`):**
   - `PopoverContent` memakai `rounded-lg border-hairline-strong bg-pop p-[3px] text-foreground shadow-popover`.
   - Opsi memakai `px-2 py-[5px] text-footnote gap-2 rounded-item`, sorot aktif `bg-pop-hl`, deskripsi `text-caption`.
4. **Penghapusan override pemanggil & ikon mode:**
   - Dihapus seluruh kelas ukuran/padding/latar/ikon override pada `files/attach-menu.tsx` (lebar `min-w-[200px]`), `chat-mode-picker.tsx` (lebar `w-[236px]`, ikon `Hand`/`ListOrdered`/`Zap` di kiri tiap mode + centang di kanan pilihan aktif), `model-picker.tsx` (lebar `w-72` tetap; override teks/gap/ikon dihapus), `sidebar-recents.tsx`, `chat-section-actions.tsx`, `chat-artifact-document.tsx`, `conversation-menu.tsx`, `chat-code-block.tsx`, `side-chat-layout-menu.tsx`, `inspector/git-row.tsx`, `chat-actions.tsx`, dan `inspector/files-card.tsx`.
   - Audit grep `DropdownMenuContent` mengonfirmasi 0 pemanggil memiliki kelas ukuran/padding/latar kecuali lebar menu attach (`min-w-[200px]`), mode (`w-[236px]`), dan model (`w-72`).
5. **Dokumentasi:**
   - `docs/design/works-design.md` Lampiran A §11 diperbarui mencatat gaya kartu dropdown seragam 25d.1 sebagai bawaan.

## Hasil uji
- **Typecheck & ESLint `@works/ui`:** 0 error.
- **Vitest `@works/ui`:** tes token (`design-tokens.test.ts`), primitive (`dropdown-menu.test.tsx`, `controls.test.tsx`), `attach-menu.test.tsx`, `chat-mode-picker.test.tsx`, `model-picker.test.tsx`, `conversation-menu.test.tsx`, `side-chat-layout.test.tsx`, `sidebar-recents.test.tsx`, `chat-code-block.test.tsx`, `chat-artifact-document.test.tsx` seluruhnya lulus.
- **Uji interaksi Electron nyata (`apps/desktop/test/25d-1-dropdown-interaksi.mjs`, satu sesi, 3 tema `light` / `dark` / `tasku-light`):**
  - **23/23 cek lulus, 0 gagal** (hasil lengkap di [hasil.json](komparasi/bukti/fase-25d-1/hasil.json)).
  - Bukti tangkapan layar tersimpan di `docs/status/komparasi/bukti/fase-25d-1/`:
    - Menu `⋯` percakapan (`chat-menu`): latar `--pop`, padding `3px`, lebar `210px`, baris `5px 8px`, teks `12px`, radius `6px`, gap `8px`, ikon `14×14px` di ketiga tema.
    - Menu `⋯` code block (`code-menu`): latar `--pop`, padding `3px`, baris `5px 8px`, teks `12px`, radius `6px`, ikon `14×14px` di ketiga tema.
    - Menu attach (`attach`): latar `--pop`, padding `3px`, lebar `200px`, teks `12px`, ikon `14×14px` di ketiga tema.
    - Menu mode (`mode`): latar `--pop`, padding `3px`, lebar `236px`, teks `12px`, 3 ikon mode (`manual`, `plan`, `auto`) `14×14px`, tepat 1 opsi tercentang di ketiga tema.
    - Menu `⋯` baris Settings (`settings-row`): latar `--pop`, padding `3px`, teks `12px`, radius `6px` di ketiga tema.
    - Daftar `Select` (`select`): latar `--pop`, padding `3px`, opsi `12px`, padding `5px 8px`, radius `6px` di ketiga tema.
    - Viewport `720×800` dan `720×600`: 0 horizontal scroll.

## Perbandingan dengan D7 & penyimpangan
- Semua metrik utama (latar `--pop`, padding `3px`, baris `5 × 8 px`, teks `12px`, deskripsi/shortcut `11px`, label `10px` kapital redup, radius `6px`, gap `8px`, ikon `14px`, `wide` `210px`, attach `200px`, mode `236px`) cocok persis dengan mockup D2, D3, dan D7.
- Tidak ada penyimpangan dari spesifikasi 25d.1; menu `/` composer tetap untuk 30.2, logo provider menu model tetap untuk 25d.3, dan kartu isi (penjelasan istilah, Style dashboard, kalender) tidak diubah.
