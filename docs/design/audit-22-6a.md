# Audit 22.6-a (cek advisori OSV)

Skill: `securitymaxxing:deps` dan `securitymaxxing:diff`, dijalankan 2026-11-19 atas cabang `claude/fase-22-6a-osv-1db24c` terhadap `main`. Pembacaan kode; tidak ada panggilan OSV nyata.

## deps
- Tidak ada dependensi baru. `requests` sudah dipakai backend; tidak ada perubahan manifes, lockfile, atau CI. `npm audit`/`pip-audit` tidak dijalankan (tidak ada yang berubah; larangan unduh paket).
- `node_modules` di worktree hanya junction ke checkout utama untuk menjalankan vitest; tidak di-commit.

## diff
Titik masuk baru: `POST /api/mcp/servers/{id}/advisory` di `routers/admin.py`, router yang sama dengan `/approve` dan memakai otorisasi Bearer yang sama. Hanya membaca server yang sudah terdaftar; tidak menerima nama paket dari klien (tidak ada SSRF atau masukan bebas ke OSV).

| # | Temuan | Tingkat | Keputusan |
|---|---|---|---|
| 1 | URL OSV konstan, redirect mati, batas 512 KB dibaca bertahap, batas waktu 3 s + 5 s. Hanya `{name, version, ecosystem}` dikirim; argumen lain, env, jalur tidak ikut (diuji). Log hanya jenis galat, tanpa nama paket. | Terkendali | Tidak ada tindakan |
| 2 | Titik persetujuan: `approve` admin dan `catalog_import._approve_mcp` (juga jalur otomatis). `mcp_import`/`plugin_store` hanya mendaftarkan `pending`, jadi lewat `approve`. `MAL-` menolak di keduanya dan tercatat `blocked`. | Terkendali | Tidak ada tindakan |
| 3 | Gagal-buka (K-13): OSV diblokir = pemasangan lanjut dengan "Not checked". Penyerang di jaringan bisa menghindari tolakan `MAL-`. | Rendah, diterima | Keputusan pemilik K-13; terlihat di kartu dan `audit_log` (`asked`) |
| 4 | Halaman hasil OSV berikutnya (`next_page_token`) tidak dibaca; `MAL-` di halaman ke-2 tidak terlihat. Paket dengan puluhan advisori jarang. | Rendah | Tindak lanjut: ikuti token dengan batas halaman |
| 5 | Server yang sudah `approved` sebelum irisan ini tidak dicek ulang saat tersambung. | Rendah | Tindak lanjut bila pemilik ingin pemeriksaan berkala |
| 6 | Advisori non-`MAL-` yang menandai malware (mis. GHSA bertema malware) hanya tampil sebagai peringatan. Sesuai K-13/rencana. | Info | Tidak ada tindakan |
| 7 | Ringkasan advisori dari OSV tampil sebagai teks biasa di dialog (tanpa HTML), dipotong 200 karakter, id divalidasi regex. | Terkendali | Tidak ada tindakan |
| 8 | Cache di memori per `paket@versi` (TTL 6 jam), tidak disimpan ke disk; hasil `unchecked` tidak di-cache, jadi gangguan sesaat tidak "mengunci" status. | Terkendali | Tidak ada tindakan |

Verdict: aman digabung dengan tindak lanjut (butir 4 dan 5). Tidak ada temuan yang memblokir.
