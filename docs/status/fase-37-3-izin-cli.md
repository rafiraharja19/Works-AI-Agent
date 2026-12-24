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

## Audit #1115, bagian 2 (serah terima ketiga)

Worker `task_2cfef58f2eaa` berhenti sesudah compact kedua, sesuai aturan tugas. Temuan kode dan bukti Electron selesai dan sudah di-push. Sisa: dokumen dan gerbang. Bagian "Bukti" dan "Belum diuji" di bawah belum diperbarui.

Selesai:

- F2/F6 `7ca08696`, F3 `40568eab`, F7 `145e62cc`, F5 `2b05f1af`.
- Merge `origin/main` `8a340e35` (hash kontrak `test_route_inventory.py` dihitung ulang).
- F9 `fd5185e4`: DELETE `project-trust` menutup sesi CLI menganggur di folder itu dan mematikan pohon prosesnya tanpa `SessionEnd`. Sesi sibuk tidak dimatikan sampai gilirannya selesai (alat ditolak, hook yang sudah termuat masih bisa jalan). `live_cards.claim()` tanpa pemeriksaan `conversation_id` diterima (id kartu uuid4).
- Batas tampil berkas settings 100.000 karakter `db3dcca7` (menggantikan 20.000).
- Electron `8fd74dce`: 90/90 dengan mesin tiruan, termasuk URL pengalihan, rahasia tersamar, berkas terpotong, karakter tak terlihat; 1280 dan 720 px. URL peringatan tidak lagi terbelah. Lembar gabungan `percaya-gelap.png` dan `percaya-terang.png` di `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/` sudah diganti.

Keputusan yang perlu dilihat auditor:

- Nilai rahasia (atau userinfo URL) yang terulang di luar `env` disamarkan DAN folder jadi tidak bisa dipercaya.
- `*_TOKENS` bernilai angka tampil; rahasia di bawah 4 karakter tidak dicari ulang di luar `env`.

Sisa 1, dokumen (belum ada satu pun yang diubah):

- `security-model.md` bagian 21 (jangan sentuh bagian 23):
  - "setiap panggilan alat dinilai di hook ini": sekarang command dan skill dimatikan (`disable-slash-commands`), termasuk milik pemilik.
  - "nilai `env` disamarkan": sekarang tampil, kecuali nama berbau rahasia dan userinfo URL; isi yang tidak bisa ditampilkan utuh tidak bisa dipercaya; dialog menyebut skrip bisa berubah.
  - Folder bersih "termasuk skill": skill tidak jalan; bersih juga mensyaratkan berkas memori (sampai folder induk) tidak mengimpor `@` berkas rahasia atau terlarang.
  - Tambah: lampiran `@berkas` dan tugas latar dipaksa mati; pencabutan percaya (lihat F9); batas `claim()`; bentuk dan batas blocklist (bagian 1 di atas).
  - Hapus klaim "perintah `!` di skill atau slash command proyek belum diuji" (dibantah audit, kini mati). Hal serupa di "Belum diuji" status ini.
- `adr-cli-di-chat.md`: "Cara menegakkan di 37.3" ditambah penegakan di atas; baris "Skill bawaan CLI tetap ada" sudah tidak berlaku; cek tabel risiko hook, plugin, skill.
- `api-endpoints.md` baris 125 (`files`: "nilai `env` disamarkan"; `env`: "nama variabel saja", cocokkan dengan `project_hooks.view`) dan `code-map.md` baris 67 sudah usang.
- `/compact` (sudah dicek): composer desktop menangkapnya (`apps/ui/src/lib/compact-command.ts`) dan memakai ringkasan Works; teks yang sampai ke CLI dijawab "isn't available" tanpa permintaan model. Ringkasan Works diduga tidak mengecilkan konteks milik CLI: verifikasi sebelum menulisnya.
- Ringkas status ini.

Sisa 2, gerbang dan PR:

- Suite cli_permissions, cli_cards, cli_engine, claude_engine, engine_turn, full_access, approval_policy, run_manager, remote_access, project_trust, route_inventory, docs_sync (dua kelompok bersamaan).
- `test_cli_real` penuh sekali (`WORKS_REAL_CLI=1`, API tiruan). Sesudah F9 hanya tes pencabutan yang dijalankan (lulus; gagal bila `kill` dimatikan).
- Vitest folder-trust, chat-pane-content, text-sweep; typecheck; eslint. Belum dijalankan sesudah perubahan kelas CSS di `folder-trust.tsx` (build UI sudah lulus).
- Perbarui badan PR #1115, kawal `ci-ok` pada SHA terakhir. Jangan merge; auditor memeriksa ulang.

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
