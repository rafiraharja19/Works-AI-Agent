# Audit navigasi Settings (2026-12-23)

Patokan: [mockup-navigasi-teams-bots.html](mockup-navigasi-teams-bots.html) (disetujui pemilik 2026-12-23) dan prinsip 1–6 di [works-design.md](works-design.md) §7. Diperiksa pada cabang 36.0a (PR #1080), dari kode dan sebagian screenshot. Aplikasi tidak dijalankan.

## 1. Ringkasan

1. Yang paling perlu dirapikan: **Teams & bots**, **Models & keys**, dan **Subagents**. Ketiganya memakai tombol bersegmen untuk pindah halaman.
2. Membuka Soul sebuah bot sekarang butuh 4–6 klik. Usulan: 2 klik.
3. Jejak di atas hanya dua tingkat. Halaman bot memakai tombol "Back to bots" sendiri, dan Escape menutup seluruh Settings.
4. Tulisan yang belum disimpan hilang tanpa peringatan saat pindah pane atau menekan Escape.
5. Tab "Bot settings" di ruang kerja masih kosong ("will be enabled in a future update").
6. Membuat tim atau bot baru tidak bisa dari Settings, hanya dari sidebar.
7. Banyak daftar belum dibatasi 5 baris; beberapa tindakan merusak tidak berada di paling bawah.
8. Pane lain sebagian besar sudah baik.
9. Keputusan untuk Anda ada di bagian 4, masing-masing dengan rekomendasi.

## 2. Semua pane

"Klik" dihitung dari sidebar Settings (membuka pane = 1). Menggulir tidak dihitung. Ukuran: kecil (1 berkas), sedang (2–4 berkas), besar (bingkai dan banyak berkas).

| Pane | Keadaan sekarang | Masalah | Usulan | Klik sebelum → sesudah | Tingkat | Ukuran |
|---|---|---|---|---|---|---|
| Chat | Satu halaman: Messages, Preview, Voice & Input | — | sudah baik | 1 → 1 | sudah baik | — |
| Appearance | Satu halaman; segmen hanya memilih nilai | — | sudah baik | 1 → 1 | sudah baik | — |
| Notifications (desktop) | Kartu per kelompok, rincian lewat "customize" | — | sudah baik | 1–2 → 1–2 | sudah baik | — |
| Personal | About me, Persona, History, Learning | Teks belum disimpan hilang saat pindah | Konfirmasi "Discard changes?"; daftar Learning 5 baris | 1 → 1 | sebaiknya | kecil |
| Models & keys | Segmen Providers & models / Roles / API keys / Google | Segmen = pindah halaman; rincian model dua lapis lipatan; Google tersembunyi di sini; form model belum disimpan hilang | Satu halaman tanpa segmen; rincian model jadi halaman; Google pindah (keputusan 3) | Roles 2 → 1; Google 2 → 1; rincian model 3 → 2–3 | perlu | besar |
| Usage & budget | Kartu berurutan; segmen memilih periode | — (36.5 menambah Stats) | sudah baik | 1 → 1 | sudah baik | — |
| Approvals & safety | Rules, Approval requests, Always blocked | Daftar tanpa batas 5 baris | 5 baris + "Show all" | 1 → 1 | sebaiknya | kecil |
| Access | Folders, Project instructions, Connectors | Daftar tanpa batas; connector punya dua pintu (Settings dan Skills & tools) | 5 baris; satu rumah untuk connector (keputusan 6) | 1–2 → 1–2 | sebaiknya | sedang |
| Automations | Lima kartu: pause, tasks, webhooks, proactive, hooks | Daftar tanpa batas | 5 baris + "Show all" | 1 → 1 | sebaiknya | sedang |
| Teams & bots | Pemilih tim, segmen Team/Bots, tombol "Open", segmen Profile / Soul & memory | Melanggar prinsip 1–4; tidak ada tautan langsung; tidak ada New team/New bot; Escape menutup Settings | Satu daftar tim dan bot; halaman tim dan halaman bot satu halaman panjang; jejak penuh | Soul bot 4–6 → 2; tim lain 3 → 2; tim bawaan 1 → 2 | perlu | besar |
| Subagents | Segmen Profiles / Settings; profil lipatan satu-satu | Segmen = pindah halaman; form profil belum disimpan hilang | Satu halaman: daftar profil (5 + "Show all") lalu kartu setelan; profil jadi halaman | Setelan 2 → 1; profil 2 → 2 | perlu | sedang |
| Coding agents | Daftar agent, Coding rules, Runs | Runs tanpa batas | sudah baik; batas Runs ikut irisan daftar. 37.11c menambah pane yang tumpang tindih | 1 → 1 | sudah baik | — |
| Browser & vault | Browser, Allowed sites, Vault, Links, Local apps | Daftar tanpa batas | 5 baris + "Show all" | 1 → 1 | sebaiknya | kecil |
| Remote (desktop) | Remote access, Paired devices, Telegram, Email, WhatsApp | Kanal pesan tersembunyi di balik nama "Remote"; daftar tanpa batas | Ganti nama "Remote & messaging" (keputusan 5); 5 baris | 1 → 1 | sebaiknya | kecil |
| Data & backups | Data cleanup, Memory upkeep, Archived chats, Backups | "Clean up now" ada di kartu paling atas; daftar backup dan arsip tanpa batas | Data cleanup ke paling bawah; 5 baris | 1 → 1 | sebaiknya | kecil |
| Desktop app (desktop) | Desktop app, Maintenance, Quit, Dependencies | "Quit" di tengah halaman | Quit ke paling bawah | 1 → 1 | sebaiknya | kecil |
| Diagnostics | Capabilities, Health checks (tautan "fix"), Backend, Connection | — | sudah baik | 1 → 1 | sudah baik | — |
| Developer (mode Developer) | MCP server, Execute code, Import, Build | — | sudah baik | 1 → 1 | sudah baik | — |

**Bingkai (berlaku untuk semua pane):** jejak hanya "Settings > pane"; pencarian Settings hanya bisa melompat ke judul kartu dan label baris, bukan ke sub-halaman; di bawah 760 px daftar pane menjadi panel samping "Browse settings" (sudah baik), tetapi jejak belum memendek menjadi panah kembali.

**Turunan Teams & bots yang belum digambar di mockup patokan:**

| Turunan | Keadaan sekarang | Usulan |
|---|---|---|
| New team, New bot, templat | Dialog dari sidebar saja (`TemplateGallery` di dalamnya) | Baris "+ New team" / "+ New bot" di daftar membuka dialog yang sama |
| Halaman tim: Identity, Defaults, Budget and notifications, Team notes, Template (export), Archive or delete | Kartu di segmen "Team" | Satu halaman panjang; Archive or delete paling bawah (sudah) |
| "Open team notes" di halaman bot | Melompat ke segmen Team | Pindah ke halaman tim (jejak membawa kembali) |
| Tab "Bot settings" di ruang kerja | Placeholder | Keputusan 9 |

**Tautan masuk dari luar Settings** (sidebar, chat, banner setup, inspector, model picker, Knowledge, inbox, menu desktop) semuanya berhenti di tingkat pane (atau segmen Models). Tidak ada yang bisa membuka tim, bot, atau profil tertentu. Inbox masih mengirim `section="plugins"` yang hanya hidup karena pengalihan lama.

## 3. Usulan irisan kerja

Urut dari manfaat paling terasa.

| Irisan | Isi | Berkas disentuh (`apps/ui/src/`) | Kemungkinan bentrok |
|---|---|---|---|
| N1 Bingkai + Teams & bots | Jejak bertingkat, sub-halaman di URL, jejak sempit, Escape naik satu tingkat, penjaga editan belum disimpan, daftar tim dan bot | `routes/settings.tsx`, `lib/settings-index.ts`, `components/settings/team-section.tsx`, `bots-section.tsx`, `bot-docs.tsx` | 35.6c (halaman bot), 35.8c (kartu Create bot), 36.0b/36.0c (halaman dan teks Settings), 36.3 (Bots), worker editor Soul & Memory (`bot-docs.tsx`) |
| N2 Models & keys | Hapus segmen, halaman rincian model, batas 5, pindah Google | `providers-section.tsx`, `keys-section.tsx`, `google-section.tsx`, `routes/settings.tsx`, `lib/settings-index.ts`, pemanggil: `setup-banner.tsx`, `model-picker.tsx`, `email-card.tsx` | 36.5c (editor fallback), 36.0c, Fase 37 (Models per mode) |
| N3 Subagents | Hapus segmen, halaman profil | `subagents-section.tsx`, `subagents-settings-card.tsx` | 37.11c, Fase 37 (engine per profil), 36.0c |
| N4 Daftar 5 baris | Komponen "Show all" bersama | `approvals-section.tsx`, `access-section.tsx`, `automations-section.tsx` dan kartunya, `browser-section.tsx`, `data-section.tsx`, `remote-section.tsx`, `external-agents-section.tsx`, `learning-card.tsx` | 36.3, 36.5b, 36.5d, 36.7, 37.11 (`external-agents-section.tsx`) |
| N5 Urutan dan nama | Tindakan merusak ke bawah, nama "Remote & messaging", connector | `data-section.tsx`, `desktop-section.tsx`, `routes/settings.tsx` | 36.3, 36.7b (Desktop), 36.9 |

N4 dan N5 menyentuh `data-section.tsx` yang sama, jadi jalankan berurutan. N1 lebih dulu karena N2 dan N3 memakai jejak dan URL sub-halaman yang sama. 36.2 (Shortcuts), 36.6 (Mulai di sini), dan 37.11c (Agents) menambah pane baru di `routes/settings.tsx`; pane baru harus mengikuti prinsip 1–6. 36.1, 36.4, 36.8, dan 36.9b: 36.1 menambah pane Terminal; yang lain tidak terlihat bentrok selain terjemahan teks.

## 4. Keputusan untuk pemilik

Mockup vault `D:/Obsidian-Vaults/mockup-works-unified.html` masih menggambar Settings sebagai modal lama (hanya tab Appearance dan Bots), sudah diganti 36.0a, sehingga hampir tidak menentukan bentuk pane. Rencana Fase 36 menentukan isi tambahan pane, bukan navigasinya.

1. **Tombol "Back to app".** (Rekomendasi) Tetap: itu pintu keluar Settings, bukan penanda posisi. Atau: hapus, andalkan Escape.
2. **Escape di sub-halaman.** (Rekomendasi) Naik satu tingkat; di tingkat pane menutup Settings. Atau: tetap menutup Settings.
3. **Models & keys tanpa segmen.** (Rekomendasi) Satu halaman panjang (Providers, Roles, Models, API keys), dan Google menjadi pane sidebar sendiri "Google". Atau: pane berisi daftar baris yang membuka empat sub-halaman.
4. **Subagents.** (Rekomendasi) Satu halaman: profil lalu setelan; profil dibuka sebagai halaman. Atau: profil tetap lipatan.
5. **Kanal pesan.** (Rekomendasi) Ganti nama pane menjadi "Remote & messaging". Atau: pane "Messaging" terpisah.
6. **Connector.** (Rekomendasi) Pengaturan tinggal di Settings > Access; tempat lain hanya menautkan. Atau: pindah seluruhnya ke Skills & tools.
7. **Editan belum disimpan.** (Rekomendasi) Dialog "Discard changes?" untuk teks panjang dan form; isian pendek tetap tersimpan otomatis. Atau: semua tersimpan otomatis.
8. **Batas daftar.** (Rekomendasi) 5 baris di semua daftar, termasuk Models dan API keys (sekarang 8); pencarian tetap menampilkan semua hasil. Atau: Models tetap 8.
9. **Tab "Bot settings" di ruang kerja.** (Rekomendasi) Buka halaman bot di Settings dan hapus jenis tab itu. Ini berbeda dari mockup vault, yang membuka setelan bot sebagai tab. Atau: tab itu diisi halaman yang sama.
10. **Membuat tim dan bot.** (Rekomendasi) Tetap dialog, dibuka juga dari daftar di Settings. Atau: jadikan halaman.

## 5. Bukti

Jalur relatif terhadap `apps/ui/src/`.

| Masalah | Bukti |
|---|---|
| Daftar pane dan pemeriksaan URL | `routes/settings.tsx:49-68`, `:78-89` |
| Jejak dua tingkat, "Back to app" | `routes/settings.tsx:230-233`, `:322-335` |
| Urutan Escape | `routes/settings.tsx:206-222` |
| Pencarian hanya kartu dan label | `lib/settings-index.ts:54-60`, `:123-132` |
| Pemilih tim dan segmen Team/Bots | `components/settings/team-section.tsx:41`, `:53-68`; screenshot `screenshots/36-0a-settings-fullscreen/light-720x600.png` |
| Tombol "Back to bots", judul berulang, segmen halaman bot, bot tidak di URL | `components/settings/bots-section.tsx:37`, `:60-65`, `:138` |
| Segmen Models & keys | `components/settings/providers-section.tsx:910`, `:965` |
| Models 8 baris, lipatan rincian | `components/settings/providers-section.tsx:339`, `:571`, `:622-657` |
| API keys 8 baris | `components/settings/keys-section.tsx:16`, `:188` |
| Segmen Subagents | `components/settings/subagents-section.tsx:250-253` |
| Teks belum disimpan | `components/settings/personal-section.tsx:65`, `bot-docs.tsx:111`; tidak ada `useBlocker` atau `beforeunload` di `apps/ui/src` |
| Urutan Data dan Desktop | `components/settings/data-section.tsx:83`, `:179-182`; `desktop-section.tsx:172`, `:188` |
| Tab "Bot settings" kosong | `lib/workspace/tab-registry.ts:229-242`; `components/workspace/workspace-tab-viewport.tsx` (tidak ada cabang `bot-settings`) |
| New team / New bot hanya dari sidebar | `components/app-sidebar.tsx:256-264` |
| Connector dua pintu | `components/settings/access-section.tsx:499`, `browser-section.tsx:114`, `components/knowledge/tools-card.tsx:109` |
| Inbox `section="plugins"` | `services/agent/routers/inbox.py:255` |

**Tidak sempat diperiksa:**

- Aplikasi tidak dijalankan (slot Electron penuh): urutan fokus papan ketik, perilaku panah pada segmen, dan tampilan 720 px di luar satu screenshot Teams & bots.
- Isi tab Installed di Skills & tools, jadi seberapa banyak ia mengulang kartu Connectors belum diketahui.
- Tiap dialog, popover, dan wizard tidak dibuka satu per satu; yang tercatat berasal dari pembacaan kode.
- Batas daftar disimpulkan dari pencarian kode, bukan dari data panjang di layar.
- Perilaku tombol kembali peramban untuk tautan "fix" Diagnostics.
