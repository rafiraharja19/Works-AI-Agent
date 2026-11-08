# 14b 5.7 Isi menu ⋯ (K13)

- Nama sesi: `p5-7-menu-lainnya`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7-menu-lainnya`
- Batch: 4B lajur S (setelah 5.6 merge)
- PR: (belum)

## Brief

Kerjakan sub-phase **5.7 Isi menu ⋯ (K13)** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, lalu `git merge --ff-only origin/main` (atau reset branch baru ke `origin/main` bila belum ada komit). Branch harus memuat 5.6 (PR 339), 4.3 Switch, 4.4 Menu. Baca `CLAUDE.md`, §5.7 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` (batch 4B; titik berhenti 5.7), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/conversation-menu.tsx` (+ tesnya);
- pemanggil di `apps/ui/src/routes/chat.tsx` hanya untuk prop menu (Collapse/Expand dihapus). Sesi 5.8b berjalan paralel di `routes/chat.tsx` (tata letak); sentuh hanya baris prop menu, dan bila konflik, merge biasa `origin/main`.
- `apps/ui/src/lib/i18n.tsx` bila perlu kunci label.

**Acuan mockup** (`docs/design/mockup-14b-spec/side-chat.md`, menu ⋯ toolbar):
```html
<div class="mi" id="openSide"><i class="ti ti-message-2"></i>Side chat<kbd>Ctrl ;</kbd></div>
<div class="mi"><i class="ti ti-player-play"></i>Background tasks</div>
<div class="mi"><i class="ti ti-list-check"></i>Plan</div>
<div class="mi" id="menuChap"><i class="ti ti-bookmark"></i>Chapters</div>
<div class="mi"><i class="ti ti-target"></i>Set goal</div>
<div class="mi"><i class="ti ti-arrow-bar-to-down"></i>Run in background</div>
<div class="mi"><i class="ti ti-arrows-minimize"></i>Compact</div>
<div class="mi" id="awakeRow"><i class="ti ti-coffee"></i><span class="tx">Keep computer awake<small>Only while this chat runs</small></span><span class="tg" role="switch" aria-checked="false" aria-label="Keep computer awake"></span></div>
<div class="sep"></div>
<div class="mi"><i class="ti ti-download"></i>Export</div>
<div class="mi"><i class="ti ti-pencil"></i>Rename</div>
<div class="mi"><i class="ti ti-git-fork"></i>Fork</div>
<div class="mi"><i class="ti ti-archive"></i>Archive</div>
<div class="mi"><i class="ti ti-spy"></i>New incognito chat</div>
```
- Gaya item, `kbd`, `small`, separator: komponen Menu 4.4 (sudah di main). Switch kecil: Switch 4.3 `size="sm"`.
- Ikon: padanan `lucide-react` dari kelas Tabler di atas.

**Logika:**
1. Urutan dan isi mengikuti mockup. Item yang sudah ada di Works (Side chat, Background tasks, Plan, Set goal, Keep computer awake, Rename, Fork, Archive, New incognito chat) dipertahankan perilakunya.
2. Hapus Collapse all activity dan Expand all activity (beserta prop dan pemanggilnya bila tidak dipakai di tempat lain; Reading mode sudah hilang di 2.1).
3. Chapters: membuka daftar chapter (aktif setelah 7.7). Sampai itu **tersembunyi lewat flag fitur** (pakai pola flag yang sudah ada di repo; bila belum ada pola, berhenti dan lapor).
4. Keep computer awake: switch kecil di kanan, subjudul "Only while this chat runs"; klik baris = toggle switch; `aria-checked` sesuai.
5. Item tanpa fitur di Works (perkiraan: Run in background, Compact, Export — periksa dulu apakah fitur/endpoint-nya ada): **jangan dibuat tiruan**. Daftar di bagian Status PR (nama item, apa yang dicari, hasil pencarian). Main chat menanyakannya ke pemilik.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Tes interaksi unit: urutan item; tiap item yang ada memanggil handler-nya; Keep awake toggle + `aria-checked`; Chapters tersembunyi saat flag mati; Collapse/Expand tidak ada.
- Electron (`WORKS_DATA_DIR` sementara + seed, terang + gelap): buka menu ⋯, screenshot; klik Keep awake. Simpan di `docs/status/uji-14b/p5-7/`.

**Selesai bila:** semua item yang ada berfungsi (tes interaksi); daftar item yang ditunda tercatat di Status PR; tes hijau.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup;
- pola flag fitur tidak ada;
- lebih dari 2 berkas tambahan di luar brief.

**Aturan:**
- DB nyata tidak disentuh: uji memakai `WORKS_DATA_DIR` sementara.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), bukti (path screenshot), daftar item tanpa fitur, beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, daftar item tanpa fitur.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 batch 4B (shell P5). Sudah di main: P4 lengkap (Switch 4.3, Menu 4.4), 5.1 sidebar, 5.6 toolbar (tombol ⋯ 30×30), 5.8 area chat. Paralel: 5.2 (baris nav sidebar, `app-sidebar.tsx`) dan 5.8b (tata letak layar sempit, `routes/chat.tsx`/`session-rail.tsx`). Keputusan pemilik sebelumnya: label mode tetap istilah Works; token baru hanya bila mockup menuntut. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08 — titik berhenti flag fitur
Repo tidak punya pola flag fitur. Keputusan pemilik: item Chapters belum ditambahkan (tidak dirender, tanpa flag); 7.7 yang menambahkannya. Tes memastikan item tidak ada.

### 2026-11-08 — PR 344 ditahan
Item tanpa fitur: tidak ada (Compact, Run in background, Export sudah ada dan disambungkan). Pemilik: alur "Run in background" (dialog "Task") digambar di mockup dulu (5.7a, `p5-7a-mockup-run-bg.md`); PR 344 ditahan sampai disetujui.
