# 37.3 izin satu pintu mesin CLI (2026-12-24)

- Status: kode, dokumen, dan gerbang lokal selesai; PR [#1115](https://github.com/rafiraharja19/Works-AI-Agent/pull/1115) menunggu pemeriksaan ulang auditor, belum di-merge. Telegram, WhatsApp, dan email (sesi 2b-2) memakai PR terpisah.
- Cabang: `fase-37-3-izin-cli`
- Rencana: [rencana](../design/rencana-fase-37-3-izin-cli.md). Keputusan: [ADR CLI](../design/adr-cli-di-chat.md). Aturan dan batas yang berlaku: [security-model.md bagian 21](../security-model.md).
- Panggilan model nyata: 7 dari 8
- Mesin tetap mati bawaan dan tidak didaftarkan di aplikasi: perilaku untuk pemilik belum berubah.

## Temuan audit #1115 dan perbaikannya

| Temuan | Perbaikan | Commit |
|---|---|---|
| K1/F1 | command dan skill mati | `b4e9d756` |
| K2/T1 | lampiran `@` dan tugas latar mati, Hard Stop menutup sesi Full access | `47b38c13` |
| K2b/F4 | impor `@` memori ke berkas rahasia atau terlarang | `55a8d256` |
| S1/R1 | ejaan blocklist Git Bash dan `cmd` | `ccb884b1` |
| F2/F6 | dialog menampilkan nilai `env`, peringatan, rahasia tersamar | `7ca08696` |
| F3 | folder yang tidak tampil utuh tidak bisa dipercaya | `40568eab` |
| F7 | karakter tersembunyi tampil sebagai kode | `145e62cc` |
| F5 | dialog menyebut skrip tidak ikut diperiksa | `2b05f1af` |
| F9 | cabut percaya mematikan sesi CLI | `fd5185e4` |
| Batas tampil | 100.000 karakter | `db3dcca7` |

Keputusan yang perlu dilihat auditor:

- Nilai rahasia (atau userinfo URL) yang terulang di luar `env` disamarkan DAN folder jadi tidak bisa dipercaya.
- `*_TOKENS` bernilai angka tampil; rahasia di bawah 4 karakter tidak dicari ulang di luar `env`.
- `live_cards.claim()` tanpa pemeriksaan `conversation_id` diterima (id kartu uuid4).

## Bukti

- Sesudah merge `origin/main` `6d5ed7cd`: 372 tes backend (12 suite wajib) lulus, `test_cli_real` 7/7 (CLI asli, API tiruan, dilewati di CI), Vitest folder-trust, chat-pane-content, text-sweep 33/33, typecheck, ESLint 0 error (4 peringatan `react-refresh`).
- Electron dengan mesin tiruan `8fd74dce`: 90/90 (`apps/desktop/test/fase-37-3-percaya-folder-interaksi.mjs`), screenshot di `docs/design/screenshots/fase-37-3-izin-cli/`.
- CLI asli dengan model (haiku, 3 panggilan): Write disetujui dan ditolak lewat kartu, `Bash echo` lewat kartu.

## Belum diuji

- Aplikasi dan UI dengan mesin asli (tidak didaftarkan), Stop, resume, Auto, dan Full access dengan CLI asli.
- `permissions.allow` proyek di folder terpercaya.
- Sesudah muat ulang, penemuan `pending-question` tidak mengembalikan kartu hidup (UI mengandalkan `reattachLiveTask`).
- Kartu kedaluwarsa tanpa pelanggan: balasan run sesudahnya mungkin baru tampil sesudah muat ulang.

## Sisa

- Auditor memeriksa ulang; merge menunggu persetujuan pemilik.
- Sesi 2b-2 (di bawah). `_find_cli` hanya mencari di PATH: selesaikan sebelum mesin didaftarkan (ADR).

## Yang perlu diketahui pemilik

- Bawaan tanpa kartu untuk chat CLI (keputusan 11 ADR) belum dibangun: chat CLI memakai mode kerja percakapan.
- Auto tidak pernah menulis berkas tanpa kartu lewat mesin CLI: CLI menulis sendiri, jadi tidak ada salinan Roll back.
- Kanal tanpa kartu hanya bisa membaca di folder yang lolos; Auto, aturan izinkan, dan Full access juga ditolak di sana sampai 2b-2.
- Unduhan dianggap isi luar kuat di jalur CLI, lebih ketat daripada tanda `ext:` milik tool Works.
- Perintah, jalur, atau pola yang diredaksi atau dipotong `session_manager._clean` ditolak.
- Kartu CLI masih bisa membawa penanda `tainted_by: cli_engine` (UI tidak diubah).
- Gladi uji nyata pertama (gagal masuk) menulis tiga folder `C--Users-user-AppData-Local-Temp-w373-real-4r7jqmvw-*` di `~/.claude/projects`. Tidak dihapus.

## Batas di luar security-model.md

- Giliran hanya-baca: `session_manager` menolak sebelum penangan, tanpa baris audit.
- `ai_status` sidebar tidak menjadi menunggu input untuk kartu hidup.
- Jawaban di luar opsi kartu = tolak dan hentikan (bukan 422 seperti kartu biasa).
- Menu "Folder trust…" tidak ada di layar awal; "Stop trusting" baru tercapai sesudah pesan pertama.
- Pemilih mesin (fase nanti) harus membuat percakapan sebelum kirim pertama, supaya dialog percaya bisa muncul.
- Web Remote: baris pemberitahuan butuh rute baru di `remote_access.ALLOWED`; koordinator memutuskan tidak memperluasnya di 37.3.
- Hanya Claude yang punya adapter nyata; Codex dan ACP baru tiruan.

## Untuk sesi 2b-2

- Tambahkan kanal ke `live_cards.CHANNELS` hanya sesudah jalur jawabnya membaca registri hidup: `ChannelLayer.pending_approval` dan `answer_approval`.
- `_follow` di `telegram_gateway.py` dan `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.
- 31d.2 menambah awalan `[Full access]` di Telegram dan WhatsApp (`channel_progress.full_access_prefix`).

## Catatan kerja

- Suite lewat `unittest` langsung butuh env milik `run_offline_tests.py` (`WORKS_DISABLE_LOCAL_ACCESS=1`, `WORKS_DB_PATH=:memory:`); tanpa itu tes API gagal 403.
- `claude_agent_sdk` tidak ada di venv worktree (junction ke main; jangan dipasang di sana). Pasang `claude-agent-sdk==0.2.190` ke folder sementara (`uv pip install --target`) lalu pakai `PYTHONPATH`.
- Jalankan `test_approval_policy` sebelum `test_auto_mode` (urutan abjad); urutan sebaliknya menggagalkan satu tes (bocoran urutan yang sudah ada).
- Menampilkan dialog percaya di Electron: folder kerja berisi `.claude/settings.json` berhook; `sitecustomize.py` sementara (jangan di-commit) yang mendaftarkan `cli_engine.testing.fake_engine.FakeEngine` dan membuat `registry.is_enabled` menerima `fake`; jalankan dengan `WORKS_DATA_DIR`, `NO_PROXY`, `PYTHONPATH`; lalu `PUT /api/conversations/{id}/engine` berbadan `{"engine":"fake"}`.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
