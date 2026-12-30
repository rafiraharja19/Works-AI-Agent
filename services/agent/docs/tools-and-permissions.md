# Izin, audit, eksekusi, dan tool lokal (Fase 4)

Dokumen ini tumbuh bersama Fase 4; bagian yang belum dikerjakan ditandai.

## Tingkat izin (`permissions.py`)
| Tingkat | Desktop / web-remote | Telegram |
|---|---|---|
| `read` | otomatis | otomatis |
| `write` | konfirmasi | konfirmasi lewat tombol |
| `exec` (shell, hapus, kirim) | konfirmasi | konfirmasi, atau ditolak kecuali `WORKS_TELEGRAM_EXEC=on`; WhatsApp: konfirmasi per aksi (21.8); Email: ditolak |

Jalur file harus berada di folder yang diizinkan (`allowed_folders`, akses `read` atau `readwrite`). `..`, symlink yang keluar folder,
akar drive, dan path kosong/ber-NUL ditolak. Tanpa folder terdaftar, semua jalur ditolak.

## Tabel tool (`tool_registry.py`, 31e.3)
Tiap tool bawaan punya satu baris. Kolomnya: `role` (subagen), `group`, `handler` (pengarah), `effect` (tingkat di atas), `card` (kartu sendiri), `plan` (boleh di mode Plan),
`secret`/`outside` (kata kerja kartu berkas rahasia dan luar folder), serta `marks` (keanggotaan daftar lain: amplop jadwal, Auto, smart approval, taint, kebijakan Bot, dan seterusnya).
`core` dan `keywords` baru dicatat dan belum memengaruhi apa pun. Daftar izin di modul lain diturunkan dari tabel; `test_tool_table.py` menolak daftar nama tool baru di luar tabel,
dan `test_tool_permission_matrix.py` membandingkan keputusan izin dengan rekaman kode lama. Sisa daftar di luar tabel ada di aturan 7 [kontrak konteks agen](../../../docs/contracts/agent-context.md).

## Log audit (`store/audit.py`, tabel `audit_log`)
Append-only: trigger SQLite menolak `UPDATE` dan `DELETE`. Mencatat kanal, tugas, alat, tingkat, dan keputusan
(`allowed`, `asked`, `approved`, `denied`, `blocked`, `executed`, `failed`) dengan ringkasan pendek tanpa isi file atau rahasia.

## Executor (`executor.py`)
| Backend | Perilaku |
|---|---|
| `HostExecutor` (default, `WORKS_EXEC_BACKEND=host`) | PowerShell di Windows, `sh` di tempat lain; timeout (default 60 dtk, maks 600) membunuh pohon proses; keluaran dipotong (64 KB); environment minimal tanpa kunci API/token; stdin ditutup |
| `DockerExecutor` (`WORKS_EXEC_BACKEND=docker`) | `docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit --memory --cpus --user 1000:1000`; workspace di-mount `ro` kecuali diminta `rw`; argv diperiksa `hardening_problems` (tanpa `--privileged`, `docker.sock`, `--net=host`, `--cap-add`, `--device`) |

## Server MCP jarak jauh dengan OAuth (Fase 12, D10)
Server `http` bisa didaftarkan dengan `auth: "oauth"` (url wajib `https://`; `http://` hanya localhost). Setelah disetujui, tombol **Sign in** membuka browser sistem
ke halaman login server (OAuth 2.1 + PKCE + pendaftaran klien dinamis, lewat SDK `mcp`); browser kembali ke `http://127.0.0.1:<port>/api/mcp/oauth/callback`.
* Token dan data klien OAuth hanya di `secret_store` (terenkripsi); tidak ada di tabel, log, atau respons API. **Sign out** atau menghapus server menghapusnya.
* Callback terbuka tanpa token sesi (browser tidak punya) tetapi hanya menerima `state` dari alur yang sedang menunggu (satu per server, 5 menit); halaman balasan statis.
* Koneksi otomatis saat start tidak pernah membuka browser: tanpa token tersimpan server hanya berstatus "needs sign-in". Token yang sudah kedaluwarsa di-refresh senyap (kedaluwarsa mutlak disimpan agar bertahan lewat restart).
* Alamat otorisasi harus https (http hanya loopback) dan tanpa kredensial di URL. Panggilan tool tetap lewat persetujuan (`trust=ask`).
* Uji: `test_mcp_oauth.py` dengan server MCP palsu berproteksi OAuth (kerangka server OAuth SDK) di loopback.

Status uji Docker: `DockerExecutor` diuji dengan runner palsu (argv, timeout -> `docker kill`, daemon mati -> `ExecutorError`).
Spike nyata belum bisa dijalankan: Docker Desktop terpasang tetapi daemon (distro WSL `docker-desktop`) sedang berhenti. Jalankan Docker Desktop lalu
`docker run --rm --network none python:3.12-slim echo ok` untuk memverifikasi.

## Tool lokal (`tools_local.py`)

Isinya dipecah ke `tools_files.py`, `tools_shell.py`, `tools_cards.py`, dan `tools_secret_files.py` (31e.13). Nama `tools_local.X` di dokumen ini tetap berlaku. Keempatnya ikut jalur terlindung (`permissions.PROTECTED_RELATIVE`).
| Tool | Tingkat | Perilaku |
|---|---|---|
| `list_dir`, `read_file` | `read` | otomatis; hanya di folder yang diizinkan; hasil ditandai data tidak tepercaya; file biner atau lebih dari 1 MB ditolak |
| `search_files` | `read` | otomatis; hanya di folder yang diizinkan; cari menurut nama dan/atau isi (lihat bagian di bawah); hasil ditandai data tidak tepercaya |
| `write_file` | `write` | tidak langsung dieksekusi: dispatcher mengembalikan penanda `__approval__`; tidak menimpa tanpa `overwrite=true`; menimpa berkas rahasia = kartu rahasia (lihat di bawah) |
| `edit` | `write` | ganti teks di file yang sudah ada lewat kartu persetujuan dengan diff (lihat bagian di bawah) |
| `apply_patch` | `write` | beberapa penggantian di banyak file, satu kartu, atomik |
| `run_shell` | `exec` | idem; `cwd` harus folder `readwrite`; keluaran ditandai tidak tepercaya; Telegram ditolak kecuali `WORKS_TELEGRAM_EXEC=on` |
| `process_manage` | `read` | kelola proses latar milik aplikasi (`list`/`status`/`output`/`wait`/`stop`); `run_shell background=true` yang memulainya tetap lewat kartu |

### Berkas rahasia: kartu `secret_file_access`

Membaca, mengubah, menimpa, memindah, menyebut di `run_shell`, atau mengunggah dan membuka lewat browser Works sebuah berkas bernama rahasia selalu meminta kartu sekali jalan, di semua mode termasuk Full access. Tanpa pemilik yang bisa menjawab (jadwal, webhook, email, subagen) = ditolak. Daftar nama, jalur, dan batas yang diketahui: [security-model.md §25](../../../docs/security-model.md).

### `read_file`: berhalaman (15.1-a)
Argumen `offset` (baris pertama, mulai 1) dan `limit` (jumlah baris; bawaan 400, maks 2.000, nilai di luar rentang dijepit, bukan angka -> bawaan). Bila `offset` atau
`limit` diisi, `content` bernomor baris (`     12<tab>teks`, akhir baris asli dibuang); tanpa keduanya `content` mentah seperti sebelum 15.1-a (hanya membaca 400 baris
pertama) dan batas karakter bawaan tetap 20.000 (`max_chars`, maks 50.000; panggilan berhalaman memakai 50.000). Hasil memuat `start_line`, `end_line`, `total_lines`,
`total_chars`, `truncated`, dan `next_offset` (ada bila masih ada isi; bila terpotong di tengah baris oleh batas karakter, menunjuk baris yang sama). `offset` melewati akhir
berkas -> galat `offset_out_of_range` dengan `total_lines`. Batas 1 MB per berkas tetap.

### `edit` dan `apply_patch` (15.1-c)
`edit(path, old_text, new_text, replace_all=false)`; `apply_patch(changes=[{path, old_text, new_text, replace_all}, ...])`. Folder harus `readwrite` dan bukan jalur terlindungi; file harus sudah ada,
UTF-8, bukan biner, dan tidak lebih dari 1 MB; total teks `old_text`+`new_text` paling banyak 200.000 karakter (`MAX_WRITE_CHARS`). Membuat file baru tetap lewat `write_file`.
* **Pencocokan:** persis dulu; bila tidak ada, lewat normalisasi (Unicode NFC, kutip dan garis lengkung -> lurus, `\r\n`/`\r` -> `\n`, deretan spasi/tab/spasi Unicode -> satu spasi, spasi di ujung baris diabaikan).
  `old_text` harus cocok tepat satu kali: nol -> `not_found`; lebih dari satu -> `not_unique` dengan `matches` (kecuali `replace_all=true`). Teks pengganti memakai gaya akhir baris file (CRLF tetap CRLF);
  teks di luar bagian yang cocok tidak disentuh.
* **Kartu:** diff unified (`difflib`, nama relatif terhadap folder izin, dipotong 50.000 karakter) dikirim sebagai field `diff` pada pertanyaan persetujuan; UI menampilkannya sebagai kartu diff. Teks pertanyaan tetap memuat
  ringkasan dan cuplikan diff 300 karakter untuk kanal tanpa kartu diff (Telegram). Diff hanya tampilan: saat eksekusi backend **menghitung ulang dari argumen terhadap isi file saat itu**; bila file berubah sejak kartu muncul
  hasilnya `not_found`/`not_unique` dan tidak ada yang ditulis. Izin jalur diperiksa ulang saat eksekusi.
* **Atomik:** semua perubahan divalidasi dan dihitung di memori lebih dulu (perubahan pada file yang sama berurutan); galat satu perubahan (`change` = nomornya) membatalkan semuanya. Penulisan lewat berkas sementara lalu
  `os.replace`; kegagalan menulis membersihkan berkas sementara.
* **Audit:** `asked` memuat path file saja (bukan `old_text`/`new_text`/`changes`), lalu `approved` dan `executed` (jumlah file dan penggantian).

### Kebijakan persetujuan (15.1-f, `approval_policy.py`)
Urutan keputusan untuk `write_file`, `edit`, `apply_patch`, `run_shell`, dan `mcp_call`, dari yang paling kuat:
1. **Kebijakan kanal** (`permissions.decide`): mis. shell di Telegram ditolak kecuali `WORKS_TELEGRAM_EXEC=on`. Di WhatsApp tool tingkat `exec` (shell, `mcp_call`, `execute_code`, dst.) SELALU lewat kartu per aksi: aturan izinkan, izin sesi, dan persetujuan pintar diabaikan (21.9-1, R-01); blocklist keras dan aturan tolak tetap menang.
2. **Blocklist keras** (🔒 di kode, tidak bisa dimatikan, menang atas aturan izinkan dan izin sesi): hasilnya `blocked_by_policy`, audit `blocked`, tidak ada kartu. Diperiksa lagi saat eksekusi kartu yang sudah disetujui.
3. **Aturan tolak** (tabel `approval_rules`): `denied_by_rule` (dengan `rule_id`), audit `blocked`. Menang atas aturan izinkan dan izin sesi.
4. **Aturan izinkan** atau **izin sesi**: jalan tanpa kartu; audit `approved` (aktor `system`, `detail.source` = `rule` atau `session`) lalu `executed`.
5. **Smart approval** (15.1-g, 26b.2, `smart_approval.py`, mati bawaan; `smart_approval`, `smart_approval_judge`, `smart_approval_strictness` di `PUT /api/approval-policy/settings`): hanya untuk `run_shell`, `write_file`, `edit`, `apply_patch`, `move_files` (dalam folder izin). Perintah dengan kata kerja berisiko (`rm`, `del`, `curl`, `git push`, `sudo`, `npm install`, dst.) langsung ke kartu. Teks tindakan selalu diredaksi lewat `secret_redaction` sebelum dipotong (4.000 karakter) dan dikirim. Penilai dipilih lewat `smart_approval_judge`: `fast` (bawaan, peran `light` harus menjawab persis `{"risk":"low"}`) atau `decision` (Gemini Decision `choice` `low`/`medium`/`high` lewat peran `decide`, teks untrusted hanya di `input` bukan `instructions`/`criteria`, pola `injection_scan` ditolak fail-closed, `low` diterima hanya bila `confidence >= ambang` preset `strict` 0,95 / `normal` 0,85 / `relaxed` 0,75 — angka bebas ditolak 422; bila peran `decide` kosong, jatuh ke jalur `light` lama; namun galat Decision apa pun langsung menjadi `high` tanpa jatuh ke `light`). Jawaban lain atau galat apa pun = `high` (kartu). Lolos = audit `approved` (aktor `system`, `detail.source` = `smart`). Tidak pernah melonggarkan blocklist, aturan tolak, atau `tainted`, dan `mcp_call` tidak pernah otomatis.
6. Selain itu **kartu persetujuan** dengan tiga pilihan: Allow once (`approve`), Allow for this chat (`approve_session`), Deny (`deny`); jawaban hanya berupa `id` atau label Inggris itu (label Indonesia lama tidak lagi dikenali; dibersihkan setelah audit B2, 2026-11-04). Di UI (26.4), kartu yang bisa dibuatkan aturan menampilkan Allow / Always allow… / Deny, tanpa "Allow for this chat".

