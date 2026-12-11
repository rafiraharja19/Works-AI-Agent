# Status: Fase 25d composer ringkas, popover padat, Google Drive
- Status: selesai (ditutup batch hygiene 2026-12-06)

Cabang `fase-25d-composer`, worktree `D:\Works-AI-Agent\fase-25d-composer`.

## Asal
Permintaan pemilik 2026-11-27 (4 foto: composer main + side, menu attach, menu mode, menu model):
- PERTAMA 1–4: composer satu strip saat idle, membesar saat diklik atau ada aksi, mengecil lagi setelah kirim, transisi halus.
- KEDUA 1–6: popover model, mode, attach lebih ringkas, lebih gelap dari latar, teks lebih kecil; logo provider di kiri nama model; ikon di kiri tiap mode; upload dari Google Drive.
- KETIGA: setiap aksi download punya pilihan Save to Google Drive.

## Keputusan pemilik
- KD-1 (2026-11-27): Drive dipulihkan dari riwayat git Works (`39a0ba67^`, asal TaskuBuddy). Membatalkan keputusan 2026-10-21 "Google Drive/Picker dibuang" (`docs/PLAN.md`). Folder TaskuBuddy tidak disentuh.
- KD-2 (2026-11-27): composer mengecil hanya bila kosong, tanpa lampiran, dan tidak fokus (atau baru saja mengirim). Draf tetap besar.
- KD-3 (2026-11-27): Fase 25d baru, setelah 25c, sebelum 25b.

## Temuan
- Drive lama memakai Google Identity Services (token client) dan Picker di renderer, dengan `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY_GOOGLEDRIVE`, `VITE_GOOGLE_API_KEY_PICKER`, dan App ID yang dibatasi origin di Google Cloud. Token hanya di memori modul; scope `drive.file`.
- Di Electron, origin halaman Works berbeda dari web TaskuBuddy, jadi popup GIS dan pembatasan origin perlu dibuktikan dulu (spike di awal 25d.4).
- SaveMenu lama: tombol Download membuka menu "Download", "Save to Google Drive" (subteks folder tujuan), "Change destination folder…". Toast "Saved to Google Drive › {folder}: {name}" dengan Open.

## Tahap A: mockup
- `docs/design/mockup-fase-25d.html`, tab D1–D6. Artifact: https://share.onorca.dev/a/0VV0w3S7c6Q5
- Disetujui pemilik 2026-11-27: D1, D2, D3, D4, D5 + D6 semua "Setuju" (item Orca 39).

## Tahap B
- Fase 25d ditulis ke `docs/design/rencana-fase-25-34.md` (bagian Fase 25d + baris gelombang §4), salinan `docs/design/rencana-fase-25d.md`, baris 25d di `docs/PLAN.md`, catatan pembatalan sebagian keputusan 2026-10-21.
- Nomor final: 25d.1 kepadatan popover + ikon mode, 25d.2 composer lipat/buka, 25d.3 logo provider, 25d.4 ⏸ spike masuk Google di Electron, 25d.5 🔒 pulihkan Drive, 25d.6 Save to Google Drive di semua download, 25d.7 audit + rilis 1.12.2.
- Beda dari draf: popover dikerjakan sebelum composer karena keduanya mengubah `styles.css`; Drive dipecah jadi spike ⏸ dan pemulihan 🔒.
- 25b bergeser ke rilis 1.12.3; 29.11 dan 30.2 dicatat setelah 25d.
- Berikutnya: PR dokumen, menunggu merge oleh pemilik.

## Revisi 2026-11-27: semua kartu dropdown
Permintaan pemilik (foto 1 menu ⋯ percakapan, foto 2 menu ⋯ code block; foto 3 sama dengan foto 2): semua kartu dropdown Works memakai gaya kartu D2, lebih kecil, lebih ramping, teks lebih kecil, latar kontras dengan halaman. Disimpan sebagai acuan di `works-design.md` Lampiran A §11, memory Planner, dan `docs/PLAN.md` (baris 25d). Mockup tab D7.

