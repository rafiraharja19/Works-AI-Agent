# Status Fase 33.4 — Menu `+` Tiga Lapis, `TabTypeRegistry`, & Ikon Dinamis Chip Tab

**Status:** Selesai implementasi + revisi accordion vertikal `Create tab` & posisi tombol `+` tepat di kanan tab terakhir (`#145`), pengujian lokal, dan screenshot terang/gelap — menunggu peninjauan PR `#966` oleh pemilik  
**Branch:** `fase-33-4-new-tab-menu` (basis `main` @ `8d3e380e`, pasca merge PR `#965`)  
**Rujukan desain:** `docs/ARCHITECTURE.md` (§15.2.2, §15.2.3), `docs/design/rencana-fase-27-36.md` (§5 Fase 33.4), `D:\Obsidian-Vaults\mockup-works-unified.html` (`L138-146`, `L900-958`)

## Ringkasan Perubahan

### 1. `TabTypeRegistry` (`apps/ui/src/lib/workspace/tab-registry.ts`)
- Registry deklaratif terpusat `TAB_TYPE_REGISTRY` untuk seluruh 7 `WORKSPACE_TAB_KINDS` (`chat`, `bot-chat`, `side-chat`, `terminal`, `browser`, `file-preview`, `bot-settings`) serta preset shell (`pwsh`, `git-bash`, `cmd`, `wsl`) dan peluncur CLI (`claude`, `codex`, `gemini`, `hermes`, `openclaw`).
- Tiap entri mendefinisikan `id`, `kind`, `label` (sentence case Inggris), `group` (`"create-row" | "bot-context" | "agent-cli" | "workspace"`), `isAvailable({ isDesktop })`, `canCreate(ctx)`, dan `createDefault(ctx)` (termasuk `url: SAFE_NEW_TAB_URL` & `dormant: false` untuk browser baru).
- Helper deteksi Omnibox (`detectOmniboxUrl`, `detectOmniboxFilePath`, `extractBrowserHostname`, `extractPublicHttpsHostname`, `isPublicFaviconHostname`) dan persistensi baris `Create tab` (`loadCreateRowIds` / `saveCreateRowIds` ke `localStorage` kunci `works.workspaceCreateRow.v1`).