* **Blocklist keras** (`approval_policy.hard_block`; daftar hanya-baca di `GET /api/approval-policy`). Perintah dipecah menjadi segmen (pemisah `; | & newline` di luar kutip), awalan seperti `sudo` dilewati, dan pembungkus
  `powershell -Command`, `cmd /c`, `sh -c` diperiksa isinya. Yang diblokir: hapus rekursif (`rm -r`, `del`/`rd` dengan `/s`, `Remove-Item -Recurse`) pada akar drive, `/`, folder pengguna (`~`, `$HOME`, `%USERPROFILE%`, `$env:USERPROFILE`, atau jalurnya), atau folder sistem
  (`C:\Windows`, `Users`, `Program Files`, `ProgramData`); `format X:`, `Format-Volume`; `Clear-Disk`, `Initialize-Disk`, `Remove-Partition`; `mkfs*`; `dd of=/dev/...`; `diskpart`; `cipher /w`; `vssadmin delete shadows`; `bcdedit /delete`; `reg delete HKLM...`; fork bomb;
  `shutdown`, `Restart-Computer`, `Stop-Computer`, `reboot`, `poweroff`, `halt`. Pencocokan hanya pada posisi perintah, jadi teks seperti `echo format C:` atau `git format-patch` tidak ikut terblokir.
  Hapus lewat pipa ikut diblokir bila tahap sebelumnya mendaftar (`Get-ChildItem`, `gci`, `ls`, `dir`, `Get-Item`, `gi`) akar drive atau folder itu secara rekursif, atau tahap hapusnya rekursif (`gci ~ | ri -r`, juga `| % { Remove-Item … }`).
  Batas: pencocokan teks saja. Isi skrip `.ps1`/`.sh` tidak diperiksa; variabel, `cd C:\` lalu pipa tanpa jalur, `find … | xargs rm`, dan `.Delete()` di luar pipa lolos.
* **Aturan regex** (`approval_rules`; pane Settings > Approvals & safety): `tool` = `run_shell` (dicocokkan ke perintah), `file` (path tiap berkas; aturan izinkan butuh SEMUA path cocok, aturan tolak cukup SATU),
  atau `mcp_call` (`server:tool`). Pola dicari (`re.search`) tanpa membedakan huruf besar/kecil, maks 300 karakter, divalidasi saat dibuat. Hanya pengguna yang bisa mengubah aturan (agent tidak punya tool untuk itu).
  Aturan izinkan boleh punya `folder` (migrasi 0080; kosong = di mana saja): `run_shell` cocok hanya bila folder kerja berada di dalamnya, tool berkas hanya bila semua path di dalamnya. Aturan izinkan tidak berlaku untuk perintah shell lebih dari 2000 karakter (bagian yang terpotong tidak ikut diperiksa).
* **Aturan dari kartu izin** (26.2, `approval_rule_card.py`, `POST /api/approvals/{pending_id}/rule`): pemilik mengirim pola glob dan cakupan, server yang menyusun regex. Wildcard shell hanya satu `*` di akhir dan tidak pernah melewati `; & | < > ` $ ( ) { }` atau baris baru. Ditolak: `*` saja, peluncur (`sudo`, `cmd`, `powershell`, `bash`, `iex`, `ssh`, `mshta`, `rundll32`, `runas`, dll.), dot-source `.`, interpreter tanpa skrip/modul tepat sesudahnya, `uv run *`/`npm exec *` tanpa sasaran, `*` pada akar drive, panggilan browser, tulis Google, `move_files` ke luar folder, argumen ber-`secrets`, hard block, perintah merusak, kartu kedaluwarsa atau argumennya berubah.
  `GET /api/approvals/{pending_id}/rule` memberi pratinjau panel "Edit rule" (saran pola, cakupan tersedia, contoh cocok/tidak cocok) tanpa menyimpan apa pun. Cakupan `folder` ("This folder") diturunkan server: `run_shell` = folder kerja perintah; tool berkas = folder kerja percakapan bila semua target di dalamnya, selain itu induk bersama; `mcp_call` hanya `everywhere`.
  `POST` menyimpan aturan lalu menyetujui kartu lewat jalur lanjut giliran yang sama dengan jawaban kartu (SSE). Bila persetujuan gagal, aturan dihapus lagi; kartu yang sudah dijawab = 409 `approval_already_answered`. Audit `approvals:rule`. Rute ini tidak ada di allowlist remote.
* **Izin sesi** ("Allow for this chat", disimpan di memori proses, hilang saat aplikasi ditutup atau lewat `DELETE /api/approval-session`): per percakapan. Tool berkas (`write_file`/`edit`/`apply_patch`) satu keluarga;
  `run_shell` = folder kerja dan perintah yang sama persis; `mcp_call` = `server:tool`. Tidak pernah melewati blocklist atau aturan tolak.
* **Batas waktu kartu**: `timeout_minutes` (bawaan 10, 1-1440, `PUT /api/approval-policy/settings`). Kartu mencatat `asked_at`; jawaban setuju yang datang lebih lambat dari batas ditolak (`approval_expired`, audit `denied` dengan
  alasan timeout) dan tidak ada yang dijalankan. Kartu lama tanpa `asked_at` tidak kedaluwarsa.
* **Argumen dikunci (26.1)**: saat kartu dibuat, sidik SHA-256 nama tool dan argumen (`args_sha`) disimpan bersama kartu. Persetujuan yang argumennya tidak lagi cocok, atau kartu tanpa sidik (termasuk kartu yang masih menunggu saat
  aplikasi diperbarui), ditolak (`hook_changed_after_approval`, audit `blocked`), tidak ada yang dijalankan dan tidak ada izin sesi yang diberikan. Sidik tidak berkunci: tidak melindungi dari proses yang menulis langsung ke `works.db`.

### Melihat gambar (15.2-b)
* Tool `view_image` (tingkat baca) menerima TEPAT satu dari `path` (folder yang diizinkan, `resolve_path` mode baca) atau `attachment` (`file_id` lampiran gambar di percakapan ini yang belum kedaluwarsa). Jenis ditentukan dari isi berkas (png, jpeg, gif, webp); svg dan lainnya `not_an_image`; maks 3 MB (`too_large`). Gambar menyusul sebagai part inline lewat jalur yang sama dengan gambar hasil MCP (15.2-a); byte gambar tidak ada di hasil tool tersimpan atau audit.
* Peran `vision` (`provider_router.apply_turn_role_async`): giliran dengan lampiran `image/*` memakai model peran `vision` bila rutenya ada; selain itu peran `agent_step` seperti sebelumnya.

### Text to speech (15.2-e) & Speech to text (27.4–27.5)
* Tool `text_to_speech {text, voice?}` (tingkat baca, tanpa kartu; memakai kuota Gemini seperti `generate_image`): maks 5.000 karakter, `voice` nama suara bawaan Gemini (default `Kore`). Memanggil `generate_speech` (WAV 24 kHz mono), menyimpan ke `files/ai-generated/<percakapan>/<uuid>.wav` (incognito: `ai-generated/incognito/`, dibersihkan `purge_incognito_images`), dan mengembalikan hasil ringkas; kunci internal `__artifact__` dipindahkan loop agent menjadi event `__artifact__` bertipe `audio` (`schemas.AudioArtifact`: `storage_path` wajib `ai-generated/<id>/<uuid>.wav`, `text` transkrip, `duration_seconds`, `voice`).
* UI: `ChatArtifactAudio` mengunduh berkas lewat API dengan token sesi (seperti gambar AI) dan memutar dari object URL; transkrip bisa dibuka. Artifact ikut disimpan di pesan sehingga pemutar tetap ada setelah muat ulang.
* Maks 5 klip per tugas (`tts_limit`, audit `blocked`). Audit `text_to_speech`: `allowed`/`failed` dengan jumlah karakter, durasi, dan suara (isi teks tidak dicatat). Layanan gagal -> `tts_unavailable` tanpa artifact.
* **Input suara STT (`POST /api/stt`, 27.4–27.5, bukan tool agent):** endpoint lokal (`LocalAccessMiddleware`, ditolak `403` dari `web-remote`, batas laju 20 permintaan/menit) yang menerima rekaman `audio/webm` atau `audio/ogg` (maks 5 MB, maks 120 detik) dari `MediaRecorder` UI (`chat-composer.tsx`) dan mentranskripsikannya lewat Gemini Flash (`gemini-3.5-flash-lite`) melalui `provider_router` + `key_pool` tanpa tools. Audio hanya diproses di memori (tidak ditulis ke disk, DB, log, maupun `audit_log`; klien langsung mengosongkan potongan dan mematikan track mikrofon setelah kirim). Izin `"media"` di Electron dibatasi ke origin tepercaya (`apps/desktop/src/permissions.mjs`). Rincian audit: [docs/design/audit-fase-27.md](../../../docs/design/audit-fase-27.md).

### Web extract (15.2-c, `web_extract.py`)
* Tool `web_extract {url}` (tingkat baca, tanpa kartu, seperti `web_search`): halaman web publik -> teks. HTML lewat `trafilatura` (cadangan: teks tampak lxml), PDF lewat `pypdf` (maks 200 halaman), `text/*` apa adanya; tipe lain `unsupported_type`. Hasil: `title`, `final_url`, `text`, `total_chars`, `truncated`; ditandai tidak tepercaya.
* **Pagar SSRF:** hanya http/https port 80/443 tanpa kredensial atau karakter kontrol (URL <= 2.000 karakter); host di-resolve sekali per hop dan SEMUA alamat harus publik (`ipaddress.is_global`; IPv4-mapped IPv6 dinilai sebagai IPv4; loopback, privat, link-local `169.254.x`, CGNAT `100.64/10`, dokumentasi, multicast, reserved ditolak); sambungan dipin ke alamat tervalidasi (SNI dan Host tetap nama asli) sehingga tidak ada jendela DNS rebinding; redirect diikuti manual maks 5 dan tiap hop diperiksa ulang termasuk skema; proxy lingkungan diabaikan.
* **Batas PLAN 3.4:** unduhan 10 MB (setelah dekompresi), 30 detik total, teks 100.000 karakter.
* Audit `web_extract`: `allowed` / `blocked` (alamat/skema/port ditolak) / `failed`, hanya mencatat host (query dan path tidak disimpan karena bisa membawa token).
* **Risiko yang tersisa:** URL adalah kanal keluar. Halaman berisi injeksi bisa membuat model memanggil URL penyerang dengan data di query. Kontrolnya: hasil ditandai tidak tepercaya, deskripsi tool melarang data pribadi di URL, dan semua panggilan terlihat di audit. Sama seperti `web_search`.
* Dependensi baru (terkunci ber-hash di `requirements.lock`): `trafilatura` 2.0.0 + 10 paket (babel, courlan, dateparser, htmldate, justext, lxml-html-clean, python-dateutil, pytz, regex, tld); lisensi di `THIRD_PARTY_NOTICES.md`.

### Output shell panjang (15.1-j, `shell_output.py`)
* Bila stdout + stderr `run_shell` lebih dari 8.000 karakter (PLAN 3.4), hasil ke model berisi `summarized: true`, `summary` (model peran `light`, output diperlakukan sebagai data tak tepercaya; cadangan bila tanpa model atau gagal: 2.000 karakter awal + 2.000 akhir), `output_id`, `full_output_chars`, dan `exit_code`; `stdout`/`stderr` tidak ikut.
* Salinan utuh (sudah disensor rahasianya, lihat 15.1-i) disimpan di `files/shell-output/<id>.txt` dan dibuang setelah 30 hari. Berkas pendamping `<id>.owner` mencatat percakapan asalnya; tool `read_shell_output` hanya membuka output dari percakapan yang sama (output lama tanpa catatan itu hanya terbaca dari desktop; 21.9-1, R-07). Dibuka lewat tool `read_shell_output` (tingkat baca, maks 20.000 karakter per panggilan, lanjutkan dari `next_offset`) atau `GET /api/shell-output/{output_id}`. Audit `run_shell` mencatat `summarized`.
* Gagal menyimpan = output dikembalikan apa adanya (tidak kehilangan data). Output proses latar tidak diringkas (punya `process_manage output`).


