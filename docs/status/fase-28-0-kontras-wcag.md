# Fase 28.0: tabel kontras WCAG + `works-design.md` (dokumen saja)

- Status: **tabel disetujui pemilik 2026-12-09 (`K28-1` A, `K28-2` B, `K28-3` A, `K28-4` A, `K28-5` C); PR #886 siap merge, irisan 28.1 boleh dimulai setelah PR #886 merge**
- Diperbarui: 2026-12-09 WIB (Works UI, Gemini 4 Neon, `orca_session_id:5c6988ea-853b-47a3-beca-c3e09e8325cc`)
- Branch / worktree: `fase-28-0-kontras-wcag` di `D:\Works-AI-Agent\fase-28-0-kontras-wcag`
- PR: #886
- Item papan: 68
- Acuan: [docs/design/rencana-fase-27-36.md](../design/rencana-fase-27-36.md) (§2, §3 G1, §5 Fase 28 irisan 28.0–28.1), [docs/design/works-design.md](../design/works-design.md) (§2, §2.1, Lampiran A A2.2 & §11), `apps/ui/src/styles.css` (L204–274, L421–430), `apps/ui/src/design-tokens.test.ts`

## Ringkasan hasil

1. **Sumber palet Orca Dark (monokrom penuh) terverifikasi:** diekstrak langsung dari instalasi lokal Orca `1.4.297` (`C:\Users\user\AppData\Local\Programs\orca\resources\app.asar.unpacked\out\renderer\assets\client-B8lHIa83.css`, selektor `.dark` dan `.dark, .native-chat-appearance[data-native-chat-scheme=dark]`), tanpa nilai karangan.
2. **Keputusan pemilik 2026-12-09 ditetapkan sebagai acuan tunggal 28.1 (§2.1.4):**
   - `K28-1` = **Opsi A** (monokrom penuh Orca Dark: `--primary`/`--accent`/`--accent-link`/`--switch-on` `#e5e5e5`, `--primary-foreground`/`--accent-foreground`/`--switch-knob` `#171717`, `--accent-soft-bg` `rgba(255,255,255,0.12)`, tautan bergaris bawah permanen).
   - `K28-2` = **Opsi B** (ikuti Orca Dark: `--destructive` `#ff6568` berteks `--destructive-foreground` `#450a0a`, 5.62:1).
   - `K28-3` = **Opsi A** (`#353535` untuk permukaan `selected`).
   - `K28-4` = **Opsi A** (`#737373` untuk `--border-emphasis` dan `--switch-off`).
   - `K28-5` = **Opsi C** (`rgba(240, 240, 240, 0.67)` untuk `--tertiary`, setara Orca `--chat-hint-mix` 67% foreground, efektif ≈ `#a4a4a4`–`#b2b2b2`; 7.95 / 7.57 / 6.77 / 5.80:1 di `#0a0a0a` / `#171717` / `#262626` / `#353535`, lulus AA teks normal ≥ 4.5:1 & non-teks ≥ 3:1 di semua permukaan gelap; melonggarkan larangan lama A2.2 khusus tema gelap).
