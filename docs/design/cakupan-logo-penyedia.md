# Cakupan pemakaian logo penyedia (Fase 30.5b)

Dokumen ini mendaftar semua tempat UI yang menampilkan nama penyedia/model dan apakah `ProviderLogo` (`apps/ui/src/components/provider-logo.tsx`) dipasang di sana. Dasar batas: `docs/design/rencana-fase-27-36.md` C1 dan baris 30.5 ("di kiri nama pada mention, kartu, dan heading"), `docs/PLAN.md` Fase 30, kontrak `docs/contracts/ui-design.md`, dan mockup v5.3 di vault (`providerLogo(...)` dipakai di menu model dan kartu penyedia). Tidak ada fitur atau layar baru; hanya penempatan logo pada elemen yang sudah menampilkan nama penyedia. Nomor baris mengacu pada `origin/main` d95a79d1.

**Aturan wajib:** setiap elemen baru/yang diubah yang menyebut penyedia atau produk pihak ketiga harus berlogo; lihat butir 6 di [ui-design.md](../contracts/ui-design.md). PR yang menambah elemen semacam itu memperbarui daftar ini.

## (a) Sudah memakai logo

| # | File:baris | Komponen | Konteks |
|---|---|---|---|
| A1 | `components/model-picker.tsx:122` | `ModelPicker` | Judul grup per penyedia di menu model komposer |
| A2 | `components/settings/providers-section.tsx:243` | `ProvidersSection` | Kartu penyedia di Settings → Models & keys |
| A3 | `components/settings/usage-section.tsx:361` | `UsageSection` | Tabel harian: penyedia di samping id model |
| A4 | `components/inspector/environment-card.tsx:67` | `EnvironmentCard` | Baris model di kartu Environment (inspector) |

## (b) Menampilkan nama penyedia tanpa logo, beserta klasifikasi (c)

| # | File:baris | Elemen | Klasifikasi | Alasan |
|---|---|---|---|---|
| B1 | `components/settings/providers-section.tsx:635` | Judul grup penyedia di daftar model (Settings → Models) | MASUK | Heading nama penyedia; 30.5 menyebut heading. Grup membawa `provider_id`. |
| B2 | `components/settings/keys-section.tsx:268` | Baris penyedia di kartu Keys | MASUK | Kartu nama penyedia; `provider.id` tersedia. |
| B3 | `components/settings/keys-section.tsx:423` | Baris kunci bawaan `gemini_api_key`, `groq_api_key`, `anthropic_api_key` | MASUK | Nama penyedia di kartu kunci; dipetakan ke id penyedia lewat tabel kecil. |
| B4 | `components/settings/key-import-dialog.tsx:167` | Judul dialog "Import {provider} keys" | MASUK | Heading dialog yang memuat nama penyedia. |
| B5 | `components/settings/usage-section.tsx:284` | Ringkasan per model: nama penyedia sebagai `hint` | MASUK | Sama dengan A3 tetapi di ringkasan bulanan; memakai prop `icon` `PaneRow` yang sudah ada. |
| B6 | `components/settings/provider-quick-add.tsx:218` | Daftar preset penyedia (langkah 1 "Add provider") | MASUK | Daftar nama penyedia; id yang tidak dikenal tampil sebagai huruf awal netral. Tinggi baris tidak berubah (ikon 16 px sebaris teks). |
| B7 | `components/settings/provider-quick-add.tsx:377` | Judul langkah "Connect {provider}" | MASUK (diperluas pemilik 2026-12-09) | Terpasang: `ProviderLogo` di kiri judul sheet lewat `titleLogoId` (`provider-quick-add.tsx:377`); logo juga ada di daftar B6. |
| B8 | `components/settings/local-model-catalog.tsx:827` | Judul kartu "Get Ollama models" | MASUK (diperluas pemilik 2026-12-09) | Terpasang: `PaneCard` `icon={<ProviderLogo providerId="ollama" />}` (`local-model-catalog.tsx:827`). |
| B9 | `components/settings/keys-section.tsx:423` (`tavily_api_key`, `brave_api_key`, `claude_code_oauth_token`) | Layanan pencarian web dan token agen | MASUK (diperluas pemilik 2026-12-09) | Terpasang lewat `BrandLogo` (`keys-section.tsx:423`: `KEY_PROVIDER` untuk kunci penyedia, selain itu `BrandLogo name={secret.name}`); bukan penyedia model, jadi tidak di `KNOWN_PROVIDER_LOGOS`. |
| B10 | `components/settings/providers-section.tsx:457` | Combobox "Provider" di form tambah/ubah penyedia | TIDAK PERLU | Kontrol form dengan teks pilihan; opsi bukan kartu/heading/mention. |
| B11 | `components/settings/chat-section.tsx:124`, `local-model-catalog.tsx` (kalimat status/catatan), `keys-section.tsx:199,279,295` (konfirmasi, label aksesibilitas), `providers-section.tsx:225,247,272,309` | Nama penyedia di dalam kalimat, tooltip, `aria-label`, konfirmasi | TIDAK PERLU | Teks berjalan atau label aksesibilitas; logo di dalam kalimat tidak berguna. |
| B12 | `components/model-picker.tsx` (tombol pemicu) | Tombol menampilkan nama model saja | MASUK | Perluasan pemilik 2026-12-09: `ProviderLogo` (aria-hidden, `icon-md`) di kiri nama model terpilih; Auto tanpa logo. |