### Rahasia untuk shell (15.1-i)
* `run_shell` menerima `secrets: ["secret:nama", ...]` (maks 8). Tiap rahasia GUI (`secret_store`) menjadi variabel lingkungan proses bernama `NAMA` (huruf besar); nilainya dibaca baru saat eksekusi, sehingga tidak pernah ada di argumen kartu, audit, atau state jeda. Kartu hanya menampilkan nama variabel.
* Ditolak tanpa kartu: bentuk salah atau lebih dari 8 (`invalid_arguments`), rahasia tidak ada (`secret_not_found`), nama yang akan menimpa variabel sistem seperti `path`, `home`, `python*`, `ld_*` (`secret_name_reserved`), nilai < 4 karakter karena tidak bisa disensor aman (`secret_too_short`).
* Nilai disensor (`secret_redaction.redact_values`: mentah, URL-encoded, base64, JSON-escaped) dari stdout, stderr, dan keluaran proses latar; berlaku walau redaksi heuristik dimatikan.
* Penggunaan `secrets` selalu lewat kartu: aturan izinkan, izin sesi (tidak diingat), dan smart approval dilewati; blocklist dan aturan tolak tetap menang. Docker menerima nilai lewat `--env-file` sementara.

### Kartu berkas setelah `run_shell` (25c.7)
* Berkas baru yang dibuat perintah foreground di folder kerja (hasil pindai yang sama dengan pencatat Roll back: kedalaman <= 2, tanpa folder dependensi dan tautan) disalin ke `ai-generated/` dan dikirim sebagai artifact `file`, satu per berkas, seperti `write_file`. Hasil tool membawa kunci internal `__artifact__` (satu dict atau daftar dict) yang dibuang loop agent sebelum ke model.
* Syarat per berkas: perintah selesai bersih (`exit_code` 0, tanpa timeout), tanpa `secrets`, jalur nyata (setelah symlink/junction diselesaikan) tetap di dalam folder kerja, bukan tautan, lolos izin `read`, <= `MAX_UPLOAD_FILE_MB` (10), ekstensi bukan berkas yang langsung dieksekusi OS (`exe`, `dll`, `bat`, `cmd`, `com`, `msi`, `scr`, `ps1`, `vbs`, `lnk`). Maks `MAX_FILES_PER_MESSAGE` (20) kartu per panggilan. Berkas yang dilewati tidak menggagalkan `run_shell`.
* Kegagalan pembuatan kartu (`write_file` dan `run_shell`) dicatat di log tingkat warning hanya dengan jenis galat; tanpa nama atau isi berkas.

### Proses latar (15.1-h, `process_manager.py`)
* `run_shell` menerima `background: true`: lewat kartu persetujuan dan kebijakan yang sama (blocklist, aturan, izin sesi, smart approval), lalu proses dimulai di latar dan hasilnya langsung `{process_id, status: "running"}`. Hanya executor `host` (Docker -> `background_unsupported`).
* Tool `process_manage` (tingkat baca, hanya untuk proses yang dimulai aplikasi ini): `list`, `status`, `output` (ekor buffer 1 MB; byte lama yang dibuang dihitung di `dropped_bytes`), `wait` (maks 60 dtk), `stop` (dicatat di audit). Keluarannya data tidak tepercaya.
* Batas PLAN 3.4: maks 4 proses berjalan bersamaan (`too_many_processes`), buffer 1 MB per proses. Stderr digabung ke stdout.
* Proses yang selesai sendiri membuat notifikasi `completed`/`failed` (kanal `history` dan `desktop`). `stop` dan penutupan aplikasi (`stop_all` di shutdown) menghentikan seluruh pohon proses; di Windows lewat Job Object `KILL_ON_JOB_CLOSE` supaya keturunan yang lahir terlambat ikut mati.

### Checkpoint berkas (15.1-d)
Sebelum `write_file`, `edit`, `apply_patch`, dan `run_shell` benar-benar dieksekusi (setelah pengguna menyetujui, setelah izin jalur diperiksa ulang), berkas target disalin ke
`files/checkpoints/<2 hex>/<sha256>` dan satu baris `checkpoints` per berkas dicatat (`tool`, `path`, `existed`, `blob_hash`, `size`, `conversation_id`, `task_id`, `channel`). Berkas dengan isi sama berbagi satu blob.
* **Target:** `write_file` = berkas tujuan (`existed` = 0 bila belum ada, agar rollback dapat menghapusnya); `edit`/`apply_patch` = tiap berkas yang isinya berubah; `run_shell` = berkas yang SUDAH ADA dan disebut
  dalam perintah (token relatif terhadap `cwd` atau absolut) di dalam folder izin mana pun. Itu tebakan terbaik: shell dapat mengubah berkas yang tidak disebutnya dan berkas baru yang dibuatnya tidak dicatat,
  jadi efek shell tidak dijanjikan dapat dibatalkan seluruhnya (label di UI rollback, 15.1-e). Berkas di luar folder izin tidak pernah disalin.
* **Gagal = batal:** bila checkpoint tidak bisa dibuat (disk penuh, izin, DB) tindakan dibatalkan dengan galat `checkpoint_failed`, audit `failed`, dan berkas tidak diubah.
* **Retensi (PLAN 3.4):** 30 hari atau total blob 2 GB, yang lebih dulu (baris tertua dihapus lebih dulu). Dijalankan oleh `store.retention.run_all` (saat aplikasi mulai, tiap hari, dan `POST /api/maintenance/prune`),
  hasilnya di kunci `checkpoints` (`rows`, `blobs`). Blob tanpa baris dihapus; blob yang baru dibuat (< 10 menit) dibiarkan agar tidak bersaing dengan snapshot yang sedang berjalan. Berkas lebih besar dari 2 GB
  dicatat tanpa salinan (`blob_hash` kosong). Nilai 30 hari dan 2 GB tetap (belum ada pengaturan di Settings).
* Checkpoint tidak ikut backup database (blob ada di `files/`).

### Rollback giliran (15.1-e, `rollback.py`, `routers/checkpoints.py`)
Giliran = satu `task_id`; berkas yang diubah beberapa kali dalam satu giliran dipulihkan ke checkpoint PALING AWAL. `restore` memeriksa ulang izin (folder `readwrite` yang masih diizinkan, bukan jalur
terlindungi), menyimpan keadaan sekarang sebagai checkpoint `tool = "rollback"` (satu `task_id` `rollback:<acak>` per permintaan, jadi rollback tampil sebagai giliran sendiri dan bisa diurungkan), lalu menulis
blob lewat berkas sementara + `os.replace` (berkas yang `existed = 0` dihapus). Berkas yang dilewati dilaporkan dengan alasan: `folder_not_allowed`, `no_copy` (lebih besar dari kuota), `blob_missing` (dipangkas
retensi), `checkpoint_failed`, `not_a_file`, `write_failed`, `not_found`. Setiap pemulihan dicatat di `audit_log` (`tool` = `rollback`, aktor `user`). Efek `run_shell` yang tidak dicatat (berkas tidak disebut
dalam perintah, atau di luar folder izin) tidak dapat dipulihkan.

### `search_files` (15.1-b)
Argumen: `path` (folder awal, wajib, harus di folder izin dengan akses baca), `query` (teks, tanpa membedakan huruf besar/kecil; literal, bukan regex), `name` (pola nama berkas
glob, mis. `*.py`, menyaring berkas yang diperiksa) dan `in` (`both` bawaan, `names`, atau `content`). Minimal `query` atau `name` harus diisi; `name` tanpa `query` = daftar berkas yang
cocok. Hasil: `results` berisi `{path, match: "name"}` atau `{path, match: "content", line, text}` (teks baris dipotong 200 karakter), `truncated`, `scanned_files`, `skipped_large`.
Batas (PLAN 3.4): paling banyak 200 hasil (pencarian berhenti begitu penuh dan `truncated` = true; `skipped_large` hanya menghitung berkas yang sempat dikunjungi), berkas lebih dari
1 MB dan berkas biner tidak dipindai. Folder `.git`, `node_modules`, `__pycache__`, `.venv`, `venv` dilewati; pintasan (symlink) berkas yang menunjuk ke luar folder izin tidak
diikuti, dan pintasan folder tidak ditelusuri. Jalur di luar folder izin ditolak (`permission_denied`) dan dicatat `blocked` di `audit_log`. Audit `allowed` hanya memuat jumlah hasil,
jumlah berkas dipindai, dan panjang query (bukan teks query atau isi berkas).

Tool ditawarkan ke model hanya bila minimal satu folder sudah diizinkan dan percakapan bukan incognito/side chat.

### Daftar tugas `todo` (15.5-a, `tools_todo.py`)
Tool `todo` mencatat langkah kerja tugas panjang; seluruh daftar dikirim ulang tiap pembaruan (maks 20 butir, teks maks 200 karakter, paling banyak satu `in_progress`, rahasia disamarkan) dan disimpan satu per percakapan (`todo_lists`). UI membacanya lewat `GET /api/conversations/{id}/todo` dan menampilkan kartu Progress (diperbarui tiap 2 detik selama agent bekerja). Tingkat izin `write` otomatis tanpa kartu persetujuan karena hanya catatan kemajuan: tidak menjalankan apa pun dan tidak memberi izin. Tidak tersedia di incognito/side chat, dan **tidak untuk subagent**: tidak ada di `STATIC_TOOLS` sehingga tidak bisa dipilih (terdaftar di `NOT_SELECTABLE`), dan panggilan dari konteks subagent ditolak.

### `/goal`: tujuan lintas giliran (15.5-b, `goal.py`)
`/goal <tujuan>` di composer menyimpan satu tujuan per percakapan; `/goal` menampilkan status dan `/goal clear` menghapusnya. Selama aktif, blok `TUJUAN AKTIF` masuk system prompt. Tiap giliran selesai, hakim peran `light` (suhu 0, transkrip dipotong, disamarkan, ditandai data tidak tepercaya) memutuskan: `done`, `continue` (UI mengirim satu giliran lanjutan lewat jalur kirim biasa, jadi tiap tool tetap lewat kartu persetujuan), `stopped` (30 langkah atau anggaran 200.000 token tercapai; token dari laporan provider, atau perkiraan ~4 karakter per token), atau `paused` (hakim tidak tersedia: berhenti, tidak mengulang). Giliran yang menunggu jawaban pengguna (`ask_user_question`) membuat fase `waiting` dan tidak dilanjutkan otomatis sampai dijawab. Kartu Goal di atas composer menampilkan teks, fase, dan langkah, dan tombol X menghentikan. Penggerak lanjutan ada di UI (`ChatGoalBar`), jadi tujuan hanya berjalan selama chat terbuka; menjalankan di latar adalah 15.5-f. Pesan pengguna biasa di tengah tujuan tetap dihitung sebagai satu langkah. Tujuan tidak mengubah izin apa pun.

### `schedule_manage`: kelola tugas terjadwal (15.5-c, `tools_schedule.py`)
Agent bisa melihat dan mengelola tugas terjadwal pengguna. `list` (opsional `status`) dan `get` (satu tugas + 5 eksekusi terakhir) langsung jalan dan hasilnya ditandai data tidak tepercaya (instruksi tugas dipotong 300 karakter). `pause`, `resume`, `run_now`, dan `delete` tidak pernah langsung: masuk `tools_local.request_approval` (tingkat `write`) sehingga pengguna melihat kartu persetujuan yang menyebut nama tugas, status, jadwal, dan instruksinya; baru setelah disetujui `tools_schedule.apply` menjalankannya (tugas diperiksa ulang, kartu kedaluwarsa mengikuti batas waktu kartu). Izin sesi tidak pernah diingat untuk tool ini (tiap perubahan bertanya lagi) dan aturan allow tidak berlaku; blocklist/aturan tolak tetap berlaku. `run_now` memakai loop utama scheduler (`Scheduler.bind_loop`), ditolak bila scheduler tidak berjalan atau tugas masih berjalan. Tidak ada pembuatan atau pengubahan jadwal lewat tool ini, dan tidak tersedia untuk subagent maupun incognito.

### Hooks pre/post tool (15.5-h, `tool_hooks.py`)
Skrip lokal milik pemilik yang dipanggil sebelum (`pre_tool`) atau sesudah (`post_tool`) tool apa pun yang lewat dispatcher agentik (agent utama dan subagent), termasuk tool MCP. **Mati bawaan** (sakelar global `hooks_enabled`) dan tiap hook harus **disetujui pemilik** lewat UI/API sesi lokal (Settings > Approvals & safety > Tool hooks); agent tidak punya tool untuk membuat atau menyetujui hook dan rutenya tidak ada di daftar putih remote.