### 2. Menu `+` Tiga Lapis (`apps/ui/src/components/workspace/new-tab-menu.tsx`)
- Menghubungkan tombol `+` (`aria-label="New tab"`, ditempatkan rapat di kanan `[data-workspace-tab-strip]` tanpa `flex-1` agar mengikuti tab terakhir dan diikuti `[data-workspace-tab-spacer]` `flex-1 h-full` tanpa `data-no-drag` untuk drag jendela OS, drop tab, & klik kanan strip sebelum `[data-workspace-tab-actions]`) ke `NewTabMenu` berbasis Radix `Popover` (`w-80`, `bg-popover`, `border-border-strong`, `rounded-xl`, `shadow-popover`, `z-(--z-menu)`, `collisionPadding={8}`), sambil tetap menghormati prop `onNewTab` khusus bila diberikan pemanggil.
- **Lapis 1 (Omnibox):** input `autoFocus`, navigasi keyboard (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`), menyaring tab terbuka lintas seluruh grup split (klik langsung mengaktifkan grup & tab target), mendeteksi URL/host (membuka tab `browser` baru dengan `sanitizeBrowserUrl` & `dormant: false`), mendeteksi path/ekstensi berkas (membuka `file-preview`), serta menyaring percakapan recent, Bot, dan entri registry.
- **Lapis 2 (`Create tab`):** header memakai tombol toggle accordion (`[data-new-tab-create-toggle]`, `ChevronDown`/`ChevronRight` `icon-sm`, persisten ke `localStorage` kunci `works.workspaceCreateAccordion.v1`, default `true`) di kiri dan tombol `Customize` di kanan. Daftar aksi memakai daftar vertikal satu kolom terbatas tinggi dan scrollable (`max-h-36 space-y-0.5 overflow-y-auto`) dengan gaya baris penuh seragam Lapis 3, ikon SSOT di kiri, serta lencana kategori netral (`Shell`, `Browser`, `File`, `Chat`) di kanan untuk `PowerShell`, `Git Bash`, `Works browser`, `Open file`, `Side chat`, serta `Command prompt` & `WSL` lewat panel `Customize` inline terbatas tinggi (`max-h-36 space-y-1 overflow-y-auto`, `<Checkbox>` tersimpan ke `localStorage` kunci `works.workspaceCreateRow.v1`). Aksi `Open file` membuka mode pilih file inline (input path + daftar berkas + tombol `Browse…` desktop jika tersedia) tanpa `window.prompt()`.
- **Lapis 3 (Konteks Bot vs Non-Bot):** menampilkan `"New chat with <Bot>"` berbadge `"Context"`, Bot lain, `"New general chat"` (disertai `startNewConversation()`), dan `"Bot settings: <Bot>"` saat grup aktif memiliki konteks Bot (`botId` pada tab aktif atau `PinnedHomeTabSlot`); di luar konteks Bot menampilkan `"New general chat"`, peluncur CLI (`Claude Code`, `Codex`, `Gemini CLI`, `Hermes`, `OpenClaw`), dan percakapan recent.

### 3. SSOT Ikon Dinamis Chip Tab (`tab-meta.tsx`, `provider-logo.tsx`, `file-type-icon.tsx`)
- Menambah aset SVG lokal tersanitasi untuk shell terminal di `apps/ui/src/assets/logos/`:
  - `powershell.svg` (MIT `vscode-icons`, inline `<stop>` tanpa `href=`, id `ps-grad-*` unik) — SHA-256 `b944f4a1673acbbd9a9f3a3d10cfabc5c97b3ed114d165ad88035fcbed509dba`
  - `git.svg` (CC0-1.0 `simple-icons`, `#F05032`) — SHA-256 `a9c42466568603e54aa238db3e49292ae35fa94d12f966989395b7a24b204f62`
  - `wsl.svg` (CC0-1.0 `simple-icons` Ubuntu, `#E95420`) — SHA-256 `ad64d0329f6ffafe7186bc29c2274b230103e27af1bb12fbb9da4ddf22212fc8`
- Mendaftarkan `powershell`, `git`, `wsl`, `gemini` (dan alias `pwsh`, `git-bash`, `ubuntu`, `gemini-cli`) ke `BRAND_LOGOS` di `provider-logo.tsx`, serta menambah varian `fallbackVariant="initial"` pada `ProviderLogo` agar tab `chat` untuk provider non-SVG (`deepseek`, `groq`, dll.) menampilkan lencana inisial huruf pertama (tidak tertukar dengan ikon `Bot`), sedangkan `ProviderLogo` bawaan tetap tidak berubah.
- `WorkspaceTabIcon` (`tab-meta.tsx`), `WorkspaceTabPill`, `WorkspaceTabViewport`, dan `NewTabMenu` memakai sumber ikon yang sama:
  - `bot-settings`: menampilkan avatar bulat dengan lencana gear `Settings` kecil di sudut kanan bawah (atau ikon `Settings` tanpa avatar) agar langsung dibedakan dari `bot-chat`.
  - `browser`: menghormati restore aman **O-3** (`dormant !== false` atau `works://new-tab` → `Globe` tanpa request jaringan); saat aktif (`dormant === false`) dengan URL `https://` publik memanggil `loadLocalFavicon(/api/favicon?domain=...)` dan fallback ke lencana inisial domain semantik (`domainInitial(hostname)`) saat gagal/404/`http://`/`localhost`.
  - `file-preview`: merender `<FileTypeIcon name={basename} className="h-4 w-auto shrink-0" />` dengan ekstensi tambahan (`yml`, `yaml`, `toml`, `xml`, `ps1`, `bat`, `cmd`, `env`, `log`, `ini`, `sh`, `.env`) dan fallback `FileText`.

## Berkas yang Ditambah / Diubah
- **Aset & PROVENANCE:** `apps/ui/src/assets/logos/{powershell.svg,git.svg,wsl.svg,PROVENANCE.md}`
- **Kode UI:** `apps/ui/src/lib/workspace/{tab-registry.ts,index.ts}`, `apps/ui/src/components/{provider-logo.tsx,file-type-icon.tsx}`, `apps/ui/src/components/workspace/{new-tab-menu.tsx,tab-meta.tsx,workspace-tab-bar.tsx,workspace-tab-pill.tsx,workspace-tab-viewport.tsx,workspace-split-view.tsx,workspace-context.ts,workspace-provider.tsx,index.ts}`
- **Pengujian:** `apps/ui/src/lib/workspace/tab-registry.test.ts`, `apps/ui/src/lib/text-sweep.test.ts`, `apps/ui/src/components/{controls-gate.test.tsx,file-type-icon.test.tsx}`, `apps/ui/src/components/workspace/{new-tab-menu.test.tsx,tab-meta.test.tsx,workspace-tab-bar.test.tsx}`, `apps/desktop/test/{fase-33-4-new-tab-menu-interaksi.mjs,fase-33-2-workspace-tab-bar-interaksi.mjs}`
- **Dokumen:** `docs/ARCHITECTURE.md`, `docs/PLAN.md`, `docs/design/rencana-fase-27-36.md`, `docs/status/fase-33-4-new-tab-menu.md`

## Gerbang Verifikasi (Pasca Edit Terakhir)
Dijalankan setelah edit terakhir pada branch `fase-33-4-new-tab-menu`:
- `npm run typecheck -w @works/ui`
- ESLint `@works/ui` (`eslint src`, `0` error)
- Vitest penuh `@works/ui` (seluruh suite termasuk `provider-logo-provenance.test.ts`, `design-tokens.test.ts`, `no-indonesian-strings.test.ts`, `text-sweep.test.ts`)
- `npm run build -w @works/ui`
- `npm test -w @works/desktop`
- Uji Electron nyata: `fase-33-4-new-tab-menu-interaksi.mjs`, `fase-33-3-split-collage-interaksi.mjs`, `fase-33-2-workspace-tab-bar-interaksi.mjs`
- Python & tautan: `unittest test_repo_hygiene test_docs_sync` di `services/agent` + `links.py`

## Daftar Screenshot (`docs/design/screenshots/fase-33-4-new-tab-menu/`)
1. `light-1280x800-menu-open.png`
2. `dark-1280x800-menu-open.png`
3. `light-720x800-menu-open.png`
4. `dark-720x800-menu-open.png`
5. `light-1920x1080-menu-open.png`
6. `dark-1920x1080-menu-open.png`
7. `light-1280x800-customize.png`
8. `dark-1280x800-customize.png`
9. `light-1280x800-omnibox-url-file.png`
10. `dark-1280x800-omnibox-url-file.png`
11. `light-1280x800-bot-context.png`
12. `dark-1280x800-bot-context.png`
13. `light-1920x1080-all-icons-showcase.png`
14. `dark-1920x1080-all-icons-showcase.png`
15. `light-1280x800-all-icons-showcase.png`
16. `dark-1280x800-all-icons-showcase.png`
17. `light-720x800-all-icons-showcase.png`
18. `dark-720x800-all-icons-showcase.png`
