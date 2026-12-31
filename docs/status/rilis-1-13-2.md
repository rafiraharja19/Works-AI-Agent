# Rilis 1.13.2 (terbit)

- Status: selesai (terbit ke R2 2026-12-31)
- Dasar: PR #1274 merge; `main` `1325cb3c012219b1f02c96660b5de98bb973307b`
- Tag: `v1.13.2` (beranotasi) → `1325cb3c012219b1f02c96660b5de98bb973307b`, sudah di-push
- Langkah berikutnya: tidak ada

## Build
Versi 1.13.2, [catatan rilis](../releases/1.13.2.md). `npm run build -w @works/ui`, lalu `bundle:python` dan `dist` di `apps/desktop`: exit 0; 0 pesan `file source doesn't exist`; tidak ada `.venv`, `claude.exe`, `.env`, basis data, atau kunci privat di penginstal.

| Berkas | Ukuran (byte) | SHA-256 |
|---|---:|---|
| `Works-Setup-1.13.2.exe` | 186730465 | `047614470eb385d7ce07de9cd23c4e66a212593f7fa1c0f46bdef56279a2f039` |
| `Works-Setup-1.13.2.exe.blockmap` | 195362 | (tidak dicatat) |

`latest.yml`: `version: 1.13.2`, sha512 `ll0JTqpVg93TrkisePl0Eus+viUfiu45qXxGsgL+7Onn7J4vg/epuzUgqqVsgD/54X75t7XoKZHJqp0/UT/6TA==`. Penginstal 1.13.1 230908809 byte; selisihnya terutama karena `.venv` pengembang tidak lagi ikut terkemas.

## Uji kemasan dan smoke (`WORKS_APP_EXE` = `win-unpacked\Works.exe`)
- `test:packaged` dan `test:update-feed`: exit 0. `test:installed` tidak dijalankan (sesuai kontrak).
- Data buatan 1.13.1 (skema 84, 31 percakapan, 475 pesan) naik ke skema 96: `integrity_check` ok, 0 pelanggaran FK, cadangan pra-migrasi dibuat, percakapan dan pesan utuh. `agent_tasks`, `agent_events`, dan `checkpoints` berkurang, diduga retensi biasa (tanggal data uji sudah lewat batas).
- Lulus: chat lama, diagram, Word, Excel, PDF, Storage, menu `/`, mode Bubble, "Suggest next message" mati pada data baru dan data naik versi, versi tampil 1.13.2.
- Menu `/` diuji ulang dengan klik dan ketikan di chat lama panjang, chat pendek, sesudah pindah tab, dan New chat: tampil. Draf `/` yang dipulihkan baru membuka menu setelah ada ketikan.

## Terbit
- `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/`: exit 0, `OK`. Urutan unggah penginstal, blockmap, lalu `latest.yml`; hanya `latest.yml` yang ditimpa, penginstal 1.13.1 tetap ada.
- Bukti unduhan publik: `latest.yml` dan blockmap identik byte demi byte dengan lokal; penginstal diunduh utuh, ukuran, SHA-256, dan SHA-512 cocok.
- GitHub Release tidak dibuat (1.13.0 dan 1.13.1 juga tidak punya).

## Belum diuji
- Pembaruan nyata dari Works 1.13.1 terpasang.
- Data sekitar 1 GB ke atas.
- Pemasangan dari nol, suite uji penuh, tema terang, PowerPoint.
