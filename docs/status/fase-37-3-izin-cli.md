# 37.3 izin satu pintu mesin CLI: serah terima (2026-12-24)

- Status: kode selesai dan terbukti di Electron dengan mesin tiruan. Sisa: dokumen akhir dan PR (lihat "Sisa sesudah sesi 4b"). Telegram, WhatsApp, dan email (sesi 2b-2) memakai PR terpisah.
- Cabang: `fase-37-3-izin-cli`, sudah berisi `origin/main` `25340d2b` (dicek ulang 2026-12-24: 0 commit tertinggal). PR belum dibuka.
- Rencana dan rancangan: [rencana](../design/rencana-fase-37-3-izin-cli.md)
- Panggilan model nyata: 7 dari 8
- Mesin tetap mati bawaan dan tidak didaftarkan di aplikasi: perilaku untuk pemilik belum berubah. Di adapter, Read, Edit, Write, Bash, dan PowerShell menyala untuk folder yang settings proyeknya bersih. Kode sesi 1 sampai 3 dibuktikan dengan mesin tiruan, belum diuji di aplikasi atau UI nyata.

## Serah terima sesi penutup (2026-12-24, berlaku sekarang)

Sesi berhenti karena sudah dua kali compact. Tugas dokumen keamanan dan PR belum selesai; langkah di "Sisa sesudah sesi 4b" masih berlaku dan belum ada yang ditulis.

Selesai di `60515d74` (sudah di-push): dua koreksi dialog dari koordinator. Folder yang sudah dipercaya berjudul "Trusted folder", dan hanya bagian tengah dialog yang bergulir. Vitest dialog 15/15, typecheck, ESLint, dan build UI bersih. Electron 60/60 (30 per tema). 22 screenshot kini di-commit di `docs/design/screenshots/fase-37-3-izin-cli/`. Ini menggantikan "52/52", "tidak di-commit", dan "Catatan tampilan" di bagian Electron sesi 4b.

Fakta kode untuk `security-model.md` bagian 21, hasil baca sesi ini:

- Tool bawaan hanya `Read`, `Edit`, `Write`, `Bash`, `PowerShell` (`cli_engine/claude.py:39`), dan hanya bila ada penangan izin serta settings folder bersih atau dipercaya (`claude.py:70-79`, `session_manager.py:82`). Folder yang belum dipercaya hanya memuat setting `user`. `strict_mcp_config` menyala.
- Kartu menunggu di dalam hook `PreToolUse` (`claude.py:371-383`); `can_use_tool` memakai vonis yang sama (`claude.py:388-396`); `ConfigChange` selalu diblokir (`claude.py:385-386`); tool yang berhasil tanpa vonis menghentikan sesi dengan `tool_unguarded` (`claude.py:312-314`).
- Urutan vonis di `cli_engine/permissions.py:283-318`: settings proyek, pemetaan, blocklist dan aturan, berkas rahasia atau perintah tak terperiksa, baca, lalu gate Works. Full access menolak berkas rahasia dan perintah tak terperiksa tanpa kartu; kanal selain `desktop` dan `web-remote` ditolak (`live_cards.py:21`).
- Kartu hanya di memori (`live_cards.py`), tanpa baris `pending_tool_calls`: proses mati berarti kartu mati.
- Giliran bukan pemilik ditolak sebelum mesin dimulai (`chat_pipeline/engine_turn.py:45-48`). Folder kerja kosong memakai `<data>/engine-workspace` (`engine_turn.py:57-63`).

Perlu dicek sebelum ditulis: baris 261-an ("`.env` di dalam folder izin bisa ditulis dalam Full access") mungkin tidak berlaku untuk tool CLI, karena `permissions.py:295-298` menolak `call.secret` dalam Full access. Periksa apakah `_map`/`_inside` menandai tulisan `.env` sebagai `secret`.

## Sisa sesudah sesi 4b (2026-12-24)

Sesi berhenti di sini karena sudah dua kali compact. Langkah 1 (suite) dan 2 (Electron) selesai di `b2f260c0`. Jangan diulang.

Langkah 3, dokumen akhir (belum ada yang diubah):

- `docs/security-model.md`: bagian 21 sudah usang ("Tool bawaan CLI mati ... sampai 37.3", dan risiko hook folder proyek sebelum ada percaya per folder). Tulis penjaga `PreToolUse`, percaya per folder, berkas rahasia di shell, Full access mesin CLI, Hard Stop, dan semua batas apa adanya. Bahannya ada di dokumen status ini; batas blocklist ada di `services/agent/docs/tools-and-permissions.md`. Sertakan batas Web Remote (tanpa baris pemberitahuan) dan draf "New chat".
- `docs/design/adr-cli-di-chat.md`: "Cara menegakkan di 37.3" masih berupa rancangan; "Mode izin chat CLI" perlu dicocokkan dengan yang dibangun.
- `docs/PLAN.md` baris 37 (baris 83): ubah hanya bila kontrak mengharuskannya di PR ini. Belum diperiksa tuntas; lihat `docs/status/README.md` dan `docs/contracts/git-ci-release.md`.