* **Keputusan:** skrip menerima JSON di stdin (`event`, `tool`, `args` disamarkan dari rahasia, `channel`, `conversation_id`, `subagent`; untuk post juga `result`) dan boleh menjawab `{"decision": "block"|"ask", "reason": ...}` atau keluar dengan kode 2 (= block). `block`: tool tidak jalan dan model menerima `blocked_by_hook` beserta alasannya (blok menang atas ask). `ask`: kartu persetujuan dipaksa, yaitu `request_approval` melewati aturan allow, izin sesi, dan smart approval (tool yang punya kartu sendiri: `run_shell`, `write_file`, `edit`, `apply_patch`, MCP non-otomatis, aksi tulis `schedule_manage`), atau kartu umum `tool_gate` untuk tool lain (tool baru jalan setelah disetujui; izin sesi tidak pernah diingat). Post hook hanya mencatat.
* **Tidak bisa melonggarkan:** `allow` dan keputusan lain yang tidak dikenal diabaikan; blocklist keras dan aturan tolak tetap menang; hook tidak mengubah argumen; hook yang gagal, kehabisan waktu, atau keluar dengan kode selain 0/2 diabaikan (kebijakan biasa berlaku) dan dicatat.
* **Persetujuan skrip:** saat disetujui, SHA-256 berkas skrip (program dan argumen yang berupa berkas, maks 3) dicatat; berkas yang berubah sesudahnya membuat hook TIDAK dijalankan (`script_changed_since_approval` di audit) sampai disetujui lagi, dan mengubah perintah mencabut persetujuan.
* **Isolasi:** argv tanpa shell, lingkungan minimal (PATH dan variabel sistem; tanpa token atau kunci aplikasi), cwd temp, batas waktu 5 dtk (maks 30), stdout dipotong, maks 3 hook per panggilan, tiap pemanggilan masuk `audit_log` (tool `tool_hook`). Skrip berjalan dengan izin akun pengguna, jadi hanya setujui skrip yang kamu tulis atau periksa. Keterbatasan: hash hanya mencakup berkas yang disebut di argv (maks 3); modul yang diimpor skrip tidak ikut dihash, jadi taruh logika di satu berkas. Tool yang baru meminta kartu belum menjalankan post hook, dan tool yang disetujui lewat kartu bawaannya tidak memicu post hook.

### `send_message`: kirim ke rute percakapan yang berjalan (15.6-c, `tools_send.py`)
Agent dapat mengirim kabar kemajuan, berkas, atau suara ke tempat percakapan itu berasal. **Tidak ada argumen tujuan**: tujuan diturunkan dari `RunContext` (`channel` + `route`, yaitu id principal yang mengawali tugas lewat channel layer; untuk Telegram = ID chat). Argumen lain seperti `chat_id`, `to`, atau `channel` ditolak (`destination_not_allowed`, dicatat `blocked`). Subagent tidak boleh memakainya.

* **Telegram:** chat harus masih ada di daftar putih saat mengirim; teks (maks 3800 karakter, rahasia disamarkan) langsung terkirim lewat gateway yang sedang berjalan (`telegram_gateway.ACTIVE_SERVICE`, dipanggil dari thread tool lewat loop gateway); `speech` (maks 1200 karakter) disintesis dan dikirim seperti balasan suara (15.6-b).
* **Berkas** (Telegram saja): `file_path` harus di folder yang diizinkan, berkas biasa (bukan symlink/junction), bukan berkas rahasia (`permissions.is_secret_filename`), 1 byte sampai 10 MB. Karena berkas meninggalkan komputer lewat pihak ketiga, SELALU lewat kartu persetujuan (tingkat `network`) yang menyebut berkas dan tujuannya; izin sesi tidak pernah diingat. Tujuan dikunci saat kartu dibuat (bukan saat dijawab, yang bisa dari kanal lain) dan diperiksa lagi terhadap daftar putih saat mengirim; berkas diperiksa ulang saat eksekusi.
* **Kanal lain** (desktop, web-remote, jadwal, webhook): teks menjadi notifikasi aplikasi (riwayat + desktop); berkas dan suara dijawab `not_supported_here`.
* Maks 5 pesan per tugas; setiap pengiriman dan penolakan tercatat di `audit_log` (`send_message`, tanpa isi berkas).

### Alur persetujuan (memakai ulang jeda `ask_user_question`)
1. Model memanggil `write_file`/`run_shell` -> dispatcher memeriksa jalur dan kebijakan, mencatat `asked`, lalu loop agent berhenti dengan kartu
   `ask_user_question` (`kind: approval`, header "Approval"; jenis kartu dikenali dari `kind`, bukan header: opsi `approve` / `approve_session` / `deny`). Panggilan lain di giliran yang sama dijawab `deferred`.
2. State jeda membawa `approval` (`tool`, `args`, `slot`, `results`); `resume_guard` memvalidasinya (tool hanya `write_file`/`edit`/`apply_patch`/`run_shell`/`mcp_call`, serta `request_secret` untuk kartu rahasia 26.3 dan `request_connection` untuk kartu Connect 26c.1; slot kosong).
3. Jawaban `approve` atau label `Allow once`/`Setujui` (tepat itu; teks bebas atau jawaban lain = tolak) -> `run_approval` memeriksa ulang jalur lalu mengeksekusi, mencatat
   `approved` (aktor `user`) dan `executed`/`failed`; hasilnya masuk slot dan model melanjutkan. `Tolak` -> hasil `denied_by_user`.
4. Kartu ini bisa dijawab dari kanal mana pun lewat `ChannelLayer.pending_approval/answer_approval`: Telegram memakai tombol inline (Fase 10), sedangkan WhatsApp memakai balasan angka `1`/`2` tanpa opsi izin sesi dengan pola `claim → finalize` (validasi TTL 2 menit dan angka sebelum klaim `_starting`, lewati item `active`, finalisasi sesudah `answer_approval` berhasil, tanpa deny diam-diam; Fase 27.2).

## Mode Full access (31d.1, `work_mode.py`, `tools_local._run_full_access`)

Verdict `full_access` dari `approval_policy.evaluate` (sesudah blocklist, aturan deny, dan jalur) ditangani sebelum semua penurunan ke kartu: aksi dijalankan atau ditolak (`denied_in_full_access`, `audit_unavailable`). Satu-satunya kartu di jalur ini: `browser_manage` `allow_site`, `enable`, `set_mode` (menambah kemampuan menetap). Kartu `secret_file_access` (berkas rahasia) diputuskan sebelum jalur ini, jadi tetap muncul. Ditolak: jalur di luar folder, hook yang meminta konfirmasi, dan, di giliran yang sudah membaca isi luar, kirim pesan, shell, kode, `coding_agent`, `vault_fill`, `browser_manage`, serta `mcp_call` bukan baca-saja. Isi luar ditandai dua tingkat: tanda kuat (web, browser, penyaring kanal, webhook) berlaku seperti di bawah; tanda lemah `ext:` (hasil tool luar, lampiran, unduhan, subagen) hanya dibaca gerbang Full access lewat `run_context.turn_taint()`. Keputusan dan celah yang diketahui: [ADR 31d](../../../docs/design/adr-31d-full-access.md).

## Data tidak tepercaya (`untrusted.py`, `channel_screening.py`)
Hasil `read_file`, `list_dir`, `search_files`, `run_shell`, dan `web_search` diberi `untrusted_notice` + `source`. Penegakan ada di kode (tool berefek samping selalu
minta persetujuan), bukan di prompt, sehingga instruksi tersembunyi di file/web tidak dapat memicu tindakan tanpa persetujuan.

* **Taint giliran dan penyaring kanal (10.1, 26b.3):** hasil web/browser (`web_search`, `web:*`, `mcp:playwright-browser`) maupun pesan kanal yang ditandai penyaring (`channel_screen:<kanal>:<status>` pada Gmail/Telegram/WhatsApp ketika sakelar `*_screening` dinyalakan) menandai giliran aktif tercemar (`run_context.mark_tainted`, diteruskan lewat `Run.tainted_by` di `RunManager._drive`). Selama giliran tercemar, aturan izinkan, izin sesi, smart approval, mode Auto, dan amplop jadwal dilewati sehingga aksi tulis/exec tetap meminta kartu persetujuan (`tools_local.py`). Hasil penyaring bersih tidak pernah menghapus taint yang sudah ada, dan pesan tidak pernah dibuang otomatis.
* **Persistensi taint lewat jeda dan resume (26b.9b, penutupan S1 [docs/design/audit-fase-26b.md](../../../docs/design/audit-fase-26b.md)):** `save_pending_tool_call` menyimpan `run_context.turn_taint()` (mentah, termasuk `ext:`) ke `pending_tool_calls.state["tainted_by"]` dan `ChannelLayer.start_resume` memulihkannya ke `RunManager.start(..., tainted_by=...)`, sehingga taint penyaring kanal maupun taint web tetap bertahan sesudah kartu dijawab, termasuk pada perpindahan kanal Email → Desktop dan jeda ulang berantai.

## MCP (`mcp_manager.py`, `store/mcp.py`)
* SDK resmi `mcp` 2.3.0 (Python 3.14/Windows teruji); mendukung stdio dan Streamable HTTP, dengan negosiasi versi protokol lama dan baru oleh SDK.
* **Pemasangan butuh persetujuan:** `POST /api/mcp/servers` hanya mendaftar (`pending`); proses baru dijalankan setelah `POST /api/mcp/servers/{id}/approve`
  oleh pengguna. Agent tidak punya tool untuk mendaftar atau menyetujui server. Menolak/menghapus memutus server.
* **Server stdio = eksekusi kode lokal:** environment minimal (`executor.minimal_env`) + hanya variabel yang dirujuk `env_refs` (`{"NAMA": "env:SUMBER"}`);
  kunci API aplikasi tidak pernah diwariskan.
