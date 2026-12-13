# Fase 33.0: Revisi ADR Tab Workspace (`fase-33-0-adr-workspace`)
- Status: disetujui pemilik 2026-12-13 (O-1..O-6 diterima; siap merge PR #961)
- Diperbarui: 2026-12-13 (worker Works Planner, Gemini 4 Neon)
- Branch / worktree: `fase-33-0-adr-workspace` di `D:\Works-AI-Agent\fase-33-0-adr-workspace` (berbasis `origin/main` @ `b074480d`)
- Langkah terakhir selesai: revisi keputusan final pemilik O-1..O-6 (2026-12-13, item 140) dicatat di `docs/ARCHITECTURE.md` §15 dan 2 catatan kecil dirapikan (`Settings` modal layar penuh permanen PR #957 di §15.2 & status PR #855 sudah ditutup); siap di-merge oleh Works Orchestrator
- Langkah berikutnya: Works Orchestrator me-merge PR #961, lalu memulai implementasi Fase 33.1
- Menunggu: tidak ada (PR #961 siap di-merge oleh Works Orchestrator)
- Rencana disetujui: `docs/design/rencana-fase-27-36.md` (§2 KP-3, KP-4, KP-8; §5 Fase 33 dan Fase 34) dan `docs/design/rencana-fase-25-34.md` (§5 Fase 34)
- Bahan: `docs/ARCHITECTURE.md` §15; PR #855 (`origin/claude/fase-28-0-adr-side-chat-24a09f`); mockup vault `D:\Obsidian-Vaults\mockup-works-unified.html` dan `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html`; `docs/design/mockup-fase-25c.html` (T12–T14)
- Aturan khusus alur: dokumen saja (0 kode produksi); tidak mengubah `apps/`, `services/`, `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, atau bagian §11/§13/§14 di `docs/ARCHITECTURE.md`; berhenti di PR, jangan merge tanpa izin pemilik

## Catatan
- **Penomoran `docs/ARCHITECTURE.md`:** §11 (Web Push 32.0), §13 (Connect 26c), dan §14 (Decision 1 + Embedding 2 26b) dibiarkan utuh; revisi ADR 33.0 ditempatkan di **§15**.
- **Keputusan tetap PR #855:** seluruh keputusan final pemilik (`KS-1..KS-4`, `D-1..D-12`, `E-1..E-8`, `V-1..V-11`) dipertahankan dan dipetakan ke nomor irisan Fase 33–34 terkini di §15.1.
- **Verifikasi kode `main` @ `b074480d`:** beberapa nomor baris bergeser dibanding PR #855 dan rencana (`stream_response.py`, `executor.py`, `main.mjs`, `preload.cjs`, `routes/chat.tsx`, `chat-side-chat.tsx`, `side-chat-window.tsx`); `sources-card.tsx` berada di `apps/ui/src/components/inspector/sources-card.tsx:125-128`; Electron saat ini `44.9.2`; `terminal-pty.mjs` dan `browser-tab.mjs` belum ada; `side-chat-window.mjs`, `drive-picker.mjs`, dan berkas Pyodide masih ada. Rincian lengkap di §15.4.
- **Keputusan pemilik (§15.6, diputuskan 2026-12-13, item 140):** seluruh rekomendasi diterima — O-1 (cakupan per-Run mode rencana side chat, D-3), O-2 (batas impor bookmark 5 MB / 5.000 entri), O-3 (restore dormant tab terminal & browser), O-4 (batas 4 pane & perilaku klik sidebar), O-5 (penyimpanan `WorkspaceLayoutModel` di `localStorage`), O-6 (perilaku bawaan `SourcesCard` & `browser_control.py` ke tab Works Browser).
- **Usulan penyesuaian rencana (di luar cakupan PR ini — diterapkan setelah ADR disetujui):**
  1. `docs/PLAN.md`: perbarui status Fase 33.0 setelah disetujui/merge, dan catat tautan ke `docs/ARCHITECTURE.md` §15.
  2. `docs/design/rencana-fase-27-36.md`: perbaiki rujukan path `sources-card.tsx:126-127` menjadi `inspector/sources-card.tsx:125-128`; sinkronkan catatan irisan 34.1–34.15 dengan keputusan tetap PR #855 (`D-1..D-12`, `E-1..E-8`, `V-1..V-11`) dan hasil jawaban O-1..O-6; catat kebutuhan sinkronisasi bounds/visibilitas `WebContentsView` terhadap overlay DOM (menu `+`, `TabContextMenu`, modal Settings) di 34.6.
  3. PR #855 (`claude/fase-28-0-adr-side-chat-24a09f`): **sudah ditutup** pada 2026-12-13 sebagai digantikan oleh PR #961 / ADR §15.
