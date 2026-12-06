# L9.5c — inventaris temp/cache disk C: (hanya daftar)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Diukur 2026-11-17, hanya baca (tidak ada berkas C: yang dihapus/dipindah/diubah). C: terpakai 151,3 GB, bebas 30,5 GB.
Aturan pemilik: berkas di C: dihapus hanya dengan izin per kandidat. Kolom "aman?" = ya (cache dapat dibangun ulang), tanya (perlu izin/keputusan pemilik), tidak.

## Kandidat

| Path | Ukuran | Isi | Aman? | Cara hapus yang disarankan |
|---|---|---|---|---|
| `%LOCALAPPDATA%\Temp\works-*` (3.988 folder; 1.045 `works-pipc*`, ±209 per `works-settings/log/theme/window/state`, dst.) | 13.008 MB | Data dir uji Electron/pytest (`works.db`, `supervisor.log`) yang bocor, tidak dibersihkan tes | tanya (ya setelah tidak ada sesi/tes berjalan) | Tutup semua sesi/Electron, lalu `Get-ChildItem $env:LOCALAPPDATA\Temp -Directory -Filter 'works-*' \| Remove-Item -Recurse -Force`. Bagian terpisah: yang >2 hari = 1.108 folder, 2.292 MB (ya, aman sekarang) |
| `%LOCALAPPDATA%\Temp\*.tmp` + berkas longgar | 404 MB | `.tmp` ±9 MB acak | ya (yang tidak terkunci) | `Remove-Item` berkas >7 hari; yang terkunci dilewati |
| `%LOCALAPPDATA%\Temp\node-compile-cache` | 546 MB | cache kompilasi Node | ya | `Remove-Item -Recurse` |
| `%LOCALAPPDATA%\Temp\vscode-stable-user-x64` | 273 MB | berkas pemasang/update VS Code | ya | `Remove-Item -Recurse` |
| `%LOCALAPPDATA%\Temp\Diagnostics`, `dist-sesudah` | 68 + 27 MB | log diagnostik Windows; keluaran build lama (14 Nov) | ya | `Remove-Item -Recurse` |
| `%LOCALAPPDATA%\Temp\claude` | 1.210 MB | scratchpad/tugas sesi Claude (593 MB di satu sesi, terbaru 17 Nov) | tanya | Hapus subfolder sesi yang sudah ditutup; jangan hapus sesi aktif |
| `%LOCALAPPDATA%\npm-cache` (`_cacache` 1.246 MB, `_npx` 508 MB) | 1.754 MB | cache npm | ya (unduh ulang pertama lebih lambat) | `npm cache clean --force`; `_npx` dihapus manual |
| `%LOCALAPPDATA%\uv` | 792 MB | cache/Python uv (cache aktif `D:\Tools\uv\cache` 290 MB ada di D:) | tanya (cek apakah dipakai venv) | `uv cache clean` bila memang dipakai; periksa isinya dulu |
| `%LOCALAPPDATA%\pip\cache` | 59 MB | cache pip | ya | `pip cache purge` |
| `%LOCALAPPDATA%\electron` | 151 MB | unduhan binari Electron | ya (diunduh ulang saat `npm i`) | `Remove-Item -Recurse` |
| `%LOCALAPPDATA%\electron-builder` | 30 MB | cache electron-builder | ya | `Remove-Item -Recurse` |
| `%LOCALAPPDATA%\CrashDumps` | 77 MB | dump `explorer.exe`, `HWMonitor.exe` (14 Nov) | ya | `Remove-Item *.dmp` |
| `C:\Windows\Temp` | 146 MB (tanpa admin, mungkin tidak lengkap) | temp sistem | tanya | Disk Cleanup / `Remove-Item` sebagai admin |
| `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\vm_bundles` | 11.914 MB | VM aplikasi Claude (`rootfs.vhdx` 8.664 MB aktif; `rootfs.vhdx.zst` 1.249 MB; `warm\…\rootfs.vhdx.zst` 1.230 MB sejak 16 Sep) | tanya | Hanya `warm\…\rootfs.vhdx.zst` + `claudevm.bundle\rootfs.vhdx.zst` mungkin sisa; jangan sentuh `.vhdx` aktif. Putuskan lewat pengaturan aplikasi Claude |
| `…\Claude-Data\claude_pzs8sxrjxfjjc\Code Cache` / `Cache` | 302 + 193 MB | cache Chromium aplikasi Claude | ya (tutup aplikasi dulu) | Hapus isi folder |
| `…\Claude-Data\…\claude-code`, `claude-code-vm` | 355 + 349 MB | binari Claude Code | tidak | Dikelola aplikasi |
| `%USERPROFILE%\Downloads` | 110 MB | 1 PDF 22 MB, pemasang HWMonitor, dll. | tanya | Pemilik memilah sendiri (isi tidak dicek) |
| `%LOCALAPPDATA%\ms-playwright` | 0 MB | kosong | — | — |
| `…\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Works` | tidak ada | — | — | — |
| Folder runner CI (`C:\actions-runner*`, `C:\runner`) | tidak ada | — | — | — |

