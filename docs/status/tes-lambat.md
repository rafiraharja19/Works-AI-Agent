# Tes lambat: ukur dan daftar (bagian 1)
- Status: menunggu pemilik
- Diperbarui: 2026-12-29 (sesi ec0f276b, Sonnet)
- Branch / worktree: tes-lambat-ukur di D:\Works-AI-Agent\kartu-berkas-rahasia
- Langkah terakhir selesai: waktu CI diukur, daftar usulan di bawah. Belum ada yang dipercepat.
- Langkah berikutnya: pemilik memilih tugas T1 sampai T6.
- Menunggu: keputusan pemilik (T1 bisa menyentuh batas keamanan)
- Bahan: PR #1199 (CI run 52518664812, `b074d7c`), run `main` 52513475794

## Waktu nyata CI

Run `main` 52513475794 (semua job jalan), total 11,5 menit dinding:

| Job | Total | Persiapan sebelum tes | Langkah terlama |
|---|---|---|---|
| desktop | 9 m 57 d | 112 d (checkout 52 d, cache node_modules 18 d, build UI 11 d) | uji Electron 480 d |
| backend 1/4 | 11 m 14 d | 82 d | tes 588 d |
| backend 2/4 | 8 m 36 d | 105 d (setup-python 31 d) | tes 405 d |
| backend 3/4 | 8 m 27 d | 68 d | tes 436 d |
| backend 4/4 | 8 m 02 d | 75 d | tes 403 d |
| ui | 7 m 19 d | 46 d (checkout 37 d) | vitest 356 d |

- Pasang paket hampir nol saat cache kena (`ci_prepare.py` ≤ 1 d). Impor modul backend di dalam langkah tes 4 sampai 6 d.
- **desktop** (480 d): unit 7 d, `activity-interaksi` 316 d, `chat-16-lanjut` 83 d, `terminal-pty` 14 d, `agent-hooks` 7 d, `terminal-tab` 51 d.
- **ui**: typecheck 21 d, lint 13 d, vitest 356 d (386 berkas; porsi vitest: import 40%, tes 28%, environment 25%).

## Pembagian 4 shard

Dibagi menurut **waktu** (greedy, `test_durations.json`), bukan jumlah. Berkas itu dari 2026-12-16: 77 modul (run `main`) tanpa durasi dan dianggap 0,75 d, termasuk `test_full_access` dan `test_cli_channel_cards`. Akibatnya timpang:

| Run | Shard 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| `main` (waktu modul) | 581 d | 397 d | 430 d | 395 d |
| PR #1199 | 437 d | 390 d | 324 d | 279 d |

Waktu antar run runner berbeda besar (total modul 1803 d lawan 1431 d), jadi semua penghematan di bawah adalah perkiraan.

## 10 modul teratas (PR #1199, dalam kurung run `main`)

| Modul | Waktu | Sebab | Usulan tanpa melemahkan tes | Perkiraan hemat |
|---|---|---|---|---|
| test_smart_approval | 161 d (237) | perintah shell yang lolos dijalankan PowerShell sungguhan; kira-kira 12 d per peluncuran di CI, di komputer pemilik modul ini total 8,6 d | T1 | ~145 d |
| test_full_access | 85 d (122) | sama; satu tes 49 d = beberapa peluncuran | T1 | ~70 d |
| test_approval_policy | 84 d (93) | sama; satu tes 35 d | T1 | ~70 d |
| test_cli_channel_cards | 81 d (82) | sama; tes WhatsApp 15 atau 30 d | T1 | ~70 d |
| test_tool_hooks | 69 d (111) | sama (perintah shell sungguhan sesudah hook) | T1 | ~55 d |
| test_cli_works_mcp | 50 d (58) | satu tes 20 d (peluncuran shell), satu `sleep(6.0)` | T1 | ~15 d |
| test_coding_agent | 38 d (42) | repo git sungguhan per tes, banyak proses `git` | biarkan | 0 |
| test_local_models | 33 d (33) | 3 tes @2,5 d (Ollama "mati", diduga Windows mengulang koneksi yang ditolak), 2 tes @1 d (batas waktu) | T5 | ~6 d |
| test_worktrees | 25 d (25) | git sungguhan, ~2 d per tes | biarkan | 0 |
| test_auto_mode | 23 d (38) | satu tes 20 d = peluncuran shell | T1 | ~15 d |

**Dugaan untuk 12 d (belum dibuktikan):** `executor.minimal_env` tidak meneruskan `LOCALAPPDATA` dan `PSModulePath`, sehingga Windows PowerShell di runner membangun ulang cache analisis modul tiap kali diluncurkan. Yang terbukti hanya polanya: waktu tes lambat berkelipatan ~12 d, dan tidak terjadi di komputer pemilik.

## Tugas usulan, urut manfaat

Berkas tiap tugas tidak saling tumpang tindih. Waktu dinding CI ditentukan job terlama, jadi T1 dan T2 harus keduanya selesai agar totalnya turun banyak.