* **Larangan memetakan rahasia Works (15.13-b):** `env_refs` (baik `env:` maupun `secret:`) yang menunjuk rahasia aplikasi (kunci Gemini/Groq/Anthropic/Tavily, token Telegram, token Claude Code, `WORKS_*`; `secret_patterns.denied_ref_reason`) ditolak saat server didaftarkan (`ValueError`/400), dibuang dengan peringatan dari plugin, dan diperiksa lagi saat connect (baris lama: server tidak dijalankan, `error: env_denied` di status). Token pihak ketiga (mis. `GITHUB_TOKEN`) tetap boleh. Ref yang tidak ketemu nilainya menjadi `warnings` di status server (server tetap jalan). Hasil tool disamarkan (`redact_values`) untuk rahasia aplikasi dan nilai env berbau rahasia milik server itu.
* **Pin dan persetujuan ulang (15.9-d, `mcp_pin.py`):** server yang dijalankan lewat `npx`/`uvx` wajib menyebut versi persis (`paket@1.2.3` / `paket==1.2.3`; `latest`, rentang, dan tanpa versi ditolak saat didaftarkan, dan paket plugin yang melanggarnya ditolak). Menyetujui server (`set_status approved`) mem-pin perintah (`pinned_command`, termasuk argumen) dan versi; sambungan pertama sesudahnya mem-pin `tools_hash` (SHA-256 atas `name`+`description`+`inputSchema` semua tool, terurut). Server yang disetujui sebelum fitur ini di-pin saat sambungan pertama. Bila perintah atau hash berbeda pada sambungan berikutnya: `reapproval=1`, server tidak dijalankan atau tool-nya tidak ditawarkan (`error: command_changed` / `tools_changed`), muncul di Inbox ("MCP server changed") dan Settings > Access ("Changed since approval"); menyetujui lagi (`POST /api/mcp/servers/{id}/approve`) menerima keadaan sekarang dan mem-pin ulang. Kembali ke keadaan yang disetujui membersihkan tanda itu sendiri.
* **Sandbox Docker (15.9-d):** `DockerExecutor` hanya menerima citra di `executor.ALLOWED_IMAGES` (`python:3.12-slim`, `node:22-slim`); selain itu `ExecutorError`. Dipakai tool buatan agent, pipeline supervisor, dan `run_skill_script` (lihat `skills.md`).
* **Rahasia per server (15.9-c, `mcp_secrets.py`):** pengguna mengetik nilai satu variabel env untuk satu server stdio lewat `PUT /api/mcp/servers/{id}/env/{var}`; nilainya disimpan di brankas dengan nama `mcp_env_<hash(server:var)>` dan dipetakan ke `env_refs` (`secret:...`). Tidak lewat chat atau model, terikat ke satu server (server lain dengan nama variabel yang sama tidak mendapat nilainya), disuntik hanya ke proses server itu saat spawn, disamarkan di hasil tool (`secret:` selalu disamarkan), dan bisa dicabut kapan saja (`DELETE`, juga ikut terhapus saat server dihapus). Respons hanya status terisi/belum. Larangan 15.13-b (memetakan rahasia APLIKASI) tidak berlaku untuk nama variabel di sini karena yang disimpan adalah nilai milik server itu sendiri yang diketik pengguna. Daftar server (`GET /api/mcp/servers`) membawa `manifest` (perintah, paket+versi, env terisi/belum, peringatan, penilaian katalog bila ada) yang ditampilkan di kartu persetujuan.
* **Dari katalog dan dari berkas konfigurasi (19.2):** Approve item `mcp` di Knowledge > Catalog mendaftarkan server dari definisi yang ditinjau (`trust=ask`, versi dan perintah dipin, `reapproval` bila berubah) lalu menyetujui dan menyambungkannya; ini jalur yang sama dengan pendaftaran manual. `POST /api/mcp/import` (`claude_desktop_config.json` / `.mcp.json`) hanya mendaftarkan server `pending`: tidak ada yang berjalan sebelum disetujui, nilai env literal dibuang, SSE dilewati. Agent tidak punya tool untuk keduanya, dan rutenya tidak ada di allowlist remote.
* Tool dinamai `<server>__<tool>` (karakter selain huruf/angka/garis bawah menjadi `_`, maks 60). Skema tool MCP (JSON Schema) langsung dipakai.
* **Izin:** tool `readOnlyHint` dari server ber-`trust=read` berjalan otomatis; semua selainnya lewat kartu persetujuan (`mcp_call`, tingkat `exec`). Hasil ditandai tidak tepercaya.
* Loop agent sinkron, SDK async: manager memegang event loop di thread `mcp-loop`; tiap server hidup di task sendiri (konteks anyio harus dibuka/ditutup di task yang sama).
* **Gambar (15.2-a):** blok gambar di hasil tool (mis. screenshot Playwright; png/jpeg/webp/gif, base64 sah, maks 3 MB, maks 4 per hasil) diteruskan ke model sebagai part inline di giliran user yang sama, tepat setelah hasil tool. Hasil tool hanya memuat `images_attached`/`images_omitted`; byte gambar dibuang dari event hasil, riwayat, dan audit (kunci internal `__images__`).
* Kegagalan server (crash, timeout 30 dtk) tidak menjatuhkan aplikasi; tool-nya tidak muncul. OAuth untuk server HTTP jarak jauh belum ada.
* Browser (Playwright): tidak dibuat sebagai tool bawaan; dipasang sebagai server MCP (mis. server Playwright MCP) lewat jalur persetujuan di atas.

## Agent coding eksternal (`tools_coding_agent.py`, `external_agents.py`, `worktrees.py`, 15.12)
* Tool `coding_agent` (`start`/`status`/`diff`/`stop`) hanya ditawarkan bila sakelar External agents menyala (**mati bawaan**), ada folder yang diizinkan, bukan di incognito/side chat, dan bukan untuk subagent (`NOT_SELECTABLE`, penjaga di dispatch).
* **`start` selalu lewat kartu persetujuan** (tingkat `exec`): kartu memuat agent dan versi, perintah, repo, cabang/worktree, batas waktu dan anggaran, peringatan "tidak dikurung" (shell dan jaringan tetap terbuka; web dan MCP agent dimatikan), berkas repo yang memengaruhi agent (`CLAUDE.md`, `.claude/settings.json`, `.mcp.json`; pengaturan repo diabaikan `--restricted`), dan prompt yang sudah disamarkan. **Tidak ada "Approve session"**: pilihan itu tidak ditawarkan, `approval_policy.NO_SESSION_TOOLS` mencegahnya diingat dan dievaluasi, aturan allow tidak berlaku (bukan `RULE_TOOLS`), dan smart approval tidak pernah ditanya (bukan `SMART_TOOLS`).
* Kerja di **git worktree baru** (`<repo>/.works-worktrees/<id>`, cabang `works/agent-<id>`); checkout utama tidak disentuh. Git lewat argv langsung tanpa hook; repo dengan perubahan terlacak yang belum disimpan ditolak.
* **Token langganan:** `claude setup-token` dibuat pemilik dan disimpan di `secret_store` (`claude_code_oauth_token`), **satu token bersama dengan penilai**: kebocoran token di host membuka keduanya. Hanya disuntikkan sebagai `CLAUDE_CODE_OAUTH_TOKEN` ke proses anak; lingkungan anak = lingkungan minimal tanpa kunci API (tidak mungkin tertagih lewat API). Pemakaian dihitung ke langganan pemilik. Galat token ditampilkan sebagai "token perlu dibuat ulang".
* **Audit** mencatat agent, repo, worktree, `run_id`, dan **hash prompt** (kartu "asked" juga hanya memuat hash); isi prompt penuh tidak pernah masuk `audit_log` atau `agent_runs` (hanya judul satu baris yang disamarkan).
* Keluaran (ringkasan, diff) selalu `untrusted.mark`; model diminta tidak mengikuti instruksi di dalamnya. Hasil tidak otomatis digabung (kartu terpisah di 15.12-e). Berkas sensitif di diff (`.git/`, `.github/workflows/`, nama rahasia) ditandai `sensitive`.
* Satu agent sekaligus, maks 30 menit (lewat batas = dihentikan, `error_kind=timeout`), `stop` mencatat `cancelled` dan membiarkan worktree, restart mengubah run yang berjalan menjadi `interrupted`. Selesai/gagal menulis satu notifikasi (`history`+`desktop`) dengan `dedupe_key`; notifikasi proses generik dilewati untuk jenis `agent`.
* **Penggabungan (15.12-e):** `coding_agent merge` (run `completed`, belum digabung) selalu lewat kartu **terpisah** yang menampilkan diff (kartu diff yang sama dengan `edit`), cabang tujuan, dan daftar berkas; tanpa izin sesi. Tujuan harus **cabang yang sedang di-checkout** (Works tidak pernah berpindah cabang; HEAD terlepas ditolak) dan repo utama tidak boleh punya perubahan terlacak yang belum disimpan. **Berkas sensitif atau terlindungi** (`.git/`, `.github/workflows/`, nama rahasia, jalur terlindungi Works) menolak seluruh penggabungan sebelum kartu muncul. Diff dihitung ulang saat disetujui dan harus sama (hash) dengan yang ditampilkan. Perubahan agent di-commit di cabang worktree-nya, lalu `git merge --no-ff` (tanpa hook); **konflik tidak dipaksa**: merge dibatalkan dan berkas konflik dilaporkan. Worktree dibiarkan setelah merge. `GET /api/agent-runs/{id}/diff` hanya untuk tinjauan; tidak ada endpoint merge.
* **Pengerasan hasil audit 15.12:** kartu `start` menampilkan tugas utuh (maks 6.000 karakter); kartu `merge` tidak ditawarkan bila diff lebih besar dari kartu atau terpotong, menyebut berkas biner, dan memblokir tautan simbolik/submodul; worktree harus berbagi `--git-common-dir` dengan repo utama; `.git` repo utama (config, hooks, attributes, exclude) disidik-jari sebelum dan sesudah run (berubah → `repo_tampered`, tidak bisa digabung); git berjalan tanpa hook dan `core.fsmonitor`. Uraian lengkap dan risiko sisa: [docs/design/tinjauan-keamanan-15-12.md](../../../docs/design/tinjauan-keamanan-15-12.md).


## Browser asli dan brankas (15.7)
**Browser (`browser_control.py`, `routers/browser.py`).** Mati bawaan. Menyalakannya (Settings > Browser & vault) menjalankan Edge/Chrome dengan profil terpisah
(`<data>/browser-profile`) dan port CDP acak di `127.0.0.1` (dipilih saat start; `WORKS_BROWSER_PORT` menetapkan port tetap), lalu menyambung ulang server MCP `playwright-browser` (plugin Playwright)
dengan `--cdp-endpoint`. Argumen yang di-pin pada server tidak berubah; argumen CDP ditambahkan saat spawn.
| Tindakan | Keputusan |
|---|---|
| Browser mati | Semua tool browser ditolak (`browser_disabled`) |
| Navigasi ke situs di daftar tetap (subdomain ikut), mode `works` | Tanpa kartu |
| Navigasi ke situs lain | Kartu "Open X in the Works browser" (19.10a): **Setujui** (hanya panggilan itu; hasilnya tetap sampai, tetapi aksi berikutnya di situs itu minta kartu lagi) atau **Setujui sesi ini** = izinkan SITUS itu untuk percakapan ini sampai aplikasi ditutup atau browser dimatikan |
| Skema selain http/https (`file:`, `javascript:`, `data:`, `chrome:`) | Ditolak (`about:blank` boleh) |
| Mengetik ke kolom kata sandi lewat `browser_type`/`browser_fill_form` (dari deskripsi elemen atau nama kolom) | Ditolak (`use_vault`): kredensial hanya lewat `vault_fill` |
| `browser_evaluate`, `browser_run_code_unsafe`, `browser_file_upload`, `browser_drop`, `browser_handle_dialog`, `browser_network_request` (bisa membaca isi permintaan) | Selalu kartu |
| Aksi lain mode `works` (klik, ketik, snapshot, ...) | Tanpa kartu bila halaman terbuka ada di situs yang diizinkan atau kosong; selain itu kartu (dengan izin situs per percakapan) |
| Mode `personal` (profil harian, 19.10b): membaca (snapshot, screenshot, console, daftar tab) | Tanpa kartu hanya di halaman yang diizinkan |
| Mode `personal`: SEMUA yang mengubah halaman (navigasi, klik, ketik, formulir, tombol, seret, tab baru/tutup/pilih, tool yang belum dikenal) | Selalu kartu, juga di situs yang diizinkan; tanpa izin sesi |
| Hasil tool yang memuat halaman di situs tidak diizinkan (tautan, pengalihan) | Hasil diganti `site_not_allowed`, browser kembali ke `about:blank` (kartu yang disetujui hanya membebaskan panggilannya sendiri) |
`--allowed-origins` Playwright tidak dipakai: dokumentasinya menyatakan itu bukan batas keamanan dan tidak menjangkau pengalihan.

**Izin sesi browser selalu per situs (19.10a).** Sebelumnya "Setujui sesi ini" pada kartu buka situs menyimpan kunci per tool (`mcp:playwright-browser:browser_navigate`) sehingga SEMUA situs di percakapan itu terbuka tanpa kartu, dan aturan izinkan seperti `playwright-browser:.*` ikut melewati kartu. Sekarang untuk server browser aturan izinkan dan izin per tool tidak berlaku (`approval_policy.evaluate` selalu `ask`; aturan tolak tetap menang); izin sesi hanya berupa kunci `browser-site:<situs>` per percakapan (`approval_policy.grant_browser_host`), hanya ditawarkan di kartu yang aman (`browser_control.grant_host_for`: bukan tool berbahaya, bukan aksi yang mengubah di mode `personal`), dan jawaban "sesi" yang dipalsukan pada kartu yang tidak menawarkannya tidak memberi apa pun. Menyetujui klik/ketik di halaman yang belum diizinkan tidak lagi mengosongkan hasilnya sendiri.

**Mode `personal`: browser harian lewat Playwright Extension (19.10b).** Server MCP dijalankan dengan `--extension --browser <msedge|chrome>` (+ `--profile-dir-name` bila diisi); `@playwright/mcp@0.0.83` yang sudah dipin mendukungnya, jadi tidak ada kenaikan versi. Ekstensi resmi Microsoft "Playwright Extension" di browser harian pengguna menerima perintah lewat relay lokal (`chrome.debugger`); agent bekerja di grup tab miliknya sendiri. Janji yang diuji: Works **tidak** menjalankan atau menutup browser harian, **tidak** membuka port debugging di profil itu (Chrome 136+ mengabaikannya di profil bawaan), **tidak** menyalin profil, dan **tidak** membaca cookie. Ganti ke mode ini menutup browser Works; kembali ke `works` menjalankannya lagi.
* **Kanal:** hanya desktop dan Telegram (`browser_control.PERSONAL_CHANNELS`). Web-remote, webhook, dan jadwal ditolak (`personal_channel_not_allowed`), jadi tugas terjadwal yang butuh browser memakai mode `works`. Kartu browser dari Telegram hanya diizinkan di mode `personal` (kebijakan Telegram untuk MCP tetap menolak di mode `works`); jawaban lewat tombol seperti kartu lain.
* **Privasi:** percakapan yang membaca browser harian ditandai pribadi (`browser_private_conversations`, 200 terakhir, tahan restart) dan dilewati `memory_extract` (per giliran dan flush kompaksi) serta `learning.review_after_turn`. Screenshot hanya part inline untuk model (`__images__`), tidak pernah masuk riwayat pesan. Hasil tool tetap ditandai data tidak tepercaya.
* **Token ekstensi (opsional):** tanpa token, browser meminta izin pada setiap sambungan baru. Token disimpan sebagai rahasia server (`PUT /api/browser/extension-token`) dan disuntik sebagai `PLAYWRIGHT_MCP_EXTENSION_TOKEN` lewat `env_refs`; tidak pernah dikembalikan, dicatat, atau dikirim ke model.
* **Status ekstensi** (`unknown`/`connected`/`missing`) dibaca dari hasil tool terakhir; `missing` menampilkan langkah pemasangan.

