# Audit navigasi Settings (2026-12-23)

Patokan: aturan navigasi panel N-1 sampai N-9 di [works-design.md](works-design.md) §9 "Navigasi panel" dan [mockup-navigasi-teams-bots.html](mockup-navigasi-teams-bots.html) (disetujui pemilik 2026-12-23). Halaman di luar Settings: [audit-navigasi-halaman.md](audit-navigasi-halaman.md). Diperiksa pada cabang 36.0a (PR #1080), dari kode dan sebagian screenshot. Aplikasi tidak dijalankan.

| Nomor | Aturan singkat |
|---|---|
| N-1 | Satu daftar yang langsung menunjukkan semua isinya |
| N-2 | Satu jejak; setiap induk dapat diklik |
| N-3 | Tab, segmen, dan dropdown tidak untuk berpindah halaman |
| N-4 | Rincian satu halaman panjang, kolom 720 px |
| N-5 | Daftar panjang 5 baris + "Show all"; tanpa area gulir di dalam halaman |
| N-6 | Urutan: identitas, isi, pengaturan, catatan, riwayat, tindakan merusak |
| N-7 | "New ..." di akhir daftar yang ditambahnya |
| N-8 | Jendela sempit: panah kembali, induk, halaman aktif |
| N-9 | Kembali memulihkan gulir dan saringan; editan tidak hilang |

## 1. Ringkasan

1. Yang paling perlu dirapikan: **Teams & bots**, **Models & keys**, dan **Subagents**. Ketiganya memakai tombol bersegmen untuk pindah halaman.
2. Membuka Soul sebuah bot sekarang butuh 4–6 klik. Usulan: 2 klik.
3. Jejak di atas hanya dua tingkat. Halaman bot memakai tombol "Back to bots" sendiri, dan Escape menutup seluruh Settings.
4. Tulisan yang belum disimpan hilang tanpa peringatan saat pindah pane atau menekan Escape.
5. Tab "Bot settings" di ruang kerja masih kosong ("will be enabled in a future update").
6. Membuat tim atau bot baru tidak bisa dari Settings, hanya dari sidebar.
7. Banyak daftar belum dibatasi 5 baris, tombol tambah ada di atas daftar, dan beberapa tindakan merusak tidak di paling bawah.
8. Pane lain sebagian besar sudah baik.
9. Keputusan untuk Anda ada di bagian 4, masing-masing dengan rekomendasi.

## 2. Semua pane

"Klik" dihitung dari sidebar Settings (membuka pane = 1). Menggulir tidak dihitung. Ukuran: kecil (1 berkas), sedang (2–4 berkas), besar (bingkai dan banyak berkas).

| Pane | Keadaan sekarang | Masalah | Usulan | Klik sebelum → sesudah | Tingkat | Ukuran |
|---|---|---|---|---|---|---|
| Chat | Satu halaman: Messages, Preview, Voice & Input | — | sudah baik | 1 → 1 | sudah baik | — |
| Appearance | Satu halaman; segmen hanya memilih nilai | — | sudah baik | 1 → 1 | sudah baik | — |
| Notifications (desktop) | Kartu per kelompok, rincian lewat "customize" | — | sudah baik | 1–2 → 1–2 | sudah baik | — |
| Personal | About me, Persona, History, Learning | N-9: teks belum disimpan hilang saat pindah; N-5: daftar Learning 10 baris | Konfirmasi "Discard changes?"; 5 baris | 1 → 1 | sebaiknya | kecil |
| Models & keys | Segmen Providers & models / Roles / API keys / Google | N-3: segmen untuk pindah halaman; N-4: rincian model dua lapis lipatan; N-5: 8 baris; N-7: tombol tambah di kepala kartu; N-9: form model belum disimpan hilang; Google tersembunyi di sini | Satu halaman tanpa segmen; rincian model jadi halaman; Google pindah (keputusan 3) | Roles 2 → 1; Google 2 → 1; rincian model 3 → 2–3 | perlu | besar |
| Usage & budget | Kartu berurutan; segmen memilih periode | — (36.5 menambah Stats) | sudah baik | 1 → 1 | sudah baik | — |
| Approvals & safety | Rules, Approval requests, Always blocked | N-5: daftar tanpa batas; N-7: "Add rule" di kepala kartu | 5 baris + "Show all"; tombol di akhir daftar | 1 → 1 | sebaiknya | kecil |
| Access | Folders, Project instructions, Connectors | N-5: daftar tanpa batas; N-7: "Add folder" di kepala kartu; connector punya dua pintu (Settings dan Skills & tools) | 5 baris; tombol di akhir; satu rumah untuk connector (keputusan 6) | 1–2 → 1–2 | sebaiknya | sedang |
| Automations | Lima kartu: pause, tasks, webhooks, proactive, hooks | N-5: daftar tanpa batas; N-7: "Add app trigger" dan "Add hook" di kepala kartu | 5 baris + "Show all"; tombol di akhir | 1 → 1 | sebaiknya | sedang |
| Teams & bots | Pemilih tim, segmen Team/Bots, tombol "Open", segmen Profile / Soul & memory | N-1, N-2, N-3, N-4: pemilih, segmen, "Back to bots"; N-5: History bot punya area gulir; N-7: tidak ada New team/New bot; N-9: tidak ada tautan langsung, Escape menutup Settings, teks Soul hilang | Satu daftar tim dan bot; halaman tim dan halaman bot satu halaman panjang; jejak penuh | Soul bot 4–6 → 2; tim lain 3 → 2; tim bawaan 1 → 2 | perlu | besar |
| Subagents | Segmen Profiles / Settings; profil lipatan satu-satu | N-3: segmen untuk pindah halaman; N-5: daftar alat di form punya area gulir; N-7: "New profile" di atas; N-9: form profil belum disimpan hilang | Satu halaman: daftar profil (5 + "Show all") lalu kartu setelan; profil jadi halaman | Setelan 2 → 1; profil 2 → 2 | perlu | sedang |
| Coding agents | Daftar agent, Coding rules, Runs | N-5: Runs tanpa batas | 5 baris + "Show all". 37.11c menambah pane yang tumpang tindih | 1 → 1 | sebaiknya | kecil |
| Browser & vault | Browser, Allowed sites, Vault, Links, Local apps | N-5: daftar tanpa batas | 5 baris + "Show all" | 1 → 1 | sebaiknya | kecil |
| Remote (desktop) | Remote access, Paired devices, Telegram, Email, WhatsApp | N-5: daftar tanpa batas; kanal pesan tersembunyi di balik nama "Remote" | Ganti nama "Remote & messaging" (keputusan 5); 5 baris | 1 → 1 | sebaiknya | kecil |
| Data & backups | Data cleanup, Memory upkeep, Archived chats, Backups | N-6: "Clean up now" di kartu paling atas; N-5: daftar backup dan arsip tanpa batas | Data cleanup ke paling bawah; 5 baris | 1 → 1 | sebaiknya | kecil |
| Desktop app (desktop) | Desktop app, Maintenance, Quit, Dependencies | N-6: "Quit" di tengah halaman | Quit ke paling bawah | 1 → 1 | sebaiknya | kecil |
| Diagnostics | Capabilities, Health checks (tautan "fix"), Backend, Connection | — | sudah baik | 1 → 1 | sudah baik | — |
| Developer (mode Developer) | MCP server, Execute code, Import, Build | — | sudah baik | 1 → 1 | sudah baik | — |

**Bingkai (berlaku untuk semua pane):** N-2: jejak hanya "Settings > pane". N-8: di bawah 768 px daftar pane sudah menjadi panel samping "Browse settings", tetapi jejak belum memendek menjadi panah kembali. N-9: pencarian Settings hanya melompat ke judul kartu dan label baris, bukan ke sub-halaman; sub-halaman baru juga perlu memulihkan gulir dan saringan.

**Turunan Teams & bots yang belum digambar di mockup patokan:**

| Turunan | Keadaan sekarang | Usulan |
|---|---|---|
| New team, New bot, templat | Dialog dari sidebar saja (`TemplateGallery` di dalamnya) | Baris "+ New team" / "+ New bot" di daftar membuka dialog yang sama |
| Halaman tim: Identity, Defaults, Budget and notifications, Team notes, Template (export), Archive or delete | Kartu di segmen "Team" | Satu halaman panjang; Archive or delete paling bawah (sudah) |
| "Open team notes" di halaman bot | Melompat ke segmen Team | Pindah ke halaman tim (jejak membawa kembali) |
| Tab "Bot settings" di ruang kerja | Placeholder | Keputusan 8 |

**Tautan masuk dari luar Settings** (sidebar, chat, banner setup, inspector, model picker, Knowledge, inbox, menu desktop) semuanya berhenti di tingkat pane (atau segmen Models). Tidak ada yang bisa membuka tim, bot, atau profil tertentu. Inbox masih mengirim `section="plugins"` yang hanya hidup karena pengalihan lama.

## 3. Usulan irisan kerja

Urut dari manfaat paling terasa.

| Irisan | Isi | Berkas disentuh (`apps/ui/src/`) | Kemungkinan bentrok |
|---|---|---|---|
| N1 Bingkai + Teams & bots | Jejak bertingkat, sub-halaman di URL, jejak sempit, Escape naik satu tingkat, penjaga editan belum disimpan, daftar tim dan bot | `routes/settings.tsx`, `lib/settings-index.ts`, `components/settings/team-section.tsx`, `bots-section.tsx`, `bot-docs.tsx` | 35.6c (halaman bot), 35.8c (kartu Create bot), 36.0b/36.0c (halaman dan teks Settings), 36.3 (Bots), worker editor Soul & Memory (`bot-docs.tsx`) |
| N2 Models & keys | Hapus segmen, halaman rincian model, batas 5, pindah Google | `providers-section.tsx`, `keys-section.tsx`, `google-section.tsx`, `routes/settings.tsx`, `lib/settings-index.ts`, pemanggil: `setup-banner.tsx`, `model-picker.tsx`, `email-card.tsx` | 36.5c (editor fallback), 36.0c, Fase 37 (Models per mode) |
| N3 Subagents | Hapus segmen, halaman profil | `subagents-section.tsx`, `subagents-settings-card.tsx` | 37.11c, Fase 37 (engine per profil), 36.0c |
| N4 Daftar 5 baris | Komponen "Show all" bersama (N-5) dan tombol tambah di akhir daftar (N-7) | `approvals-section.tsx`, `access-section.tsx`, `automations-section.tsx` dan kartunya, `browser-section.tsx`, `data-section.tsx`, `remote-section.tsx`, `external-agents-section.tsx`, `learning-card.tsx`, `webhooks-card.tsx`, `tool-hooks-card.tsx` | 36.3, 36.5b, 36.5d, 36.7, 37.11 (`external-agents-section.tsx`) |
| N5 Urutan dan nama | Tindakan merusak ke bawah, nama "Remote & messaging", connector | `data-section.tsx`, `desktop-section.tsx`, `routes/settings.tsx` | 36.3, 36.7b (Desktop), 36.9 |

N4 dan N5 menyentuh `data-section.tsx` yang sama, jadi jalankan berurutan. N1 lebih dulu karena N2 dan N3 memakai jejak dan URL sub-halaman yang sama. 36.2 (Shortcuts), 36.6 (Mulai di sini), dan 37.11c (Agents) menambah pane baru di `routes/settings.tsx`; pane baru harus mengikuti N-1 sampai N-9. 36.1 menambah pane Terminal; 36.4, 36.8, dan 36.9b tidak terlihat bentrok selain terjemahan teks.

## 4. Keputusan untuk pemilik

Mockup vault `D:/Obsidian-Vaults/mockup-works-unified.html` masih menggambar Settings sebagai modal lama (hanya tab Appearance dan Bots), sudah diganti 36.0a, sehingga hampir tidak menentukan bentuk pane. Rencana Fase 36 menentukan isi tambahan pane, bukan navigasinya.

1. **Tombol "Back to app".** N-2 melarang tombol "Back to ..." untuk posisi. (Rekomendasi) Tetap, dicatat sebagai pengecualian: itu pintu keluar Settings, bukan penanda posisi. Atau: hapus, andalkan Escape.
2. **Escape di sub-halaman.** (Rekomendasi) Naik satu tingkat; di tingkat pane menutup Settings. Atau: tetap menutup Settings.
3. **Models & keys tanpa segmen.** (Rekomendasi) Satu halaman panjang (Providers, Roles, Models, API keys), dan Google menjadi pane sidebar sendiri "Google". Atau: pane berisi daftar baris yang membuka empat sub-halaman.
4. **Subagents.** (Rekomendasi) Satu halaman: profil lalu setelan; profil dibuka sebagai halaman. Atau: profil tetap lipatan.
5. **Kanal pesan.** (Rekomendasi) Ganti nama pane menjadi "Remote & messaging". Atau: pane "Messaging" terpisah.
6. **Connector.** (Rekomendasi) Pengaturan tinggal di Settings > Access; tempat lain hanya menautkan. Atau: pindah seluruhnya ke Skills & tools.
7. **Editan belum disimpan.** (Rekomendasi) Dialog "Discard changes?" untuk teks panjang dan form; isian pendek tetap tersimpan otomatis. Atau: semua tersimpan otomatis.
8. **Tab "Bot settings" di ruang kerja.** (Rekomendasi) Buka halaman bot di Settings dan hapus jenis tab itu. Ini berbeda dari mockup vault, yang membuka setelan bot sebagai tab. Atau: tab itu diisi halaman yang sama.
9. **Membuat tim dan bot.** (Rekomendasi) Tetap dialog, dibuka juga dari daftar di Settings. Atau: jadikan halaman.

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
| Area gulir di dalam halaman | `components/settings/bot-docs.tsx:214`, `subagents-section.tsx:57` |
| Tombol tambah di kepala kartu | `approvals-section.tsx:71`, `access-section.tsx:41`, `webhooks-card.tsx:61`, `tool-hooks-card.tsx:97`, `subagents-section.tsx:396`, `providers-section.tsx:210`, `:598` (semua di `components/settings/`) |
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