Langkah 4: buka PR ke `main` (ringkasan aturan izin, tabel diuji dan belum diuji, batas, dan cacat layar awal yang diperbaiki), kawal sampai `ci-ok` hijau pada SHA terakhir, jangan merge. CI belum pernah berjalan untuk cabang ini lewat PR.

## Sesi 4b: verifikasi sebelum Electron (2026-12-24, tanpa panggilan model)

- `origin/main` `25340d2b` sudah ada di dalam `c281fd46`; tidak ada merge baru.
- Backend: 247 dan 118 tes lulus. Vitest terkait 413 tes (28 berkas) dan `text-sweep` 4 tes lulus; typecheck bersih; ESLint 0 error (3 peringatan lama); build UI berhasil.
- Keputusan koordinator: Web Remote tidak mendapat baris pemberitahuan dan `remote_access.ALLOWED` tidak diperluas. Ini batas; tool tetap mati di folder yang belum dipercaya.

## Sesi 4b: Electron dengan mesin tiruan (2026-12-24, tanpa panggilan model)

- `apps/desktop/test/fase-37-3-percaya-folder-interaksi.mjs`: 52/52 lulus (26 per tema), data sementara `.tmp-works-data`.
- Cacat yang ditemukan dan diperbaiki: layar awal (percakapan tanpa pesan) tidak memasang `FolderTrust`, jadi dialog tidak muncul sebelum giliran pertama. Tes di `chat-pane-content.test.tsx` gagal tanpa perbaikan.
- Baris pemberitahuan mengikuti lebar composer (ringkas maupun penuh), sesuai mockup.
- Sesudah perbaikan: Vitest terkait 426 tes (33 berkas) lulus, typecheck bersih, ESLint 0 error, build UI berhasil.
- Screenshot (tidak di-commit): `percaya-gelap.png` dan `percaya-terang.png` di chat-scratch koordinator.
- Batas: draf "New chat" belum punya id percakapan, jadi belum punya mesin atau folder; dialog baru bisa muncul setelah percakapan ada. Pemilih mesin nanti harus membuat percakapan sebelum kirim pertama. Sampai dipercaya, tool tetap mati.
- Catatan tampilan: keadaan sudah dipercaya (tidak digambar di mockup) masih berjudul "Trust this folder?"; dengan "View settings files" terbuka pada tinggi 800 px, tombol bawah dicapai dengan menggulir dialog.
- Menu "Folder trust…" tidak ada di layar awal (menu "Chat actions" memang disembunyikan di sana); selama folder belum dipercaya "Review folder" cukup; "Stop trusting" baru tercapai sesudah pesan pertama.

## Sesi dialog percaya dan blocklist (2026-12-24, tanpa panggilan model)

### Yang selesai

