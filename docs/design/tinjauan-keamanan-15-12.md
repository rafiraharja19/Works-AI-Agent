# Tinjauan keamanan 15.12 (delegasi ke agent coding eksternal)

Bahan untuk **tinjauan pemilik sebelum merge** (PR 15.12). Isinya: apa yang dibuat, kontrol yang ada, hasil audit, risiko sisa yang disengaja, dan cara memeriksanya sendiri. Rujukan rencana: [../PLAN.md](../PLAN.md) bagian 15.12.

## 1. Apa yang berubah
| Bagian | Berkas | Fungsi |
|---|---|---|
| Registri nama tool | `tool_registry.py` | Satu sumber untuk `BUILTIN_TOOL_NAMES` dan `NOT_SELECTABLE` |
| Worktree git | `worktrees.py` | Worktree terpisah per tugas, diff, merge `--no-ff`, penjaga `.git` |
| Menjalankan Claude Code | `external_agents.py` | `claude -p --restricted`, token langganan, lingkungan minimal, hasil gagal tertutup |
| Catatan run | `store/agent_runs.py`, migrasi 0045–0047 | Riwayat run, hasil merge, sidik jari `.git` |
| Tool untuk model | `tools_coding_agent.py` | `start`/`status`/`diff`/`stop`/`merge` |
| Izin | `approval_policy.py`, `tools_local.py` | `NO_SESSION_TOOLS`, kartu tanpa "Approve session", audit tanpa prompt |
| API dan UI | `routers/agent_runs.py`, `routers/external_agents.py`, pane Settings > External agents | Tinjau, stop, hapus worktree, sakelar |

## 2. Kontrol yang diuji (tes otomatis di `test_coding_agent.py`, `test_worktrees.py`, `test_external_agents*.py`, `test_agent_runs*.py`)
1. **Mati bawaan.** Tool tidak ditawarkan ke model sebelum sakelar External agents dinyalakan; tidak di incognito/side chat; tidak untuk subagent.
2. **Selalu kartu.** `start` dan `merge` hanya berjalan setelah kartu disetujui. Tidak ada "Approve session" (tidak ditawarkan, tidak diingat, tidak dievaluasi), aturan allow tidak berlaku, smart approval tidak pernah ditanya.
3. **Yang disetujui = yang dijalankan.** Kartu `start` menampilkan tugas **utuh** (batas 6.000 karakter, lebih panjang ditolak). Kartu `merge` menampilkan diff, dan diff dihitung ulang saat disetujui (hash harus sama); diff yang terlalu besar untuk kartu tidak ditawarkan.
4. **Token.** Token langganan hanya masuk lingkungan proses anak sebagai `CLAUDE_CODE_OAUTH_TOKEN`; lingkungan anak = minimal (tanpa `ANTHROPIC_API_KEY` dan rahasia Works). Token tidak muncul di keluaran, argumen, label, audit, basis data, notifikasi, atau API.
5. **Prompt.** Lewat stdin, disamarkan; audit dan `agent_runs` hanya menyimpan hash dan judul satu baris tersamar. Kartu "asked" di audit juga hanya memuat hash.
6. **Worktree terpisah.** Di `<repo>/.works-worktrees/<id>`, cabang `works/agent-<id>`; checkout utama tidak disentuh; repo dengan perubahan terlacak belum disimpan ditolak; maks 8 worktree.
7. **Git aman.** Argv langsung (tanpa shell), `core.hooksPath` kosong, `core.fsmonitor=false`, tanpa prompt kredensial; ref dan id divalidasi sebelum sampai ke git.
8. **Merge.** Hanya ke cabang yang sedang di-checkout (tidak pernah berpindah cabang), `--no-ff`, konflik dibatalkan (`--abort`) dan dilaporkan; berkas sensitif/terlindungi (`.git/`, `.github/workflows/`, nama rahasia, jalur terlindungi Works, tautan simbolik, submodul) menolak seluruh merge.
9. **Keluaran = data tidak tepercaya.** Ringkasan dan diff yang dilihat model ditandai `untrusted`; patch disamarkan.
10. **Batas.** 1 agent, 30 menit (dihentikan), anggaran per tugas, restart → `interrupted` dan proses yatim dibunuh.