**Server MCP dari katalog tidak mempercayai anotasi sendiri (20.2).** Untuk server yang cocok PERSIS dengan item `kind=mcp` di `catalog/curated.json` (id, perintah, argumen, url), tool hanya jalan tanpa kartu bila ada di `read_tools` (daftar baca yang ditinjau, ikut dalam hash item) DAN pemilik menandai server `trust=read`; anotasi `readOnlyHint` dari server diabaikan (`curated_catalog.reviewed_read_tools`, dipakai `mcp_manager._rebuild_registry`). Item katalog tanpa `read_tools` berarti semua tool lewat kartu. Server buatan sendiri, atau yang perintahnya berbeda dari manifes, tetap mengikuti aturan lama (keputusan pemilik). `read_tools` Google dijaga sama dengan `approval_policy.GOOGLE_READ_TOOLS` oleh tes.

**Kemampuan diri: `capabilities_overview` (hanya baca, hanya model utama).** Agar pengguna bisa bertanya langsung kepada model "pekerjaan ini butuh subagen/tool/skill seperti apa, dan apa yang belum ada?", tool ini mengembalikan gambaran terstruktur saat ini: `tools` (tool yang butuh kartu, tingkat izin, tool yang boleh dipakai subagen beserta fungsinya, dan yang terkunci beserta alasannya), `skills` (terpasang, aktif/tidak, prasyarat kurang), `mcp` (id, status, tersambung, jumlah tool; tanpa perintah, url, atau env), `plugins`, `subagents` (batas paralel, per tugas, per panggilan, batas token, dan profil beserta tool, skill, batas waktu, peringatannya), `catalog` (item rekomendasi yang BELUM terpasang, dibingkai sebagai saran karena hanya pengguna yang bisa memasang), dan `rules` (ringkasan aturan izin). Parameter `section` memilih satu bagian. Teks dari pihak ketiga dipotong 140 karakter dan hasilnya ditandai tidak tepercaya; tidak menulis apa pun; subagen ditolak (`not_available`); tool ini dikunci untuk subagen di `tool_registry`. Model tetap tidak bisa memasang atau menyetujui apa pun.

**Google Workspace MCP (19.7).** Item katalog `google-workspace` (`workspace-mcp==2.2.1`, tier `core`, stdio, dipin ke commit `0801afb`) dipasang lewat Knowledge > Catalog > Recommended dan menunggu persetujuan seperti MCP lain. Klien OAuth Google milik pemilik masuk sebagai rahasia server (`GOOGLE_OAUTH_CLIENT_ID`/`GOOGLE_OAUTH_CLIENT_SECRET`, `env_refs`), tidak pernah ke model atau log. **Aturan kartu di kode** (`approval_policy.is_google_write`, `GOOGLE_READ_TOOLS`): hanya daftar baca eksplisit yang mengikuti perilaku MCP biasa; semua tool lain di server `google-workspace` (kirim email atau draf, tulis kalender, bagikan atau ubah Drive, ubah dokumen, `manage_*`/`batch_*`, dan tool yang belum dikenal) SELALU kartu: anotasi `readOnlyHint` server tidak dipercaya, aturan allow dan izin sesi tidak berlaku (kartu tanpa opsi "Setujui sesi ini"), dan Auto, amplop jadwal, serta smart approval memang tidak mencakup `mcp_call`. Aturan tolak dan blocklist tetap menang. Token Google yang dikelola `workspace-mcp` disimpan sebagai berkas JSON teks polos di folder kredensial bawaannya (`~/.google_workspace_mcp/credentials`); ini risiko yang diterima ADR-19.6a. Folder itu belum dialihkan ke data Works (pengalihan membutuhkan env non-rahasia per mesin; dicatat sebagai pekerjaan lanjutan).

**Mengatur browser lewat chat: `browser_manage` (19.10a, `tools_browser.py`).** `status` (baca) langsung jalan dan tidak membocorkan port atau jalur. `enable`, `disable`, `set_mode` (`works`/`personal`), `allow_site`, dan `forget_site` SELALU kartu (tanpa izin sesi, tanpa aturan allow, tidak pernah otomatis di Auto, amplop jadwal, atau smart approval; diblokir di mode Plan; tidak untuk subagen); permintaan yang tidak mengubah apa pun (sudah menyala, situs sudah ada) dijawab tanpa kartu. Setelah disetujui, `browser_control.apply_settings` yang bekerja, jalur yang sama dengan Settings > Browser & vault (mulai browser, tunggu siap, sambung ulang server MCP, kembalikan bila gagal, audit). Membuka situs tidak perlu mendaftarkannya dulu: agent memanggil tool browser dan pemilik menjawab kartu situs. `set_mode personal` hanya dari desktop dan Telegram, dan kartunya menyebut janji di atas.

**Brankas (`vault.py`, `tools_vault.py`, `routers/vault.py`).** Entri = nama + satu domain + nilai terenkripsi dengan master key rahasia (Credential Manager);
tabel `vault_entries` terpisah dari `secrets` sehingga tidak bisa dirujuk `secret:` oleh MCP/plugin. API tidak pernah mengembalikan nilai.
* `vault_list` memberi nama dan domain saja. `vault_fill(name, element, target)` SELALU lewat kartu (tidak ada izin sesi, tidak ada aturan allow, tidak ada tombol sesi);
  saat disetujui, alamat halaman terbuka dibaca ulang dari browser (`browser_tabs`) dan harus berada di domain entri (https; http hanya `localhost`/`127.0.0.1`), lalu
  Works memanggil `browser_type` sendiri. Hasil panggilan itu dibuang; yang kembali ke model hanya `{ok, filled, site}`.
* Nilai brankas ditambahkan ke daftar penyamaran semua hasil server MCP (`mcp_manager._redaction_values`), sehingga snapshot yang mengulang isi kolom tidak membocorkannya.
* Tool hanya ditawarkan bila browser menyala dan brankas berisi entri; tidak di incognito dan tidak untuk subagent.
* Penyimpangan dari rencana: tidak memakai paket `keyring`; nilai dienkripsi dengan master key `secret_store` yang sudah tersimpan di Windows Credential Manager (tanpa dependensi baru).

## Panduan fitur: `open` (31e.7a, `tools_open.py`)
Hanya pada profil `lean`. `open(name)` mengembalikan panduan fitur (`agent_context/rules/guides/`), dan untuk kelompok tool
(`tool_registry.FEATURE_TOOLS`) nama tool-nya yang ditawarkan pada giliran itu. Hanya-baca, tanpa kartu, boleh di Plan, tidak untuk
subagen, selalu boleh untuk Bot. Fitur yang tersedia diikat per giliran dari daftar tool yang sudah disaring (Plan, kebijakan Bot,
incognito); panduan artifact tidak ada di Telegram, WhatsApp, dan email. Nama tak dikenal dan fitur yang tidak tersedia dijawab sama
(`unknown_feature`). Sejak 31e.8c2 balasan kelompok tool juga membawa skema tool-nya (`parameters`), supaya bisa dijalankan pada giliran yang
sama lewat `use_tool`; deklarasi tidak berubah di tengah giliran.

## Daftar yang dideklarasikan (31e.8c2, `tools_open.narrow`)
Hanya pada profil `lean`, hanya loop chat utama. Dua daftar dipisah: **boleh** (`run_context.current().offered`, sudah disaring Plan, Bot, kanal,
incognito) dan **dideklarasikan** (yang dikirim ke model). `find` dan `use_tool` memakai daftar boleh. Daftar dideklarasikan = baris boleh yang
termasuk tool inti (`core`), fitur yang disiapkan pemilih kata kunci (pesan pemilik saja), fitur yang pernah di-`open` di percakapan itu (dari
`messages.tool_activity`; incognito tidak menyimpannya), tool milik mode giliran (`mode_shown` dan `render_*`), dan `propose_bot_config` saat
wawancara chat pertama Bot. Tool MCP tidak pernah dideklarasikan. Lanjutan sesudah kartu memakai daftar yang tersimpan (`shown_tools`) diiris
daftar boleh saat itu; kartu lama tanpa daftar itu menerima semuanya. Subagen, profil `classic`, dan mesin CLI tidak berubah.

## Pencarian katalog: `find` (31e.8b, `agent_context/lookup.py`)
Hanya pada profil `lean`. `find(query, limit)` mencari tool sesuai kebutuhan, tool MCP, skill, dan panduan di katalog `agent_context/registry.py`,
yang diturunkan dari daftar tool giliran itu (sudah disaring Bot, mode Plan, incognito, dan kanal). Hasil paling banyak 10 (bawaan 8): nama,
jenis, asal, satu kalimat. Entri terlarang dijawab persis seperti yang tidak ada. Deskripsi pihak ketiga dibersihkan dan hasilnya diberi
penanda data tidak tepercaya. Hanya mencari: tidak menjalankan, memuat, atau mengubah apa pun, dan tidak menghubungi server MCP. Tidak untuk
subagen, selalu boleh untuk Bot. Peringkatnya kata dan padanan Indonesia-Inggris, tanpa kemiripan makna. `find_skill` dan `tool_search`
tetap berjalan sampai 31e.15. `main` menyuntikkan `registry.build` ke `lookup.catalog` supaya `lookup` tidak ikut lingkaran impor.

## Menjalankan tool yang tidak tampil: `use_tool` (31e.8c1, `agent_context/lookup.py`)
Hanya pada profil `lean`. `use_tool(name, arguments)` menjalankan tool bawaan atau MCP yang boleh dipakai pada giliran itu, termasuk MCP di balik
katalog malas. Ia tidak punya jalur izin sendiri: nama dan argumen diurai di loop tool sebelum telemetri, event, kartu, dan dispatch (dan di
dispatcher untuk pemanggil lain), sehingga mode Plan, kebijakan Bot, amplop jadwal, kanal, hook, kartu izin, aturan "selalu izinkan", penanda
sumber luar, batas ulang, dan audit bekerja pada tool sebenarnya. Nama `use_tool` hanya tersisa pada riwayat panggilan model dan part hasilnya
(provider memasangkan lewat nama; kartu menyimpannya sebagai `approval.call_name`).

* Nama tak dikenal, tidak diizinkan, server MCP mati, `use_tool`, `dispatch_action`, dan `ask_user_question` dijawab sama (`tool_unavailable`).
* Argumen kurang atau salah tipe pada tool yang boleh dipakai dijawab dengan skemanya (`invalid_arguments`) tanpa menjalankannya. Yang diperiksa
  hanya tipe dan kunci wajib; nilai tetap diperiksa penangan tool.
* Tidak untuk subagen dan mesin CLI. Daftar "boleh" = `offered` dan deklarasi giliran itu ditambah `registry.reachable`, disuntikkan `main` ke `lookup.reachable`.

## Katalog tool malas (15.8-b)
Bila tool MCP yang tersedia melebihi 40 (`WORKS_LAZY_TOOLS_THRESHOLD`), model tidak menerima puluhan deklarasi MCP; ia melihat tiga tool: `tool_search(query)` (nama dan deskripsi singkat),
`tool_describe(name)` (skema dan apakah butuh persetujuan), dan `dispatch_action(name, arguments)`. Hasil pencarian/deskripsi ditandai tidak tepercaya (deskripsi berasal dari server pihak ketiga).
`dispatch_action` TIDAK punya jalur izin sendiri: dispatcher agent memetakannya ke tool aslinya sebelum hook dan izin, sehingga kartu persetujuan, hook `before`/`after`, aturan, dan penyamaran
bekerja persis seperti panggilan langsung; nama yang tidak dikenal atau nama katalog ditolak. Subagent dan GUI tetap melihat tool satu per satu (`full_tool`).


