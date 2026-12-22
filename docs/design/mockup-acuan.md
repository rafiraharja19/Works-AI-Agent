# Acuan Mockup Terbaru (Vault Obsidian)

Penunjuk ke mockup TERBARU milik pemilik. Berkas HTML **tidak disalin** ke repo (salinan cepat basi); baca langsung dari path mutlak di bawah.

## Aturan baca
1. Baca mockup langsung dari path vault. Untuk mockup, **vault menang**: jangan andalkan salinan lama `docs/design/mockup-*.html` bila bertentangan.
2. Path hanya ada di komputer pemilik. Bila path tidak terjangkau, berhenti dan tanya orkestrator; jangan menebak isi mockup.
3. Hierarki sumber desain: (1) mockup vault + [docs/PLAN.md](../PLAN.md); (2) repo https://github.com/stablyai/orca, hanya bila keduanya diam; (3) bila dua sumber bertentangan, tanya pemilik.
4. Fitur yang tidak tergambar di mockup mana pun tetap butuh mockup sisipan yang disetujui pemilik ([ui-design.md](../contracts/ui-design.md)).

## Daftar mockup

| Peran dan cakupan | Berkas (path mutlak) | Grup |
|---|---|---|
| Prototipe gabungan utuh Works (**ACUAN UTAMA**): Orca Dark/Light, AppSidebar (New chat..Tasks di atas accordion Bots/Recents), popover Usage · all agents, Browser-Tab Workspace + Split Groups + Drag-Edge Resize + Snap Collage 1-4, Menu + 3-Lapis, Tab ContextMenu, Settings Full Screen (menggantikan drawer SidePanel terpisah di `mockup-bot-works-v5.html`) | `D:\Obsidian-Vaults\mockup-works-unified.html` | D1-D4, F1-F6, G1-G5, H1-H4 |
| Design system, palet Dark/Light, WCAG, kontrol UI (5 tab): token warna, matriks kontras WCAG 2.1, font Geist/Geist Mono/Fira Code/JetBrains Mono, playground 21 primitif kontrol | `D:\Obsidian-Vaults\mockup-design-system-orca-works.html` | G1-G5 |
| Simulator fokus Browser-Tab Workspace dan Split Groups: 7 jenis tab, Pinned Home, Menu + 3-Lapis, ChatLandingState/BotFirstScreen, Settings size Full Screen | `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html` | H1-H4 |
| Detail UI Bot v5.3: CreateBotModal, Settings > Bots, avatar/identitas Bot, chip Lampu Status dan Logo Provider, popover Usage · all agents (tata letak SidePanel sudah disatukan ke `mockup-works-unified.html`) | `D:\Obsidian-Vaults\mockup-bot-works-v5.html` | F1-F6 |
| Mockup SISIPAN Fase 30.8 Margin Explain (C3): kartu catatan di margin kanan, ambang lebar, penumpukan, Pin, menu ⋯; **acuan resmi** (disetujui pemilik 2026-12-09/10; kode merge) | `D:\Works-AI-Agent\<worktree>\docs\design\mockup-margin-explain.html` (di repo, bukan vault) | C3 |
| Mockup SISIPAN Fase 31.2a ContextCard stacked bar (C5): bar multi-warna, rincian, sisa sebelum auto-compact, Compact session; **acuan resmi** (disetujui pemilik 2026-12-09/10; kode merge) | `D:\Works-AI-Agent\<worktree>\docs\design\mockup-context-card.html` (di repo, bukan vault) | C5 |
| Mockup SISIPAN Fase 31.4a Settings > Desktop, kartu Dependencies (C4): External programs (Claude Code, Codex, Ollama, LM Studio) + Prompt rules (Ponytail, Caveman) dengan pratinjau diff, progres indeterminate saat Update, Reset tanpa dialog, keadaan galat; **acuan resmi** (disetujui pemilik 2026-12-09/10; kode merge) | `D:\Works-AI-Agent\<worktree>\docs\design\mockup-settings-desktop-deps.html` (di repo, bukan vault) | C4 |
| Menu tray Fase 31.5 (C7, Usulan A): TIDAK ada mockup HTML; acuannya daftar menu yang disetujui pemilik (`docs/status/fase-31-5-tray.md`) dan screenshot render menu di `docs/design/screenshots/fase-31-5-tray/` | `docs/design/screenshots/fase-31-5-tray/` (di repo) | C7 |
| Suplemen Tim Bot Fase 35 (35.5b Item/Needs you dan antrean, 35.6b Soul/Memory, 35.6c Look-around/upkeep, 35.7b Who can ask/notifikasi, impor Orca, popover Usage); **menunggu persetujuan pemilik** | `docs/design/mockup-tim-bot-suplemen.html` (di repo, bukan vault) | F1-F6 |
| Lampiran audit 4 kategori (39 seksi Settings + 7 halaman AppRail Orca lawan Works) | `D:\Obsidian-Vaults\Works\08 - Audit Halaman & Pengaturan Orca vs Works.md` | I1-I5 |

## Selisih terbuka mockup vault lawan keputusan merge

Status: **DIPUTUSKAN pemilik 2026-12-09 (item 94)**; dicatat di `works-design.md` Lampiran A §11. Angka vault diverifikasi langsung di berkas pada 2026-12-09.

| Hal | Mockup vault | Keputusan/kondisi merge | Status |
|---|---|---|---|
| Lebar sidebar | 245 px, rentang 190-360 (`mockup-works-unified.html`: `sidebarWidth: 245`, `Math.max(190, Math.min(360, next))`) | belum ikut mockup | Sudah diputuskan pemilik: ikut mockup, diterapkan di Fase 30.6 |
| Radius dialog | 10 px (`mockup-design-system-orca-works.html`: `rounded-[10px]`) | 16 px (`works-design.md` bagian Radius: dialog) | KEPUTUSAN (tetap 16 px; mockup vault kalah) |
| Switch | 34×18 (`mockup-design-system-orca-works.html`) | 32×18 (`works-design.md` tabel kontrol) | KEPUTUSAN (tetap 32×18; mockup vault kalah) |
| Tinggi tombol footer dialog | 32 px (`mockup-design-system-orca-works.html`, `dialogCancelBtn`/`dialogConfirmBtn`) | belum ikut mockup | Sudah diputuskan pemilik untuk Fase 29.9c |

Tombol footer dialog dan tombol arsip Restore/Delete 32 px dikecualikan dari aturan sentuh 40 px ≤ 720 px. Semua keputusan dicatat di `works-design.md` Lampiran A §11.
