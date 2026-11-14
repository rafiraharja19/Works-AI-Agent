# p11-2x-buram-kode-izin

- **Judul:** 14b 11.2x Hapus efek buram bawah kotak kode kartu izin
- **Branch:** `fase-14b-p11-2x-buram-kode-izin`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ketiga (11.2x ∥ 11.2y)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Masalah (pemilik, foto: `docs/design/foto-11-2-pemilik-d/foto-1.png`, teks: `masukan.md` butir 1): kotak kode kartu izin (mis. "Run code") punya efek buram di bagian bawah saat kode panjang dan bisa digulir. Pemilik minta efek itu dihapus.

Keputusan pemilik P22 (`docs/design/rencana-p11-2-perbaikan.md`, bagian "Masukan demo ketiga"): gradien bawah dihapus; kotak tetap bisa digulir, tinggi maksimum tetap.

Sumber (dicek main chat): `apps/ui/src/components/question-card/approval-blocks.tsx`, fungsi `Frame` baris 19: `<div aria-hidden … bg-linear-to-b from-transparent to-surface …>` saat `scrollable`, plus state `atEnd`/`onScroll` yang hanya dipakai untuk gradien itu. `Frame` dipakai blok **Command** dan **Proposed changes**; keduanya ikut berubah.

Kerjakan:
- Hapus elemen gradien. Hapus juga `atEnd`, `onScroll`, dan prop `scrollable` bila tidak ada pemakai lain (cek dulu `CodeView` `onScroll` dan pemanggil `Frame`). Jangan mengubah `chat-code-block.tsx` (pratinjau kode di chat bukan cakupan).
- Perbarui/hapus tes yang mengunci gradien itu.

Selesai bila:
- vitest UI hijau (tes terkait question-card/approval);
- uji Electron, terang + gelap: kartu izin Run code dengan kode > 6 baris, digulir sampai bawah dan di tengah: tidak ada buram. PNG di `docs/status/uji-14b/p11-2x/`;
- laporan `docs/status/uji-14b/p11-2x/laporan.md` dengan bagian "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: `approval-blocks.tsx`, `CodeView` hanya bila prop `onScroll` jadi tidak terpakai, tesnya, skrip uji Electron. Jangan sentuh `kit.tsx`, `styles.css`, `inbox-page.tsx`, `components/settings/**`, `components/tasks/**`, `components/knowledge/**` (11.2y paralel).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual lain (mis. pengganti penanda gulir); lebih dari 5 berkas.

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Gelombang 3 (Tasks/Knowledge bergaya Settings) sudah merge (PR 508–511). Pemilik demo ulang ketiga (11.2u) dan memberi 2 masukan: P22 (sesi ini) dan P23–P25 judul kelompok + warna kartu (11.2y paralel). Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
