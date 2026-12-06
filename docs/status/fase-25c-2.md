# 25c.2 Fokus tanpa cahaya (UI)

- Status: selesai (sebelumnya: implementasi, tes lokal, dan uji Electron nyata selesai (23/23 lulus); siap commit, push, dan buka PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon Medium — Works UI)
- Branch / worktree: `fase-25c-2-fokus-tanpa-cahaya` di `D:\Works-AI-Agent\fase-25c-2-fokus-tanpa-cahaya`
- Langkah terakhir selesai:
  - Menghapus cincin `:focus-visible { outline: 2px solid var(--accent) }` global di `apps/ui/src/styles.css` menjadi `:focus, :focus-visible { outline: none; }` (tanpa penanda fokus pengganti, KC-1 / T7 pilihan B). Pola `.input-field:focus` di `styles.css` tidak diubah.
  - Menghapus `outline: 2px solid var(--accent)` di `.msg-highlight` dan aturan fokus aksen `input:focus-visible + [data-checkbox-box]` di `apps/ui/src/styles.css`.
  - Menghapus `focus:border-accent` di kolom Search settings (`apps/ui/src/routes/settings.tsx`), inline workaround `outline: none` di `apps/ui/src/components/ui/select.tsx`, memperbarui komentar `apps/ui/src/components/ui/checkbox.tsx`, dan mengganti `ring-offset-*`/`ring-2` swatch tint terpilih di `apps/ui/src/components/settings/subagent-icon-picker.tsx` menjadi ikon `Check` tanpa `ring-*`.
  - Menyesuaikan `apps/ui/src/a11y-14-5-a.test.tsx` untuk menjaga kebijakan 25c.2 / KC-1.
  - Mencatat penyimpangan WCAG 2.4.7 yang disengaja (keputusan pemilik 2026-11-27, KC-1 / T7 pilihan B) di `docs/design/works-design.md` §11, §14, Lampiran A §A6, dan Lampiran A §11.
  - Verifikasi:
    - `rg -n "focus-visible:ring|outline: 2px solid var\(--accent\)" apps/ui/src` = **0 hasil** (`EXIT=1`).
    - `npm run typecheck -w @works/ui`: 0 galat; `npm run lint -w @works/ui`: 0 galat.
    - Vitest: `src/a11y-14-5-a.test.tsx`, `src/design-tokens.test.ts`, `src/components/ui/controls-17a.test.tsx`, `src/components/settings/subagent-icon-picker.test.tsx`, `src/components/icon-button.test.tsx`, seluruh folder `src/components/ui`, dan `src/routes/settings-panes.test.tsx` — semua lulus.
    - Uji interaksi Electron nyata (`apps/desktop/test/25c-2-fokus-tanpa-cahaya-interaksi.mjs`): **23/23 lulus** (tema `light`, `dark`, `tasku-light`; lebar `1280x800`, `720x800`, `720x600`; Search settings, tombol Add provider, Select combobox, Checkbox, Subagent icon picker; 0 horizontal scroll; 0 galat konsol). Bukti di `docs/status/komparasi/bukti/fase-25c-2/`.
- Langkah berikutnya: commit (`RAFI RAHARJA`), cek `gh run list --status in_progress`, push cabang `fase-25c-2-fokus-tanpa-cahaya`, buka PR, pantau `ci-ok`, lalu `worker_done` (jangan merge).
- Menunggu: —
