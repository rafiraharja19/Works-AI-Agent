# Rencana Ikon status pengganti lampu berpijar (36.0g, 36.0h)

> **Status: DRAF, menunggu persetujuan pemilik atas mockup.** Arah disetujui 2026-12-23. Belum ada kode fitur dan `PLAN.md` belum diubah. Mockup: [mockup-ikon-status-sidebar.html](mockup-ikon-status-sidebar.html).

## 1. Masalah

Lampu pada chip Team, Bot, dan riwayat chat di sidebar kiri berpijar dan hanya dibedakan warna. Audit `main` @ `cce4e1de` (path relatif ke `apps/ui/src/`):

| Tempat | Bekerja | Menunggu Anda | Belum dibaca | Gagal |
|---|---|---|---|---|
| Team, Bot, rail (`components/bots/team-list.tsx`) | titik hijau berdenyut | titik oranye berpijar | titik biru | terminal: sama dengan menunggu; pekerjaan lain: sama dengan belum dibaca |
| Recents (`components/sidebar-recents.tsx`) | titik biru (terang) / putih (gelap) | titik oranye + judul memudar | titik biru + judul tebal | tidak ada datanya |
| Arsip chat (`components/conversation-status-dot.tsx`) | spinner | titik biru berkedip | titik hijau | tidak ada |
| Tab (`components/workspace/tab-meta.tsx`) | titik oranye berkedip | titik `chart-2` | titik biru | tidak ada |
| Activity (`components/bots/cross-team-activity-popover.tsx`) | titik hijau berdenyut | titik oranye berpijar / segitiga | titik biru | ikon silang |

1. Satu keadaan punya beberapa warna: oranye berarti "menunggu" di sidebar, tetapi "bekerja" di tab.
2. Pertanyaan, permintaan izin, budget habis, dan galat terminal tidak bisa dibedakan.
3. Pekerjaan gagal tampil sebagai "belum dibaca" (`lib/cross-team-signals.ts`).
4. Artinya bergantung pada warna dan kedipan.

**Pembanding Orca** (`stablyai/orca` @ `68c8190c`, `src/renderer/src/components/agent/status/AgentStateDot.tsx`, dibaca dari kode): spinner = bekerja, tanda tanya = menunggu/izin/terblokir, `CircleCheck` = selesai belum dibaca, titik merah = gagal; hanya spinner yang bergerak.

## 2. Keputusan

| # | Keputusan | Status |
|---|---|---|
| IS-1 | Sidebar kiri, tab, Activity, dan arsip memakai satu komponen ikon | Disetujui 2026-12-23 |
| IS-2 | "Butuh Anda" dibagi tiga: bertanya, minta izin, gagal/budget habis | Disetujui 2026-12-23 |
| IS-3 | Hanya spinner yang bergerak; judul memudar (L7.4) dihentikan | Disetujui 2026-12-23 |
| IS-4 | Belum dibaca tetap titik biru diam + judul tebal (keputusan 2026-12-23) | Tetap |
| IS-5 | Ikon terisi, bukan garis, supaya terbaca di 13–16 px. Perisai dibuat polos karena tanda tanya di dalamnya tidak terbaca di ukuran itu dan mirip ikon "bertanya" | Menunggu |
| IS-6 | Tanda Full access di Recents memakai `Zap` (sudah dipakai baris Team), bukan `TriangleAlert`, supaya tidak tertukar dengan "gagal" | Menunggu |

## 3. Set ikon

Prioritas dari atas ke bawah; Team dan rail mengambil yang tertinggi dari Bot-nya.

| Keadaan | Ikon lucide | Token warna | Label |
|---|---|---|---|
| Minta izin | `Shield` (terisi) | `--status-warning-text` | Needs your approval |
| Bertanya | `CircleQuestionMark` (terisi) | `--status-warning-text` | Has a question for you |
| Gagal / budget habis | `TriangleAlert` (terisi) | `--status-danger-text` | Failed / Budget limit reached |
| Belum dibaca | titik 8 px | `--status-info-text` | Unread |
| Bekerja | `LoaderCircle` berputar | `--muted` | Working |
| Diam | tidak ada | — | — |

- Baris (Recents, tab, Activity, arsip): 16 px di kanan judul atau di awal baris Activity.
- Avatar: lencana 18 px di Team dan rail, 16 px di Bot, beralas warna baris (biasa, hover, terpilih).
- Tooltip dan `aria-label` memuat jumlah, misalnya "2 need your approval". Status tidak hanya disampaikan lewat warna.
- Gerak dikurangi: spinner diam dan bentuknya tetap berbeda dari ikon lain.
- Titik warna tab pilihan pengguna (`WorkspaceTabColorDot`) tidak berubah.

## 4. Irisan

Urutan: `36.0g → 36.0h`, setelah PR #1083 merge (PR itu mengubah `team-list.tsx` dan `sidebar-recents.tsx`).

| Irisan | Isi | Berkas utama | Selesai bila | Verifikasi | Ukuran |
|---|---|---|---|---|---|
| 36.0g | **Jenis menunggu dan gagal.** Backend mengirim `waiting_kind` (`question`/`approval`) dari `kind` di kolom `questions` tabel `pending_tool_calls` (pola `_decision` di `routers/inbox.py`), tanpa migrasi; nilai kosong dianggap `question`. Sinyal Team dipecah menjadi enam keadaan §3; gagal tidak lagi menjadi "belum dibaca" | `services/agent/store/activity.py`, `services/agent/routers/inbox.py`, daftar percakapan, `lib/cross-team-signals.ts`, `lib/conversation-status.ts` | Tiap keadaan dan prioritasnya benar; toast dan jam tenang tidak berubah | pytest, Vitest | S-m |
| 36.0h | **Komponen `StatusIcon`** di semua tempat §1; hapus `cross-team-dot--*`, `conv-lamp*`, `workspace-tab-working`, `title-fade`; catat di `works-design.md` (Status dot, §9, Lampiran A) | `components/ui/status-icon.tsx` *(baru)*, `team-list.tsx`, `sidebar-recents.tsx`, `tab-meta.tsx`, `cross-team-activity-popover.tsx`, `conversation-status-dot.tsx`, `app-toolbar.tsx`, `styles.css` | Sesuai mockup | Vitest, Electron terang + gelap, 1280 dan 720 | S-m |

Skrip uji yang mencari titik lama ikut diperbarui: `35-5d-cross-team-signals-interaksi`, `l7-4-pudar-judul-interaksi`, `audit-14b-c-activity`, `p5-5-riwayat-interaksi`, `desain-e1-interaksi`.

## 5. Batas

- Recents tidak menampilkan "gagal": percakapan belum menyimpan keadaan itu (`ai_status` hanya `idle`, `generating`, `awaiting_input`).
- Jendela Activity baru (AC-1 sampai AC-7) memakai komponen yang sama saat dibangun.
- Sumber `status` pada tab workspace belum ditelusuri; 36.0h memastikannya di awal.
