# 11.1e Gerbang elemen foto sama + seed sisa

- Tanggal: 2026-11-13. Dasar: `origin/main` 452a82d5. Tidak ada perubahan `apps/ui/src`.
- Berkas: `apps/desktop/scripts/gerbang-mockup.mjs`, `services/agent/scripts/manual/seed_ui_audit.py`, `seed_p8_5.py`, `services/agent/test_seed_ui_audit.py`, `docs/design/gerbang-mockup.md`.
- Mentah: `D:\VSCode\Works-p11-1e-raw\final` (di luar repo). `kartu-inline`, `sidebar-kanal`, `inbox`, `--state all`, 1280/1712, terang+gelap. **Galat konsol/crash: 0** (`console.json` ketiganya `[]`). `settings`, `sidebar`, `chat-changes` diuji pada 1280 terang untuk memastikan selector baru berjalan (tanpa galat).
- Uji: `run_offline_tests.py` 5042 tes, 0 gagal, 0 error (8 skip); `test_seed_ui_audit` 9 tes OK (tes baru: Confirm 2 opsi, status, Inbox ringkas). Gerbang `--list` berjalan. Tidak ada tes UI (tidak ada perubahan `apps/ui/src`).
- Venv worktree tidak ada; Python backend dari venv checkout utama (`WORKS_PYTHON`).

## Pasangan elemen per seksi
Tabel lengkap + alasan seksi tanpa padanan: [gerbang-mockup.md](../../../design/gerbang-mockup.md) bagian "Elemen foto sama di kedua sisi".

| Seksi | Mockup ↔ Works | Ukuran terukur (1280, CSS px) |
|---|---|---|
| `kartu-inline` | `#tabs + div` ↔ `#main`, `cropW` 800 | lebar 800 = 800 |
| `sidebar-kanal` | `#sbMulti` ↔ `aside[data-sidebar-mode]` | 280 vs 240 (beda desain N1) |
| `sidebar` | `#sb` ↔ `aside[data-sidebar-mode]` | expanded 240 = 240; rail 57 vs 56 |
| `settings` | `.mod` ↔ `[role=dialog]` | 900×600 = 900×600 |
| `inbox` | `#app .main` ↔ `#main` | 868 vs 1040 (mockup app tetap 1100 px) |
| `chat-changes` | `.main` ↔ `#main` | 868 vs 1040 |
| lainnya | tanpa padanan elemen | alasan di gerbang-mockup.md |

## Status beda
| Beda | Status | Bukti |
|---|---|---|
| G3 | **selesai** | Foto elemen sama, ukuran CSS dinormalisasi (skala transform mockup dibuang) |
| B4 | **selesai** | Foto kartu Works memuat kolom chat + pil "Works is waiting for your answer" + composer, seperti mockup |
| B3 | **seed selesai** | `Gerbang · confirm 2 opsi`: "Open the PR now?" + Open PR (Ctrl ⏎) / Not now, tombol mendatar seperti mockup. State `confirm` memakainya |
| S4 | **seed selesai** | Sidebar Works menampilkan titik biru (generating), abu (unread), oranye (menunggu). Lampu generating hilang bila satu proses gerbang melewati 15 menit |
| I2 | **seed selesai** | Inbox: "Needs your decision (4)": skill, pertanyaan chat, MCP, izin job. Mockup: izin job, skill, tool, chat. Item tool tidak bisa diseed (butuh berkas kandidat), diganti MCP. Sisa beda = UI (11.1j: judul, tombol, "Open chat") |
| I3 | **seed selesai** | Foto Inbox memakai `#main`; Recents seed hanya 2 percakapan |

Sisa (bukan seed, bukan metode foto): "Add to job permissions" tidak tampil pada kartu Nightly backup di set ringkas (job tanpa amplop; amplop ada di "Archive backups" yang dibuang oleh `--compact`).

## PNG berdampingan (mockup kiri, Works kanan; 1280, terang+gelap)
- `kartu-inline-confirm-{light,dark}-1280-berdampingan.png`
- `sidebar-kanal-all-{light,dark}-1280-berdampingan.png`
- `inbox-awal-{light,dark}-1280-berdampingan.png`
