# Fase 33.1: `WorkspaceLayoutModel` Murni (`fase-33-1-workspace-model`)
- Status: menunggu tinjauan pemilik (PR #963 dibuka, berhenti di PR)
- Diperbarui: 2026-12-13 10:48 WIB (sesi Antigravity, Gemini 4 Hydrogen)
- Branch / worktree: `fase-33-1-workspace-model` di `D:\Works-AI-Agent\fase-33-1-workspace-model` (berbasis `origin/main` @ `d5cb07de`)
- Langkah terakhir selesai: implementasi model murni `apps/ui/src/lib/workspace/{types.ts,model.ts,persistence.ts,index.ts}`, 17 tes unit Vitest (`model.test.ts`, `persistence.test.ts`), perbaikan sentence-case `text-sweep.test.ts`, sinkronisasi dokumen `docs/PLAN.md` & `docs/design/rencana-fase-27-36.md`, dan verifikasi lokal lulus
- Langkah berikutnya: pantau `ci-ok` hijau pada PR #963 (`OPEN`/`CLEAN`), lalu kirim `worker_done`; lanjut Fase 33.2 setelah merge
- Menunggu: tinjauan PR oleh pemilik / Works Orchestrator
- Rencana disetujui: `docs/ARCHITECTURE.md` §15.2 & §15.6 (O-3, O-4, O-5) dan `docs/design/rencana-fase-27-36.md` §5 baris `33.1`
- Bahan: `docs/status/fase-33-0-adr-workspace.md`, `D:\Obsidian-Vaults\mockup-works-unified.html`, `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html`
- Aturan khusus alur: model TypeScript murni + Vitest (tanpa React/DOM, tanpa perubahan rute/backend/Electron); berhenti di PR, jangan merge

## Catatan
- **Ekspor publik (`apps/ui/src/lib/workspace/index.ts`):**
  - `types.ts`: `WorkspaceTabKind` (7 jenis), `WorkspaceTabStatus` (7 status), `WorkspaceTabColor` (6 pilihan warna semantik tanpa hex mentah), `WorkspaceTab`, `TabGroup`, `TabGroupLayoutNode`, `WorkspacePreset`, `WorkspaceLayoutModel`.
  - `model.ts`: `createDefaultWorkspaceLayout`, `openTab`, `openOrFocusTab`, `activateTab`, `activateGroup`, `closeTab`, `closeOtherTabs`, `reorderTab`, `moveTabToGroup`, `cycleTabMru`, `renameTab`, `setTabColor`, `togglePinTab`, `setTabStatus`, `wakeDormantTab`, `splitGroup`, `dragTabToSplit`, `resizeSplit`, `resizeSplitDivider`, `swapGroups`, `toggleFillGroup`, `applyPreset` (`1`, `2x1`, `1x2`, `1+3`, `2x2`, `4x1`), `resetProportions`.
  - `persistence.ts`: `WORKSPACE_LAYOUT_STORAGE_KEY` (`works.workspaceLayout.v1`), `serializeWorkspaceLayout`, `deserializeWorkspaceLayout`, `loadWorkspaceLayout`, `saveWorkspaceLayout`, `sanitizeBrowserUrl`, `pruneMissingTargets`.
- **Keputusan & penjagaan (O-3, O-4, O-5):**
  - Batas keras 4 pane pada `splitGroup` & `dragTabToSplit`; `openParallel` melakukan auto-split `"2x1"` dari layout tunggal.
  - `isPinnedHome` terkunci di posisi awal grup dan kebal terhadap `closeTab` (termasuk `force`), `closeOtherTabs`, serta `togglePinTab`.
  - Saat preset mengecil, tab pada grup tersembunyi tetap utuh di `model.groups` dan pulih saat kembali ke jumlah pane lebih besar.
  - Restore aman: tab `terminal` dan `browser` dipulihkan `dormant: true` & `status: "idle"`; URL browser selain `http://`, `https://`, atau `works://new-tab` disanitasi ke `works://new-tab`.
- **Sinkronisasi dokumen (usulan 33.0):** `docs/PLAN.md` (baris 76) dan `docs/design/rencana-fase-27-36.md` (`33.0 ⏸` selesai PR #961, rujukan `inspector/sources-card.tsx:125-128`, dan catatan sinkronisasi bounds `WebContentsView` terhadap overlay DOM di 34.6).
- **Bukti verifikasi:**
  - `npm run typecheck -w @works/ui`: 0 error.
  - `npm run lint -w @works/ui`: 0 error (73 warning `react-refresh/only-export-components` pra-eksis di berkas lain).
  - `vitest run --maxWorkers=2 src/lib/workspace/ src/lib/no-indonesian-strings.test.ts src/lib/text-sweep.test.ts`: 23/23 lulus (11 `model.test.ts`, 6 `persistence.test.ts`, 2 `no-indonesian-strings.test.ts`, 4 `text-sweep.test.ts`).
  - `services/agent/.venv/Scripts/python.exe -m unittest test_repo_hygiene.py test_docs_sync.py`: 13/13 OK.