| Tugas | Isi | Berkas | Perkiraan hemat |
|---|---|---|---|
| T1 | **Selesai di PR #1201.** Penyebab: hanya `PSModuleAnalysisCachePath` (tidak diteruskan `minimal_env`); perbaikan menyalin cache runner ke lokasi bawaan, lingkungan agen tidak berubah. Lihat "Hasil T1". | `.github/workflows/ci.yml` | shard terlama 654 → 459 d |
| T2 | **Selesai (PR #1203).** Sebab terbukti: layout tab tersimpan (tab kosong/tiruan aktif) membatalkan `initChat`, jadi `msg-` tak pernah muncul; lokal 1 panggilan 5 md, 15 panggilan ~15,1 d. Skrip membuang layout sebelum reload dan melempar galat bila percakapan seed tak dimuat. Job desktop CI: sebelum 9 m 06 d dan 10 m 03 d (run `main` 52523631841, 52521288930), sesudah 5 m 05 d (run 52526419721; jalan kedua di PR). `activity` ~303 sampai 308 d jadi 72 d. | dua skrip `.mjs` itu | terukur ~240 sampai 300 d |
| T3 | **Selesai (PR #1204).** (a) vitest dipecah 2 shard; typecheck/lint hanya di shard 1. Jumlah shard = panjang matrix. (b) checkout backend/ui/desktop tanpa gambar dan PDF di `docs/` (`docs/` jadi ~23 MB). Tidak ada tes atau skrip CI yang membaca gambar di sana. Angka di "Hasil T3". | `.github/workflows/ci.yml`, `scripts/test-all.mjs` | terukur: checkout ~33 d per job, ui ~170 d |
| T4 | Perbarui `test_durations.json` dari log CI (sesudah T1, karena T1 mengubah durasi). | `services/agent/test_durations.json` | shard terlama ~80 d |
| T5 | Tes "Ollama mati" memakai penolakan tiruan, bukan koneksi nyata ke port tertutup. Assert tetap sama. | `services/agent/test_local_models.py` | ~6 d |
| T6 | Ukur biaya import dan environment vitest per berkas (306+ berkas memilih jsdom sendiri); usulkan sesudah ada angka. Jangan mematikan `isolate`. | `apps/ui/vite.config.ts` | belum diketahui |

## Hasil T3

Detik per job, dalam kurung langkah checkout. Sebelum: run `main` 52527125615 dan 52543687812. Sesudah: run PR 52545532770 dan 52552678894.

| Job | Sebelum | Sesudah |
|---|---|---|
| ui | 374 (44), 428 (37) | shard 1: 235 (5), 154 (5); shard 2: 126 (5), 208 (6) |
| desktop | 588 (45), 624 (47) | 337 (13), 305 (11) |
| backend 1/4 | 442 (44), 546 (46) | 394 (10), 493 (13) |
| backend 2/4 | 843 (48), 821 (48) | 544 (10), 688 (10) |
| backend 3/4 | 585 (45), 359 (38) | 548 (12), 577 (11) |
| backend 4/4 | 566 (53), 374 (41) | 406 (10), 316 (8) |

- Penurunan desktop sebagian besar dari T2; dari T3 hanya checkout. Selisih backend di luar checkout adalah variasi runner dan perubahan lain di `main` (mis. T1), bukan T3.
- Vitest: 194 + 194 berkas, 1641 + 1717 = 3358 tes, sama dengan run `main` 52548738153 tanpa shard (388 berkas, 3358 tes).
- Bukti gerbang: run 52550695749 dengan satu tes gagal sementara: `ui (shard 1/2)` gagal, `ci-ok` gagal (`ui=failure`).
- Temuan di luar cakupan: `test_memory_session_31e9b.QueueGuardTests.test_side_chat_turns_are_queued_as_their_own_session` gagal kadang-kadang (`1 != 2`), juga di `main` (run 52544866450).

## Hasil T1 (2026-12-29)

Ukur di runner (run 52523790178 dan 52526973974), satu peluncuran PowerShell:

| Lingkungan | Waktu |
|---|---|
| minimal | 22 d |
| + `LOCALAPPDATA` atau + `PSModulePath` | 22 d |
| + `PSModuleAnalysisCachePath` | 0,3 d |
| minimal, cache disalin ke `%LOCALAPPDATA%\Microsoft\Windows\PowerShell` | 0,24 d |

Langkah tes per shard, sebelum (run 52523790178) → sesudah (run 52543661285): 1/4 404 → 187 d; 2/4 480 → 411 d; 3/4 654 → 401 d; 4/4 420 → 459 d. Isi shard berbeda antar run (ada modul baru di `main`), jadi bandingkan per modul: `test_smart_approval` 290 → 13 d, `test_full_access` 121 → 17 d, `test_approval_policy` 91 → 8 d, `test_tool_hooks` 78 → 12 d, `test_cli_works_mcp` 58 → 34 d, `test_auto_mode` 31 → 9 d, `test_cli_channel_cards` 82 → 82 d.

Sisa: `test_cli_channel_cards` lambat bukan karena PowerShell (belum diselidiki).

## Cara mengulang pengukuran

Log CI backend kini memuat `MODUL_DURASI` (semua modul), `MODUL_TERLAMBAT` (25 teratas per shard), dan "Slowest test durations" (25 tes per shard).

## Hasil T4 dan T5 (PR #1212, 2026-12-29)

Sebelum: run `main` 52557198983. Sesudah: run PR 52561726778. Detik per job (dalam kurung jumlah waktu modul).

| Job | Sebelum | Sesudah |
|---|---|---|
| backend 1/4 | 255 (164) | 355 (306) |
| backend 2/4 | 605 (526) | 370 (310) |
| backend 3/4 | 449 (330) | 364 (317) |
| backend 4/4 | 496 (414) | 426 (379) |
| total dinding CI | 627 | 450 |

- `test_cli_channel_cards` 84 -> 10 d (`FakeSidecar` tak membalas `sent`, tiap gelembung progres menunggu 15 d); `test_local_models` 33 -> 26 d.
- `test_tool_permission_matrix` 24 d di CI (< 60 d), tidak diubah.
- Ulangi pembaruan durasi: `python run_offline_tests.py --durations-from-run <RUN_ID>` (di `services/agent`, `gh` sudah masuk). Modul tanpa catatan memakai rata-rata.