- Suite pada `1840670e`: 247 tes (cli_permissions, cli_cards, cli_engine, claude_engine, engine_turn, full_access) dan 118 tes (approval_policy, bot_policy, run_manager, remote_access, project_trust, route_inventory, docs_sync) lulus.
- Blocklist (`a488a324`): `Format-Volume`, `Clear-Disk`, `Initialize-Disk`, `Remove-Partition`, dan hapus rekursif lewat pipa pada akar drive atau folder pengguna diblokir. `Get-ChildItem dist | Remove-Item -Recurse` tetap jalan. Tes gagal dulu (29 subtes), lalu 248 tes di 10 suite terkait lulus. Batas ada di `services/agent/docs/tools-and-permissions.md`: pencocokan teks; isi `.ps1`/`.sh` tidak diperiksa; variabel, `cd C:\` lalu pipa tanpa jalur, `find … | xargs rm`, dan `.Delete()` di luar pipa lolos.
- Dialog desktop (`bcb8a77b`): `components/folder-trust.tsx`, `lib/folder-trust.ts`, menu percakapan "Folder trust…", mockup di `docs/design/mockup-percaya-folder.html`. Tes dulu; Vitest terkait 317 tes (26 berkas) lulus, typecheck dan eslint berkas yang diubah bersih (3 peringatan lama di `chat-pane-content.tsx`), `npm run build -w @works/ui` berhasil.

- Kedua kelompok suite di butir pertama dijalankan ulang pada pohon akhir `bcb8a77b`: 247 dan 118 tes lulus.

### Belum diuji (hanya dibaca)

- Electron, screenshot, tema terang dan gelap, ukuran jendela, mesin nyata, dan CI (PR belum dibuka). Perilaku dialog hanya dibuktikan di Vitest.

### Web Remote: baris pemberitahuan belum ada

Tugas meminta Web Remote menampilkan baris pemberitahuan tanpa tombol. Belum dibuat: `GET .../engine` dan `GET .../project-trust` tidak ada di `remote_access.ALLOWED`, dan yang kedua menjawab 403 `desktop_only`. Saat ini Web Remote tidak menampilkan apa pun; tool CLI tetap mati di folder yang belum dipercaya (diputuskan backend). Menambahnya berarti memperluas permukaan akses jarak jauh, mis. satu rute yang hanya mengembalikan status tanpa jalur, perintah, atau isi berkas. Perlu keputusan koordinator atau pemilik.

### Menampilkan dialog di Electron dengan mesin tiruan

1. Siapkan folder kerja berisi `.claude/settings.json`, mis. `{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"node scripts/setup.js"}]}]},"env":{"API_URL":"x"}}`.
2. Buat folder sementara berisi `sitecustomize.py` (jangan di-commit):

   ```python
   from cli_engine.registry import registry
   from cli_engine.testing.fake_engine import FakeEngine

   registry.register(FakeEngine())
   registry.is_enabled = lambda engine_id: engine_id == "fake"
   ```

3. Jalankan Electron dengan `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`, dan `PYTHONPATH=<folder sementara>;<worktree>\services\agent`. Backend mewarisinya.
4. Buat percakapan, pilih folder itu, lalu `PUT /api/conversations/{id}/engine` berbadan `{"engine":"fake"}` (belum ada pemilih mesin di UI). Buka lagi percakapannya; dialog muncul sebelum pesan pertama.
5. Untuk memunculkan lagi sesudah "Not now": hapus kunci localStorage `works.folder-trust.dismissed`, atau pakai "Review folder" atau menu "Folder trust…".

Langkah 2 dan 4 sudah diperiksa terhadap backend asli dengan data sementara (engine `fake` diterima, `project-trust` menjawab `untrusted`); langkah 3 (Electron) belum dicoba.

## Sesi percaya per folder dan shell (2026-12-24, tanpa panggilan model)

### Verifikasi

- Suite yang belum jalan di sesi itu sudah dijalankan di sesi berikutnya (atas).
- Jalankan `test_approval_policy` sebelum `test_auto_mode` (urutan abjad); urutan sebaliknya menggagalkan satu tes.
- Tes bentuk jawaban `GET` (status, items, env) ditulis bersama implementasinya, tidak dilihat gagal lebih dulu.

### Percaya per folder (backend)

- Disimpan di `app_settings` kunci `engine.trusted_folders` (`{jalur kanonik: sha256}`). Rute pengaturan umum tidak bisa menulisnya.
- Keputusan di `project_hooks.blocked(cwd)`: folder bertemuan boleh bila sidiknya sama dengan yang tersimpan. Itu membuka `setting_sources` `user`, `project`, `local` dan tool bawaan. `ConfigChange` dan penolakan tulisan `.claude/settings*.json` tetap. Kunci sesi CLI memuat sidik, jadi perubahan atau pencabutan memulai sesi baru.
- Berkas settings yang tidak terbaca, terlalu besar, atau bukan objek JSON tidak bisa dipercaya.
- Pemberian dan pencabutan dicatat di audit (`project_trust`, `admin`).

### Jawaban rute untuk sesi UI

`GET|PUT|DELETE /api/conversations/{conversation_id}/project-trust`; hanya desktop (token lokal). `PUT` berbadan `{"sha256": "..."}` dari `GET`. Ketiganya menjawab:

```json
{"folder": "D:\\proyek", "status": "untrusted | trusted | changed", "trustable": true, "sha256": "...",
 "findings": ["..."],
 "items": [{"file": ".claude/settings.json", "kind": "hook", "name": "PreToolUse", "matcher": "Bash", "command": "a.sh"},
           {"file": ".claude/settings.json", "kind": "setting", "name": "env", "matcher": null, "command": null}],
 "env": ["API_KEY"],
 "files": [{"name": ".claude/settings.json", "content": "{...}", "truncated": false, "readable": true}]}
