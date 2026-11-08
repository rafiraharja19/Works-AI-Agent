# P4.1 Token global (fokus, tekan, hairline)

- Nama sesi: `p4-1-token-global`
- Id sesi: `local_af5ba4de-4669-4a4f-986a-602cc7f2401d`
- Dimulai: 2026-11-07T23:42:14.382Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-1-token-global-127724`
- PR: [#316](https://github.com/rafiraharja19/Works-AI-Agent/pull/316) (MERGED)
- Aktivitas terakhir: 2026-11-08T01:09:54.732Z
- Diarsipkan: tidak

## Brief

Sub-phase **4.1 — Token global** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §4.1, termasuk amandemen A1).

**Berkas:** `apps/ui/src/styles.css`, `docs/design/apple-design.md` (bagian token), satu tes snapshot kelas. Acuan nilai: `docs/design/mockup-14b-spec/_root.md` dan seksi terkait.

**Isi:**
1. **Fokus/tekan (A1):** `:focus-visible { outline: 2px solid var(--border-accent); outline-offset: 2px }` hanya untuk fokus keyboard (bukan klik mouse); tombol `:active { transform: scale(.98) }`; hover tombol = latar `--surface-1` tanpa naik/membesar. Hapus efek pop up 10e-3 dan aturan tanpa-outline (O3).
2. Utilitas hairline: `border-hairline` = 0.5px `--border`; varian `-strong`.
3. Token radius kontrol 8px.
4. Scrollbar tipis sesuai `.thin` di mockup: lebar 8px, track transparan; thumb `--border-strong` radius 8 dengan border 2px transparan; hover thumb `--text-muted` (bukan biru, `styles.css:712`); tanpa tombol panah. Catatan: di Chromium 121+ `scrollbar-width` mematikan `::-webkit-scrollbar`, jadi taruh `scrollbar-width` hanya di `@supports not selector(::-webkit-scrollbar)`.
5. Tabel padanan teks mockup → token Works ditulis di `apple-design.md`.

**Selesai bila:**
- utilitas dipakai minimal di satu tempat dengan tes snapshot kelas; tidak ada perubahan warna lain;
- uji Electron nyata, terang + gelap, `WORKS_DATA_DIR` sementara: Tab menampilkan ring di tombol, input, kartu opsi; klik mouse tidak; tombol mengecil saat ditekan; scrollbar tanpa panah. Screenshot ke `docs/status/uji-14b/p4-1/`;
- tes unit UI dan tsc bersih; tes Electron yang ada tetap lulus.

**Titik berhenti:** keputusan visual yang tidak diatur mockup → tanya main chat (jangan menebak).

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status**: hasil uji (perintah + angka), path screenshot, beda tersisa, berkas di luar brief.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Lapor setelah push. Konflik: merge `origin/main` biasa.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md) dengan amandemen A1, gelombang 3 batch 3B (docs/design/rencana-gelombang-3-pasca-audit.md). Mockup docs/design/mockup-14b.html adalah sumber kebenaran visual; lembar spesifikasi CSS per seksi ada di docs/design/mockup-14b-spec/ (0.5). Desain mengikuti docs/design/apple-design.md. 4.1 adalah awal P4 (token dan komponen dasar UI) dan wajib sebelum P5–P9. Keputusan pemilik L1/A1: fokus keyboard 2px --border-accent offset 2, tekan scale .98, hover = latar --surface-1; aturan "tanpa outline fokus" (O3) dicabut. Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.

## Pesan lanjutan dari main chat

### 

CI PR 316 hijau, tapi sekarang konflik setelah PR 317 (3.6) dan 315 (3.9 IPC + PathPicker) di-merge ke main. Kemungkinan bentrok di `button.tsx`/`icon-button.tsx`, `styles.css`, atau tes. Gabungkan `origin/main` dengan merge biasa (tanpa rebase/force push), selesaikan konflik dengan mempertahankan kedua sisi, jalankan tsc + vitest + uji Electron `p4-1-token-interaksi`, push, lapor. Jangan merge.

### 2026-11-08T00:57:09.195Z

CI PR 316 hijau, tapi sekarang konflik setelah PR 317 (3.6) dan 315 (3.9 IPC + PathPicker) di-merge ke main. Kemungkinan bentrok di `button.tsx`/`icon-button.tsx`, `styles.css`, atau tes. Gabungkan `origin/main` dengan merge biasa (tanpa rebase/force push), selesaikan konflik dengan mempertahankan kedua sisi, jalankan tsc + vitest + uji Electron `p4-1-token-interaksi`, push, lapor. Jangan merge.