## Akses di luar folder yang diizinkan (Fase 16b)

Bawaan aktif (`GET/PUT /api/outside-access`). Bila agent memakai `list_dir`, `read_file`, `search_files`, `view_image`, `write_file`, `edit`, atau `apply_patch`
pada jalur di luar folder izin (C:, D:, Downloads, dst.), dispatcher TIDAK menolak lagi melainkan menampilkan kartu `outside_access`:

* **Setujui**: hanya operasi itu (jalur-jalurnya) selama satu eksekusi (`permissions.grant_once`).
* **Setujui sesi ini**: folder itu (induk berkas, atau folder yang dibuka) untuk percakapan ini sampai aplikasi ditutup atau `DELETE /api/approval-session` (`permissions.grant_session`).
* **Tolak**: tidak ada yang berjalan.

Tidak pernah bisa (tanpa kartu, apa pun persetujuannya, `permissions.forbidden_reason`): folder sistem dan program (Windows, Program Files, ProgramData, Recycle Bin),
data Works dan kode backend, `.ssh`/`.aws`/`.gnupg`/`.azure`/`.kube`, profil browser (Chrome, Edge, Brave, Firefox), kredensial Windows, dan berkas bernama rahasia
(`.env*`, `*.pem`, `*.key`, ...). Jalur terlindungi (kode supervisor, kebijakan izin) tetap tidak bisa DITULIS. `apply_patch` dengan satu jalur terlarang ditolak seluruhnya.
Checkpoint dan rollback berlaku untuk berkas yang ditulis lewat jalur ini sama seperti di folder izin. Subagen tidak mendapat tool berkas hanya karena fitur ini
(tanpa folder izin mereka tetap tanpa tool berkas). Shell (`run_shell`) tidak berubah: `cwd` harus tetap folder `readwrite`.

### `move_files` (Fase 16b): mengurutkan atau memindah banyak berkas

Satu panggilan berisi rencana `moves: [{from, to}]` (maks 500, hanya berkas). Satu kartu memuat daftar dari -> ke (40 pertama + jumlah sisanya) dan jumlah path di luar
folder izin; menyetujui kartu itu mengizinkan HANYA rencana itu (`grant_once`). Aturan: tidak pernah menimpa (`exists` menolak seluruh rencana), tidak menghapus,
sumber harus berkas yang ada (bukan symlink/junction), dua sumber ke satu tujuan ditolak, satu jalur terlarang menolak seluruh rencana, folder tujuan dibuat otomatis.
Tanpa izin sesi: selalu kartu. Checkpoint (sumber dan tujuan) dibuat bila total ukuran <= 256 MB sehingga `Rollback turn` (juga untuk jalur luar folder yang dulu
disetujui) mengembalikan berkas; di atas itu kartu menyebut "tidak ada salinan untuk rollback". Subagen tidak mendapat tool ini.

## Mode Plan (Fase 18.2)

Mode percakapan `plan` (`PUT /api/conversations/{id}/mode`) = hanya meneliti dan menyusun rencana, TANPA efek samping. Tiga lapis (`plan_mode.py`):

1. **Penawaran:** deklarasi tool berikut tidak dikirim ke model: `write_file`, `edit`, `apply_patch`, `move_files`, `run_shell`, `execute_code`, `coding_agent`, `send_message`, `vault_fill`, `request_secret`, `request_connection`,
   `memory_save`, `propose_skill`/`create_skill`/`update_skill`/`delete_skill`, `create_tool`/`update_tool`/`delete_tool`/`run_tool`, `text_to_speech`, `generate_image`, pengingat tulis,
   dan tool MCP yang bukan hanya-baca di server tepercaya (termasuk browser Works) serta `dispatch_action`. Instruksi sistem menambahkan catatan MODE PLAN.
2. **Dispatcher pusat** (`chat_pipeline/helpers._dispatch_any_tool_call`) menolak bila ada yang lolos: `{"error": "plan_mode_blocked"}`, audit `blocked` (`summary: plan_mode`). Subagen mewarisi mode induk
   (`run_context.conversation_id`), jadi tidak bisa menulis juga.
3. **Eksekusi kartu** (`tools_local._execute_approved`): kartu yang dibuat di Manual tidak berjalan setelah mode diganti ke Plan.

Tetap boleh: `list_dir`, `read_file`, `search_files`, `view_image`, `web_search`, `web_extract`, memori dan sesi (baca), `use_skill`, perhitungan, `schedule_manage` list/get, `delegate`, tool MCP hanya-baca.
Mengganti mode kembali ke `manual` memulihkan semuanya. Kartu Rencana dan persetujuan rencana menyusul di 18.3.

### Kartu rahasia (`request_secret`, Fase 26.3)

`request_secret(name, service, reason)` (`tools_secret.py`) menjeda giliran dengan kartu. Nilai tidak lewat chat: UI mengirimnya langsung ke `POST /api/secrets/requests/{pending_id}` lalu `secret_store`. Model hanya menerima `secret:<name>` atau `cancelled`.

* Hasil ditentukan penanda server (`pending_action_results`); jawaban kartu, termasuk teks bebas, tidak dibaca. Menjawab kartu tanpa mengisi nilai = `cancelled`.
* Nama diambil dari state server. Menimpa nilai yang ada (tersimpan di aplikasi atau di lingkungan) perlu `overwrite: true`.
* Hanya kanal `desktop` dan `web-remote`; kanal lain mendapat galat `secret_needs_desktop` berisi arahan untuk pengguna. Tidak tersedia untuk subagen dan mode Plan.
* Rute isi kartu adalah satu-satunya rute rahasia yang boleh dari halaman remote.
* Hanya ditawarkan ke model utama, dan butuh percakapan. `name` mengikuti `secret_store.NAME_RE` (huruf kecil, angka, garis bawah; maks 64; diawali huruf). `service` (maks 100) dan `reason` (maks 300) diredaksi dan dijadikan satu baris.
* `url` opsional (tautan membuat kunci): hanya `https`, maks 300 karakter, ASCII, host biasa, tanpa kredensial; selain itu dibuang.
* Opsi kartu: Save, atau Replace (merah) bila `secret:<name>` sudah ada, dan Cancel. Kartu tidak kedaluwarsa.
* Galat rute isi: 404 `secret_request_not_found`, 409 `secret_request_closed`, 409 `secret_exists`, 400 `invalid_secret_value`, 503 `secret_not_saved`.
* Penanda server dibersihkan setelah 2 hari: kartu yang diisi tetapi baru dijawab sesudahnya melapor `cancelled`. Audit hanya mencatat nama.

### Kartu Connect (`request_connection`, Fase 26c.1–26c.2, 26c.5)

`request_connection(server, reason)` (`tools_connect.py`) menjeda giliran dengan kartu untuk keempat keadaan: `sign_in`, `missing_env`, `approve`, dan `install`. Hanya menerima argumen `server` (id server terpasang atau id item `kind == "mcp"` di katalog terkurasi) dan `reason`; argumen tambahan ditolak (`invalid_arguments`, audit `blocked`), dan seluruh perintah/URL/host diambil dari data server atau katalog. Tanpa klik pemilik tidak ada perubahan; aksi kartu memakai ulang rute admin (`/advisory`, `/approve`, `/oauth/start`, `PUT /env`) dan katalog (`/recommended/{id}/install`, `/{item_id}/approve`) dengan cek OSV tetap berjalan (`409 package_malware` menolak pemasangan dan resume melapor `failed:package_malware`). Hasil saat resume (`{connected, tools}`, `cancelled`, `failed:<kode>`) dibaca dari status server dan cache OSV, bukan dari jawaban kartu. Hanya agen utama, tidak di mode Plan. Di kanal pesan (`telegram`, `whatsapp`, `email`, Fase 26c.5), hanya keadaan `sign_in` yang diteruskan oleh gateway sebagai tautan OAuth sekali pakai ber-TTL 10 menit (`open_browser=False`, teks ADR §13.3); tautan, `state`, dan token tidak pernah masuk log, audit, DB, atau konteks model. Keadaan lain (`approve`, `install`, `missing_env`) pada kanal pesan serta seluruh keadaan pada `web-remote`/`scheduler`/`webhook` ditolak dengan `connect_needs_desktop`. Audit hanya mencatat server dan keadaan, tidak pernah nilai env atau tautan.

### Kartu Rencana (Fase 18.3)

Di mode Plan agent meneliti lalu memanggil `propose_plan` SATU KALI (`tools_plan.py`; hanya Plan dan agent utama, tidak untuk subagen, tidak di Manual/Auto):
`goal`, `steps` (1-20, tiap langkah `text` plus `paths` dan `commands` opsional), `risks`, `rollback`; teks dibatasi dan rahasia disamarkan. Pengguna melihat kartu "Plan" dengan empat pilihan:

* **Run in Manual**: mode percakapan menjadi `manual` (juga jadi mode terakhir bila dari desktop); agent mengeksekusi langkah, tiap aksi berisiko tetap kartu.
* **Run in Auto**: mode menjadi `auto` (hanya desktop; kanal jauh ditolak dan tetap Plan). Penegakan Auto menyusul di 18.4; sampai itu berperilaku seperti Manual.
* **Revise**: tetap di Plan; teks bebas pengguna dikirim ke agent (`notes`) untuk merevisi lalu memanggil `propose_plan` lagi.
* **Cancel** atau jawaban lain/ganda/kosong: tidak ada yang berjalan, tetap di Plan.

Menyetujui rencana HANYA mengganti mode; tidak memberi izin, tidak menambah aturan, dan aksi di luar langkah tetap tunduk pada aturan mode barunya. Kartu ikut `APPROVAL_TOOLS`
(dapat dilanjutkan setelah restart) tetapi tanpa "Setujui sesi ini". Keputusan dicatat di audit (`propose_plan`, aktor `user`).

## Mode Auto (Fase 18.4)

Mode percakapan `auto` = agent bekerja sendiri HANYA bila semua syarat ini terpenuhi (`auto_mode.allows`, dipanggil dari `tools_local.request_approval` SESUDAH blocklist keras, aturan tolak,
aturan izinkan, dan izin sesi, jadi tidak pernah melonggarkan keputusan mereka). Selain itu hasilnya tetap kartu:

1. Percakapan `auto` dan kanalnya bukan Telegram/web-remote.
2. Tool berkas atau shell: `write_file`, `edit`, `apply_patch`, `move_files`, `run_shell`. MCP, `send_message`, `vault_fill`, `schedule_manage`, pembuatan skill/tool, `execute_code`, `coding_agent`, dan izin luar folder TIDAK pernah otomatis.
3. Tanpa `secrets` dan tanpa hook yang meminta kartu.
4. Semua jalur (juga `cwd` shell) ada di folder izin biasa dengan akses `readwrite` dan tidak terlindungi. Izin luar folder 16b (sekali maupun "Setujui sesi ini") tidak dihitung: tetap kartu (`permissions.inside_allowed`).
5. Shell tanpa kata kerja berisiko atau jaringan (`smart_approval._RISKY`: hapus, pindah, `curl`, `git push`, instal paket, interpreter, dst.).
6. Penyimpanan salinan (checkpoint) siap untuk perubahan berkas (`checkpoints.ready()`); tidak siap = kartu.
7. Penilai risiko (`smart_approval`: bawaan peran `light` menjawab `{"risk": "low"}` persis, atau Gemini Decision `choice` `low` dengan `confidence >= ambang` preset bila `smart_approval_judge = decision`); galat, jawaban lain, atau tanpa model = kartu.

Tidak ada batas jumlah aksi otomatis berturut-turut (keputusan pemilik); anggaran langkah/token tugas dan tombol Stop tetap berlaku. Tiap aksi otomatis dicatat `approved` aktor `system`
dengan `source: mode_auto`. Perubahan pendamping: `move_files` kini ikut aturan izinkan/tolak jenis `file` (sebelumnya tidak ikut) dan ikut dinilai `smart_approval`.

## Mode per jadwal dan per kanal (Fase 18.5)

* **Job terjadwal** punya `mode`: `manual` (bawaan, perilaku lama: berhenti di `needs_approval`), `plan` (job hanya meneliti lalu memanggil `propose_plan`; run berstatus `needs_approval` dengan RENCANA tersimpan
  sebagai hasil run dan notifikasi `needs_approval`; tidak ada efek samping sampai Anda membuka percakapan job dan memilih Run in Manual/Auto), `auto` (aturan Auto 18.4 berlaku pada run itu).
  Mode job menimpa mode percakapan lewat `RunContext.work_mode` (`work_mode.get`). Penulisan jadwal hanya dari desktop (tidak ada di daftar putih remote), jadi Auto pada job selalu dipasang oleh pemilik.
  Jadwal milik Bot dibatasi juga oleh mode Bot (yang paling sempit berlaku), dan tanpa `mode` memakai mode Bot-nya (Full access menjadi Auto). Lihat [security-model.md](../../../docs/security-model.md) bagian batas giliran Bot.
