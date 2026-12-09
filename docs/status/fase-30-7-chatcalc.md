# Fase 30.7: ChatCalc (C6)

- Status: PR terbuka, menunggu persetujuan screenshot pemilik.
- C6: chip variabel `InteractiveSolution` (`chat-calc.tsx`) tersembunyi bawaan. Tombol "Show variables"/"Hide variables" (`Button` 24, `aria-expanded`, `aria-controls`; Enter/Spasi) membuka daftar; klik simbol rumus (`[data-var]`) juga membuka chip dan penyunting. Hanya tampilan: hasil hitung dan substitusi tidak berubah.
- Sumber desain: mockup vault tidak memuat ChatCalc; `docs/design/mockup-komponen-chat.html` baris 518 (+ `.vchip` baris 411-416) menggambar chip selalu tampil. Rencana §3 C6 / §5 30.7 menang untuk perilaku sembunyi. Pemilik memilih opsi A (rencana) dan membebaskan mockup sisipan untuk irisan ini (jawaban pemilik, item 88).
- Revisi pemilik (kontras): angka dinamis memakai token foreground utama (`text-foreground` / `--fg`), bukan `--muted`: baris substitusi `.calc-substitution` (styles.css), nilai di chip variabel, `BoundValue` di prosa, dan sel tabel skenario. Placeholder (status bukan ok) dan label tetap muted. `--fg` di atas `--bg`/`--bg-elev` sudah dijaga `design-tokens.test.ts` (>= 4.5:1, terang dan gelap); Electron memverifikasi warna terhitung sama dengan foreground badan.
- Uji: Vitest `chat-calc.test.tsx` 8/8; Electron `apps/desktop/test/30-7-chatcalc-interaksi.mjs` 43/43 (terang/gelap x 720/1280/1920, tanpa scroll horizontal). Screenshot: `docs/design/screenshots/fase-30-7-chatcalc/`.
- Catatan: `tsc --noEmit` gagal di `ui/context-menu.tsx` (modul `@radix-ui/react-context-menu` tidak terpasang di worktree), tidak terkait irisan ini.
