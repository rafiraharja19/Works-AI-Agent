# Fase 25b.12 Pratinjau kode dan aktivitas ringkas
- Status: selesai (menunggu merge main chat setelah 25b.0)
- Diperbarui: 2026-12-02 (sesi fase-25b-12, Sonnet 5.5)
- Branch / worktree: fase-25b-12-pratinjau-kode di D:/Works-AI-Agent/fase-25b-12-pratinjau-kode
- Langkah terakhir selesai: kode, tes, uji Electron terang+gelap 720/1280 (code preview), PR dibuka
- Langkah berikutnya: merge oleh main chat setelah CI hijau
- Menunggu: main chat (merge)
- Rencana disetujui: docs/design/rencana-fase-25-34.md baris 25b.12

## Catatan
- `code-preview-panel.tsx`: bar `h-9`, "Preview" 13/500 (`text-callout font-medium`), Reload/Close pakai `Button` plain sm (warna `--code-fg`), keterangan `text-caption` tanpa `opacity-70` (warna `--code-fg`/70).
- `activity-compact.tsx`: baris 13 (`activity-text`), gap 8, tinggi min 26, target mono 12 `text-foreground`, chevron ChevronRight/ChevronDown (tanpa rotasi), anak garis kiri 0,5 px + mono 12.
- Tidak dikerjakan: tombol "Open" pada bar pratinjau (belum ada fungsinya; menambah aksi baru di luar batas irisan). Chevron memakai `icon-sm` 14 px, bukan 11 mockup, karena lint `class-tokens` hanya mengizinkan 14/16/20.
- Uji Electron: seed dan data di folder Temp (`seed_ui_audit.py` menolak data dir di dalam repo). Foto: `fase-25b-12-assets/`. Activity compact hanya tampil saat giliran berjalan (streaming), tak bisa di-seed statis; dicakup tes jsdom.