### Tempat yang disebut pemilik tetapi tidak menampilkan nama penyedia

Pencarian (`provider`, `provider_id`, `providerId`, nama penyedia literal) di `components/` dan `routes/` di luar Settings tidak menemukan nama penyedia/model/konektor di: popover mention, chat block, header percakapan, penanda agen di transkrip, Inbox, Tasks, Knowledge, side chat, kartu artefak/sumber. Tidak ada elemen untuk diberi logo; menambahkan nama penyedia di sana berarti fitur baru, jadi TIDAK PERLU. Satu-satunya tempat non-Settings dengan nama penyedia adalah A1 dan A4.

## (d) Produk dan layanan pihak ketiga selain penyedia model (perluasan 2026-12-09)

Pemilik memperluas cakupan (item 90): B7, B8, B9 kini MASUK, ditambah produk/layanan pihak ketiga. Batas tetap: logo hanya dipasang di elemen yang SUDAH menampilkan nama; tanpa fitur, layar, atau perilaku baru. Id server MCP dan nama plugin ditentukan pengguna, jadi logo dipetakan lewat pengenal merek yang dikenal (nama cocok persis, huruf kecil); yang tidak dikenal memakai ikon generik yang sudah ada.

| # | Lokasi | Elemen dan nama produk | Klasifikasi | Catatan |
|---|---|---|---|---|
| C1 | `settings/access-section.tsx:516` | Daftar server MCP: `{server.id}` | MASUK | Logo bila id dikenal (github, notion, slack, linear, dll.); lainnya ikon `Plug` generik. |
| C2 | `settings/access-section.tsx:298` | Judul dialog "Configure {server.id}" | MASUK | Pemetaan sama dengan C1. |
| C3 | `inspector/connectors-card.tsx:37` | Kartu Connectors: baris `{server.id}` dan tombol "Sign in to {id}" | MASUK | Logo di kiri nama; tombol tetap memakai `aria-label`. |
| C4 | `settings/plugins-section.tsx:53,163,200` | Server MCP milik plugin dan baris plugin: `{plugin.name}` | MASUK | Hanya bila nama dikenal; plugin buatan sendiri tanpa logo. |
| C5 | `knowledge/catalog-tab.tsx:34` | Entri katalog skill/server/plugin: `{item.name}` | MASUK | Pemetaan nama merek yang sama. |
| C6 | `inspector/git-row.tsx:139,145,147` | "Connect GitHub" dan baris repo | MASUK | Ganti glyph lucide `Github` dengan logo GitHub (mono `currentColor`). |
| C7 | `settings/remote-section.tsx:160` | Kartu Telegram (glyph buatan sendiri) | MASUK | Ganti `TelegramIcon` dengan logo resmi Telegram. |
| C8 | `settings/whatsapp-card.tsx:68` | Kartu WhatsApp (glyph buatan sendiri) | MASUK | Ganti `WhatsAppIcon` dengan logo resmi WhatsApp. |
| C9 | `settings/notifications-section.tsx:93` | Baris "Telegram notifications" | MASUK | Logo Telegram. |
| C10 | `settings/email-card.tsx:38-79` | Baris Gmail dan "Connect Gmail", "Google sign-in client" | MASUK | Logo Gmail dan Google. |
| C11 | `settings/google-section.tsx:286` | Kartu "Google Drive" dan heading klien OAuth Google | MASUK | Logo Google Drive (sudah ada `google-drive-icon.tsx`) dan Google. |
| C12 | `files/save-menu.tsx:57`, `files/attach-menu.tsx` | "Save to Google Drive" | TIDAK PERLU | Sudah berlogo Drive berwarna (A-kategori); attach-menu hanya status teks. |
| C13 | `settings/external-agents-section.tsx:42-77,161`, `style-dashboard.tsx:126,181`, `keys-section.tsx` (`claude_code_oauth_token`) | "Claude Code", "Codex" | MASUK | Logo Claude Code dan Codex (OpenAI) di baris/judul; B9 sebagian. |
| C14 | `settings/keys-section.tsx` (`tavily_api_key`, `brave_api_key`) | Tavily, Brave Search (B9) | MASUK | Logo Tavily dan Brave. |
| C15 | `settings/developer-section.tsx:30,136` | Label agen `openclaw`, `hermes`, `claude` | MASUK bila logo ada | Tanpa logo resmi: ikon generik, dilaporkan. |
| C16 | `settings/browser-section.tsx:88-125` | "Playwright Extension", Edge, Chrome | MASUK | Logo Playwright, Microsoft Edge, Google Chrome. |
| C17 | `provider-quick-add.tsx:232` | Judul "Connect {provider}" (B7) | MASUK | Logo di judul sheet; perlu prop ikon pada judul (lihat C18). |
| C18 | `settings/local-model-catalog.tsx:826` | `PaneCard title="Get Ollama models"` (B8) | MASUK | Tambah prop `icon` opsional pada `PaneCard` (`kit.tsx`); default tidak berubah, jadi pane lain tidak terpengaruh. |
| C19 | `settings/providers-section.tsx:363-370` | Label sumber harga models.dev, OpenRouter | TIDAK PERLU | Teks berjalan di catatan harga. |
| C20 | `knowledge/tools-card.tsx:110`, `inbox-page.tsx:36`, `tasks/activity-tab.tsx:40` | "Manage MCP servers", ikon jenis (plugin/mcp), "Needs sign-in" | TIDAK PERLU | Kategori generik, bukan nama produk. |
| C21 | Kartu interaktif Connect/Authorize/OAuth di chat (`question-card`, kartu aksi) | Tidak ada nama produk pihak ketiga | TIDAK PERLU | Pencarian `connect`, `authorize`, `oauth`, `sign in` di komponen chat hanya menemukan C3 (Inspector) dan C6; kartu chat tidak menampilkan nama produk, jadi tidak ada yang diberi logo. Menambahkan nama = fitur baru (DI LUAR PLAN). |
| C22 | Obsidian, Notion, Slack, Linear, Discord, Figma, Supabase | Tidak ada string di kode UI | DI LUAR PLAN | Hanya muncul sebagai id MCP buatan pengguna (C1-C5); tidak diimplementasikan sebagai fitur. |

