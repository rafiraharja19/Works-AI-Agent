# Serah-terima ke akun Claude lain (2026-11-08)
- Status: selesai (diganti serah-terima-2026-11-11.md)
- Diperbarui: 2026-11-08 (main chat 14b, Opus 5.5 medium, sesi `local_dfecd3ad`)
- Branch / worktree: main chat di `D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-works-lanjutan-15334e`; dokumen ini dari branch `fase-14b-rencana-gelombang-4` (PR 325)
- Langkah terakhir selesai: gelombang 3 pasca-audit (P3 lengkap, 4.1, 4.7, 4.8, T1, T2) merge; rencana gelombang 4 + arsip penugasan ditulis
- Langkah berikutnya: pemilik menyetujui [rencana-gelombang-4-pasca-audit.md](../design/rencana-gelombang-4-pasca-audit.md), lalu mulai batch 4A (4.2–4.6 + 3.7b)
- Menunggu: persetujuan pemilik atas rencana gelombang 4
- Rencana disetujui: [rencana-perbaikan-pasca-audit-14b.md](../design/rencana-perbaikan-pasca-audit-14b.md), [rencana-gelombang-3-pasca-audit.md](../design/rencana-gelombang-3-pasca-audit.md), [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md)
- Bahan: [penugasan/README.md](penugasan/README.md) (69 brief sesi), [../serah-terima/memori-claude/](../serah-terima/memori-claude/) (salinan memori Claude)
- Aturan khusus alur: lihat bagian "Aturan pemilik" di bawah; semuanya tetap berlaku untuk akun baru

## Cara melanjutkan (akun baru, urutan wajib)
1. Baca `CLAUDE.md` di akar repo. Isinya aturan tetap: alur main chat dan worktree, model/effort, commit, larangan.
2. Jalankan `bash scripts/status-kerja.sh` untuk papan kerja dari semua branch.
3. Baca dokumen ini sampai habis.
4. Baca tabel status [perbaikan-pasca-audit-14b.md](perbaikan-pasca-audit-14b.md). Tabel itu sumber progres per sub-phase. Bila bertentangan dengan git, percayai git.
5. Baca rencana gelombang aktif, [rencana-gelombang-4-pasca-audit.md](../design/rencana-gelombang-4-pasca-audit.md), lalu bagian sub-phase terkait di rencana induk.
6. Untuk melihat cara brief ditulis sebelumnya, buka contoh di [penugasan/](penugasan/): `p4-8-z-index.md` (UI) dan `p3-7-github-pr.md` (backend).
7. Memori Claude lokal ada di `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\memory\`. Folder itu milik pengguna Windows, bukan akun Claude, jadi tetap terbaca dari akun lain di komputer yang sama. Salinan isinya ada di [../serah-terima/memori-claude/](../serah-terima/memori-claude/), dipakai bila folder lokal hilang (komputer lain).

## Peta progres Fase 14b
| Bagian | Keadaan | Bukti |
|---|---|---|
| 14b.1–14b.9f, audit demo A/B/C, revisi R0–R11, G0–G4, D1, O1/O2, C1, U1 | merge | [penugasan/README.md](penugasan/README.md) (PR per sesi), [fase-14b.md](fase-14b.md) |
| Pasca-audit gelombang 1–2 (0.1–0.3, 1.1–1.2, 2.1–2.6, 3.1, 3.2) | merge | tabel status |
| Pasca-audit gelombang 3 (T1, 0.4, 0.5, 1.3, 3.3–3.9, 4.1, 4.7, 4.8, T2) | merge (PR 307–324) | tabel status |
| Gelombang 4 (4.2–4.6, 3.7b, P5, P6) | rencana ditulis, belum disetujui | PR 325 |
| Gelombang 5+ (P7 kolom chat, P8 Settings + Inbox, P9, P10, P11) | belum | rencana induk |
| Rencana lanjutan L0–L10 (rilis 1.10.0 dan 1.11.0) | belum; mulai setelah P11 (L0 boleh lebih awal) | [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md) |

### Beda tersisa yang tercatat (belum dikerjakan)
- 0.1 Dokumen dasar: masih ◐ di tabel. Periksa apa yang kurang sebelum menutupnya.
- 0.2: persetujuan tampilan oleh pemilik masih tercatat sebagai "menunggu".
- 0.4: keadaan "izin OS ditolak" belum digambar.
- 1.3: Answered dan Cancelled belum bisa di-seed tanpa migrasi.
- 3.7: hanya mendeteksi server GitHub yang dipasang manual, dan belum diuji dengan server nyata. Entri katalog dikerjakan di 3.7b.
- 3.8: uji demo manual belum.
- 4.7: uji Electron/visual tidak dijalankan.
- Tes UI `test-prism-language-map` gagal lokal sejak lama (modul Prism, tidak terkait). Di CI hijau.

## Aturan pemilik (kata per kata bila penting)
Semua aturan di `CLAUDE.md` berlaku. Tambahan dari percakapan main chat:
- "TANYA KEPADA SAYA UNTUK SETIAP KEPUTUSAN VISUAL ATAU KEPUTUSAN MEMILIH PILIHAN." Pakai pertanyaan berpilihan; opsi yang disarankan diletakkan pertama.
- Mockup adalah sumber kebenaran. Bila Works berbeda dari mockup, ikuti mockup. Tanya pemilik hanya bila mockup diam atau bertentangan.
- Masukan bernomor dari pemilik: nomor N = foto ke-N (urutan lampiran).
- **Izin merge tetap (K15/D2):** main chat merge sendiri setelah CI hijau dan gerbang sub-phase lulus, dengan `gh pr merge --merge`. Syaratnya OPEN + MERGEABLE + semua check SUCCESS.
  - PR mockup tidak di-merge sebelum pemilik menyetujui screenshot.
  - PR dengan titik berhenti keamanan (mis. 3.7b) menunggu persetujuan pemilik.
- Jangan push ke `main` langsung. Jangan force push. Jangan rebase cabang orang lain; konflik diselesaikan dengan merge biasa `origin/main`.
- DB nyata tidak pernah disentuh. Tes dan demo memakai `WORKS_DATA_DIR` sementara.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`. Jangan pakai Supabase MCP.
- Jangan menghapus berkas di drive C: tanpa izin pemilik.
- Runner CI dimatikan hanya atas perintah pemilik. Pemilik menyalakannya sendiri.
- Bila pemilik bilang berhenti atau jeda: batalkan run CI yang berjalan, matikan pohon proses runner, dan minta tiap sesi berhenti (TaskStop). Lanjutkan hanya setelah pemilik bilang lanjut.
- Bedakan dengan jelas yang sudah diverifikasi main chat dan yang hanya dilaporkan sesi lain.
- Balas pemilik dalam bahasa Indonesia, ringkas.
- Penerbitan R2 boleh tanpa bertanya (izin tetap; lihat `r2-publish-permission.md` di salinan memori).

