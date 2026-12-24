# 37.3 izin satu pintu mesin CLI (2026-12-24)

- Status: kode, dokumen, dan bukti Electron (mesin tiruan) selesai; PR [#1115](https://github.com/rafiraharja19/Works-AI-Agent/pull/1115) audit bagian 2 baru sebagian (lihat serah terima), belum di-merge. Telegram, WhatsApp, dan email (sesi 2b-2) memakai PR terpisah.
- Cabang: `fase-37-3-izin-cli`
- Rencana: [rencana](../design/rencana-fase-37-3-izin-cli.md). Keputusan: [ADR CLI](../design/adr-cli-di-chat.md). Aturan dan batas yang berlaku: [security-model.md bagian 21](../security-model.md).
- Panggilan model nyata: 7 dari 8
- Mesin tetap mati bawaan dan tidak didaftarkan di aplikasi: perilaku untuk pemilik belum berubah.

## Audit #1115, bagian 1 (selesai)

- K1/F1: `disable-slash-commands`. `/compact` di jalur mesin kini dijawab CLI "isn't available" tanpa permintaan model; riwayat utuh, composer memakai ringkasan Works.
- K2/T1: `CLAUDE_CODE_DISABLE_ATTACHMENTS` dan `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` dipaksa; Hard Stop menutup sesi Full access beserta pohon prosesnya.
- K2b/F4: impor `@` di berkas memori (folder kerja dan semua induknya) ke berkas rahasia atau terlarang membuat folder tidak bisa dipercaya. Pengurainya lebih ketat daripada CLI: blok kode dan komentar ikut dihitung. `CLAUDE.md` di subfolder tidak diperiksa karena tidak dimuat selama lampiran CLI mati.
- S1/R1: blocklist mengenali `/c/...`, `${HOME}`, `~/.`, `rd /s/q`, variabel folder sistem, `(...) |`, dan `find <akar> -delete` (termasuk yang memakai `-name`). Daftar pipa tersaring ekstensi (`-Filter *.pyc`) tidak diblokir mutlak. Batas: `cd ~ && rm -rf .` dan `[IO.Directory]::Delete` lolos blocklist.
- Bukti: 367 tes (11 suite wajib) lulus; CLI asli dengan API tiruan `test_cli_real` 6/6 (dilewati di CI).

## Audit #1115, bagian 2 (langkah 1-4 selesai; serah terima)

Worker berhenti sesudah compact pertama, sesuai aturan tugas. Langkah 5-8 belum dikerjakan.

Selesai, sudah di-push:

- F2/F6 `7ca08696`: nilai `env` tampil. Yang disamarkan hanya nama berbau rahasia dan userinfo URL. Variabel pengalih (`*_BASE_URL`, proxy, `NODE_OPTIONS`, `PATH`, dll.) punya peringatan sendiri.
- F3 `40568eab`: folder yang isinya tidak bisa ditampilkan utuh tidak bisa dipercaya, dengan alasan terbaca. Setelan selain hook dan `env` tampil beserta nilainya.
- F7 `145e62cc`: karakter tak terlihat, bidi, dan tag tampil sebagai kode; baris kosong beruntun diringkas; event `__proto__` tidak merusak dialog.
- F5 `2b05f1af`: "Works asks again if these settings change, but not if the scripts they run change."

Keputusan yang perlu dilihat auditor:

- Nilai rahasia (atau userinfo URL) yang terulang di luar `env` disamarkan DAN folder jadi tidak bisa dipercaya, supaya bagian perintah tidak bisa disembunyikan lewat nama rahasia.
- Batas tampil 20.000 karakter: `permissions` sangat panjang bersama hook membuat folder tidak bisa dipercaya (bisa kena proyek sah). `permissions` panjang tanpa hook tidak perlu dipercaya.
- `*_TOKENS` bernilai angka tampil; rahasia di bawah 4 karakter tidak dicari ulang di luar `env`.

Sisa:

- F9 (belum ada perubahan kode):
  - DELETE `project-trust` (`routers/project_trust.py`) harus menutup sesi menganggur di folder itu (`cli_engine.session_manager.sessions._entries`, `key[3]` = cwd, `busy` False) dari event loop, bukan dari `work()` di thread.
  - `SdkClient.disconnect` (`cli_engine/claude.py`) hanya membunuh pohon proses bila `_busy or _stopped`; pada sesi menganggur pemutusan halus masih bisa menjalankan `SessionEnd` proyek. Bunuh pohon dulu untuk pencabutan, buktikan di `test_cli_real` (API tiruan).
  - `live_cards.claim()` tidak bisa memeriksa `conversation_id` tanpa perubahan kontrak: `AskUserQuestionResponseRequest` (`schemas.py`) hanya `pending_id` dan `answers`. Perlu field baru yang dikirim `lib/chat-sse.ts`, `lib/chat-store.ts`, `lib/side-chat/store.ts`. Putuskan dulu; id kartu uuid4, audit menyebut sisanya boleh dibiarkan.
  - Hasil alat subagen tetap seperti sekarang (dicatat saja).
- Dokumen: `security-model.md` bagian 21, ADR, dan status ini belum disamakan dengan bagian 1 dan 2 (commands dan skills mati di mesin CLI, `@file` mati, tugas latar mati, impor `@` diperiksa sampai folder induk, batas blocklist). Tugas menyebut `/compact` dijawab Works; catatan bagian 1 di atas menyebut CLI menjawab "isn't available" dan composer memakai ringkasan Works: cocokkan dengan kode sebelum menulis. Cek juga `services/agent/docs/` untuk bentuk respons `env`/`items` yang baru (`test_docs_sync` lulus).
- Electron: tambah kasus URL dan kasus berkas terpotong di `apps/desktop/test/fase-37-3-percaya-folder-interaksi.mjs`, jalankan, perbarui `percaya-gelap.png` dan `percaya-terang.png` di `orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/`, periksa teks tidak terpotong dan tombol selalu terlihat. Screenshot dan bukti 60/60 di bawah berasal dari dialog LAMA.
- Teks dialog belum disesuaikan khusus untuk temuan berkas memori (tidak diperiksa di UI).
- PR #1115: perbarui isi, kawal `ci-ok` pada SHA terakhir, jangan merge; auditor memeriksa ulang.

Gerbang pada `2b05f1af`: `test_project_trust` 27, `test_cli_cards` 22, `test_cli_engine` 33, `test_claude_engine` 54, `test_route_inventory` 3, `test_docs_sync` 4 lulus; Vitest `folder-trust` 22/22; typecheck bersih pada langkah 3, ESLint tiga berkas dialog bersih. Belum dijalankan: Vitest `chat-pane-content` dan `text-sweep`, build UI, `test_cli_real`, Electron.

## Bukti

- Backend pada `b2f260c0`: 247 tes (cli_permissions, cli_cards, cli_engine, claude_engine, engine_turn, full_access) dan 118 tes (approval_policy, bot_policy, run_manager, remote_access, project_trust, route_inventory, docs_sync) lulus.
- UI: Vitest terkait 426 tes (33 berkas), typecheck, ESLint 0 error, build. Sesudah koreksi dialog `60515d74`: Vitest dialog 15/15, typecheck, ESLint, build bersih.
- Electron dengan mesin tiruan (`apps/desktop/test/fase-37-3-percaya-folder-interaksi.mjs`): 60/60, 30 per tema. 22 screenshot di `docs/design/screenshots/fase-37-3-izin-cli/`.
- CLI asli 2.1.357 dengan API tiruan: tolak dari `PreToolUse` menang atas hook dan aturan izinkan pemilik; `acceptEdits` dan `disableAllHooks` tidak memintas; hook proyek dan `CLAUDE.md` tidak dimuat di folder yang belum dipercaya; `ConfigChange` mencegah hook baru berlaku.
- CLI asli dengan model (haiku, 3 panggilan): Write disetujui dan ditolak lewat kartu, `Bash echo` lewat kartu.

## Belum diuji

- Aplikasi dan UI dengan mesin asli (tidak didaftarkan), Stop, resume, Auto, dan Full access dengan CLI asli.
- `permissions.allow` proyek di folder terpercaya; perintah `!` di skill atau slash command proyek.
- Sesudah muat ulang, penemuan `pending-question` tidak mengembalikan kartu hidup (UI mengandalkan `reattachLiveTask`).
- Kartu kedaluwarsa tanpa pelanggan: balasan run sesudahnya mungkin baru tampil sesudah muat ulang.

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