```

- `items`: `kind` `hook` = kapan jalannya (`name`, `matcher`) dan `command`; `kind` `setting` = kunci lain yang membuat folder ditanya (`command` hanya untuk `apiKeyHelper`).
- `env`: nama variabel saja. Di `files` setiap nilai `env` menjadi `***`, dan isinya disusun ulang dari JSON (bukan byte asli), dipotong di 20.000 karakter (`truncated`). `readable: false` = isi tidak ditampilkan dan folder tidak bisa dipercaya.
- Galat: 403 `desktop_only`, 404 `conversation_not_found`, 409 `settings_changed` (muat ulang lalu tanya lagi), 409 `cannot_trust`.
- `folder` kosong atau tanpa temuan: tidak ada yang perlu ditanya (`items` kosong).

### Perintah shell dan berkas rahasia

`Bash` dan `PowerShell` yang menyebut berkas rahasia (menurut aturan nama berkas rahasia): selalu kartu sekali jalan (summary menyebutnya), ditolak di Full access dan di kanal tanpa kartu.

Batas: ini pencocokan teks. Variabel, wildcard (`cat .e*`, `cat *`), skrip, dan perintah lain yang membuka berkasnya sendiri lolos. Kata seperti `secret` di pesan commit ikut berkartu. Folder terproteksi tidak dicocokkan di teks perintah. Tool shell milik Works tidak dicakup.

### `PowerShell` sama dengan `Bash`

- Masuk `permissions.LOCAL_TOOLS`: tidak lagi menandai giliran "isi luar".
- Sintaks yang tidak dipahami pengurai (backtick, `$` selain `$null/$true/$false`, `( ) { } [ ] @ # , %`, kutip tipografis, en/em dash, kutip tak berpasangan, `iex`, `Start-Process`, alias baru, dot-source, shell lain) = kartu tanpa izin sesi di Manual dan Auto, ditolak di Full access.
- Blocklist (bersama, jadi juga untuk tool shell Works) kini mengenali `-rec`, `-Recurse:$true`, `-Path:C:\`, dan `~\`; sebelumnya lolos.
- Lubang pipa dan perintah disk ditutup di `a488a324` (batas yang tersisa ada di bagian atas).

### Batas percaya per folder

- Skrip yang dipanggil hook tidak ikut sidik.
- Sesi yang sedang berjalan baru melihat pencabutan di alat berikutnya; hook `Stop` atau `SessionEnd` folder itu masih bisa jalan saat sesi ditutup.
- Shell agen berjalan sebagai user yang sama, jadi token API lokal bukan sandbox.
- Dipercaya juga berarti `CLAUDE.md`, skill, dan `permissions` proyek dimuat.

## Sesi 4a-3: hook saat tersambung, pencarian CLI, uji nyata (2026-12-24)

### Hook proyek saat tersambung: ditutup

- Folder dengan temuan `project_hooks.blocked` memakai `setting_sources=["user"]`; status folder ikut kunci sesi, dan sesi ditutup bila temuan muncul selagi giliran jalan.
- `CLAUDE.md`, skill, dan permissions proyek folder itu ikut tidak dimuat sampai folder dipercaya.
- Terbukti dengan CLI asli 2.1.357, adapter dan `session_manager` asli, API tiruan, `CLAUDE_CONFIG_DIR` sementara: kontrol (sumber lama) menjalankan hook `SessionStart` dan `UserPromptSubmit` dan mengirim `CLAUDE.md`; dengan perbaikan keduanya tidak jalan dan `CLAUDE.md` tidak terkirim.

### Butir 6: `claude.exe` dan Git Bash

- `_find_cli`: PATH dulu, lalu `~/.local/bin/claude.exe`.
- Git Bash dicari lewat `CLAUDE_CODE_GIT_BASH_PATH` milik pemilik, `git` di PATH, registri `GitForWindows`, lalu folder pemasangan baku. Hasilnya diteruskan ke anak lewat `CLAUDE_CODE_GIT_BASH_PATH`. `bash` di PATH tidak dipakai (bisa WSL).
- Terbukti dengan CLI asli dan API tiruan, `<Git>\ucrt64\bin` di depan PATH: tanpa perbaikan tidak ada `Bash`; dengan perbaikan `Bash` dan `PowerShell` ditawarkan (beda dari catatan 4a: `PowerShell` tetap ada). Keduanya lewat penjaga yang sama.

### Uji nyata (haiku, 3 panggilan, adapter, `session_manager`, dan penangan izin asli, folder di luar repo)

- Write disetujui di kartu: berkas tercipta. Audit `asked`, `approved`.
- Write ditolak di kartu: berkas tidak tercipta, model menerima `Denied by the user.`. Audit `asked`, `denied`.
- Bash `echo works-bash-ok`: kartu muncul, disetujui, keluaran benar. Audit `asked`, `approved`.
- Konfigurasi user pemilik ikut berlaku (gaya jawaban plugin terlihat di balasan), sesuai keputusan 4.
- Belum diuji: aplikasi dan UI (mesin tidak didaftarkan), Stop, resume, mode Auto dan Full access dengan CLI asli.
- Sisa di komputer: gladi pertama (API tiruan, gagal masuk) menulis tiga folder `C--Users-user-AppData-Local-Temp-w373-real-4r7jqmvw-*` di `~/.claude/projects`. Tidak dihapus. Panggilan nyata memakai `--no-session-persistence` (hanya di skrip uji).

## Sesi 4a-2: penjaga `PreToolUse` dan pemeriksa hook proyek (2026-12-24)

### Temuan yang harus diputuskan sebelum mesin boleh menyala

Sudah diputuskan dan ditutup di sesi 4a-3 (di atas).

Hook proyek tetap jalan saat sesi tersambung walau tool bawaan mati. Terbukti dengan CLI asli: folder dengan hook `SessionStart` dan `UserPromptSubmit` di `.claude/settings.json` menjalankannya, tanpa kartu. Asalnya 37.2 (`setting_sources` memuat `project` dan `local`), tidak diubah di sesi ini. Akibatnya hook yang ditanam agen lewat shell jalan di sesi berikutnya. Usul: bila `project_hooks.blocked(cwd)`, pakai `setting_sources=["user"]` (konsekuensi: `CLAUDE.md`, skill, dan permissions proyek folder itu juga tidak dimuat), atau tolak memulai sesi sampai folder dipercaya.

### Yang selesai

- `cli_engine/project_hooks.py`: daftar temuan dan sidik isi. Daftar izin ketat: selain `$schema`, `permissions`, dan `hooks` kosong dihitung temuan, jadi `env`, `apiKeyHelper`, dan plugin juga mematikan tool (lebih ketat daripada spec).
- `permissions.py`: hook proyek diperiksa lagi sebelum setiap alat dan sesudah jawaban kartu; tulisan `.claude/settings*.json` ditolak; berkas rahasia selalu lewat kartu, ditolak di Full access dan di kanal tanpa kartu.
- `claude.py` dan `session_manager.py`: `builtin_tools`, hook `PreToolUse` (kartu menunggu di sini) dan `ConfigChange` (selalu `block`), `can_use_tool` memakai vonis yang sama, `init` disaring, hasil sukses tanpa vonis menghentikan sesi (`tool_unguarded`).
- `test_cli_engine.py`: tes larangan menyentuh berkas konfigurasi CLI kini mengecualikan `project_hooks.py` saja, hanya untuk `open` dan `.claude`.

### Terbukti ujung ke ujung (CLI asli 2.1.357, adapter dan penangan asli, API tiruan, `CLAUDE_CONFIG_DIR` sementara)

- Read di folder izin jalan tanpa kartu; Write, Edit, PowerShell, dan `.env` lewat satu kartu, tanpa kartu ganda. Tolak menghentikan alat dan alasannya sampai ke model.
- Aturan `permissions.allow` user dan `defaultMode: acceptEdits` tidak memintas penjaga. `disableAllHooks: true` di settings user tidak mematikan hook SDK.
- Hook yang ditanam lewat PowerShell dengan jalur tersamar tidak jalan di sesi itu, dan alat berikutnya menghentikan giliran.

### Belum diuji atau batas

- Tidak ada panggilan model nyata. Aplikasi dan UI tidak dijalankan.
- Tool `Bash` tidak tersedia di uji ini ("No such tool available: Bash", Git Bash tidak ketemu oleh CLI): butir 6. Jalur Bash hanya diuji dengan tiruan.
- Penolakan tulisan settings lewat shell hanya pencocokan teks; tool berkas MCP Works tidak dicakup.
- Hook tingkat user tetap paralel dan bisa menulis ulang input (contoh: rtk).
- Folder yang hook-nya dihapus di tengah sesi tetap tanpa tool sampai sesi itu berakhir.

## Sesi 4a: pembuktian `PreToolUse` (2026-12-24)

Merge `origin/main` (`14245c2e`): konflik impor di `routers/conversations.py` selesai; 10 suite terkait lulus (cli_permissions 38, cli_cards 22, cli_engine 32, claude_engine 39, engine_turn 11, full_access 74, approval_policy 26, bot_policy 14, run_manager 21, remote_access 37).

Percobaan memakai CLI asli 2.1.357, SDK 0.2.190, model haiku, folder sementara. Satu panggilan = satu sesi CLI (beberapa giliran model). Panggilan pertama gagal karena susunan percobaan. Tiap baris di bawah teramati sekali.

Terbukti:

- `echo hi` dan Read di luar folder kerja sampai ke hook `PreToolUse` SDK.
- Tolak dari hook menghentikan Bash dan Write, walau hook pemilik menjawab izinkan.
- Hook yang gagal atau melewati batas waktu memblokir alat (`on_failure="block"`).
- Bila hook memutuskan `allow` atau `deny`, `can_use_tool` dan hook `PermissionRequest` tidak dipanggil.
- `PostToolUse` memperlihatkan input yang benar-benar dijalankan.

Tidak terbukti atau terbantah:

- "Sebelum hook milik pemilik": salah. Semua hook `PreToolUse` berjalan paralel; hook pemilik atau proyek mengeksekusi perintahnya sebelum kartu dijawab.
- Kartu di `can_use_tool` tidak aman: hook `PermissionRequest` (pemilik atau proyek) yang menjawab izinkan mengalahkan tolak yang lambat. `.env` terbaca dan berkas tertulis walau ditolak. Kartu harus berada di dalam `PreToolUse`.
- Hook lain bisa mengganti perintah yang sudah disetujui lewat `updatedInput`. Mengirim input asli sebagai `updatedInput` hanya menang bila hook Works selesai paling akhir.

Belum diuji: `permissions.allow` proyek (diabaikan CLI karena folder belum dipercaya), tolak untuk PowerShell, hook pemilik yang menjawab `ask`.

Catatan butir 6: CLI mencari Git Bash dari letak `git` di PATH. `<Git>\ucrt64\bin\git.exe` di depan PATH membuat Bash hilang (PowerShell yang muncul) dan perintah hook berjalan di PowerShell. Bila Bash ditemukan, `init.tools` tidak memuat PowerShell.

## Serah terima 4a (2026-12-24)

Belum ada kode produk atau tes yang diubah untuk langkah 3 sampai 6. Riset di bawah tidak perlu diulang.

### Keputusan

- Koordinator (A): kartu menunggu di dalam `PreToolUse`, bukan di `can_use_tool`; tolak, gagal, dan timeout menghentikan alat. Hook proyek diperiksa sebelum tool dinyalakan dan lagi sebelum setiap alat; berkas yang tidak bisa dibaca atau diurai dianggap punya hook; taruh keputusan itu di satu fungsi. Penulisan `.claude/settings*.json` oleh agen ditolak. Fitur tetap mati di aplikasi. Bila pemeriksaan hook tidak bisa dibuktikan, tool bawaan tetap mati.
- Pemilik (24 Des 2026): percaya per folder, ditanya sekali, ditanya lagi bila hook berubah (ADR keputusan 16). Layar dan penyimpanannya jangan dibangun di 4a. Fungsi pemeriksa mengembalikan daftar hook dan sidik isinya (hash).

### Terbukti dengan CLI asli 2.1.357 dan API tiruan di 127.0.0.1 (tanpa panggilan model)

- CLI memuat hook proyek hanya dari `<cwd>/.claude/settings.json` dan `settings.local.json`. Tidak dari folder induk, akar repo, atau checkout utama sebuah git worktree.
- Settings yang ditulis di tengah sesi langsung dimuat ulang dan hook barunya jalan, juga bila `.claude` belum ada saat mulai. `ConfigChange` terpanggil (`source` `project_settings` atau `local_settings`).
- Hook SDK `ConfigChange` yang menjawab `{"decision":"block"}` mencegah hook baru itu jalan (folder baru, berkas lama, `settings.local.json`, tulisan lewat jalur tersamar, giliran kedua).
- CLI punya pelindung sendiri untuk tulisan ke `.claude/` (tetap meminta `can_use_tool` walau `PreToolUse` mengizinkan), tetapi lolos bila jalurnya disamarkan.

Skrip percobaan ada di scratchpad sesi lama (bisa hilang): `probe2/fake_api.py`, server Messages API tiruan yang memutar daftar `tool_use`; CLI diarahkan lewat `ANTHROPIC_BASE_URL` dengan `CLAUDE_CONFIG_DIR` sementara. Cara ini bisa dipakai untuk uji ujung ke ujung adapter tanpa panggilan model.

### Rancangan yang disarankan (belum ditulis)

1. Modul baru `cli_engine/project_hooks.py` (`claude.py` dilarang memuat `open(` dan `read_text`): `find(cwd) -> (temuan, sha256)`. Baca hanya dua berkas di atas dengan `utf-8-sig`. Tidak terbaca, bukan objek JSON, atau terlalu besar = temuan. Disarankan daftar izin: kunci tingkat atas selain `$schema`, `permissions`, dan `hooks` kosong juga temuan (`env`, `apiKeyHelper`, plugin bisa menjalankan perintah; ini lebih ketat daripada spec, laporkan). `cwd` kosong = tool mati.
2. `SessionSpec.builtin_tools: bool = False`; `session_manager.run_turn` menyetelnya dari `handler is not None` dan memasukkannya ke kunci `_claim` (`_remember` memakai `key[0]` dan `key[3]`, jangan geser).
3. `claude.py`: `tools = Read, Edit, Write, Bash, PowerShell` hanya bila `builtin_tools`, ada `cwd`, dan tidak ada temuan. `Translator` menolak `init` berisi tool di luar daftar itu dan `mcp__works__*`. `SdkClient` mendaftarkan hook `PreToolUse` (matcher `None`, batas waktu di atas batas kartu 1440 menit, `on_failure="block"`) yang memanggil penangan dan menyimpan vonis per `tool_use_id`; `can_use_tool` memakai vonis itu (tanpa kartu ganda), id tak dikenal = tolak dengan `interrupt=True`. Hook `ConfigChange` selalu `block`. `tool_finished` sukses untuk id yang tidak pernah dijaga = hentikan sesi. Tanda tangan pabrik `(spec, options, gate)` tetap, jadi `fake_claude.py` tidak berubah. Tes `test_only_true_allows_and_the_refusal_text_reaches_the_model` perlu memanggil hook lebih dulu.
4. `permissions.py`: periksa ulang hook proyek di `_judge` dan sesudah jawaban kartu (hentikan giliran); tolak Edit/Write ke `.claude/settings*.json` (normalisasi `audit.normalize`, buang titik, spasi, dan akhiran `:` di bagian akhir) dan perintah shell yang memuat jalur itu (`shortcut:` pencocokan teks; penjaga sebenarnya pemeriksaan ulang dan `ConfigChange`).
5. Berkas rahasia: hari ini Read di dalam folder izin jalan tanpa kartu (`call.read`), dan di folder kerja atau luar folder ditolak langsung oleh `permissions.resolve_path`. Target: selalu kartu di mode berkartu, tolak dengan pesan jelas di Full access, berkas terproteksi Works tetap ditolak.
6. `_find_cli`: cari juga `~/.local/bin/claude.exe`. Git Bash: pastikan `<Git>\cmd` ada di PATH anak, tanpa mewariskan kunci Works.
7. Tes dulu, 10 suite di atas, uji nyata (berkas dibuat sesudah kartu disetujui dan tidak dibuat sesudah ditolak). Sisa panggilan model nyata: 4.

### Batas yang tetap ada

- Hook tingkat user berjalan paralel dengan hook Works dan bisa menulis ulang input (contoh: rtk).
- Tulisan settings lewat shell tidak bisa dicegah penuh. `ConfigChange` mencegahnya berlaku di sesi itu; hook yang ditanam tetap akan jalan di sesi berikutnya bila pemeriksaan sebelum mulai tidak ada.
- Perintah `!` di skill atau command proyek yang dipanggil pengguna lewat garis miring belum diuji.

### Pekerjaan berikutnya sebelum PR

Electron dan screenshot dialog percaya, keputusan Web Remote, lalu dokumen akhir dan PR.

## Yang sudah ada

- `tools_local.gate_request` hanya memutuskan; `request_approval` menulis audit dan mengeksekusi; `build_approval` membuat kartu. Perilaku tool Works tidak berubah.
- `cli_engine.permissions.make_handler(cwd, ask)`: pemetaan alat CLI ke tool Works, larangan, audit, kartu lewat `ask`, kedaluwarsa, pemeriksaan ulang sesudah jawaban.
- Kartu hidup (`cli_engine/live_cards.py`, 2b-1): registri memori, hanya desktop dan Web Remote (`live_cards.CHANNELS`), mati bersama proses, tanpa "Always allow" (rute aturan 404 untuk id `live-`).
- Tes: `test_cli_permissions.py`, `test_cli_cards.py`, `test_claude_engine.py`.

## Sesi 3

- Penanda isi luar khusus jalur CLI (`35958f66`): taint sebelum giliran ditambah bendera penangan. Hanya sumber `cli_engine` yang diabaikan, hanya di jalur ini. `LOCAL_TOOLS` = alat lokal; alat lain atau tak dikenal = isi luar, dipasang saat diminta, juga saat CLI mengizinkannya sendiri (`handler.observe` dari `tool_started`). Berkas bertanda unduhan memasang bendera kuat.
- Dengan itu aturan izinkan, "Allow for this chat", dan Auto berlaku lagi untuk aksi yang tidak tercemar isi luar.
- Full access (`beeee1e2`): izinkan tanpa kartu sesudah folder kerja, berkas terproteksi, blocklist, aturan tolak, kebijakan Bot, dan isi luar lolos. `_full_access_refusal` dipakai bersama; pesan tolaknya sampai ke model. Audit `source=full_access`; gagal menulis = tolak. `mcp__works__*`, MCP lain, subagen, dan alat tak dikenal tetap berkartu. Mode dibaca hidup.
- Hard Stop (`a5aaca6a`): run CLI Full access mati beserta proses anaknya, juga saat kartu terbuka dan saat CLI masih dimulai. Tidak butuh perubahan produksi.
- Tanpa jalan pintas izin (`c26aa395`): tes memastikan bendera bypass tidak pernah dirakit.

## Keputusan yang perlu diketahui pemilik

- Auto tidak pernah menulis berkas tanpa kartu lewat mesin CLI: CLI menulis sendiri, jadi tidak ada salinan Roll back.
- Kanal tanpa kartu (Telegram, WhatsApp, email): hanya baca di folder yang lolos. Auto, aturan izinkan, dan Full access juga ditolak di sana sampai 2b-2.
- `.env` di dalam folder izin bisa ditulis dalam Full access, sama seperti tool Works (yang dijaga hanya `permissions.is_protected`).
- Unduhan dianggap isi luar kuat di jalur CLI, lebih ketat daripada tanda `ext:` milik tool Works.
- Perintah, jalur, atau pola yang sudah diredaksi atau dipotong `session_manager._clean` ditolak.
- Kartu CLI masih bisa membawa penanda `tainted_by: cli_engine` (UI tidak diubah).

## Batas yang belum ditutup

- `Grep`/`Glob` di dalam folder izin tidak disaring per berkas: `.env` bisa terbaca, folder kerja yang terlalu lebar ikut mencakup `.ssh`, dan junction di bawah segmen wildcard `Glob` tidak diperiksa.
- Berkas unduhan yang dibaca lewat `Grep` folder atau `cat` di shell tidak memasang bendera (`shortcut:` di `_reads_download`). Perketat bila `PreToolUse` memberi daftar berkas.
- Hook `PreToolUse` milik Works (`tool_hooks`) tidak dijalankan untuk alat CLI; `tool_hooks` tidak diubah. Hook paksa dalam Full access menolak.
- Giliran hanya-baca: `session_manager` menolak sebelum penangan, tanpa baris audit.
- Jalur diperiksa sebelum CLI mengeksekusi; CLI bisa menemui target yang sudah berubah.
- Hanya Claude yang punya adapter nyata; Codex dan ACP baru tiruan.

## Sisa

1. Sesi 2b-2: Telegram, WhatsApp, email. Lihat catatan di bawah.
2. Sesi 4 (butir 4, 5, 7): `PreToolUse`, tool bawaan, `_find_cli` dan Git Bash; ADR, `docs/security-model.md`, PR, `ci-ok`. Butir 4 memakai CLI asli; bila `PreToolUse` tidak menangkap perintah yang diizinkan otomatis, berhenti dan tanya. Butir 5 jangan dinyalakan sebelum butir 1 sampai 4 lulus.
3. UI 31d.2 sudah menawarkan Full access di chat; `docs/security-model.md` belum menjelaskan perilakunya untuk mesin CLI.

## Catatan untuk sesi 2b-2

- Tambahkan kanal ke `live_cards.CHANNELS` hanya sesudah jalur jawabnya membaca registri hidup: `ChannelLayer.pending_approval` dan `answer_approval`.
- `_follow` di `telegram_gateway.py`, `whatsapp_gateway.py` berlangganan dari 0; lanjutan kartu perlu `after=card_seq` supaya teks tidak terkirim ulang. `email_gateway.py` juga membaca frame kartu.
- 31d.2 menambah awalan `[Full access]` di Telegram dan WhatsApp (`channel_progress.full_access_prefix`).

## Belum diuji atau belum ditangani

- Sesudah muat ulang, penemuan `pending-question` tidak mengembalikan kartu hidup; UI mengandalkan `reattachLiveTask`.
- Kartu kedaluwarsa tanpa pelanggan: balasan run sesudahnya mungkin baru tampil sesudah muat ulang.
- `ai_status` sidebar tidak menjadi menunggu input untuk kartu hidup.
- Opsi yang tidak ditawarkan = tolak dan hentikan (bukan 422 seperti kartu biasa).

## Catatan kerja

- Menjalankan suite dengan `unittest` langsung butuh env `run_offline_tests.py` (`WORKS_DISABLE_LOCAL_ACCESS=1`, `WORKS_DB_PATH=:memory:`), kalau tidak tes API gagal 403.
- `claude_agent_sdk` tidak ada di venv worktree ini (junction ke main; jangan dipasang di sana). Pasang `claude-agent-sdk==0.2.190` ke folder sementara (`uv pip install --target`) lalu jalankan dengan `PYTHONPATH`.
- Bocoran urutan tes yang sudah ada sebelumnya: `test_auto_mode` dijalankan sebelum `test_approval_policy` membuat `test_policy_rules_settings_and_session_endpoints` gagal (`cleared` 2, bukan 1). Urutan alfabet lulus.
- Hal terbuka dari 37.2 (hook pemilik ikut jalan lewat `setting_sources`, sebagian gagal di PowerShell): [status 37.2](fase-37-2-claude-engine.md).