## 3. Temuan audit sub-fase (semuanya sudah diperbaiki, dengan tes)
| # | Temuan | Perbaikan |
|---|---|---|
| 1 | Kartu `start` hanya menampilkan 1.500 karakter pertama tugas, padahal sampai 20.000 dijalankan: instruksi tersembunyi di ekor prompt bisa disetujui tanpa terlihat | Tugas ditampilkan utuh; batas diturunkan ke 6.000 |
| 2 | Kartu `merge` menampilkan maks 150 KB diff, patch yang dihitung bisa sampai 1 MB (dan lebih): berkas di ekor diff ikut digabung tanpa terlihat | Diff lebih besar dari kartu atau terpotong → merge tidak ditawarkan |
| 3 | Agent tidak dikurung: dengan Bash ia bisa menulis `.git/hooks/*` atau `.git/config` repo utama (kode yang jalan saat pemilik memakai git) | Sidik jari config/hooks/attributes/exclude diambil sebelum run dan dibandingkan sesudahnya; berubah → run `failed` dengan `error_kind=repo_tampered`, notifikasi gagal, tidak bisa digabung |
| 4 | Tautan simbolik atau submodul di hasil agent bisa ikut tergabung | Dideteksi dari mode 120000/160000 dan memblokir merge |
| 5 | Agent bisa menulis ulang berkas `.git` di worktree-nya agar menunjuk repo lain, lalu `diff`/`commit` berjalan di repo itu | Worktree harus punya `--git-common-dir` = `.git` repo utama sebelum diff/merge |
| 6 | Bila penyimpanan catatan run gagal setelah proses mulai, proses dan worktree tertinggal tanpa catatan | Proses dihentikan dan worktree dihapus |
| 7 | Berkas biner tidak tampil di diff | Kartu merge menyebut berkas biner |
| 8 | Audit "asked" menyimpan argumen mentah, termasuk prompt penuh | `task` disembunyikan, diganti hash (berlaku untuk semua tool berargumen `task`) |
| 9 | `request_approval` mengandalkan filter di dalam `smart_approval.allows` | Hanya tool di `SMART_TOOLS` yang ditanyakan ke classifier |
| 10 | Deteksi menjalankan `claude --version` setiap jendela difokuskan | `refetchOnWindowFocus` dimatikan di pane |

## 4. Risiko sisa (disengaja, harus Anda putuskan)
1. **Agent tidak dikurung.** Setelah kartu disetujui, Claude Code bisa menjalankan shell dan memakai jaringan sebagai Anda: membaca berkas di luar worktree (termasuk rahasia di home), mengirim data keluar, menulis di luar worktree. Penjaga `.git` hanya mendeteksi sebagian kecil (config/hooks). Pengurungan sungguhan butuh kontainer/VM dan tidak dijanjikan. Kartu menyatakannya.
2. **Injeksi lewat isi repo.** `CLAUDE.md` dan berkas lain di repo dibaca agent sebagai bagian tugas; repo yang tidak tepercaya bisa mengarahkan agent. `--restricted` mengabaikan pengaturan proyek (hook, MCP) tetapi bukan isi berkas. Kartu menyebut berkas yang memengaruhi agent. Hasil tetap harus lewat kartu merge.
3. **Token bersama.** Token `claude setup-token` yang sama dipakai penilai supervisor dan agent coding; siapa pun yang bisa mengakses `secret_store` di komputer ini bisa memakainya. Pemakaian dihitung ke langganan Anda.
4. **Ketentuan layanan** token langganan untuk program pihak ketiga dinyatakan boleh oleh pemilik (2026-10-26); perubahan kebijakan di masa depan tidak terpantau.
5. **Positif palsu penjaga `.git`.** Mengubah `.git/config` atau hooks sendiri saat agent berjalan menandai run gagal; pesannya menjelaskan.
6. **Perilaku CLI belum terbukti hidup.** Flag `--restricted`, `dontAsk`, `--tools` diterima parser CLI 2.1.261, tetapi bahwa hook repo benar-benar tidak jalan dan token kedaluwarsa memberi galat yang dikenali baru teruji dengan agent palsu. Kasus live C13-37 dan C13-44 ada di tangan Anda.

## 5. Cara memeriksa sendiri
1. `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py -k coding_agent` (46 tes) dan `-k test_worktrees`, `-k external_agents`, `-k agent_runs`.
2. Baca urutan keputusan di `tools_coding_agent.py`: `dispatch_coding_agent_tool_call` → `_prepare_start`/`_prepare_merge` (kartu) → `tools_local.run_approval` → `apply` (eksekusi).
3. Coba: nyalakan sakelar di Settings > External agents, simpan token, minta asisten "pakai Claude Code untuk menambah satu baris di README repo X"; periksa kartu (tugas utuh, perintah, peringatan), jalankan, buka Review changes, minta merge dan periksa kartu diff.
4. Uji sabotase (opsional): suruh agent menulis ke `.git/hooks` repo utama; run harus berstatus gagal `repo_tampered`.
5. Periksa `audit_log` (tool `coding_agent`): hash prompt, bukan isinya.

Kasus katalog terkait: C13-34…C13-45 di [../uji-kapabilitas.md](../uji-kapabilitas.md).
