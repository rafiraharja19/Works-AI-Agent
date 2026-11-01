> Arsip keputusan desain 14b (bagian A–F, D, E, F), disalin dari rencana crystalline-honey pada 2026-11-02. **Sumber tunggal pelaksanaan adalah [rencana-14b.md](rencana-14b.md)**: ia menggantikan "Daftar sub-fase final", urutan kerja, dan prompt lanjut di bawah. Bagian CHECKPOINT dan prompt lanjut di berkas ini hanya riwayat; jangan dipakai sebagai instruksi.

# Fase 14b Works: rombakan UI pola Claude (checkpoint 2026-10-31)

## CHECKPOINT: baca ini dulu
**Status per 2026-10-31:**
- Semua keputusan desain 14b sudah **disetujui pemilik** dan tercatat di dokumen ini (bagian A–F). **Belum ada kode untuk 14b.**
- Repo: `main` = `182f86d`, rilis terakhir **1.9.7**. Fase 19 dan 20 masih tercatat "Berjalan" di PLAN, dan gelombang 3 (fase injeksi) masih antre sebelum 14b.
- `docs/PLAN.md` baris 45 menyatakan: "14b · Disetujui 2026-10-29, dikerjakan SETELAH Fase 19 dan fase injeksi (rilis **1.10.0**) · rincian ditulis di 14b.1".
- Salinan arsip rencana ini (versi 2026-10-30) sudah ada di repo sebagai `docs/design/rencana-14b-checkpoint.md` (dari PR checkpoint gelombang 3). Bila berbeda, **file ini yang menang**. 14b.1 memperbarui salinan repo itu.
- Branch dan worktree lain di checkout milik sesi lain (mis. `fase-21-audit-backend`). **Jangan disentuh.**

**Urutan kerja:**
1. Tunggu sampai pekerjaan yang antre di depan 14b selesai: Fase 19/20, fase injeksi/gelombang 3, dan audit lain yang sedang berjalan. Pemilik yang memberi tanda mulai.
2. Kerjakan **14b.1, hanya dokumen**, di branch `fase-14b-1-rencana` dari `main` terbaru.
3. BERHENTI untuk tinjauan pemilik.
4. Lanjut 14b.2 … 14b.12 satu per satu: satu sub-fase = satu branch = satu PR, dan BERHENTI tiap sub-fase.

Target rilis: **1.10.0** (mengikuti `docs/PLAN.md`). Sebutan "1.7.0" dan "1.9.0" di bawah sudah usang; ganti dengan 1.10.0.

**Aturan kerja pemilik:**
- Opus hanya merencanakan dan mengaudit; implementasi oleh Sonnet.
- Kirim PushNotification tiap sub-fase selesai atau butuh keputusan.
- Commit memakai `git -c user.name="RAFI RAHARJA" commit`. Jangan push ke `main` atau force push. Push/merge mengikuti `docs/PLAN.md` §aturan kerja.
- Test backend memakai `.venv` dengan `WORKS_DATA_DIR` sementara. **Jangan sentuh DB nyata** (lihat memori `never-touch-live-db-from-scripts`).
- UI mengikuti `docs/design/apple-design.md`. 14b.1 mengubah dokumen itu dulu sesuai bagian D/E/F.

**Sumber yang harus dibaca agent penerus:**
| Apa | Lokasi |
|---|---|
| Rencana ini (keputusan final A–F) | `C:\Users\user\.claude\plans\tampilkan-mockup-interaktive-di-crystalline-honey.md` |
| Rencana 14b awal (14b.1–14b.9, detail inspector, loader W 3D, ukuran baris aktivitas) | `C:\Users\user\.claude\plans\saya-memiliki-rencana-untuk-inherited-waffle.md` |
| Memori proyek 14b | `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\memory\fase-14b-chatbot-redesign.md` |
| Kode referensi Claude (assistant-ui) | `apps/docs/components/pages/examples/claude.tsx` di repo assistant-ui (`gh api repos/assistant-ui/assistant-ui/contents/apps/docs/components/pages/examples/claude.tsx`) |
| HTML mockup (input `show_widget`) | jsonl transkrip, lihat tabel di bawah |

