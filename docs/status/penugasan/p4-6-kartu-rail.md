# 14b 4.6 Kartu rail

- Nama sesi: `p4-6-kartu-rail`
- Id sesi: `local_851c6f4f-df00-4762-a9cc-e4cdce2e2670`
- Dimulai: 2026-11-08
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p4-6-kartu-rail-d6c863`
- Batch: 4A gelombang 2 (bersama 4.4 dan 4.5; mulai setelah gelombang 1 merge)
- PR: [#332](https://github.com/rafiraharja19/Works-AI-Agent/pull/332) (MERGED)

## Brief

Kerjakan sub-phase **4.6 Kartu rail** (UI, `apps/ui`).

Langkah awal: `git fetch origin`, kerja di branch worktree ini dari `origin/main` (harus sudah memuat 4.2 IconButton). Baca `CLAUDE.md`, §4.6 dan "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` ("Aturan brief UI"), dan `docs/design/apple-design.md`.

**Berkas:**
- `apps/ui/src/components/inspector/session-rail.tsx`: komponen `InspectorCard` (baris ±60) dipakai semua kartu rail;
- tes kartu (`session-rail.test.tsx`, `session-cards*.test.tsx`; perluasan seperlunya);
- berkas kartu di `components/inspector/` (`environment-card`, `context-card`, `connectors-card`, `background-tasks-card`, `files-card`, `sources-card`, `output-card`) hanya untuk meneruskan prop ikon; isi kartu TIDAK diubah.

**Acuan mockup** (`docs/design/mockup-14b-spec/sidebar.md`, `.card/.ch/.cb/.li`):
```css
.card{border:0.5px solid var(--border);border-radius:12px;background:var(--surface-2);overflow:hidden}
.ch{height:38px;display:flex;align-items:center;gap:8px;padding:0 12px;cursor:pointer;font-size:13px}
.ch>i:first-child{color:var(--text-secondary);font-size:15px}
.ch:hover{background:var(--surface-1)}
.sum{margin-left:auto;color:var(--text-muted);font-size:12px;font-variant-numeric:tabular-nums}
.cv{transition:transform .15s;color:var(--text-muted);font-size:14px}
.card.op .cv{transform:rotate(90deg)}
.cb{padding:2px 12px 10px;font-size:12px;color:var(--text-secondary)}
.li{display:flex;align-items:center;gap:8px;height:24px;white-space:nowrap;overflow:hidden}
.li i{font-size:14px;color:var(--text-muted)}
```
- Urutan header: ikon depan 15px, judul, ringkasan kanan, chevron **paling akhir** (bukan di depan seperti sekarang), berputar 90° dalam 150ms.
- Body buka/tutup animasi `max-height` 250ms ease-out (pola seksi `sources`); durasi/easing dari `apps/ui/src/lib/motion.ts` (4.7). Hormati `prefers-reduced-motion`.
- Animasi masuk kartu (opacity/translateX + stagger) milik 5.8, bukan 4.6.
- Ikon tiap kartu: ambil dari markup seksi `sidebar` (kelas `ti-*` Tabler → padanan `lucide-react` yang sudah dipakai Works). Kartu yang tidak punya ikon di mockup: berhenti dan tanya.
- Padanan warna: `--surface-2` = `bg-background`, `--surface-1` = `bg-surface`/`bg-card` (tabel "Peta warna" rencana induk); hairline dari utilitas 4.1.

**Logika:**
1. `InspectorCard` menerima prop `icon` opsional; API lain tetap.
2. `aria-expanded`, klik header, dan `defaultOpen` tidak berubah.
3. Utilitas baris `.li` (24px, gap 8, ikon 14 muted) disediakan sebagai kelas/komponen kecil untuk dipakai P6; kartu lama belum wajib memakainya.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` (angka; `test-prism-language-map` gagal lokal sejak lama, tidak terkait).
- Electron (`WORKS_DATA_DIR` sementara + seed `seed_ui_audit.py`, terang + gelap): rail terbuka di halaman chat; screenshot sebelum (dari `origin/main`) dan sesudah. Simpan di `docs/status/uji-14b/p4-6/`.
- Gerbang 1.2: `cd apps/desktop && node scripts/gerbang-mockup.mjs --list`. Bila seksi `sidebar` belum punya skrip langkah Works, render `--section sidebar --only mockup --widths 1280,1712 --themes light,dark` dan sandingkan dengan screenshot Works sendiri. Path gambar di bagian Status PR.

**Selesai bila:** semua kartu rail lama memakai komponen ini tanpa mengubah isinya; tes hijau; screenshot dan gerbang ada di repo.

**Titik berhenti (berhenti dan lapor ke main chat):**
- keputusan visual yang tidak diatur mockup (termasuk ikon kartu yang tidak ada di mockup, mis. Output/Changes);
- lebih dari 2 berkas tambahan di luar brief (berkas kartu yang hanya meneruskan ikon tidak dihitung, tetapi didaftar).

**Aturan:**
- DB nyata tidak disentuh.
- Stage path eksplisit (jangan `git add -A`).
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Push, lalu buka PR ke `main`. Badan PR memuat bagian **Status**: uji (perintah + angka), bukti (path screenshot), beda tersisa, berkas di luar brief. Diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- JANGAN ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge, dan jangan memantau CI dengan loop.
- Bila konflik, merge biasa `origin/main` (tanpa rebase/force push).
- Lapor ke main chat setelah push: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b, gelombang 4 rencana perbaikan pasca-audit (batch 4A: sisa komponen dasar P4). Sudah di main: 4.1 token global, 4.7 motion, 4.8 skala z-index, dan (gelombang 1 batch ini) 4.2 IconButton, 4.3 Switch. Isi kartu rail diubah nanti di P6 (6.1–6.6); posisi rail melayang di 5.8. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Pesan lanjutan dari main chat

### 2026-11-08 — keputusan pemilik (ikon Output)
Kartu Output memakai ikon lucide `FileOutput` lewat prop `icon` di `output-card.tsx`; isi kartu tidak diubah. Push ke branch yang sama, perbarui Status PR 332.
