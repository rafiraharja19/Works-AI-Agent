# 11.1i Rail dan side chat ikut mockup

Dasar `origin/main` 6ccc0a2a. Gerbang: `npm run gerbang:mockup -- --section sources|side-chat --state all --widths 1280,1712 --themes light,dark` (0 galat konsol). PNG berdampingan (mockup/works) di folder ini.

| Beda | Perubahan | Bukti |
|---|---|---|
| SR1 | `InspectorCard` tertutup bawaan (`defaultOpen=false`); hanya Sources `defaultOpen`. Rail jauh lebih ringkas. | `sources-latest-*`, `side-chat-1024-side-overlay-*` |
| SR2 | `sourceAge()` di `sources-card.tsx`: `date_hint` ISO → "4 days ago / 1 week ago / 2 months ago"; nilai non-tanggal tampil apa adanya. Tes ditambah. | `sources-latest-*` |
| SR3 | Tidak dikerjakan: baris "Worked for … / Searched the web" milik activity chat (11.1h) dan seed tanpa `tool_activity`. | – |
| SC1 | Pil "Chapters · N" jadi baris sendiri di aliran normal di atas kolom (`chat-chapters.tsx`, `routes/chat.tsx`; padding 44 px dan `tocAsButton` dihapus), tidak lagi menimpa teks saat digulir. Daftar terbuka sebagai dropdown. Lencana mode: **tidak diubah** (lihat di bawah). | `side-chat-1280-expand-*` |
| SC2 | Panel overlay 1024 jadi pendek lewat SR1 (ukuran 274 px sudah sama dengan mockup). "Tombol aksi di atas kolom": mockup overlay tidak punya padanan jelas, tidak ditebak. | `side-chat-1024-side-overlay-light-1280-*` |

## SG1 (dipindah dari 11.1h): kartu subagen paralel
Gerbang `--section subagen --state all` 1280/1712 terang+gelap (PNG `subagen-awal-*`, `subagen-a-violet-*`). Hasil: **tidak ada perubahan kode**.
- `subagents-card.tsx` sudah sama dengan mockup: satu kartu per run berjalan (avatar profil, nama, "Running · Ns", tombol Stop kotak, tugas, "Step N of M" + bar, log mono, Open in Tasks/Copy log); run selesai masuk grup "Subagents · N finished". Stop memakai endpoint yang sudah ada (`stopSubagentRun`), tanpa endpoint baru.
- Beda yang tampak murni **data seed**: percakapan seed hanya punya 1 run berjalan + 1 selesai, mockup memutar 3 subagen paralel.
- Beda UI nyata satu-satunya: status **"Waiting for researcher"** (writer menunggu hasil researcher). Backend tidak punya status `waiting` atau relasi ketergantungan antar run (status: running/completed/cancelled/budget_exceeded/needs_approval/failed), jadi butuh perubahan backend + skema. Keputusan pemilik 2026-11-13: **dipindah ke sub-phase backend baru 11.1l**, bukan di PR ini.

## Beda tersisa / pertanyaan ke main chat
- **Lencana mode**: mockup "Ask", Works "Manual" (nama mode Fase 18). **Beda sengaja** (keputusan pemilik 2026-11-13): tetap "Manual".
- **Konflik mockup**: `sources` menutup semua kartu rail kecuali Sources; `side-chat` membuka Environment. Keputusan pemilik 2026-11-13: ikut `sources` (semua tertutup kecuali Sources); konflik dengan `side-chat` dicatat di PR.
- Kartu Environment Works menampilkan ikon gear tanpa ringkasan model (mockup: "Gemini 2.5 Pro"); kartu Changes/Background tasks tidak ada pada data seed.
- Perilaku menu tata letak side chat tidak diubah (L2).

## Uji
vitest `apps/ui`: 177 file, 1333 tes lulus; tsc bersih; eslint 0 galat. Tes Electron lama yang mungkin mengandalkan kartu rail terbuka bawaan tidak dijalankan.