* **Kebijakan per kanal untuk percakapan baru** (`work_mode.apply_channel_policy`): desktop mewarisi mode terakhir; scheduler memakai mode job; kanal lain (Telegram, web-remote, webhook) selalu `manual` dan tidak bisa
  memakai Auto (`AUTO_CHANNELS` = desktop dan scheduler). Perbaikan dari 18.1: pewarisan tidak lagi bergantung pada konteks run yang belum ada saat percakapan dibuat.

## Jadwal dengan izin di depan: amplop izin (Fase 18.5b)

Job terjadwal boleh memakai `write_file`, `edit`, `apply_patch`, `move_files`, dan `run_shell` TANPA kartu di tengah proses, asalkan pemilik menyetujui SEKALI di depan sebuah **amplop**
(`job_envelope.py`; `GET/PUT/DELETE /api/schedule/jobs/{id}/envelope`, `POST .../envelope/approve`; hanya desktop):

```
{"read_folders": [...], "write_folders": [...], "tools": ["list_dir","read_file","search_files","write_file","edit","apply_patch","move_files","run_shell"],
 "shell_patterns": ["^mkdir "], "max_actions": 200}
```

* **Persetujuan terikat isi job:** `hash` = sha256 dari instruksi, jadwal, mode, dan amplop. Pemilik menyetujui hash yang ia lihat (`approve` menolak bila job berubah sejak itu, 409). Mengubah instruksi, jadwal, mode, atau amplop,
  atau mengedit baris DB langsung, membuat amplop tidak aktif sampai disetujui ulang (`load_for_run` mengembalikan None, run berjalan seperti job Manual: berhenti di `needs_approval`).
* **Cakupan:** folder baca (baca saja) dan folder tulis (baca dan tulis) harus folder spesifik yang ada; drive utuh, jalur terlarang (sistem, data Works, kunci, profil browser), dan jalur terlindungi ditolak saat disimpan. Di dalam amplop, akses di luar
  folder izin biasa tidak lagi meminta kartu 16b (`permissions._granted`); sakelar `outside-access` yang dimatikan tetap menutupnya.
* **Shell:** `cwd` harus di folder tulis; SETIAP segmen perintah (`; & | newline`) harus cocok salah satu pola; tanpa pengalihan (`< > ^`), substitusi (`$(`, `${`, backtick), variabel `%X%`, referensi `..`, jalur di luar folder amplop, jaringan, instalasi, interpreter, atau shell (`curl`, `git push`, `pip install`, `python`, `powershell`, ...).
* **Tidak pernah masuk amplop:** MCP, `send_message`, `vault_fill`, `schedule_manage`, pembuatan skill/tool, `execute_code`, `coding_agent`; `secrets` dan hook yang meminta kartu juga selalu kartu.
* **Pagar tetap berlaku:** blocklist keras, aturan tolak pengguna (juga untuk `move_files`), mode Plan, checkpoint wajib siap untuk perubahan berkas, dan batas `max_actions` per run (terlampaui = kartu = `needs_approval`).
* **Jejak:** tiap aksi tercatat `approved`/`system` dengan `source: envelope` dan nama job; persetujuan, penyimpanan, dan penghapusan amplop tercatat (`job_envelope`).
* **Dibuat hanya oleh pemilik dari desktop:** rute penulisan jadwal dan amplop tidak ada di daftar putih remote; agent (`schedule_manage` tidak membuat job), webhook, dan Telegram tidak bisa membawa amplop.

## UI dan Telegram untuk mode (Fase 18.6)

* **Desktop:** pemilih Manual / Plan / Auto di atas composer (`chat-mode-bar.tsx`), perintah `/plan`, `/manual`, `/auto` di composer, kartu Rencana (isi rencana bisa digulir), peringatan Auto sekali per pemasangan, dan di Tasks > Scheduled
  pilihan "How it works unattended" (mode job) serta bagian **Permissions** (amplop izin: folder baca/tulis, tool, pola perintah, batas aksi, templat "Sort files", Review lalu Approve permissions).
* **Telegram:** `/mode` menampilkan mode percakapan, `/mode plan` dan `/mode manual` menggantinya (percakapan dibuat bila belum ada); `/mode auto` (18.9, keputusan pemilik 2026-10-29) menampilkan peringatan dengan tombol "Turn on Auto" / "Cancel"; Auto baru berlaku untuk percakapan itu setelah tombol ditekan (tombol basi, pengirim di luar daftar putih, atau tugas yang sedang berjalan tidak mengubah apa pun). Auto tidak diwarisi percakapan Telegram baru, tidak menjadi mode terakhir desktop, dan batasnya sama dengan desktop (folder izin, tanpa jaringan, tanpa `secrets`/MCP/`send_message`). Balasan Telegram memuat "Ran automatically (Auto mode)." bila ada aksi yang jalan tanpa kartu. Web-remote dan webhook tetap tidak bisa Auto.
* **Baris "dijalankan otomatis" (18.8):** hasil tool yang jalan tanpa kartu karena Auto atau amplop membawa `auto_source` (`mode_auto` / `envelope`); finalizer mengirim tahap `auto_run` sekali per jawaban dan strip aktivitas menampilkan "Ran automatically (Auto mode)". Detail per aksi tetap di audit (Settings > Diagnostics) dan Rollback.

**Penjaga profil subagen (20.3).** Selain hanya memberi model deklarasi tool profilnya, `subagents._profile_guard` membungkus dispatcher tiap subagen dan menolak nama tool di luar `effective_tools` dengan galat `tool_not_in_profile` sebelum sampai ke dispatcher mana pun. Profil dapat diekspor-impor dari UI (Settings > Subagents > Import profiles; Settings > Diagnostics > Export capabilities); impor hanya membuat atau memperbarui lewat rute profil yang sama, tidak menghapus, dan tidak ada tool agent untuk itu.

**Usulan profil subagen (20.3 tahap C).** `propose_subagent_profile` hanya mengantrekan usulan (audit pelaku `agent`, keputusan `asked`); tidak pernah membuat atau menyalakan profil. Pembuatan hanya lewat rute pemilik (`POST /api/subagents/proposals/{id}/create`) dan profilnya selalu mulai mati. Tool ini dikunci untuk subagen, tidak tersedia di kanal selain desktop, run jadwal, incognito, dan mode Plan.

**Usulan setelan Bot (35.6e, TB-10).** `propose_bot_config` hanya ditawarkan di chat desktop milik Bot non-Boss (bukan subagen, run jadwal, kanal jauh, atau mode Plan) dan hanya menulis usulan `pending` (maks 3) untuk Bot percakapan itu; target diambil dari konteks run. Full access tidak bisa diusulkan; tool, skill, MCP, dan folder dibatasi pemasangan dan Team. Perubahan hanya terjadi lewat `POST /api/bot-proposals/{id}/approve` milik pemilik desktop, yang memvalidasi ulang dan menolak usulan basi. Mode izin apa pun tidak menyetujui.

**Usulan Bot baru (35.8c).** `propose_bot` ditawarkan di chat desktop milik Bot, termasuk Boss, dan ditolak untuk subagen, run jadwal, kanal jauh, percakapan yang dibuka dari luar desktop, serta giliran bertaint kuat (webhook, web, penyaring kanal). Hanya nama, deskripsi, role, dan SOUL; Team diambil dari Bot pengusul, izin seluruhnya diwarisi, dan di Team Full access Bot baru dibuat `auto`. Tidak ada kuota usulan (batas usulan harian dihapus atas keputusan pemilik 2026-12-25). Bot hanya dibuat lewat `POST /api/bot-proposals/{id}/approve` milik pemilik desktop; usulan kedaluwarsa bila pengusul atau Team hilang/diarsipkan atau nama sudah dipakai.

**Item papan Bot (35.5b).** `bot_item` hanya ditawarkan di chat desktop milik Bot (termasuk Boss; bukan subagen, run jadwal, kanal jauh, atau mode kerja) tanpa kartu izin. Aksi: `create` (Working), `ask` (Needs you, maks 4 pilihan), `done`. Bot, Team, dan percakapan diambil dari konteks run; Bot hanya mengubah item miliknya; field asing dan tautan non-`https` ditolak; panjang teks dan jumlah item terbuka dibatasi. Tool tidak bisa menjawab Needs you dan tidak mengubah izin.

## `send_to_main` (Fase 34.2)

Tool `send_to_main` (argumen `title` maks 120, `content` maks 8000) hanya ditawarkan di tab side chat non-incognito. Tool ini **hanya mengusulkan**: server membuat baris `side_proposals` berstatus `proposed` dan pemilik melihat pratinjau yang bisa disunting. Main chat tidak berubah sampai pemilik menekan Send; Don't send menandai `declined`. Daftar berkas dihitung server dari checkpoint tab (maks 50, sisanya `+N more`). Bila tab memakai sumber luar, kartu membawa penanda tidak tepercaya dan teksnya melewati gerbang `untrusted`.

## Side chat dengan tool penuh (Fase 34.1, audit 34.15)

Giliran side chat memakai daftar tool dan matriks izin yang sama dengan main chat (`ask_user_question`, `caps.tools()`, tool tulis dan shell), dengan mode (Ask/Plan/Auto) dan `work_folder` percakapan induk. Perbedaan:

* Kartu izin dan jawaban ask user terikat `side_chat_id` dan tampil di Inbox dengan judul `<percakapan> · side: <tab>`; "Allow for this session" berlaku per percakapan induk (lintas main dan semua side chat).
* `tools_local.side_chat_busy_folder_guard`: tool tulis dan shell ditolak `main_chat_busy_folder` selama Run main hidup di folder yang sama (dicek juga saat `_execute_approved`); tool baca dan `ask_user_question` tetap jalan.
* Rencana yang disetujui di side chat hanya berlaku untuk Run itu (tidak mengubah `mode` percakapan).
* Tool `send_to_main` hanya ada di side chat (lihat bagian di bawah); tool `todo` dan `/goal` tidak mengikat ke status percakapan dari side chat.
* Checkpoint berkas berlabel `side chat`; audit `audit_log` mencatat giliran. Kanal remote tidak melihat side chat.

## `browser_control` mode `tab` (Fase 34.9c–34.9d, audit 34.15)

Selain mode `works` dan `personal`, `browser_control` punya mode `tab`: agent mengendalikan tab di partisi `persist:works-agent-tab` lewat API loopback main Electron (token acak, koneksi dikirim tulis-saja ke `POST /api/browser/tab-agent/connection`). Matriks izin sama dengan `works`: situs belum diizinkan memunculkan kartu "Open <situs>" dan URL akhir diperiksa setelah panggilan (ditolak → `about:blank`); `evaluate`, `run_code`, dan unggah berkas selalu kartu dan di mode `tab` mengembalikan `tab_tool_unsupported`; kolom sandi hanya lewat `vault_fill`. Semua hasil bertanda tidak tepercaya. Batas aksi `admit()` (100 aksi, 600 dtk) berlaku. Pemilik bisa menjeda (input langsung di tab → galat `tab_paused_by_owner`, jangan diulang) atau menghentikan (`POST /api/browser/stop`).

## Run code block (Fase 34.11, audit 34.15)

Bukan tool model: kartu di chat menjalankan blok kode di PTY desktop setelah klik Allow/Always allow pemilik (per percakapan, sampai Works ditutup). `POST /api/audit/code-run` (`extra="forbid"`) mencatat `allowed|always_allowed|preapproved|denied|failed` dengan bahasa, label interpreter, dan SHA-256 kode, tanpa isi kode. Tanpa sandbox dan tanpa timeout otomatis. Rincian: [../../../docs/security-model.md](../../../docs/security-model.md) §17.

## Look around per Bot (35.6c-2, `bot_look_around.py`)

Hanya-baca ditegakkan di dispatcher modul itu sendiri, bukan lewat prompt atau `dispatch_local_tool_call`: hanya `list_dir`, `read_file`, `search_files` yang juga diizinkan kebijakan Bot, dibatasi `folder_grants` Bot. Kode bacanya tidak pernah membuat kartu izin (jalur di luar folder atau yang kena aturan tolak dilewati), melewati berkas rahasia dan tersembunyi, tautan, dan `forbidden_reason`, menyamarkan isi (`redact_secrets`), dan menandainya `untrusted.mark`.
