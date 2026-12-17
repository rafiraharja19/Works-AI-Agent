# Fase 34.15 — Uji live kategori E (Run code block, langkah 25–28)

Dijalankan 2026-12-17 oleh worker (atas izin pemilik) di Electron dev dari worktree `merman` (basis `main` 1c0189e2), folder data terisolasi (`%TEMP%\orch\e\data-*`, bukan `%APPDATA%\Works`), TANPA env `WORKS_TEST_*`. Kunci Gemini disalin sebagai ciphertext dari DB pemilik (`mode=ro`) lewat `apps/desktop/test/fase-34-9c-live-seed.py`; kunci tidak pernah dicetak. Skrip: `apps/desktop/test/fase-34-15-uji-live-e.mjs` (CDP; 31 pemeriksaan, 31/31 OK pada run terakhir). Bukti: `docs/design/screenshots/fase-34-15-uji-live/e/`.

| # | Langkah | Hasil | Catatan |
|---|---|---|---|
| 25 | Agent nyata (Gemini) menulis blok `python` `print("ok")`; tekan Run | ✅ | Gemini membalas satu blok `print("ok")` dengan tombol Run. Kartu izin "Run run-<id>.py with Python?" (Deny / Always allow / Allow) tampil; sebelum Allow `run-code/` kosong dan tidak ada proses baru; 2 dtk kemudian masih `ask`. Setelah Allow: keluaran `ok`, `Process exited (code 0)`. Bukti: `25-kartu-izin.png`, `25-hasil-ok.png`. |
| 26 | Blok PowerShell, Bash, cmd (+ JavaScript) | ✅ | Tiap blok: kartu izin dulu, Allow, lalu keluaran `ps-ok …`, `bash-ok` (Git Bash), `cmd-ok`, `js-ok`; semua `Process exited (code 0)`; `run-code/` kosong sesudahnya. Bukti: `26-*.png`. Blok ini berasal dari pesan asisten yang di-seed (bukan ditulis agent) agar isinya deterministik; jalur Run sama. |
| 27 | `while($true){}` lalu Stop; tutup tab | ✅ | Loop berjalan ≥2,5 dtk tanpa kill otomatis (`running`). Stop → state `exited` (Stopped); jumlah proses anak Electron (python/powershell/cmd/bash/node) kembali ke baseline; `run-code/` kosong. Loop kedua dijalankan lalu kartu dilepas dengan pindah rute `#/settings` (unmount kartu): proses kembali ke baseline, `run-code/` kosong. Bukti: `27-loop-berjalan.png`, `27-setelah-stop.png`. Batas: "tutup tab" diuji lewat unmount kartu (pindah rute), bukan klik X tab. |
| 28 | Activity/audit | ✅ | `GET /api/audit?tool=code_run` → 7 entri (1 python, 3 powershell, bash, cmd, javascript), `decision: executed`, `detail` = `{"language","interpreter","sha256","result":"allowed"}`. String penanda di kode (`SECRETMARK12345`, `while($true)`, `ps-ok`) tidak ada di respons. Bukti: `audit-code_run.json`, `28-activity.png`. Deny tidak diuji ulang di sini (sudah di tes 34.11). |

## Temuan
Tidak ada ❌ pada kode produk. Catatan non-produk:
- Run awal gagal karena skrip uji menekan tombol Run di tab tersembunyi (tab lain tetap ter-mount); skrip diperbaiki memakai tombol yang terlihat.
- Endpoint `/api/audit` mensyaratkan `Authorization: Bearer <token sesi>` (tanpa itu `{"detail":{"code":"token_required"}}`), sesuai desain.
- Kartu izin menampilkan isi kode kepada pemilik (disengaja); hanya audit yang bebas isi kode.