## Prosedur kerja main chat
### Peran dan model
| Peran | Model | Effort |
|---|---|---|
| Main chat: rencana, brief, orkestrasi, merge | Opus | medium |
| Sesi worktree: implementasi, audit | Sonnet (`claude-sonnet-5-5`) | medium (tidak boleh melebihi main chat) |
| Sesi worktree: tugas mekanis | Haiku (`claude-haiku-5-5`) | low/medium |

Sub-phase yang di rencana bertanda "Sonnet high" dijalankan sebagai Sonnet medium. Bila terlalu berat, sesi berhenti dan main chat memecahnya.

### Siklus satu sub-phase
1. Main chat membaca spesifikasi sub-phase di rencana induk. Untuk UI, ambil juga potongan seksi mockup di `docs/design/mockup-14b-spec/<seksi>.md`.
2. Main chat menulis brief ke `docs/status/penugasan/<nama-sesi>.md` dan menambah baris indeks.
3. Main chat memulai sesi dengan `start_session`: `initiation` "user_asked", `context` "fresh", model dan effort sesuai tabel, `branch_name` `fase-14b-<id>-<slug>`.
   Brief harus berdiri sendiri. Isinya:
   - berkas;
   - acuan;
   - logika;
   - kriteria selesai;
   - uji;
   - titik berhenti;
   - aturan: stage path eksplisit, commit `git -c user.name="RAFI RAHARJA" commit`, PR dengan bagian **Status**, jangan ubah tabel status, jangan merge, jangan memantau CI dengan loop, lapor setelah push.
4. Sesi melapor setelah PR dibuka. Main chat memeriksa:
   - berkas PR (`gh pr view N --json files`);
   - bagian Status;
   - beda tersisa.