**Mockup final yang disetujui** (diambil dari jsonl transkrip di `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\`):
| Widget | Sesi jsonl | Isi |
|---|---|---|
| `works_chatbot_redesign_mockup_v2` | `e04163c8-…jsonl` | sidebar gabungan + inspector kartu |
| `works_tool_activity_stream_mockup` | `e04163c8-…jsonl` | baris aktivitas tool |
| `works_chat_page_with_tool_stream_mockup_v2` | `e04163c8-…jsonl` | halaman chat penuh dengan stream |
| `works_inspector_sources_card_mockup_v2` | `e04163c8-…jsonl` | kartu Sources |
| `works_14b_chat_changes_mockup` | `90bfd4f5-…jsonl` | reasoning, tool + delegasi, status gagal, kartu Rencana, pemilih model/mode |
| `works_14b_settings_modal_mockup` | `90bfd4f5-…jsonl` | Settings modal, Developer mode, Automations |
| `works_14b_inbox_knowledge_tasks_mockup` | `90bfd4f5-…jsonl` | Inbox, Skills & tools, Activity, Workflows |
| `works_side_chat_tabs_and_chapters_mockup_v3` | `90bfd4f5-…jsonl` | side chat bertab, Chapters, scrollbar tipis, inspector melayang (v1/v2 usang) |
| `works_subagent_inspector_cards_mockup` | `90bfd4f5-…jsonl` | kartu subagen + log stream |

Catatan: mockup chat dibuat **sebelum** keputusan visual D (serif, kirim kotak, bubble abu). Saat dibuat ulang ke `docs/design/mockup-14b.html`, terapkan keputusan D dan token Works (bukan variabel host `--surface-*`/`--text-*` milik widget).

Skrip mengambil HTML mockup (jalankan dengan Python `-I`, tulis ke folder sementara):
```python
import json,sys,os
src,out=sys.argv[1],sys.argv[2]; os.makedirs(out,exist_ok=True)
for line in open(src,encoding="utf-8"):
    try: d=json.loads(line)
    except: continue
    for x in (d.get("message") or {}).get("content") or []:
        if isinstance(x,dict) and x.get("type")=="tool_use" and "show_widget" in x.get("name",""):
            i=x["input"]; open(os.path.join(out,i["title"]+".html"),"w",encoding="utf-8").write(i["widget_code"])
```

## Konteks
Rencana rombakan 14b (2026-10-25/26) hanya memetakan fitur sampai kira-kira Fase 12–15.10. Sejak itu masuk 15.x, 16b, dan 18.1–18.9, tetapi `docs/PLAN.md` belum memuat 14b sama sekali. Audit ini membandingkan seluruh router backend dengan pemakaiannya di `apps/ui/src`. Patokannya pola Claude: assistant-ui Claude example, claude-api-chat, anthropic-gui, reflex claude clone. Dokumen ini untuk **diskusi**, bukan eksekusi.

Bentuk UI sekarang: rail aplikasi 208 px, lalu panel riwayat 288 px khusus `/chat`, lalu kolom chat, lalu panel kanan (Files / artifact / preview) ditambah gutter Explain. Settings berupa halaman penuh dengan 15 pane. Belum ada komponen yang mati (setiap modul diimpor), jadi masalah utamanya duplikasi dan penempatan, bukan kode sisa.

## A. UI yang BELUM ADA
| # | Fitur | Backend | Usulan UI (gaya Claude) |
|---|---|---|---|
| A1 | Baris aktivitas per tool di jawaban (read/write/shell/skill/MCP/subagent) | `finalize.py:119-135` hanya meneruskan web_search | 14b.9 sesuai rencana (frame `tool_activity`) |
| A2 | Progres subagen dan delegasi agent coding di chat | tidak ada frame (`chat_pipeline/helpers.py:106`) | Baris aktivitas "Agent · menjalankan…" yang bisa dibuka; tautan ke run |
| A3 | Status tugas berhenti/gagal/terputus/budget habis | `task_status` dari `run_manager.py:187-199,295` dibuang UI | Baris status di akhir jawaban + tombol Retry |
| A4 | Pemilih model di composer | `/conversations/{id}/model`, kini hanya `/model` | Dropdown model di bilah composer (seperti Claude) |
| A5 | Indikator konteks per chat + Compact | `/compact` (slash), belum ada endpoint context | Kartu Context di inspector (14b.5) |
| A6 | Pemakaian/biaya per pesan | tidak ada frame usage | Tooltip di aksi pesan ("1.2k tokens · $0.003"); data dari tabel usage |
| A7 | Reasoning/thinking yang bisa dibuka | backend tidak meminta `include_thoughts` | Blok "Thought for Ns" yang terlipat (butuh perubahan backend; opsional) |
| A8 | Akses di luar folder (16b) | `GET/PUT /api/outside-access` tanpa klien | Toggle + penjelasan di Settings › Access |
| A9 | Preferensi tersimpan (lihat/ubah/hapus/undo) | `/api/memory/preferences*`, klien ada tapi tidak dipanggil | Bagian "What Works remembers" di Settings › Personal, toast "Saved" diberi Undo |
| A10 | Sumber skill (15.8-d) | `/api/skill-sources*` tanpa klien | Daftar sumber di halaman Skills |
| A11 | Ringkasan supervisor + antrean permintaan skill (Fase 9) | `GET /api/supervisor`, `/supervisor/skill-requests*` | Masuk Inbox sebagai item "perlu keputusan" |
| A12 | Output shell lengkap (15.1-j) | `/api/shell-output/{id}` | "Show full output" di baris aktivitas shell (A1) |
| A13 | Daftar tugas latar | `GET /api/background` tidak dipanggil; mulai hanya lewat `/bg` | Kartu Background tasks di inspector + aksi "Run in background" |
| A14 | Riwayat run subagen | `/api/subagents/runs` tidak dipanggil | Tab/filter di Tasks › Activity |
| A15 | Goal dibuat lewat klik | hanya `/goal` | Item "Set goal" di menu ⋯ percakapan |
| A16 | Kartu Rencana khusus (18.3) | memakai kartu pertanyaan generik (`header === "Plan"`) | Komponen Plan: langkah bernomor, berkas/perintah, risiko, 4 tombol keputusan |
| A17 | Sources sebagai kartu inspector | accordion di bawah jawaban (`chat-message-item.tsx:170`) | Kartu Sources (14b.5) |

## B. UI yang PERLU DIPERBAIKI
1. **Shell:** dua sidebar (`app-sidebar` + `chat-history-sidebar`) digabung jadi satu sidebar Claude (New chat, Search, Recents, Inbox/Knowledge/Tasks, Settings), bisa dilipat ke rail (14b.2).
2. **Sisi kanan:** tiga panel (Files, artifact, preview) dan gutter Explain berebut tempat. Jadikan satu inspector berkartu, dengan artifact/preview sebagai sheet (14b.5). `routes/chat.tsx` (1116 baris) mengulang JSX panel tiga kali; dipecah seperlunya.
3. **Settings:** jadi modal, dan pane ditata ulang. Kurangi dari 15 pane:
   - Webhooks + Proactive checks (sekarang di Subagents) → pane baru **Automations**.
   - Learning + Tool hooks (sekarang di Approvals) → Learning ke Personal; Tool hooks ke Automations.
   - Token budget (di Data) → Usage. Memory curator (di Data) → Personal/Memory.
   - Coding-agent runs (Settings › External agents) → Tasks › Activity. Konfigurasi agent tetap di Settings.
   - Judul "Desktop app" tercetak dua kali (Desktop pane).
4. **JSON mentah:** langkah workflow (`workflows-tab.tsx:90`), kapabilitas model (`providers-section.tsx:201`), dan detail audit (`log-tabs.tsx:74`) diganti form/daftar terstruktur.
5. **ID mentah:** `model_id`/`provider_id` di Usage, "Key reference" `env:...`, ID MCP/subagen/plugin, `worktree_id`. Tampilkan nama ramah, ID hanya di detail.
6. **Galat mentah:** `describeError` (`kit.tsx:80-88`) dan toast `/learn` `/goal` `/bg` meneruskan `error.message`. Ganti dengan pesan "apa yang terjadi + apa yang dilakukan".
7. **Monospace berlebihan** di header riwayat, panel files, chip landing, empty state, dan label tahap aktivitas.
8. **Landing:** kartu "Can help / Limits" dan catatan monospace dibuang. Cukup sapaan, composer, dan chip saran (14b.3).
9. **Tumpukan bar di atas composer** (mode, goal, todo): mode jadi pemilih di bilah composer, goal/todo jadi satu baris ringkas.
10. **Pelanggaran aturan desain:** `<button>` mentah di `chat.tsx` (scroll-to-bottom dengan shadow rgba hard-coded, tree reload), Diagnostics, dan Setup. Nilai arbitrer di `code-run-panel.tsx`.
11. **i18n tidak konsisten:** chat memakai `t()`, halaman lain hard-coded. Pilih satu (keputusan 2026-10-20: Inggris saja, jadi `t()` bisa diratakan).
12. **Input suara:** composer memakai Web Speech API (`chat-composer.tsx:337`), yang di Electron biasanya gagal tanpa kunci Google. Perlu diuji. Bila gagal, sembunyikan atau ganti ke transkripsi lewat backend.
13. **Peringatan Auto** hanya diingat di browser storage. Pindahkan ke `app_settings`.
14. **Pembeda kartu persetujuan:** badge `kind` huruf besar monospace di `chat-artifact-action.tsx` dirapikan.

## C. UI yang PERLU DIHILANGKAN / DIGABUNG
1. **Wizard `/setup`** + `lib/setup-flag.ts` (khusus Gemini, kelas tombol sendiri) → hapus. Onboarding pindah ke banner di landing yang membuka Settings › Models & keys (14b.3).
2. **Duplikat MCP:** form tambah server di Access dan di Developer › Tools → satu tempat (Connectors).
3. **Duplikat tools/skills:** Developer › Tools, Knowledge › Skills (tools-section), Settings › Plugins & skills, Knowledge › Catalog → satu halaman **Skills & tools** dengan tab Installed / Catalog / Waiting.
4. **Duplikat "menunggu":** Inbox, Tasks › Activity (filter waiting), Tasks › Notifications → Inbox satu-satunya tempat keputusan; Notifications digabung ke Inbox.
5. **Duplikat search:** modal Ctrl+K dan Knowledge › Search → satu modal Search (percakapan + memori).
6. **UI developer di depan pengguna:** pane Developer (editor `server.py`), kartu "Tool result compression (preview)", token/commit di Diagnostics, Tasks › Audit log → sembunyikan di balik toggle **Developer mode** (bawaan mati).
7. **Redirect lama** `?section=keys` dan alias `mod+shift+o` → hapus setelah 14b.4.
8. **Gutter Explain** sebagai kolom tetap → jadi popover di teks yang dipilih.
9. **Accordion sumber di bawah jawaban** → dihapus (diganti A17).

## Usulan urutan (setelah disetujui)
Gabungkan ke rencana 14b, dengan target rilis 1.7.0 (1.6.0 sudah dipakai Fase 18):
- 14b.1 dokumen ditambah tabel di atas.
- 14b.2 shell/sidebar (B1, C5).
- 14b.3 landing (B8, C1).
- 14b.4 Settings modal + penataan pane (B3, C2, C6, A8, A9).
- 14b.5 inspector (A5, A13, A17, B2, C9).
- 14b.6 ikon/ukuran (B5–B7, B10).
- 14b.7 loader.
- 14b.8 motion.
- 14b.9 aktivitas tool (A1–A3, A12).
- **14b.10 (baru)** composer & pesan (A4, A6, A15, A16, B9).
- **14b.11 (baru)** halaman Skills & tools + Inbox (A10, A11, A14, C3, C4, B4).
- A7 (reasoning) opsional, menunggu keputusan.

## Keputusan pemilik (2026-10-29)
- **UI developer:** disembunyikan di balik toggle **Developer mode** (bawaan mati). Toggle disimpan di `app_settings`. Mencakup pane Developer, kartu kompresi, token/commit di Diagnostics, dan Tasks › Audit log.
- **Halaman:** tetap tiga, isinya dirapikan.
  - Inbox = satu-satunya tempat keputusan (Notifications digabung, ditambah A11).
  - Knowledge = Memory + Skills & tools (C3, A10).
  - Tasks = Scheduled, Reminders, Workflows, Activity (+ riwayat subagen A14 dan run agent coding).
- **Reasoning (A7):** masuk 14b.10. Backend meminta thought dari provider yang mendukung (Gemini `include_thoughts`, Anthropic thinking), frame SSE `reasoning`, disimpan bersama pesan, UI blok "Thought for Ns" yang terlipat. Provider tanpa dukungan → tidak tampil.
- **Urutan:** dilebur ke 14b, rilis **1.7.0**. Fase 18.9 (branch `fase-18-9-auto-telegram`) diselesaikan dulu, lalu 14b.1 (dokumen saja) dari `main`, dikerjakan Sonnet, BERHENTI untuk tinjauan pemilik.

## Mockup audit (2026-10-29, ditampilkan di chat, menunggu tinjauan pemilik)
Tiga widget di sesi 90bfd4f5 (input `show_widget`, bisa diambil dari jsonl seperti mockup lama):
1. `works_14b_chat_changes_mockup`: sidebar gabungan, A7 reasoning, A1/A2 baris tool + delegasi, A12 output shell lengkap, A3 status gagal, A16 kartu Rencana, A6 biaya per pesan, A4 pemilih model, pemilih mode di composer (B9), goal ringkas, A15/A13 menu ⋯.
2. `works_14b_settings_modal_mockup`: Settings modal dengan grup pane baru, B4/B5 model tanpa JSON/ID, Usage & budget, A8 akses luar folder, A9 preferensi + Undo, pane Automations, toggle Developer mode (C6).
3. `works_14b_inbox_knowledge_tasks_mockup`: Inbox satu tempat keputusan (C4, A11), Skills & tools dengan Installed/Catalog/Waiting/Sources (C3, A10), Activity dengan subagen dan agent coding (A14), editor langkah workflow (B4).
Ketiganya dibuat ulang ke `docs/design/mockup-14b.html` di 14b.1, bersama tiga mockup lama.

## D. Audit desain visual vs referensi (2026-10-29)
Referensi utama: `apps/docs/components/pages/examples/claude.tsx` (assistant-ui, salinan di scratchpad `ref-claude.tsx`).
Ciri referensi:
- **Font:** serif untuk jawaban dan nama model; chrome tetap sans. Leading 1,65rem.
- **Pesan pengguna:** bubble `rounded-2xl`, maks 80%, warna netral (bukan aksen).
- **Jawaban:** tanpa bubble, tanpa avatar, tanpa label.
- **Aksi pesan:** ikon 32 px `rounded-md`, muncul saat hover/fokus.
- **Composer:** `rounded-2xl`, latar putih, border tipis, tanpa shadow. Attach di kiri; pemilih model + kirim di kanan; kirim/stop 32 px `rounded-md`.
- **Kosong:** sapaan besar di tengah, composer, chip mode `h-8 rounded-lg`.
- **Footer:** gradasi pudar di belakang composer + disclaimer `text-xs`.
- **Lampiran:** tile 80 px `rounded-lg` dengan tombol hapus bulat 20 px saat hover.

### D1. Tipografi
- Token skala (large-title…caption, `styles.css:33-46`) hanya dipakai 15×. Yang dominan `text-xs` 379× dan `text-sm` 256× → pakai token.
- Tidak ada serif (`--font-serif` dipetakan ke Inter). **Keputusan pemilik:** serif untuk jawaban atau tetap Inter.
- `font-bold` 9× (h1 jawaban `chat-markdown.tsx:236`, landing, artifact) melanggar "heading semibold". Judul kartu memakai 5 gaya berbeda → satu gaya `headline`.
- Monospace untuk teks UI ±65×. Label uppercase/tracking 14×.
- Variabel tak terdefinisi: `--fg-dim`, `--glow`, `composer-muted`.

### D2. Tombol
- 116 `<button>` mentah di luar `ui/`; banyak tanpa ring fokus.
- Kelas lama `.btn-primary/.btn-secondary` (`styles.css:485-534`: mono uppercase, radius 4) masih dipakai 14×, terutama kartu persetujuan dan edit pesan → ganti `Button`.
- Bentuk kirim/stop: `size-10 rounded-full` (ikon lain `rounded-lg`). Referensi `size-8 rounded-md`. **Keputusan pemilik.**
- Aksi pesan selalu tampil, ditambah pill AI di setiap jawaban (`ai-label.tsx`). Referensi: aksi muncul saat hover, tanpa label.
- Tidak ada primitif Switch (toggle = checkbox); 32 `<select>` mentah.

### D3. Kartu dan permukaan
- Radius kacau: `rounded-lg` 137, `md` 51, `xl` 47, `2xl` 6, bare 23.
- `Card` = 10 px. Kartu persetujuan, pertanyaan, goal, todo, artifact = 12 px. Kartu pertanyaan memakai `shadow-lg` padahal aturannya hairline.
- Overlay (dialog/popover/menu) tidak memakai `--shadow-popover`/`--shadow-window`; radius 6–10 px (spek 12); latar `bg-black/80` (bukan token `overlay`); `z-[9999]`.
- Tetapkan tiga radius saja: kontrol 8, kartu 12, composer/bubble 16. Catat di §2.

### D4. Composer dan input
- Lebar ditulis di tiga tempat berbeda: `max-w-[768px]`, `CHAT_CONTENT_WIDTH 48rem`, `--chat-content-width min(72ch,800px)` → satu token.
- Landing `max-w-2xl` lebih sempit dari kolom.
- Tiga gaya input: `inputClass`, `.input-field` (mono 13 px), textarea side chat → satu.
- Belum ada gradasi pudar di belakang composer. Composer absolut `bottom-0` sementara bar mode/goal/todo ikut flow, sehingga bisa tertimpa. Scroll-to-bottom di `bottom-24` tetap, dengan glow rgba.

### D5. Ikon
- Lucide dengan stroke 1,75 global sudah benar.
- Ukuran bercampur: `size-3` (12 px, di luar spek) 18×, `h-4 w-4` vs `size-4`. Utilitas `icon-sm/md/lg` hanya 8×.

### D6. Motion
- Framer-motion memakai 0,2/0,25/0,28/0,35 s dan kurva `[0.22,1,0.36,1]`. Token (150/250 ms, `--ease-standard`) tidak dipakai; `motion.test.ts` tidak memeriksa framer → tambah konstanta `lib/motion.ts` + test.
- ±100 `transition-colors` memakai durasi bawaan Tailwind → set default transisi global ke token.
- Belum bergerak: collapse sidebar, overlay sidebar, pesan pengguna masuk, caret/indikator streaming, menu/popover memakai bawaan tw-animate.
- CSS animasi lama yang tidak dipakai: `.cursor`, `.typewriter-cursor`, `.marquee`, `.reveal`, `.theme-anim`, `pulse-dot` → hapus.

### D7. Hierarki dan rasio
- Landing punya 5 blok bersaing, dengan dua judul kartu `h2` setara dengan sapaan.
- Banner di atas thread bisa menumpuk (setup, fork, archive, tree-stale, unanswered) → maksimal satu, berprioritas.
- Tinggi header tidak sejajar: sidebar riwayat 56 px vs toolbar 48 px.
- Gaya baris aktif berbeda di dua sidebar. Baris Settings `min-h-9 rounded-md` vs sidebar `min-h-10 rounded-lg`.
- Inbox: scroller dan `max-w-3xl` ada di elemen yang sama (scrollbar di tengah), padding beda dari halaman lain.
- Breakpoint overlay 768 px (aturan: ±900). `lg`/`xl` tidak dipakai.
- Bubble pengguna `bg-primary` + ekor `rounded-br-sm`. Referensi: netral, `rounded-2xl` tanpa ekor.

### D8. State: loading, kosong, galat, fallback
- Tidak ada skeleton. Sidebar riwayat menampilkan "No conversations yet." saat masih memuat. Membuka percakapan tidak punya indikator.
- ±15 spinner `Loader2` buatan sendiri; teks "Loading…" polos di 5 tempat → `Spinner`/skeleton.
- Kosong di permukaan chat memakai teks mono, bukan `EmptyState`. Bagian Inbox yang kosong hilang begitu saja.
- Tidak ada `errorComponent`/`notFoundComponent` route → layar bawaan TanStack. Perlu halaman galat dan 404 bergaya Works.
- Tidak ada banner global "backend offline"; hanya `ErrorNotice` per kartu.
- Favicon sumber gagal hanya disembunyikan → ikon globe pengganti. Referensi artifact yang hilang → bubble kosong.
- `window.prompt` di `subagents-section.tsx:267` → dialog.

### D9. Notifikasi in-app
- Sonner `bottom-right richColors` tanpa `theme`: tidak ikut dark mode, warna bukan token.
- Durasi bawaan 4 s. Undo hanya di 2 tempat.
- Galat sama tampil dengan 4 cara (toast 64×, `ErrorNotice`, kotak status stream, diam di konsol: `ai-feedback.ts`). Aturan: galat aksi = toast dengan aksi; galat muat = inline; galat chat = baris status di pesan.
- Dua kanal notifikasi OS: Electron (menghormati setelan) dan Web Notification renderer (`chat-notifications.ts`, tidak menghormati setelan) → satukan lewat Electron.
- Belum ada badge taskbar/overlay untuk jumlah Inbox.

### D10. Dark mode dan target klik
- `bg-white` tanpa varian gelap di 5 komponen preview/kode. `text-white` di kartu artifact. 61 hex (42 di `file-type-icon`, wajar).
- Target < 24 px: chip sitasi (±16), tombol hapus foto (20), pill AI (22), switch incognito (20).

### Keputusan visual pemilik (2026-10-29)
- **Font jawaban:** serif. Bundel satu font serif bebas lisensi (usulan Source Serif 4, variable, OFL) sebagai aset lokal, bukan dependensi npm. Hanya untuk teks jawaban dan nama model; chrome tetap Inter. Leading ±1,65.
- **Kirim/stop:** 32 px `rounded-md` (kotak membulat), sama dengan ikon composer lain. Stop = kotak kecil di dalam tombol.
- **Palet:** tetap netral Works dengan aksen biru. Bubble pengguna abu netral (`surface-2`), `rounded-2xl`, tanpa ekor, maks 80%.
- **Aksi pesan:** muncul saat hover/fokus; jawaban terakhir selalu tampil. Pill AI di tiap jawaban dihapus (penanda AI cukup di menu/ekspor bila diwajibkan).
- **Mockup:** mockup chat 14b diperbarui di 14b.1 mengikuti keputusan ini (serif, kirim kotak, bubble abu).

### Pemetaan ke sub-fase
- D1, D2, D3, D5, D10 → 14b.6.
- D4 → 14b.3 + 14b.10.
- D6 → 14b.8.
- D7 → 14b.2 + 14b.3.
- D8, D9 → **14b.12 (baru): state dan notifikasi**.
- Token dan aturan baru ditulis dulu di 14b.1 (`apple-design.md` §2, §4, §6, §11).

## E. Permintaan pemilik 2026-10-29 (sesi lanjutan): side chat bertab, Pin as chapter, tanpa like/dislike
Mockup: widget `works_side_chat_tabs_and_chapters_mockup` (sesi 90bfd4f5).

**E1. Side chat sebagai panel tab dari kanan (pola Claude Code desktop)**
- **Sekarang:** kartu melayang yang bisa diseret (`components/chat-side-chat.tsx:266`, `fixed … rounded-2xl shadow-xl`), dibuka dari tombol di aksi jawaban terakhir (`chat-actions.tsx:196`, `onSideChat`) dan dari `/btw`. Backend hanya menyimpan satu pin per percakapan (`side_chat.py`, `routers/side_chat.py` GET/PUT/DELETE). Giliran samping tanpa penulisan lewat `side_chat_of` di `routers/chat_stream.py:31`.
- **Target:**
  - Panel kanan 380 px masuk dari kanan (lebar 0→380, `translateX(24px)` + fade, 250 ms token). Chat menyempit; inspector tetap bisa ditutup.
  - Strip tab: judul dipotong + ×, tombol +, Perbesar (640 px), dan Tutup panel. Banyak side chat per percakapan.
  - Header tab: "Reads <judul> · nothing here is added to it".
  - Aksi jawaban samping: Copy dan **Send to main chat** (menyalin ke composer utama, bukan otomatis kirim).
  - Pintu masuk: menu ⋯ di toolbar kanan atas (di atas kartu Environment) berisi Side chat (Ctrl+;), Background tasks, Plan, Chapters, dan Keep computer awake. `/btw` tetap bekerja.
  - Tombol side chat di aksi jawaban **dihapus**.
  - Kartu melayang, logika seret, dan resize lama dihapus.
- **Backend:** pin tunggal → daftar side chat per percakapan, dengan migrasi: tabel `side_chats` diberi kolom urutan, dan pin lama dimigrasikan sebagai tab pertama. Endpoint `GET/POST /api/conversations/{id}/side-chats` dan `PATCH/DELETE …/side-chats/{sid}`. Inventaris rute + test `:memory:`.
- `lib/side-chat/store.ts` mengelola tab aktif. Keyboard: Ctrl+; buka/fokus, Ctrl+W tutup tab saat fokus di panel, Esc kembali ke composer utama.

**E2. Pin as chapter di aksi jawaban**
- **Sekarang:** belum ada (grep "chapter" kosong). Yang ada `ChatResponseToc` (daftar isi di dalam satu jawaban).
- **Target:**
  - Ikon bookmark di aksi jawaban (toggle Pin as chapter / Unpin).
  - Jawaban yang di-pin mendapat pembatas chapter di atas giliran pengguna sebelumnya, berupa garis + judul. Judul bawaan = heading pertama jawaban atau 6 kata pertama pertanyaan. Klik dua kali untuk mengganti nama.
  - Daftar **Chapters** melayang di kanan atas kolom chat, hanya muncul bila ada ≥1 chapter. Klik untuk melompat. Juga tersedia di menu ⋯ › Chapters.
  - Ekspor percakapan memakai chapter sebagai heading.
- **Backend:** kolom/metadata `chapter_title` pada pesan, atau tabel `conversation_chapters(message_id, title, created_at)`. Endpoint `PUT/DELETE /api/messages/{id}/chapter`. Cabang yang tidak aktif menyembunyikan chapter-nya.

**E3. Hapus like/dislike**
- Hapus Good/Bad dan kotak komentar di `chat-actions.tsx:162,172,237`, serta `lib/ai-feedback.ts` (yang galatnya senyap).
- Endpoint `/api/messages/{id}/feedback` dan datanya juga dihapus (lihat keputusan di bawah). Tidak ada konsumen pembelajaran langsung; satu-satunya pemakai hanya `evaluation/telemetry_report.py`, yang berjalan offline.
- Aksi jawaban akhir: Copy, Retry, Pin as chapter, Read aloud (di menu ⋯ pesan bila sempit), versi/cabang, biaya. Muncul saat hover, kecuali jawaban terakhir.

**Keputusan pemilik (E):**
- Poin 4 = menu ⋯ toolbar persis seperti gambar: Side chat (Ctrl+;), Background tasks, Plan, Keep computer awake. Chapters ditambahkan di menu yang sama.
- Side chat **disimpan per percakapan** sampai tab ditutup ×. Butuh migrasi: pin tunggal → daftar.
- Like/dislike dihapus **total**: UI, `lib/ai-feedback.ts`, endpoint `/api/messages/{id}/feedback`, `store/chat_data.get_feedback`, dan tabel/kolom feedback lewat migrasi baru. Lalu sesuaikan `evaluation/telemetry_report.py` (opsi `--feedback` dihapus atau dibiarkan sebagai input berkas manual), inventaris rute, digest kontrak, dan dokumen API.

**Revisi mockup v2** (widget `works_side_chat_tabs_and_chapters_mockup_v2`, menggantikan v1):
- Saat side chat terbuka, scrollbar kolom chat disembunyikan (`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`). Scroll tetap berfungsi lewat roda, trackpad, dan keyboard. Isi panel side chat juga tanpa scrollbar terlihat.
- Daftar Chapters tidak boleh menimpa pesan. Bila lebar kolom chat < 860 px (side chat atau inspector terbuka), daftar menciut jadi tombol "Chapters · N" yang membuka popover. Bila lebar ≥ 860 px, daftar tampil terbuka di kanan atas.

**Revisi mockup v3** (widget `works_side_chat_tabs_and_chapters_mockup_v3`, menggantikan v2; permintaan pemilik dengan rujukan Claude Code/Claude.ai):
- **Scrollbar** percakapan tidak disembunyikan, tetapi **tipis**:
  - `scrollbar-width: thin`; webkit 8 px dengan thumb 4 px membulat (`border-strong`, hover `text-muted`), track transparan, tanpa tombol panah.
  - Letaknya di **tepi paling kanan viewport** area utama.
  - Berlaku global untuk semua area gulir (kolom chat, panel side chat, daftar sidebar, modal) lewat satu utilitas/aturan di `styles.css`. Ini menggantikan aturan "sembunyikan scrollbar" di v2.
- **Inspector melayang** di atas kanvas (absolute, kanan atas), bukan kolom flex. Konsekuensinya:
  - Kontainer gulir membentang selebar area utama, dengan `padding-right` = lebar inspector saat terbuka. Ini sesuai prinsip 14b.5 "inspector bukan panel".
  - Composer melayang di bawah dengan gradasi pudar (D4), dan ikut menghindari inspector.
- **Saat side chat terbuka:** scrollbar area utama berada di tepi kiri panel, dan panel side chat punya scrollbar tipisnya sendiri di tepi kanan jendela.
- **Chapters:** tetap menciut jadi tombol bila lebar kolom efektif < 860 px.

**Penempatan:** E1–E3 masuk **14b.10 (composer & pesan)**. Bagian backend E1/E2 menjadi irisan tersendiri dengan test.

## F. Kartu subagen di inspector (permintaan pemilik 2026-10-29)
Mockup: widget `works_subagent_inspector_cards_mockup`.

**Kondisi sekarang:**
- Profil subagen ada di `subagent_profiles` (migrasi `0008_subagents.sql`), tetapi belum punya kolom ikon/warna.
- `run_subagent` (`subagents.py:407`) berjalan di dalam satu tool call. Langkah-langkahnya tidak dipancarkan ke UI.
- Riwayat ada di `subagent_runs` + `GET /api/subagents/runs` (belum dipakai UI, A14).

**Target UI** (gaya sama dengan kartu inspector Environment/Context/Connectors):
- **Satu kartu per subagen yang berjalan**, muncul otomatis saat subagen mulai, disisipkan setelah Context. Kepala kartu berisi:
  - avatar ikon profil 22 px `rounded-md` dengan warna tint per profil;
  - nama profil dan ▸;
  - ringkasan kanan "Running · 1m 12s" / "Waiting for researcher";
  - tombol stop kotak.
- **Isi kartu (dibuka):**
  - instruksi tugas;
  - "Step N of max" + bar tipis;
  - **log stream** langsung: mono 11 px, garis kiri, nomor langkah, ikon per jenis (web/read/tool/ok/err), galat merah, auto-scroll, maks ±150 px dengan scrollbar tipis;
  - tombol Open in Tasks dan Copy log.
- **Setelah selesai/berhenti:** kartu menghilang dan digabung ke satu kartu **Subagents · N finished**. Baris di dalamnya bisa diklik untuk membuka log lagi.
- **Sambungan dari chat:** baris aktivitas "Started 3 subagents" (A2) beserta anak barisnya menyorot dan membuka kartu yang sesuai.
- **Ikon per profil:** dipilih di Settings › Subagents dari daftar ikon lucide terbatas, plus warna tint dari 5 token semantik/pro. Bawaannya:
  - researcher = world-search/aksen;
  - coder = code/pro;
  - reviewer = eye-check/warning;
  - writer = pencil/success;
  - profil lain = users/netral.
- Mengikuti reduced motion (titik berdenyut dan animasi baris dimatikan). Log tidak memuat rahasia: memakai redaksi yang sama dengan `tool_activity` (14b.9).

**Backend:**
- Migrasi: kolom `icon` + `tint` di `subagent_profiles`; profil bawaan diisi.
- `run_subagent` memancarkan event per langkah (`agent_events` dengan `subagent_run_id`: kind, ringkasan, status, durasi) dan status run (`running|waiting|done|stopped|failed`).
- Frame SSE `subagent_activity` di aliran chat induk. Endpoint `GET /api/subagents/runs/{id}/events` untuk memuat ulang log, dan `POST …/runs/{id}/stop` (memakai `cancel_event` per run, bukan seluruh tugas induk).
- Test: SQLite `:memory:` + provider palsu yang menjalankan 2 subagen paralel → urutan event, stop satu tidak menghentikan yang lain, redaksi.

**Penempatan:** UI kartu → 14b.5 (inspector); event/stream backend → 14b.9 (bersama `tool_activity`); ikon profil di Settings → 14b.4.

## Catatan urutan (diperbarui)
Indeks memori (sesi lain, 2026-10-29) menyatakan Fase 19 (ekosistem: skill/MCP/plugin + kanal Gmail & WhatsApp) dikerjakan **sebelum** 14b, dan 14b dirilis sebagai **1.9.0**. Sebutan "1.7.0" di rencana ini mengikuti keputusan itu, menjadi 1.9.0. Memori `fase-14b-chatbot-redesign.md` perlu diperbarui: tambahkan bagian E (side chat bertab, Pin as chapter, hapus like/dislike total), widget `works_side_chat_tabs_and_chapters_mockup`, dan target 1.9.0.

## Langkah berikutnya (14b.1, hanya dokumen)
1. `docs/PLAN.md`: baris 14b di tabel status, bagian 14b berisi 14b.1–14b.11 dengan butir A/B/C di atas, **Baca**, dan **Tidak termasuk**. Target 1.7.0.
2. `docs/design/apple-design.md`: §2.3/§2.4/§3/§3.1/§7/§11 sesuai rencana 14b awal, ditambah peta halaman baru, Settings modal dengan pane yang ditata ulang, dan aturan Developer mode.
3. `docs/design/mockup-14b.html`: tiga mockup final (file `.raw.html` di scratchpad sesi ini) dengan token Works.
4. `apple-design.md` juga memuat hasil audit D: tiga radius, skala teks wajib token, serif jawaban, aturan galat/notifikasi (D9), skeleton/halaman galat (D8), konstanta motion framer. Tambah 14b.12 (state dan notifikasi) di PLAN.
5. Perbarui memori proyek `fase-14b-chatbot-redesign` (keputusan visual dan 14b.12).

### Daftar sub-fase final (menggantikan "Usulan urutan" di atas)
| Sub-fase | Isi | Butir |
|---|---|---|
| 14b.1 | Dokumen saja: PLAN.md §14b, apple-design.md, mockup-14b.html | semua keputusan |
| 14b.2 | Shell dan sidebar gabungan | B1, C5, D7 |
| 14b.3 | Landing dan onboarding | B8, C1, D4, D7 |
| 14b.4 | Settings modal dan penataan pane | B3, C2, C6, A8, A9, F-ikon profil |
| 14b.5 | Inspector berkartu melayang | A5, A13, A17, B2, C9, F-kartu subagen, E-scrollbar tipis |
| 14b.6 | Token, tipografi, tombol, kartu, ikon | D1–D3, D5, D10, B5–B7, B10 |
| 14b.7 | Loader logo W 3D dan splash | — |
| 14b.8 | Motion menyeluruh | D6 |
| 14b.9 | Aktivitas tool + event subagen (backend + UI) | A1–A3, A12, F-stream |
| 14b.10 | Composer & pesan | A4, A6, A7, A15, A16, B9, E1–E3 |
| 14b.11 | Skills & tools dan Inbox | A10, A11, A14, C3, C4, B4 |
| 14b.12 | State dan notifikasi | D8, D9 |

Rilis **1.10.0** setelah 14b.12, dengan prosedur PLAN §7.2.

## Prompt untuk melanjutkan di akun lain
Salin teks di bawah ke sesi Claude Code baru di `D:\VSCode\Works-AI-Agent`:

```
Lanjutkan Fase 14b Works (rombakan UI pola Claude). Semua keputusan sudah disetujui; jangan desain ulang.

1. Baca dulu, berurutan:
   - C:\Users\user\.claude\plans\tampilkan-mockup-interaktive-di-crystalline-honey.md (bagian CHECKPOINT, lalu A–F dan "Daftar sub-fase final")
   - C:\Users\user\.claude\plans\saya-memiliki-rencana-untuk-inherited-waffle.md (rencana 14b awal: detail inspector, loader, ukuran baris aktivitas)
   - memori proyek fase-14b-chatbot-redesign dan CLAUDE.md repo
2. Cek status: git log main, baris 14b/19/20 di docs/PLAN.md, dan apakah salinan docs/design/rencana-14b-checkpoint.md di repo tertinggal dari file rencana. Laporkan posisinya. Jangan sentuh branch atau worktree milik sesi lain.
3. Hanya bila saya bilang "mulai 14b.1": kerjakan 14b.1 (HANYA dokumen) di branch fase-14b-1-rencana dari main terbaru:
   - docs/PLAN.md: bagian 14b berisi 14b.1–14b.12 + Baca + Tidak termasuk, target rilis 1.10.0
   - docs/design/rencana-14b-checkpoint.md: perbarui dari file rencana terbaru
   - docs/design/apple-design.md: §2/§3/§3.1/§4/§6/§7/§11 sesuai keputusan D, E, F
   - docs/design/mockup-14b.html: buat ulang mockup final dari jsonl transkrip (skrip ada di rencana) dengan token Works dan keputusan visual D
   Lalu jalankan gerbang dokumen (test_docs_sync, test_route_inventory, run_offline_tests dengan .venv dan WORKS_DATA_DIR sementara), commit dengan nama RAFI RAHARJA, dan BERHENTI untuk tinjauan saya.
Aturan: Opus hanya merencanakan; implementasi dengan Sonnet. Kirim PushNotification saat selesai atau butuh keputusan. Jangan pernah menyentuh DB nyata.
```

## Verifikasi (saat dieksekusi)
Gerbang 14b tetap berlaku: typecheck/lint/vitest, `run_offline_tests.py` 0 gagal, screenshot preview light/dark × 720/1280/1920, `a11y-enforcer:a11y-check`, `vectorlab-ux-skills:ux-audit`, lalu BERHENTI untuk tinjauan pemilik tiap sub-fase.