## Ringkasan

- MASUK (diimplementasikan di PR ini): B1–B6; B7–B9, B12 dan C1–C11, C13–C18 setelah perluasan pemilik 2026-12-09 (terpasang lewat `BrandLogo`; id MCP/plugin/katalog tak dikenal tanpa logo, bukan ikon `Plug`). Nama yang hanya ada di kalimat juga dipasang berlogo inline (Fase 30.9d, keputusan pemilik item 94): Edge/Chrome (C16, `browser-section.tsx`), `style-dashboard.tsx` Claude Code/Codex (C13, baris "Not shown for"). Developer-section (C15): hanya baris impor, `openclaw`/`hermes` berlogo dari Orca.
- TIDAK PERLU: B10–B11, C12, C19–C21 dan semua tempat non-Settings.
- DI LUAR PLAN (hanya dicatat): C22.

## Logo agent (2026-12-10, KO-19)
Sumber: SVG `icon` ACP Registry; cadangan PNG Orca `src/shared/agent-icons/` ≤ 64 px; tanpa keduanya ikon generik. Cakupan: pemilih composer (grup "More agents"), Settings > Agents 37.11c, menu `+` Terminal 34.5c, chip Bot 35.5. Dikerjakan di 37.11d.

## Fase 31.4a: kartu Dependencies di Settings > Desktop (mockup, 2026-12-10)
Elemen baru (belum dikode; mockup `docs/design/mockup-settings-desktop-deps.html`) yang menyebut produk pihak ketiga, semua MASUK dan berlogo di kiri nama (ui-design butir 6):

| # | Elemen | Logo | Berkas |
|---|---|---|---|
| E1 | Baris Claude Code (External programs); judul dialog "Update Claude Code?" | anthropic | `anthropic.svg` (ada) |
| E2 | Baris Codex | openai | `openai.svg` (ada) |
| E3 | Baris Ollama | ollama | `ollama.svg` (ada) |
| E4 | Baris LM Studio | lmstudio | `lmstudio.svg` (BARU, lobe-icons MIT) |
| E5 | Baris Ponytail, header pratinjau, judul dialog Apply/Reset | ponytail | `ponytail.svg` (BARU, MIT) |
| E6 | Baris Caveman, header pratinjau | caveman | `caveman.svg` (BARU, Apache-2.0) |
| E7 | Keterangan "Upstream: GitHub" kelompok Prompt rules | github | `github.svg` (ada) |

