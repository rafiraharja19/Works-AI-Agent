# Status alur kerja (serah-terima sesi)

Satu alur kerja = satu berkas `docs/status/<slug>.md` = satu branch pemilik. Hanya sesi alur itu yang mengubahnya, jadi tidak bentrok saat merge. Papan gabungan dibaca lewat `bash scripts/status-kerja.sh` (dijalankan hook SessionStart); skrip itu membaca berkas ini dari semua branch.

Status FASE tetap hanya di tabel [PLAN.md](../PLAN.md). Folder ini khusus serah-terima: apa yang sedang berjalan, di mana, dan apa langkah berikutnya, supaya kuota habis, ganti sesi, atau ganti akun tidak menghilangkan konteks.

## Templat
Baris `- ` di bagian atas dibaca skrip (14 baris pertama ditampilkan).

```
# <Judul alur>
- Status: berjalan | menunggu pemilik | ditahan | selesai
- Diperbarui: YYYY-MM-DD HH:MM WIB (sesi <id singkat>, model)
- Branch / worktree: <branch> di <path>
- Langkah terakhir selesai: ...
- Langkah berikutnya: ...
- Menunggu: keputusan pemilik / sesi lain / tidak ada
- Rencana disetujui: <path di repo>
- Bahan: <laporan, data, foto: path di repo>
- Aturan khusus alur: ...

## Catatan
Riwayat singkat, keputusan pemilik kata per kata, jebakan.
```

## Aturan pemakaian
- Perbarui di setiap batas fase/sub-fase, sebelum menunggu pemilik, dan begitu pemilik menyebut kuota hampir habis. Langsung commit dan push branch alurnya.
- Saat alur di-merge dan selesai, set `Status: selesai` di commit terakhir. Berkas tetap ada sebagai jejak; skrip tidak menampilkannya lagi.
- Bila berkas status bertentangan dengan git (branch, commit, PR), percayai git dan perbaiki berkas status.
- Jangan menyalin isi besar ke sini. Tulis path dokumen di repo (`docs/design/...`) dan tautkan.
