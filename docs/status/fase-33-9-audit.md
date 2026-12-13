# Status Fase 33.9 — Audit Menyeluruh Fase 33 (Workspace Shell)

**Status:** Selesai audit dokumen-saja, verifikasi suite non-Electron, & sinkronisasi dokumen — PR dibuka (menunggu tinjauan pemilik; tidak di-merge)  
**Branch:** `fase-33-9-audit`  
**Basis `origin/main`:** `e36c582d` (`e36c582d587b15655decab0acab48dd8bc95b944`, pasca merge PR `#968`)  
**Item papan:** `#148` (`Fase 33.9: Audit menyeluruh Fase 33 (Workspace shell)`)  
**Laporan audit lengkap:** [docs/design/audit-fase-33.md](../design/audit-fase-33.md)

## Ringkasan Audit
- **Cakupan PR:** `#961` (`33.0`), `#963` (`33.1`), `#964` (`33.2`), `#965` (`33.3`), `#966` (`33.4`), `#967` (`33.5`), `#968` (`33.6`).
- **Kontrak dokumen-saja:** 0 baris kode produk atau tes diubah (`apps/`, `services/`, `packages/`, `scripts/`, `tests/` 100% bersih); hanya 4 berkas dokumen di `docs/` yang dibuat/diperbarui.
- **Jumlah temuan:** **0 Kritis**, **0 Tinggi**, **5 Sedang (`F33-1`–`F33-5`)**, **7 Rendah (`F33-6`–`F33-12`)**:
  - `F33-1` (`S`): `THIRD_PARTY_NOTICES.md` belum mencantumkan lisensi MIT `vscode-icons` (`powershell.svg`) dan `git.svg`/`wsl.svg` (`simple-icons` CC0-1.0); `provider-logo-provenance.test.ts` baru mengecek `KNOWN_PROVIDER_LOGOS`, belum `BRAND_LOGOS`.
  - `F33-2` (`S`): `pruneMissingTargets` (`apps/ui/src/lib/workspace/persistence.ts:350-388`) sudah diuji namun belum pernah dipanggil di `WorkspaceProvider` / `store.ts`.
  - `F33-3` (`S`): bentrokan `Ctrl+\` (`mod+\`) di `/chat` saat fokus berada di input/composer (`allowInInput: false` kalah oleh `toggle-sidebar` `allowInInput: true`) vs di luar input (`splitActiveTabRight` menang).
  - `F33-4` (`S`): `poppedOutWorkspaceTabs` (`apps/ui/src/lib/side-chat/window-bridge.ts:9`) hanya di memori — tab `side-chat` yang di-pop-out hilang bila jendela utama reload sebelum jendela OS ditutup.
  - `F33-5` (`S`): akar flake `2/27` `omnibox-Enter` pada `fase-33-4-new-tab-menu-interaksi.mjs` (`setOmniboxValue` tanpa `input.focus()`) dan timing `250 ms` + pembulatan `Math.ceil` virtualizer pada `landing-to-chat` di `fase-33-6-chat-landing-state-interaksi.mjs`.
  - `F33-6`–`F33-12` (`R`): kode mati `rest.onDragStart` di `workspace-tab-pill.tsx:87`, tanpa batas grup tersembunyi di `deserializeWorkspaceLayout`, `aria-valuemin`/`max` statis `14`/`86` pada resizer vertikal (`18%`), jalur cadangan `SideChatLayout` sampai `34.3`, sinkronisasi `tab.title` dengan `customTitle`, path `links.py` di skill, dan `aria-checked` pada `menuitem` warna tab.
- **Rekomendasi tegas:** `Fase 34.1 🔒` **boleh langsung dimulai** (0 temuan Kritis/Tinggi), sambil menjadwalkan irisan kecil paralel `33.9b` (`S-s`) sebelum `34.3` / rilis `1.13.1` untuk `F33-1`, `F33-2`, `F33-3`, dan `F33-5` (`F33-4` ditutup di `34.3`).

## Verifikasi Komando Aktual di Worktree Audit
*(Electron E2E nyata tidak dijalankan sesuai kontrak; `npm ci --ignore-scripts` dijalankan lokal karena `node_modules` checkout utama kosong, artefak `.vitest/` dibersihkan setelah dibaca).*

- `npm run -w @works/ui typecheck`: **Lulus** (`exit 0`)
- `eslint src` (`apps/ui`): **Lulus** (`0` error, `75` warning `react-refresh/only-export-components` pra-eksis)
- `vitest run` (`apps/ui`): **Lulus** (`864/864` test suites, `2374/2374` test lulus, `0` failed, `0` skipped)
- `npm run -w @works/desktop test`: **Lulus** (`99/99` tes lulus)
- `services/agent/.venv/Scripts/python.exe -m unittest test_repo_hygiene.py test_docs_sync.py`: **Lulus** (`13/13` OK)
- `python -I ~/.agents/skills/icm-architect/scripts/links.py docs`: **0 broken pada berkas Fase 33.9** (`1064 files, 1647 links and inputs checked, 21 broken` pra-eksis pada arsip/dokumen lama)
