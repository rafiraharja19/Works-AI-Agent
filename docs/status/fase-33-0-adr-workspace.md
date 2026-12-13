# Fase 33.0: Revisi ADR Tab Workspace (`fase-33-0-adr-workspace`)
- Status: menunggu pemilik (persetujuan ADR §15 dan jawaban keputusan terbuka O-1..O-6; tidak ada kode sebelum disetujui)
- Diperbarui: 2026-12-13 (worker Works Planner, Gemini 4 Neon)
- Branch / worktree: `fase-33-0-adr-workspace` di `D:\Works-AI-Agent\fase-33-0-adr-workspace` (berbasis `origin/main` @ `b074480d`)
- Langkah terakhir selesai: ADR §15 ditulis di `docs/ARCHITECTURE.md` (mempertahankan keputusan final PR #855 `KS-1..KS-4`, `D-1..D-12`, `E-1..E-8`, `V-1..V-11`, merevisi penuh tata letak menjadi Full Replacement Tab Workspace selaras mockup vault `mockup-works-unified.html` & `mockup-workspace-tabs-orca-works.html`, memverifikasi rujukan baris kode terhadap `main` @ `b074480d`, dan menyusun keputusan terbuka O-1..O-6)
- Langkah berikutnya: pemilik meninjau PR 33.0, menjawab keputusan terbuka O-1..O-6, dan memberi izin merge; implementasi Fase 33.1 baru mulai setelah ADR §15 disetujui dan PR di-merge
- Menunggu: persetujuan pemilik atas ADR §15 + jawaban O-1..O-6 + izin merge
- Rencana disetujui: `docs/design/rencana-fase-27-36.md` (§2 KP-3, KP-4, KP-8; §5 Fase 33 dan Fase 34) dan `docs/design/rencana-fase-25-34.md` (§5 Fase 34)
- Bahan: `docs/ARCHITECTURE.md` §15; PR #855 (`origin/claude/fase-28-0-adr-side-chat-24a09f`); mockup vault `D:\Obsidian-Vaults\mockup-works-unified.html` dan `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html`; `docs/design/mockup-fase-25c.html` (T12–T14)
- Aturan khusus alur: dokumen saja (0 kode produksi); tidak mengubah `apps/`, `services/`, `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, atau bagian §11/§13/§14 di `docs/ARCHITECTURE.md`; berhenti di PR, jangan merge tanpa izin pemilik

## Catatan
- **Penomoran `docs/ARCHITECTURE.md`:** §11 (Web Push 32.0), §13 (Connect 26c), dan §14 (Decision 1 + Embedding 2 26b) dibiarkan utuh; revisi ADR 33.0 ditempatkan di **§15**.
- **Keputusan tetap PR #855:** seluruh keputusan final pemilik (`KS-1..KS-4`, `D-1..D-12`, `E-1..E-8`, `V-1..V-11`) dipertahankan dan dipetakan ke nomor irisan Fase 33–34 terkini di §15.1.
- **Verifikasi kode `main` @ `b074480d`:** beberapa nomor baris bergeser dibanding PR #855 dan rencana (`stream_response.py`, `executor.py`, `main.mjs`, `preload.cjs`, `routes/chat.tsx`, `chat-side-chat.tsx`, `side-chat-window.tsx`); `sources-card.tsx` berada di `apps/ui/src/components/inspector/sources-card.tsx:125-128`; Electron saat ini `44.9.2`; `terminal-pty.mjs` dan `browser-tab.mjs` belum ada; `side-chat-window.mjs`, `drive-picker.mjs`, dan berkas Pyodide masih ada. Rincian lengkap di §15.4.
- **Keputusan terbuka untuk pemilik (§15.6):** O-1 (cakupan mode persetujuan rencana side chat, D-3), O-2 (batas impor bookmark 5 MB / 5.000 entri), O-3 (restore dormant tab terminal & browser), O-4 (batas 4 pane & perilaku klik sidebar), O-5 (penyimpanan `WorkspaceLayoutModel` di `localStorage`), O-6 (perilaku bawaan `SourcesCard` & `browser_control.py` ke tab Works Browser).
- **Usulan penyesuaian rencana (di luar cakupan PR ini — diterapkan setelah ADR disetujui):**
  1. `docs/PLAN.md`: perbarui status Fase 33.0 setelah disetujui/merge, dan catat tautan ke `docs/ARCHITECTURE.md` §15.
  2. `docs/design/rencana-fase-27-36.md`: perbaiki rujukan path `sources-card.tsx:126-127` menjadi `inspector/sources-card.tsx:125-128`; sinkronkan catatan irisan 34.1–34.15 dengan keputusan tetap PR #855 (`D-1..D-12`, `E-1..E-8`, `V-1..V-11`) dan hasil jawaban O-1..O-6; catat kebutuhan sinkronisasi bounds/visibilitas `WebContentsView` terhadap overlay DOM (menu `+`, `TabContextMenu`, modal Settings) di 34.6.
  3. PR #855 (`claude/fase-28-0-adr-side-chat-24a09f`): setelah PR 33.0 ini disetujui dan di-merge, PR #855 dapat ditutup sebagai digantikan oleh ADR §15.