3. **Pemetaan token & matriks kontras WCAG 2.x diselaraskan (§2.1.2–§2.1.3):** seluruh nilai ganda dihilangkan sehingga hanya nilai target 28.1 yang tersisa. Seluruh pasangan terkait `K28-2` Opsi B (`#ff6568` / `#450a0a`) dan `K28-5` Opsi C (`rgba(240, 240, 240, 0.67)`) dihitung ulang dengan rumus WCAG 2.x:
   - Teks redup `--tertiary` (`rgba(240, 240, 240, 0.67)`) di `#0a0a0a` / `#171717` / `#262626` / `#353535` (efektif ≈ `#a4a4a4` / `#a8a8a8` / `#adadad` / `#b2b2b2`): **7.95 / 7.57 / 6.77 / 5.80:1** (lulus AA teks normal ≥ 4.5:1 & non-teks ≥ 3:1 di semua permukaan gelap).
   - Tombol destruktif normal (`#450a0a` di `#ff6568`): **5.62:1** (lulus AA).
   - Tombol destruktif `hover` (`bg-destructive/90` di `#0a0a0a`/`#171717`/`#262626`): **4.67 / 4.74 / 4.82:1** (lulus AA).
   - Isi & border galat `--destructive` (`#ff6568`) di `#0a0a0a`/`#171717`/`#262626`/`#353535`: **6.89 / 6.24 / 5.27 / 4.27:1** (lulus AA non-teks ≥ 3:1).
   - Teks `--destructive-text` (`#ff7a72`) di `#0a0a0a`/`#171717`/`#262626`/`#353535`: **7.80 / 7.07 / 5.97 / 4.84:1** (lulus AA).
   - Pil destruktif (`#ff7a72` di `bg-destructive/15` = `rgba(255,101,104,0.15)`): **6.57 / 5.75 / 4.81:1** di `#0a0a0a`/`#171717`/`#262626` (lulus AA).
   - Hover baris destruktif (`#ff7a72` di `bg-destructive/10` = `rgba(255,101,104,0.10)`): **7.06 / 6.22 / 5.20:1** (lulus AA).
4. **Temuan pasangan gagal & perbaikan untuk 28.1 (§2.1.3 E):**
   - Orca `--border` (`#ffffff12`: 1.15–1.21:1) & `--input` (`#ffffff26`: 1.47–1.57:1) gagal WCAG 1.4.11 untuk batas kontrol → gunakan `#737373` (`K28-4` Opsi A: 3.19–4.18:1) untuk `--border-emphasis`.
   - `--switch-knob` putih (`#ffffff`) di atas `--switch-on` monokrom (`#e5e5e5`) hanya **1.26:1** → ubah `--switch-knob` dark menjadi `#171717` (14.23:1) dan perbarui `design-tokens.test.ts` di 28.1.
   - `--tertiary` lama (`rgba(235,235,245,0.3)`) gagal di semua permukaan Orca Dark (2.33–2.47:1) → naikkan ke `rgba(240,240,240,0.67)` (`K28-5` Opsi C, setara Orca `--chat-hint-mix`: 5.80–7.95:1 di `#0a0a0a`–`#353535`, lulus AA teks normal ≥ 4.5:1 & non-teks ≥ 3:1; larangan lama A2.2 untuk teks normal dilonggarkan khusus tema gelap).
   - Tautan monokrom `#e5e5e5` di sebelah teks `#f0f0f0` hanya 1.11:1 → wajib garis bawah permanen (`underline underline-offset-2`, `K28-1` Opsi A).
   - **Dampak `K28-2` Opsi B — `active:bg-destructive/80` di `button.tsx`:** `#450a0a` di atas `#ff6568` 80% pada `#0a0a0a`/`#171717`/`#262626` turun menjadi **3.83 / 3.96 / 4.11:1 (< 4.5:1)** → perbaikan di 28.1 tanpa mengubah token pilihan pemilik: jaga alfa `active` tombol destruktif minimal `/90` (≥ 4.67:1) atau pakai `scale-[.98]` tanpa menurunkan alfa di bawah 90% (serta larang `text-white` di atas `bg-destructive`, 2.87:1).
   - **Dampak `K28-2` Opsi B — teks memakai `--destructive` di atas `selected` (`#353535`):** `#ff6568` di `#353535` hanya **4.27:1 (< 4.5:1)** → tegakkan A2.2 agar teks bahaya selalu memakai `--destructive-text` (`#ff7a72`, 4.84:1 di `#353535`).

## Batas & berkas diubah

- Hanya dokumen: `docs/design/works-design.md`, `docs/status/fase-28-0-kontras-wcag.md`, `docs/PLAN.md`.
- Tidak menyentuh `apps/ui/src/styles.css` atau kode produk apa pun (itu irisan 28.1 setelah PR #886 merge).

## Langkah berikutnya

- Pantau CI PR #886 hingga hijau dan `CLEAN`; setelah PR #886 merge, irisan 28.1 boleh dimulai mengacu `docs/design/works-design.md` §2.1.