Langkah 2 (implementasi) SELESAI: `lmstudio`, `ponytail`, `caveman` sudah terdaftar di `BrandLogo` (`apps/ui/src/components/provider-logo.tsx`), `colored:false` untuk `lmstudio` dan `ponytail`, `colored:true` untuk `caveman`. Catatan: keputusan 31.4 menghapus dialog Update/Apply/Reset (tanpa dialog), jadi "judul dialog" pada E1 dan E5 tidak lagi berlaku; logo tetap tampil di baris dan header pratinjau.

## Fase 32.4 Health checks (kartu di Settings > Diagnostics)

Mockup `docs/design/mockup-health-checks.html`. Elemen yang menyebut produk pihak ketiga, semua berlogo di kiri nama (ui-design butir 6):

| # | Elemen | Logo | Berkas |
|---|---|---|---|
| H1 | Baris "Docker" | docker | `docker.svg` (BARU, simple-icons CC0) |
| H2 | Baris "Tailscale serve" | tailscale | `tailscale.svg` (BARU, simple-icons CC0) |
| H3 | Baris "Provider keys": nama provider di rincian | per `provider_id` lewat `ProviderLogo` | ada |
| H4 | Baris "Channels": Telegram, WhatsApp di rincian | telegram, whatsapp | ada |
| H5 | Baris "MCP pins", "Database", "Backups", "Disk space", "Role routes" | tanpa produk pihak ketiga | ikon generik lucide |

Status 34.5c (2026-12-16): menu `+` (daftar agen CLI; bagian "Agent (terminal)" dihapus 2026-12-17) memakai logo Claude Code, Codex, Gemini CLI (BrandLogo yang sudah ada) dan Antigravity (PNG Orca ≤ 64 px, baris PROVENANCE). Agent lain di katalog tanpa logo terdaftar (mis. OpenCode, Copilot) memakai ikon Terminal generik sampai 37.11d.

## Fase 34.14c: impor bookmark dari profil browser (2026-12-17)

| # | Elemen | Logo | Berkas |
|---|---|---|---|
| I1 | Daftar profil di kartu impor bookmark (Chrome, Edge, Firefox) | chrome, edge, firefox lewat `BrandLogo` | `chrome.svg`, `edge.svg` (ada); `firefox.svg` (BARU, aset resmi Mozilla `mozilla/protocol-assets`, baris PROVENANCE) |
| I2 | Judul pratinjau "Chrome · Default" | sama dengan I1 | ada |
| I3 | Daftar profil dan judul pratinjau di kartu impor riwayat (34.14d) | chrome, edge, firefox lewat `BrandLogo` | ada (memakai ulang I1) |
| I4 | Kartu sumber cookie, daftar profil, dan judul pratinjau impor cookie dari profil Firefox (34.14e) | firefox lewat `BrandLogo` | ada (memakai ulang I1) |

## Fase 35.7: Settings › Teams & bots

| # | Elemen | Logo | Berkas |
|---|---|---|---|
| T1 | Sakelar kanal "Telegram" dan "WhatsApp" (kartu Budget and notifications) | telegram, whatsapp lewat `BrandLogo` | ada |
| T2 | Sakelar kanal "Email" | bukan produk pihak ketiga: ikon generik lucide `Mail` | - |
| T3 | Daftar centang "Connectors" (server MCP) di tab Team dan Bots | per id server lewat `BrandLogo`; tak dikenal: ikon generik `Plug` | ada |

## Fase 36.10c: panel resource manager (`resources/resource-panel.tsx`)

Baris proses, tab, terminal, dan program memakai `BrandLogo` bila namanya cocok merek yang dikenal (huruf kecil, spasi boleh jadi `-`); selain itu ikon netral (terminal, globe, jendela, roda gigi). Logo `aria-hidden` karena namanya terbaca. Tidak ada logo baru. Sakelar memakai huruf W dan ikon monitor (bukan merek pihak ketiga).

## Fase 38.3: kartu Popular MCPs (halaman Catalog)

| Nama | Logo | Catatan |
|---|---|---|
| GitHub | `github.svg` | |
| Google Workspace | `google.svg` | |
| Git | `git.svg` | |
| Context7 | monogram | belum ada logo dengan sumber dan izin tercatat |
| Fetch | monogram | server referensi Model Context Protocol, tanpa logo sendiri |
