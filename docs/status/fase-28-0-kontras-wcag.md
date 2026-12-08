# Fase 28.0 ⏸: tabel kontras WCAG + `works-design.md` (dokumen saja)

- Status: **siap ditinjau pemilik (PR dokumen ke `main`, ⏸ menunggu persetujuan tabel & keputusan `K28-1`–`K28-5` sebelum 28.1)**
- Diperbarui: 2026-12-08 WIB (Works UI, Gemini 4 Neon, `orca_session_id:e64d105f-f316-4425-81ec-948ee4f08f93`)
- Branch / worktree: `fase-28-0-kontras-wcag` di `D:\Works-AI-Agent\fase-28-0-kontras-wcag`
- Item papan: 68
- Acuan: [docs/design/rencana-fase-27-36.md](../design/rencana-fase-27-36.md) (§2, §3 G1, §5 Fase 28 irisan 28.0–28.1), [docs/design/works-design.md](../design/works-design.md) (§2, §2.1, Lampiran A A2.2 & §11), `apps/ui/src/styles.css` (L204–274, L421–430), `apps/ui/src/design-tokens.test.ts`

## Ringkasan hasil

1. **Sumber palet Orca Dark (monokrom penuh) terverifikasi:** diekstrak langsung dari instalasi lokal Orca `1.4.297` (`C:\Users\user\AppData\Local\Programs\orca\resources\app.asar.unpacked\out\renderer\assets\client-B8lHIa83.css`, selektor `.dark` dan `.dark, .native-chat-appearance[data-native-chat-scheme=dark]`), tanpa nilai karangan.
2. **Pemetaan token tema gelap Works:** seluruh token blok gelap `apps/ui/src/styles.css` (dan blok `data-contrast="more"` gelap) dipetakan pada [works-design.md §2.1.2](../design/works-design.md). Tema terang (`light`) dan `tasku-light` tidak disentuh.
3. **Matriks kontras WCAG 2.x terhitung:** seluruh pasangan teks (`utama`, `sekunder`, `redup`, `nonaktif`) di atas `background`/`surface`/`surface-2`/`hover`/`selected`, tombol (`primer`, `sekunder`, `destruktif`), ikon/Switch/batas/fokus (non-teks 3:1), tautan, dan status di atas tint 0.18 dihitung dengan skrip Python di scratch (tidak di-commit) memakai rumus luminansi relatif WCAG 2.x (identik hingga 2 desimal dengan `design-tokens.test.ts`).
4. **Temuan pasangan gagal & perbaikan (§2.1.3 E):**
   - Orca `--border` (`#ffffff12`: 1.15–1.21:1) & `--input` (`#ffffff26`: 1.47–1.57:1) gagal WCAG 1.4.11 untuk batas kontrol → gunakan `#737373` (Orca `--ring`: 3.19–4.18:1) atau `#8a8a8a` untuk `--border-emphasis`.
   - `--switch-knob` putih (`#ffffff`) di atas `--switch-on` monokrom (`#e5e5e5`) hanya **1.26:1** → bila monokrom penuh dipilih, knob dark wajib `#171717` (14.23:1) dan `design-tokens.test.ts` diperbarui di 28.1.
   - `--tertiary` lama (`rgba(235,235,245,0.3)`) gagal di semua permukaan Orca Dark (2.20–2.47:1) → naikkan ke `rgba(240,240,240,0.45)` (3.21–4.10:1 untuk ikon/teks besar; tetap dilarang untuk teks normal wajib baca).
   - Permukaan `selected` `#404040` menggagalkan `--disabled-fg` `#9e9e9e` (3.87:1), `--accent-link` `#4da3ff` (3.95:1), dan `--accent` `#0a84ff` (2.84:1) → pakai `#353535` (Orca `--worktree-sidebar-accent`) agar semua lulus.
   - Tautan monokrom `#e5e5e5` di sebelah teks `#f0f0f0` hanya 1.11:1 → wajib garis bawah permanen (WCAG 1.4.1) bila Opsi A dipilih.
5. **Keputusan untuk pemilik (`K28-1`–`K28-5`):** tercantum di [works-design.md §2.1.4](../design/works-design.md) dengan pilihan ganda dan tanda `(Recommended)` di depan.

## Batas & berkas diubah

- Hanya dokumen: `docs/design/works-design.md`, `docs/status/fase-28-0-kontras-wcag.md`, `docs/PLAN.md`.
- Tidak menyentuh `apps/ui/src/styles.css` atau kode produk apa pun (itu irisan 28.1 setelah pemilik menyetujui tabel).

## Langkah berikutnya

- Pantau CI pada PR dokumen hingga hijau, lalu tunggu persetujuan pemilik atas tabel & 5 keputusan visual (`K28-1`–`K28-5`) sebelum membuka irisan 28.1.