Audit (`apps/ui/src`, 2026-11-27):
- Primitive `components/ui/dropdown-menu.tsx`: content `rounded-lg bg-background p-1.5`, item `px-2 py-[7px] text-callout gap-2.5`, ikon `size-4`, `wide` = 250 px. `components/ui/select.tsx`: daftar di Popover `p-1`, baris `px-2 py-1.5 text-callout`.
- 24 `DropdownMenuContent` di 18 berkas: `chat-actions.tsx:195`, `chat-artifact-document.tsx:105` (`min-w-40`), `chat-code-block.tsx:229`, `chat-mode-picker.tsx:71` (`w-72`), `chat-section-actions.tsx:47` (lebar 20rem, item `min-h-11`), `conversation-menu.tsx:80` (`wide`), `files/attach-menu.tsx:135` (`min-w-64 rounded-xl p-1.5`), `inspector/files-card.tsx:122`, `inspector/git-row.tsx:89` (`wide`), `knowledge/waiting-tab.tsx:30`, `model-picker.tsx:58` (`w-72`), `settings/keys-section.tsx:276,354,427`, `settings/providers-section.tsx:274,509,835`, `settings/subagents-section.tsx:305,404,520`, `side-chat-layout-menu.tsx:48` (`wide`), `sidebar-recents.tsx:297` (`rounded-xl p-1.5 shadow-popover`), `tasks/jobs-tab.tsx:365`, `ui/list-toolbar.tsx:101`.
- Menu buatan sendiri: menu `/` di `chat-composer.tsx:146` (`rounded-xl bg-surface p-1.5`, baris `min-h-10 text-body`), dirombak di 30.2.
- Bukan menu pilihan (tidak termasuk): `chat-explain-markers.tsx:83`, `style-dashboard.tsx:309`, `ui/date-time-field.tsx:198,263`.
- SaveMenu (25d.6) akan memakai `DropdownMenu`, jadi ikut gaya ini otomatis.

Rencana: 25d.1 diperluas dari "varian compact untuk 3 menu" menjadi "gaya baru bawaan primitive untuk semua dropdown". Menunggu persetujuan D7 dan merge PR.

## Draf 2026-11-28: irisan 25d.5a Settings › Models & keys › Google
Permintaan pemilik: tempat memasukkan kunci Google di Settings › Models & keys, halaman Google. Mockup tab D8 (`docs/design/mockup-fase-25d.html#v=d8`). Disetujui pemilik 2026-11-28 (item Orca 49) dan ditulis ke `rencana-fase-25-34.md`, `rencana-fase-25d.md`, dan `docs/PLAN.md`.

| Irisan | Isi | Berkas utama | Selesai bila | Tes | Ukuran |
|---|---|---|---|---|---|
| 25d.5a | **Settings › Models & keys › Google.** Tab D8. Segmen keempat `google` di pane Models & keys (`?section=models&seg=google`, ikut Search settings). Kartu Google sign-in: satu OAuth client Desktop app untuk semua fitur Google, endpoint umum `/api/google/oauth-client` (alias lama `/api/email/oauth-client` tetap); form client di Remote › Email diganti tautan ke segmen ini. Kartu Google Drive: Picker API key dan App ID, disimpan terenkripsi di backend seperti kunci API lain, dikirim ke renderer hanya saat Picker dibuka; status Ready/Connected, Connect now, Sign out, folder simpan, Remove Drive keys; kunci ditolak = pesan galat di field. Kartu Checklist tiga langkah | `components/settings/providers-section.tsx` (segmen), `components/settings/google-section.tsx` *(baru)*, `components/settings/email-card.tsx`, `lib/settings-index.ts`, `routes/settings.tsx`, router backend konfigurasi Google, `google_oauth.py`, `docs/security-model.md` | Semua keadaan D8 ada; Gmail tetap jalan dengan client yang sama; kunci tidak muncul di localStorage, log, atau respons API selain saat Picker dibuka | Vitest segmen dan form (simpan, ganti, hapus, galat); test backend simpan terenkripsi dan alias endpoint lama; test log tanpa kunci; uji Electron oleh worker | S-h 🔒 |

Urutan: 25d.4 ⏸ → 25d.5a → 25d.5 → 25d.6. Bila spike 25d.4 memilih (a) GIS di renderer, kartu sign-in butuh client tipe Web terpisah dan D8 direvisi.
