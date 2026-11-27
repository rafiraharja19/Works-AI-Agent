# Status: Fase 25d composer ringkas, popover padat, Google Drive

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