## 10 terbesar

`%LOCALAPPDATA%`: Temp 16,3 GB; Claude-Data 13,2 GB; Microsoft 6,0 GB (Edge 3,0 GB, Office 0,7, WinGet 0,65, Olk 0,56, OneDrive 0,5); Google 5,5 GB (Chrome User Data); npm-cache 1,75; Packages 1,65; Programs 1,64 (Opera 0,88; `@worksdesktop` 0,76 = aplikasi terpasang, jangan hapus); Python 1,57 (`pythoncore-3.14`, terpasang); uv 0,79; NVIDIA 0,67 GB.

`%APPDATA%`: Zoom 871 MB; Code 778; Wargaming.net 747; discord 343; uv 324; npm 300; riot-client-ux 293; Riot Client 254; NVIDIA 199; Opera Software 136 MB. Semua data aplikasi lain; tidak disentuh, tidak ada kandidat. (`%APPDATA%\Works` tidak diukur/disentuh.)

## Ringkasan perkiraan yang bisa dibebaskan

- **Ya, tanpa risiko** (cache terbangun ulang): ±3,0 GB — npm 1,75 + node-compile-cache 0,55 + vscode installer 0,27 + electron/builder 0,18 + CrashDumps 0,08 + pip 0,06 + Diagnostics/dist-sesudah 0,10 + `.tmp` longgar ≤0,4 (tumpang tindih kecil).
- **Folder `works-*` lama (>2 hari)**: +2,3 GB; seluruh `works-*` (setelah semua sesi/tes berhenti): 13,0 GB. Ini kandidat terbesar dan sumbernya tes yang tidak membersihkan data dirnya (tindak lanjut kode: tes harus `rmtree` data dir di teardown).
- **Perlu keputusan pemilik**: `vm_bundles` (hingga ±2,5 GB sisa `.zst`), Temp\claude 1,2 GB, uv 0,8 GB, Downloads, Windows\Temp.
- Total potensi: ±18 GB (±5,3 GB tanpa risiko termasuk `works-*` lama; sisanya setelah izin).

## Hasil pembersihan (2026-11-17, izin pemilik)

Bebas C: sebelum 30,41 GB, sesudah 47,76 GB: **±17,35 GB dibebaskan**. Berkas terkunci dilewati, tanpa paksa.

| Kandidat | Hasil |
|---|---|
| `Temp\works-*` | 3.985 folder dihapus (yang diubah <30 menit lalu dilewati), 13.090 MB |
| `.tmp`/berkas longgar >7 hari | 251 dihapus, 100 MB |
| `node-compile-cache` | dihapus, 727 MB |
| `vscode-stable-user-x64` | dihapus, 273 MB |
| `Diagnostics`, `dist-sesudah` | dihapus, 68 + 28 MB |
| `npm-cache\_npx` | sebagian (ada isi terkunci), 537 MB |
| `npm cache clean --force` | dijalankan, 1.244 MB |
| `pip cache purge` | dijalankan, 79 MB |
| `electron` | sebagian (isi terkunci), 151 MB |
| `electron-builder` | dihapus, 30 MB |
| `CrashDumps\*.dmp` | 2 dihapus, 77 MB |
| `uv cache clean` | dijalankan, 0 MB (cache aktif di `D:\Tools\uv`; `Local\uv\python` tidak disentuh) |
| `C:\Windows\Temp` (tanpa admin, >7 hari) | 34 dihapus, 2 terkunci, 130 MB |
| `vm_bundles\warm\*\rootfs.vhdx.zst` | dihapus, 1.230 MB |

Dilewati: `Temp\claude` (tidak yakin sesi mana sudah ditutup), `Local\uv\python`, `rootfs.vhdx` aktif dan `.zst` utama, Downloads, cache Chromium Claude, `claude-code*`, `%APPDATA%\Works`, disk D:.
Catatan: sisa isi terkunci `npm-cache\_npx` dan `electron` bisa dihapus saat tidak ada proses yang memakainya.