5. Main chat memantau CI dengan satu perintah latar belakang (bukan sleep berantai):
   ```bash
   while gh pr checks N | grep -q pending; do sleep 30; done; gh pr checks N
   ```
   Mergeability dicek dengan `until` sampai nilainya bukan `UNKNOWN`. Merge bila OPEN + MERGEABLE + semua pass.
6. CI gagal:
   - Baca log dengan `gh run view <run> --log-failed | grep -iE "GAGAL|Error"`.
   - Kegagalan yang jelas tidak terkait (tes goyah di PR backend saja) dijalankan ulang dengan `gh run rerun <run> --failed`.
   - Kegagalan nyata dikirim ke sesi lewat `SendMessage`, dan pesannya dicatat di berkas penugasan.
7. Akhir batch: satu PR dokumen yang memperbarui tabel status (PR, commit merge, uji, beda tersisa). Lalu `test_docs_sync`, lalu merge.

### Perintah penting
- Tes dokumen: `D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe services/agent/test_docs_sync.py`.
- Tes backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (0 gagal). Worktree tanpa venv memakai venv checkout utama.
- Rute baru di backend: hitung ulang `EXPECTED_CONTRACT_SHA256` di `services/agent/test_route_inventory.py`. Ini sumber konflik bila dua PR menambah rute.
- CI:
  - job `backend` dan `ui-desktop` di runner self-hosted (`CI_RUNNER=self`);
  - runner ada di `D:\actions-runner`, `D:\actions-runner-2`, `D:\actions-runner-3`;
  - status runner: `gh api repos/rafiraharja19/Works-AI-Agent/actions/runners`.
- Paling banyak 3 sesi Electron bersamaan (runner dan sesi berbagi mesin).

### Jebakan yang pernah terjadi
- Disk C: penuh membuat CI ENOSPC. Pemilik membebaskan ruang, lalu run dijalankan ulang.
- Tes Electron goyah:
  - akar T1: klik sebelum kartu siap, Enter ganda, port acak, `expires_at` dihitung saat skrip dimuat;
  - akar T2: seed tanpa provider, jadi `/` mengalihkan ke `#/setup`.
  - Bila goyah lagi, buat sub-phase T-n. Jangan melonggarkan tes.
- Pesan ke sesi kadang tidak langsung diterima. Kirim ulang atau tunggu giliran sesi.
- Import `main` backend tanpa `WORKS_DATA_DIR` menaikkan skema DB nyata (lihat `never-touch-live-db-from-scripts.md`).

## Lokasi semua dokumen
| Isi | Path |
|---|---|
| Aturan tetap | `CLAUDE.md`, `docs/PLAN.md` |
| Rencana 14b asli | `docs/design/rencana-14b.md` |
| Rencana pasca-audit (induk) | `docs/design/rencana-perbaikan-pasca-audit-14b.md` |
| Rencana gelombang 3 / 4 | `docs/design/rencana-gelombang-3-pasca-audit.md`, `docs/design/rencana-gelombang-4-pasca-audit.md` |
| Rencana lanjutan (1.10.0, 1.11.0) | `docs/design/rencana-14b-lanjutan.md` |
| Rencana lama (salinan dari `~/.claude/plans`) | `docs/design/rencana-lama/` |
| Mockup dan lembar spesifikasi | `docs/design/mockup-14b.html`, `docs/design/mockup-14b-spec/` |
| Foto rujukan pemilik | `docs/design/rujukan/` |
| Progres per sub-phase | `docs/status/perbaikan-pasca-audit-14b.md` |
| Penugasan sesi (brief, model, PR) | `docs/status/penugasan/` |
| Bukti uji (screenshot) | `docs/status/uji-14b/` |
| Salinan memori Claude | `docs/serah-terima/memori-claude/` |
| Serah-terima sebelumnya | `docs/status/serah-terima-2026-11-04.md` |

## Worktree yang masih ada
- Sesi yang sudah selesai masih punya worktree di `D:\VSCode\Works-AI-Agent\.claude\worktrees\`. Semua PR-nya sudah merge, kecuali `tinjau-241` dan `phase-14b-work-sequencing` (tanpa PR, tanpa komit di luar `main`).
- Pembersihan dilakukan hanya bila aman, dengan `git worktree remove` tanpa `--force`. Cabang tidak dihapus.
- Checkout utama `D:\VSCode\Works-AI-Agent` hanya untuk membaca. Ada satu perubahan lokal `.gitattributes` (`graphify-out/graph.json merge=graphify`) dari pemasangan hook graphify; bukan pekerjaan.
