# Pemasangan desain baru (daftar periksa E1–E6)

Aturan: [works-design.md](works-design.md) §2, §3, §4.1, §9 (disetujui pemilik 2026-12-23). Daftar 233 baris berasal dari inventaris kategori kartu (2026-12-23); nomor baris berkas adalah keadaan saat inventaris dibuat dan bisa bergeser.

Kolom "Pasang": `belum`, `terpasang (#PR)`, atau `tidak perlu`. Setiap PR tahap E memperbarui kolom ini dan melampirkan tangkapan layar terang dan gelap (1280 dan 720) untuk disetujui pemilik. Selesai bila tidak ada lagi `belum`.

Tahap E2 mengubah tampilan baris E3–E5 yang memakai komponen bersama; baris itu tetap `belum` sampai diperiksa di tahapnya.

| Tahap | Isi | Baris diubah | Baris dikecualikan |
|---|---|---|---|
| E1 | Token warna dan font (`styles.css`, `local-fonts.ts`); dan komponen yang memakainya (sidebar, Recents, kanvas chat, panel kanan, sidebar Settings); dipasang sendiri dalam satu PR. Terpasang (#1091) | — | — |
| E2 | Komponen bersama (`kit.tsx`, `ui/switch.tsx`) | 2 | 4 |
| E3 | Baris Settings yang ditulis tangan | 102 | 11 |
| E4 | Halaman lain (Inbox, Tasks, Knowledge, komponen Bot) | 25 | 28 |
| E5 | Chat dan artefak | 12 | 49 |
| E6 | Tes penjaga (seperti `apps/ui/src/design-tokens.test.ts`) | — | — |

## Baris

| ID | Berkas:baris | Nama | Kat. | Status | Tahap | Pasang | Perubahan atau alasan |
|---|---|---|---|---|---|---|---|
| S1 | access-section.tsx:37 | Allowed folders | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S2 | access-section.tsx:118 | Outside allowed folders | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S3 | access-section.tsx:296 | Dialog tambah server | K8 | dikecualikan | E3 | tidak perlu | dialog/popover, garis header dan footer penuh |
| S4 | access-section.tsx:419 | Pengaturan server (`role=region`) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S5 | access-section.tsx:499 | Connectors | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S6 | appearance-section.tsx:232 | (tanpa judul, di bawah "General") | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S7 | appearance-section.tsx:406 | Code (`id=codeCard`) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S8 | approvals-section.tsx:67 | Rules | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S9 | approvals-section.tsx:188 | Approval requests | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S10 | approvals-section.tsx:235 | Always blocked | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S11 | automations-section.tsx:30 | Pause automations | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S12 | automations-section.tsx:47 | Scheduled tasks | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S13 | bot-docs.tsx:141 | Soul | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S14 | bot-docs.tsx:173 | Memory | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S15 | bot-docs.tsx:207 | History | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S16 | bot-docs.tsx:245 | (judul konflik, :245) | K7 | dikecualikan | E3 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| S17 | bots-section.tsx:44 | Bots in {team} | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S18 | bots-section.tsx:153 | Bot | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S19 | bots-section.tsx:188 | Settings | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S20 | bots-section.tsx:268 | Memory layers | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S21 | bots-section.tsx:285 | Archive | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S22 | browser-section.tsx:78 | Browser | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S23 | browser-section.tsx:214 | Allowed sites | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S24 | browser-section.tsx:278 | Vault | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S25 | browser-section.tsx:346 | Links | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S26 | browser-section.tsx:369 | Local apps | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S27 | chat-section.tsx:67 | (tanpa judul, di bawah "Messages" :66) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S28 | chat-section.tsx:83 | (tanpa judul, di bawah "Preview" :82) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S29 | chat-section.tsx:107 | (tanpa judul, di bawah "Voice & Input" :106) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S30 | data-section.tsx:45 | Data cleanup | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S31 | data-section.tsx:116 | Backups | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S32 | data-section.tsx:164 | Archived chats | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S33 | dependencies-card.tsx:562 | Dependencies | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S34 | desktop-section.tsx:87 | Desktop app | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S35 | desktop-section.tsx:129 | Maintenance | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S36 | desktop-section.tsx:172 | Quit | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S37 | desktop-section.tsx:184 | Desktop app (fallback) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S38 | developer-section.tsx:110 | Tool result compression (preview), judul ditemukan di baris :95 | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S39 | developer-section.tsx:150 | Import from another AI app | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S40 | lokal | (SCard/SRow) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S41 | diagnostics-section.tsx:82 | Capabilities | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S42 | diagnostics-section.tsx:211 | (judul multi-baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S43 | diagnostics-section.tsx:304 | Backend status | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S44 | diagnostics-section.tsx:334 | Connection | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S45 | diagnostics-section.tsx:20 | (SCard lokal) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S46 | email-card.tsx:38 | Email | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S47 | email-card.tsx:142 | Paired senders | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S48 | external-agents-section.tsx:35 | (judul multi-baris) | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S49 | external-agents-section.tsx:116 | Coding rules | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S50 | external-agents-section.tsx:202 | Runs | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S51 | google-section.tsx:178 | Google sign-in | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S52 | google-section.tsx:288 | Google Drive | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S53 | google-section.tsx:624 | Checklist | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S54 | keys-section.tsx:578 | API keys | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S55 | keys-section.tsx:533, :547 | form kunci baru | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S56 | learning-card.tsx:105 | (judul multi-baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S57 | learning-card.tsx:161 | Learned recently | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S58 | learning-card.tsx:183 | Waiting for you | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S59 | local-model-catalog.tsx:827 | Get Ollama models | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S60 | memory-upkeep-card.tsx:24 | Memory upkeep | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S61 | memory-upkeep-card.tsx:56 | Possible duplicates | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S62 | notifications-section.tsx:54 | (pembungkus judul, dipakai banyak pane) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S63 | notifications-section.tsx:159 | Notifications (fallback) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S64 | notifications-section.tsx:121 | (baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S65 | personal-section.tsx:71 | (tanpa judul, di bawah `copy.title` :70) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S66 | personal-section.tsx:88-90 | Dokumen | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S67 | plugins-section.tsx:195 | Installed plugins | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S68 | plugins-section.tsx:141 | (form lokasi plugin, wadah tidak dibaca) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S69 | proactive-card.tsx:46 | (judul multi-baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S70 | project-instructions-card.tsx:20 | Project instructions | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S71 | providers-section.tsx:210 | Providers | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S72 | providers-section.tsx:593 | (judul multi-baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S73 | providers-section.tsx:733 | Model catalog | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S74 | providers-section.tsx:896 | Roles | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S75 | push-card.tsx:49 | Notifications | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S76 | remote-section.tsx:101 | Remote access | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S77 | remote-section.tsx:176 | Paired devices | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S78 | remote-section.tsx:243 | Telegram | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S79 | remote-section.tsx:323 | Allowed accounts | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S80 | remote-section.tsx:85 | QR pairing | K7 | dikecualikan | E3 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| S81 | subagents-section.tsx:276 | Suggested profiles | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S82 | subagents-section.tsx:431 | (wadah `ImportPreview`, saat impor) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S83 | subagents-section.tsx:453 | (daftar profil) | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S84 | subagents-section.tsx:619 | (daftar) | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S85 | subagents-section.tsx:142-180 | form profil | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S86 | subagents-settings-card.tsx:40 | (tanpa judul) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S87 | team-section.tsx:115 | Identity | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S88 | team-section.tsx:151 | Defaults for bots | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S89 | team-section.tsx:208 | Budget and notifications | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S90 | team-section.tsx:262 | Team notes | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S91 | team-section.tsx:275 | Template | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S92 | team-section.tsx:284 | Archive or delete | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S93 | tool-hooks-card.tsx:93 | (judul multi-baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S94 | tool-hooks-card.tsx:141, :157, :160 | form hook | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S95 | tool-hooks-card.tsx:129, :163 | (baris form) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S96 | usage-section.tsx:52, :133, :341 | tabel data (`Usage`, `By day and model`, `By model`) | K6 | dikecualikan | E3 | tidak perlu | data/diff/kode, tetap penuh |
| S97 | usage-section.tsx:94 | (judul multi-baris) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S98 | usage-section.tsx:232 | This month | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S99 | usage-section.tsx:249 | Budget | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S100 | usage-section.tsx:308 | Usage | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S101 | usage-section.tsx:386 | Background learning | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S102 | webhooks-card.tsx:57 | Start from another app | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S103 | webhooks-card.tsx:151, :170 | daftar webhook, form | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S104 | whatsapp-card.tsx:68 | WhatsApp | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S105 | whatsapp-card.tsx:162 | Allowed numbers | K2 | diubah | E3 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| S106 | whatsapp-card.tsx:173 | (form nomor) | K1 | diubah | E3 | belum | judul keluar kartu, garis menjorok |
| S107 | whatsapp-card.tsx:51 | QR link code | K7 | dikecualikan | E3 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| S108 | key-import-dialog.tsx:157-216 | Impor kunci | K8 | dikecualikan | E3 | tidak perlu | dialog/popover, garis header dan footer penuh |
| S109 | provider-quick-add.tsx:373-391 | Tambah penyedia | K8 | dikecualikan | E3 | tidak perlu | dialog/popover, garis header dan footer penuh |
| S110 | subagent-icon-picker.tsx:49-97 | Pilih ikon | K8 | dikecualikan | E3 | tidak perlu | dialog/popover, garis header dan footer penuh |
| S111 | routes/settings.tsx:227 | sidebar navigasi | K5 | dikecualikan | E3 | tidak perlu | garis struktur, tetap penuh |
| S112 | routes/settings.tsx:322 | toolbar | K5 | dikecualikan | E3 | tidak perlu | garis struktur, tetap penuh |
| S113 | components/settings/pane-nav.tsx:59 | nav "On this pane" sticky | K5 | dikecualikan | E3 | tidak perlu | garis struktur, tetap penuh |
| H1 | kit.tsx:25-61 | Card (@deprecated) | K7 | dikecualikan | E2 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H2 | kit.tsx:75-90 | PaneCard | K1 | diubah | E2 | terpasang (#1097) | judul keluar kartu, garis menjorok |
| H3 | kit.tsx:92-132 | Row, PaneRow, FormRow | K1 | diubah | E2 | terpasang (#1097) | judul keluar kartu, garis menjorok |
| H4 | kit.tsx:152 | Badge | K7 | dikecualikan | E2 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H5 | kit.tsx:64 | PaneHeading | K1 | dikecualikan | E2 | tidak perlu | PaneHeading sudah di luar kartu |
| H6 | ui/switch.tsx:62 | SwitchRow | K7 | dikecualikan | E2 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H7 | ui/list-toolbar.tsx:32 | ListToolbar | K7 | dikecualikan | E4 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H8 | ui/dialog.tsx | Dialog, DialogHeader/Footer | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H9 | ui/popover.tsx, prompt-dialog.tsx | Popover, PromptDialog | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H10 | inbox-page.tsx:74 | item Waiting/Finished | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H11 | inbox-page.tsx:137 | SEC (judul Waiting/Running/Recent) | K2 | dikecualikan | E4 | tidak perlu | judul sudah di luar kartu |
| H12 | inbox-page.tsx:143 | UpdateRow | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H13 | inbox-page.tsx:210 | daftar Recent | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H14 | activity-tab.tsx:187-218 | Activity | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H15 | activity-tab.tsx:103 | AgentRunDialog | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H16 | job-permissions.tsx:67-97 | izin tugas | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H17 | jobs-tab.tsx:54-68 | pengulangan/waktu | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H18 | jobs-tab.tsx:151-200 | form tugas terjadwal | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H19 | jobs-tab.tsx:299-317 | daftar terjadwal | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H20 | log-tabs.tsx:86-102 | Audit log | K6 | dikecualikan | E4 | tidak perlu | data/diff/kode, tetap penuh |
| H21 | log-tabs.tsx:23-70 | AuditRow | K6 | dikecualikan | E4 | tidak perlu | data/diff/kode, tetap penuh |
| H22 | reminders-tab.tsx:44-66 | form pengingat | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H23 | reminders-tab.tsx:153-200 | Reminders, To do, Done | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H24 | workflows-tab.tsx:34 | Row | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H25 | workflows-tab.tsx:170-237 | Workflows, Runs | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H26 | workflow-steps-editor.tsx | editor langkah | K1 | dikecualikan | E4 | tidak perlu | belum dibuka rinci; tidak ada garis isian terlihat |
| H27 | catalog-tab.tsx:34 | Row | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H28 | catalog-tab.tsx:123, 357, 371, 537 | daftar teks | K7 | dikecualikan | E4 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H29 | catalog-tab.tsx:169-172, 344 | form repo/folder | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H30 | catalog-tab.tsx:305-381 | Your manifest folder | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H31 | catalog-tab.tsx:432-459 | Recommended | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H32 | catalog-tab.tsx:513-531 | Installed, Import | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H33 | catalog-tab.tsx:134 | detail | K6 | dikecualikan | E4 | tidak perlu | data/diff/kode, tetap penuh |
| H34 | memory-tab.tsx:38-80 | form memori | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H35 | memory-tab.tsx:165-185 | Memory | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H36 | skills-tab.tsx:34-239 | Row (34,107,188,239) | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H37 | skills-tab.tsx:163 | revisi | K7 | dikecualikan | E4 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H38 | skills-tab.tsx:185-285 | Deleted skills, Installed skills | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H39 | tools-card.tsx:51-105 | form tool | K1 | diubah | E4 | belum | judul keluar kartu, garis menjorok |
| H40 | tools-section.tsx:57-191 | Tools made by Works | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H41 | tools-section.tsx:120 | chip env | K7 | dikecualikan | E4 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H42 | waiting-tab.tsx:35-39 | Add a skill/plugin | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H43 | waiting-tab.tsx:66-70 | Waiting for your approval | K2 | diubah | E4 | belum | judul di luar, garis menjorok, sorotan baris penuh |
| H44 | bot-first-screen.tsx:341-379 | chip dan tombol pilihan | K7 | dikecualikan | E4 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| H45 | bot-proposals.tsx:174-178 | "suggests its setup" | K3 | diubah | E4 | belum | kartu usulan Bot dipadatkan |
| H46 | bot-proposals.tsx:132 | field perubahan | K3 | dikecualikan | E4 | tidak perlu | garis sudah menjorok |
| H47 | bot-proposals.tsx:98 | daftar | K3 | dikecualikan | E4 | tidak perlu | daftar tanpa garis |
| H48 | team-draft-review.tsx:169 | kartu Team | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H49 | team-draft-review.tsx:215 | kartu bot | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H50 | team-draft-review.tsx:164 | Review draft | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H51 | team-draft-review.tsx:371 | detail bot | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H52 | create-bot-modal.tsx:245-406 | New bot in ... | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H53 | create-team-modal.tsx:203-349 | New team | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H54 | team-draft-describe.tsx:27-52 | New team | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H55 | avatar-picker.tsx:193-261 | Choose photo | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H56 | cross-team-activity-popover.tsx:170-290 | Activity across teams | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H57 | template-gallery.tsx:127-179 | template | K8 | dikecualikan | E4 | tidak perlu | dialog/popover, garis header dan footer penuh |
| H58 | bot-doc-conflict.tsx:54-56 | dokumen | K6 | dikecualikan | E4 | tidak perlu | data/diff/kode, tetap penuh |
| H59 | team-list.tsx:367-489 | daftar tim | K5 | dikecualikan | E4 | tidak perlu | garis struktur, tetap penuh |
| C1 | chat-block.tsx:67-103 cangkang ChatBlock | judul artifact + jenis | K3 | dikecualikan | E5 | tidak perlu | garis bagian |
| C2 | chat-block.tsx:106-142 ChatBlockPreview (dipakai chat-artifact-card.tsx) | judul + "Open" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C3 | chat-artifact-card.tsx:61-113 thumbnail gambar | keterangan gambar | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C4 | chat-artifact-action.tsx:262 | "Proposed changes", "N actions" | K3 | diubah | E5 | belum | garis baris menjorok `--card-pad-x` |
| C5 | chat-artifact-quiz.tsx:110, 256 | judul kuis | K3 | diubah | E5 | belum | l.110 dan l.256 menjorok; garis bagian tetap |
| C6 | chat-artifact-options-card.tsx:48 | "Options" | K3 | diubah | E5 | belum | kisi menjorok |
| C7 | chat-artifact-kpi-card.tsx:45 | "KPI" | K3 | diubah | E5 | belum | kisi menjorok |
| C8 | chat-artifact-comparison-card.tsx:32 | "Comparison" | K6 | dikecualikan | E5 | tidak perlu | data/diff/kode, tetap penuh |
| C9 | chat-artifact-featured-card.tsx:31 | "Featured" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C10 | chat-artifact-progress.tsx:30 | "Progress" | K3 | diubah | E5 | belum | menjorok |
| C11 | chat-artifact-status.tsx:43 | "Status" | K3 | diubah | E5 | belum | menjorok |
| C12 | chat-artifact-recipe.tsx:36-38 | "Recipe" | K3 | diubah | E5 | belum | `ROW` menjorok; `SECTION` tetap |
| C13 | chat-artifact-carousel.tsx:36, 119 | "Carousel" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C14 | chat-artifact-recommendation-carousel.tsx | "Recommendations" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C15 | chat-artifact-audio.tsx | "Audio" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C16 | chat-artifact-image.tsx | "Image" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C17 | chat-artifact-chart.tsx | "Chart" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C18 | chat-artifact-parametric-chart.tsx:365 (kalkulator parametrik) | "Parametric chart" | K3 | diubah | E5 | belum | l.365 menjorok |
| C19 | chat-artifact-table.tsx:271, 288, 331 | "Table" | K6 | dikecualikan | E5 | tidak perlu | Catatan: kotak dalam kotak, layak ditinjau di mockup |
| C20 | chat-artifact-document.tsx | judul atau "Document" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C21 | chat-artifact-diagram.tsx:513, 552 | "Diagram" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C22 | chat-artifact-webapp.tsx:452 | "Interactive app" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C23 | chat-file-result.tsx:37 | nama berkas | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C24 | chat-calc.tsx:475, 576, chat-calc-tools.tsx:79-96, 183 (kalkulator persamaan di teks) | chip variabel, "Scenario comparison" | K7 | dikecualikan | E5 | tidak perlu | tabel = K6 |
| C25 | chat-code-block.tsx:468, 717, 1036; question-card/approval-blocks.tsx; chat-markdown.tsx:413-424 | blok kode, perintah, diff, tabel markdown | K6 | dikecualikan | E5 | tidak perlu | data/diff/kode, tetap penuh |
| C26 | chat-markdown.tsx:208 callout | callout | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C27 | question-card/question-card.tsx:397-425 (dipakai chat-pane-content.tsx:926, side-chat-content.tsx:113) | "Approval" / "Plan" / "Question" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C28 | question-card/rule-panel.tsx:128 | "Edit rule" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C29 | question-card.tsx QuestionAnswered/QuestionCancelled, RuleSavedRow | "Answered · …", "Cancelled · …" | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C30 | activity/approval-row.tsx | "Allowed once", "Denied", "Expired" | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C31 | secret-card/secret-card.tsx:125-127 | "Works needs an API key" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C32 | bots/bot-proposals.tsx:127-206 | "{bot} suggests its setup" | K3 | diubah | E5 | belum | dipadatkan sesuai permintaan pemilik (garis sudah menjorok) |
| C33 | side-proposal-card.tsx:54-55 | "Send to main chat?" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C34 | from-side-chat-card.tsx:22 | kartu dari side chat | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C35 | chat-suggestions.tsx:9, 123, 144, 146 | "What would you like to do next?" | K3 | diubah | E5 | belum | garis baris saran (l.9, l.123) menjorok; catatan/footer (l.144, 146) tetap |
| C36 | chat-todo-progress.tsx:23 | "Progress", "N of M done" | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C37 | chat-goal-bar.tsx:71 | detail Goal | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C38 | style-dashboard.tsx:346, 378 | dasbor gaya | K3 | dikecualikan | E5 | tidak perlu | garis bagian; belum diperiksa isinya |
| C39 | chat-explain-margin.tsx:84-131 | kartu penjelasan di margin | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C40 | activity/activity-group.tsx:138 | grup aktivitas alat | K3 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C41 | activity/activity-compact.tsx:52, reasoning-row, delegation-rows, learning-rows, TurnSummary | baris aktivitas | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C42 | chat-notice.tsx:37, chat-browser-banner.tsx:26, chat-fork-origin.tsx:11, side-queue-bubbles.tsx:72-83, side-chat-content.tsx:138, chat-branch-controls.tsx:66 | banner, bubble antrean | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C43 | chat-chapters.tsx:109 pemisah bab (goal-divider.tsx:11-13 serupa) | judul bab | K5 | dikecualikan | E5 | tidak perlu | garis struktur, tetap penuh |
| C44 | chat-file-changes.tsx:203-232 varian footer (chat-message-item.tsx:229) | ringkasan berkas berubah | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C45 | inspector/session-rail.tsx:137-170 InspectorCard | judul + ringkasan | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai K4 |
| C46 | inspector/environment-card.tsx:54, git-row.tsx | "Environment" | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C47 | inspector/context-card.tsx | "Context" | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C48 | inspector/sources-card.tsx:68, 144 | "Sources" | K4 | diubah | E5 | belum | kedua garis menjorok |
| C49 | inspector/files-card.tsx:242 | "Files" | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C50 | inspector/connectors-card.tsx:31 | "Connectors" | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C51 | inspector/browser-activity-card.tsx:11-30 | "Browser activity" | K6 | dikecualikan | E5 | tidak perlu | data/diff/kode, tetap penuh |
| C52 | inspector/background-tasks-card.tsx:94 | "Background tasks" | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C53 | chat-file-changes.tsx:68-80, 220 | "Changes" | K4 | dikecualikan | E5 | tidak perlu | sudah sesuai kategori |
| C54 | inspector/subagents-card.tsx:149 | nama subagent | K4 | diubah | E5 | belum | samakan cangkang dengan kartu rail (konsistensi, bukan soal garis) |
| C55 | chat-diff-view.tsx | diff | K6 | dikecualikan | E5 | tidak perlu | data/diff/kode, tetap penuh |
| C56 | chat-file-preview-panel.tsx:238-243 | nama berkas | K5 | dikecualikan | E5 | tidak perlu | garis struktur, tetap penuh |
| C57 | chat-file-preview-panel.tsx:387, 738-828 | isi pratinjau | K6 | dikecualikan | E5 | tidak perlu | data/diff/kode, tetap penuh |
| C58 | browser-tab-pane.tsx:314, 332, 397-407 | bilah browser | K5 | dikecualikan | E5 | tidak perlu | garis struktur, tetap penuh |
| C59 | side-chat-tab-pane.tsx, side-chat-window.tsx, side-chat-draw.tsx:242-279 | side chat | K7 | dikecualikan | E5 | tidak perlu | `side-chat-draw` belum diperiksa isinya |
| C60 | workspace/workspace-tab-viewport.tsx:39-192 | keadaan kosong tab | K7 | dikecualikan | E5 | tidak perlu | tanpa kartu atau tanpa garis isian; hanya ikut token |
| C61 | Dialog: diagram layar penuh (chat-artifact-diagram.tsx:636), bandingkan cabang (chat-branch-controls.tsx:179), kode layar penuh (chat-code-block.tsx:1158) | judul dialog | K8 | dikecualikan | E5 | tidak perlu | dialog/popover, garis header dan footer penuh |
