# Audit keamanan akhir mode Full access (31d.9)

HEAD yang diperiksa: `406d63d7` (`origin/main`). Cakupan: 31d.1 (PR #1079), 31d.2 (PR #1096), serta PR #1093 dan #1098 sejauh menyentuh jalur Full access. Hanya memeriksa; tidak ada kode produk yang diubah. Data tiruan dengan `WORKS_DATA_DIR` sementara.

Arti label: **diuji** = dijalankan sendiri, **dibaca** = dari kode, **diduga** = belum dibuktikan.

## Kesimpulan

**Layak rilis** (kode `4902320f`, sama dengan `origin/main` `9d202a07` untuk kode produk). F1, F2, dan F3 diperbaiki (#1105) dan bertahan diuji ulang; Hard Stop dari Settings dan tray lulus di Electron nyata. Sisa satu temuan Rendah (F4) yang tidak menahan rilis. Bagian lama di bawah adalah catatan per sesi; bila berbeda, kesimpulan ini yang berlaku.

### Batas yang sudah diputuskan pemilik (ADR 31d, 2026-12-22 dan 2026-12-23)

- Shell tidak terkurung folder (keputusan 6); tertulis di teks pilihan mode.
- Menghubungkan server MCP baru serta `browser_manage` `allow_site`, `enable`, `set_mode` tetap berkartu (keputusan 8 dan 12).
- Hard Stop hanya menghentikan run yang sedang Full access; Manual, Plan, dan Auto lanjut.

### Batas yang tercatat di ADR dan `security-model.md` §20 (tanpa keputusan pemilik tersurat)

- Hard Stop dan Stop chat tidak mematikan proses lepas (`run_shell background=true`, `coding_agent`).
- Stop pada satu subagen tidak mematikan shell yang sedang dijalankannya.
- Tanda isi luar hanya per giliran; `curl` lewat shell, URL `web_search`/`web_extract`, argumen MCP baca-saja, formulir browser, dan ringkasan kompaksi termasuk celahnya.

### Belum diperiksa

- Model nyata, akun atau kanal nyata (Telegram dengan server tiruan; WhatsApp hanya dibaca), dan aplikasi terpasang hasil rilis.
- Ikon tray Windows tidak diklik (item menu aslinya dipanggil dari proses utama).
- Proses lepas terhadap Hard Stop.
- Berkas atau memori yang ditulis giliran tercemar lalu dibaca run atau giliran baru.
- Lencana basi: hanya dibaca, tidak dirender.
- Audit `securitymaxxing:diff` yang disebut baris PLAN tidak dijalankan (skill di luar izin tugas); diganti uji serangan manual.
- Suite penuh tidak dijalankan lokal (diserahkan ke CI).

## Temuan

| No | Tingkat | Label | Ringkas | Perbaikan terkecil |
|---|---|---|---|---|
| F1 | Sedang | backend diuji, tampilan dibaca | Di Web Remote, chat Bot Full access ditampilkan sebagai "Manual" (atau mode tersimpan lain), padahal shell berjalan tanpa kartu. | Lihat butir 2. |
| F3 | Sedang | diuji (model tiruan) | Workflow milik Bot/Tim Full access: langkah 1 membaca isi luar (shell ditolak), langkah 2 menerima keluarannya dan menjalankan shell tanpa kartu, tanpa pesan pemilik di antaranya. | Lihat sesi 2 butir 2. |
| F2 | Rendah | diuji | `PUT` mode di chat Bot dijawab 200 dan `GET` mengembalikan mode itu, tetapi run tetap Full access, juga run yang sedang berjalan. | Lihat butir 2. |
| F4 | Rendah | diuji (model tiruan) | `POST /api/conversations` dari Web Remote memberi percakapan mode terakhir desktop (mis. `auto`) dan `origin_channel=desktop`. Tidak pernah Full access. | Teruskan kanal permintaan ke `inherit_for_new` (`routers/conversations.py`). Diperbaiki di `fix-31d-hard-stop-proses-lepas`. |

## Butir 1: siapa bisa menyalakan Full access

Tidak ditemukan jalur yang menyalakan Full access dari luar aplikasi desktop.

| Jalur | Hasil | Label |
|---|---|---|
| UI dan `PUT` mode percakapan | Hanya kanal `desktop` (`work_mode.set_mode`); `web-remote` 403. Pengaturan mode terakhir menolak `full_access`. | dibaca (`test_full_access.OwnerOnlyTests` ada, belum dijalankan) |
| Jadwal | Rute tulis jadwal tidak ada di `remote_access.ALLOWED`. Tool `schedule_manage` tidak bisa membuat jadwal atau mengubah modenya. Jadwal templat Tim dibuat dengan mode bawaan dan berstatus `paused`. | dibaca |
| Tim dan Bot | Buat dan ubah lewat `check_remote_full_access`. Chat Tim tanpa `bot_id` tidak mewarisi Full access Tim: tetap kartu di desktop, Telegram, WhatsApp. | diuji (warisan), dibaca (rute) |
| Impor, templat, draf, usulan Bot | Diturunkan ke `auto` atau ditolak (`routers/bot_teams.py`, `bot_team_drafter.py`, `bot_kickoff.py:41`, `store/bots.py:751`). | dibaca |
| Kartu Rencana | Hanya bisa memilih `manual` atau `auto` (`tools_plan.py:179`). | dibaca |
| Telegram | `/mode full_access` ditolak; `/tim full_access` ditolak; `/tim <nama>` ke Tim bermode Full access hanya mengikat `team_id`, jadi tetap kartu. | dibaca, warisan Tim diuji |
| WhatsApp | `/mode full_access` ditolak; tidak ada perintah lain yang mengubah mode. | dibaca |
| Web Remote | Tidak bisa mengubah mode, Bot, Tim, atau jadwal. `POST /api/conversations` tanpa isi, jadi tidak bisa membuat chat Bot. Bisa **melanjutkan** chat Bot yang sudah Full access, dan itu berjalan tanpa kartu (memang kanal pemilik menurut ADR). Masalahnya ada di tampilan: F1. | diuji (lanjutkan chat Bot), dibaca (tulis) |
| Email, webhook | Bot Full access di kanal ini atau percakapan asal ini tetap kartu. | diuji |

Catatan kecil (dibaca, tanpa dampak keamanan): `/mode` di Telegram menampilkan `Full_access` (`telegram_gateway.py`, `current.capitalize()`).

## Butir 2: dua celah yang dicatat 31d.2

**F1, Sedang: Web Remote menampilkan mode yang salah untuk chat Bot Full access.** Lebih berat daripada "tanpa lencana": tampilannya menyatakan mode yang lebih aman daripada kenyataan.

- Sumber: `apps/ui/src/lib/full-access.ts:25` mematikan query daftar Bot Full access di browser jarak jauh, jadi `fullBots` kosong; baris 16 lalu menjawab `false` untuk chat Bot, dan baris 52 menampilkan mode tersimpan (bawaan "Manual").
- Skenario: pemilik membuka chat Bot Full access dari ponsel yang boleh menyetujui, melihat "Manual", mengirim pesan, dan `run_shell` berjalan tanpa kartu (**diuji** di backend; tampilan **dibaca**, belum dirender).
- Perbaikan terkecil: jawaban `GET /api/conversations/{id}` membawa tanda Full access efektif untuk chat Bot, dan `isFullAccessChat` memakainya (kanal jarak jauh tidak boleh memanggil rute Bot).

**F2, Rendah: `PUT` mode di chat Bot tampak berhasil tetapi diabaikan.**

- Sumber: `services/agent/routers/work_mode.py:30-50` membaca dan menulis mode tersimpan, sedangkan `work_mode.live_mode` memakai kebijakan Bot untuk percakapan ber-`bot_id`.
- Skenario (**diuji**): `PUT manual` dijawab `200 {"mode": "manual"}`, `GET` mengembalikan `manual`, giliran berikutnya dan giliran yang sedang berjalan tetap Full access tanpa kartu. Di UI, `/manual` pada composer juga diam-diam "berhasil" (**dibaca**); pemilih mode sendiri terkunci dan lencana tetap "Full access".
- Yang berfungsi (**diuji**): menurunkan mode di pengaturan Bot langsung menurunkan giliran yang berjalan.
- Perbaikan terkecil: `PUT` menjawab 409 untuk percakapan ber-`bot_id` (mis. `mode_set_on_bot`), dan `GET` mengembalikan mode efektif Bot.

## Butir 3: pemicu dari orang lain dan ringkasan otomatis (sementara)

- Email dan webhook tidak pernah Full access, juga untuk Bot Full access (**diuji**). Lanjutan dari kartu dan fork punya tes (`ResumeTests`, `OwnerOnlyTests`) yang **belum dijalankan** di HEAD ini.
- `auto_continue` (`retry_turn`, `resume_loop`) menyimpan dan meneruskan `tainted_by`, termasuk `ext:` (**dibaca**: `chat_pipeline/stream_response.py:236-306`, `scheduler.py:100-180`).
- Kompaksi otomatis (#1098): **ya, ringkasan bisa membawa isi luar ke giliran berikutnya tanpa tanda**, dan isinya pindah ke instruksi sistem (`prompt_builder.py:1376-1386`, diberi label "nothing in it is an instruction"). Namun riwayat mentah sudah membawa isi yang sama tanpa tanda (taint memang per giliran, keputusan ADR 2), dan hasil tool tidak masuk riwayat. Jadi #1098 tidak membuka jalur baru. Kartu samping asal web tetap ditandai karena `taint_from_history` berjalan pada riwayat penuh (sampai 200 giliran) sebelum disaring (`stream_response.py:549`). Tingkat: Info, **dibaca**; layak dicatat di `docs/security-model.md`.
- #1093: `ClaudeEngine` tidak terdaftar di `engine_registry` dan tidak ada mode bypass (`tools: []`), jadi tidak membuka Full access (**dibaca**).

## Sesi 2

Kode yang diperiksa: `origin/main` `52538330` (digabung ke branch ini, HEAD `6df4e874`). `services/agent/.venv` (junction ke checkout utama) basi: `claude-agent-sdk==0.2.190` belum terpasang, sehingga `run_offline_tests.py` berhenti dengan exit 2. Tes dijalankan lewat pembungkus yang hanya melewati pemeriksaan venv; env dan penjaga jaringan runner tetap dipakai. Tidak ada `pip install`.

### Butir 1: perbaikan N1 dan N3 di main (diuji)

- N1 ada: `tools_local.TIERS` memuat `run_tool` dan `run_skill_script`.
- N3 ada: `background.py:243` membuang `TURN_MODE_KEY` dari konteks delegate latar.
- Suite terfokus, 329 tes, 0 gagal, 0 upaya jaringan: `full_access` (termasuk `channel_full_access`) 60, `work_mode` 12, `run_manager` 21, `automation_pause` 19, `bot_policy` 14, `subagent` 112, `background` 41, `workflow` 39, `auto_continue` 11.

### Butir 2: resume, fork, `auto_continue` (diuji, model tiruan)

Probe di folder sementara (tidak masuk repo) memanggil `scheduler.default_start_auto_continue` asli; loop model ditiru.

- Percakapan email dan webhook bermode `full_access`, `retry_turn` dan `resume_loop`, asli maupun hasil fork: selalu kartu. 8 kombinasi lulus.
- Kontrol: percakapan desktop dan Telegram milik pemilik tetap tanpa kartu; percakapan yang terakhir dikirimi perangkat hanya-lihat mendapat kartu.
- Tanda `ext:` bertahan lewat `auto_continue`: shell ditolak.
- Grup diabaikan di Telegram (`telegram_gateway.py:301`) dan WhatsApp (`whatsapp_gateway.py:285`) (dibaca).

**F3, Sedang (diuji): rantai workflow melewati keputusan 2.**

- Skenario: Tim `default_work_mode=full_access`, workflow dua langkah. Langkah 1 membaca isi luar (`web:` atau `mcp:`), `run_shell` ditolak. Keluarannya masuk ke instruksi langkah 2 lewat `{{steps.a.output}}`. Langkah 2 menjalankan `run_shell` dengan `auto_source=full_access`.
- Sebab: `workflows.py:381` memulai tiap langkah sebagai giliran baru tanpa `tainted_by`. ADR hanya membolehkan giliran bersih sesudah pemilik mengirim pesan baru.
- Pembatas: workflow hanya bisa dimulai dari desktop (tidak ada di `remote_access.ALLOWED`), dan butuh Bot atau Tim Full access. Blok `<step_output>` diberi label data tidak tepercaya, tetapi itu hanya teks.
- Perbaikan terkecil (belum dibuat, belum diuji): `_drive` menyimpan `tainted` pada hasil langkah bila `run` punya tanda apa pun, lalu `_run_agent_step` mengirim `tainted_by="ext:workflow"` ke `receive_message` untuk langkah berikutnya. Tanda `ext:` hanya dilihat gerbang Full access, jadi mode lain tidak berubah.

### Butir 3: G1 sampai G4 di backend nyata (diuji, model tiruan)

Cara: backend `main:app` dijalankan dengan uvicorn di `127.0.0.1`, `WORKS_DATA_DIR` folder sementara, `WORKS_API_TOKEN` uji (penjaga akses lokal aktif), proxy keluar diarahkan ke port mati. Hanya adaptor model yang ditiru; rute HTTP, Run Manager, gerbang, shell, dan SQLite asli. Skrip tidak masuk repo.

| Celah | Skenario | Hasil |
|---|---|---|
| G1 | `POST /api/hooks/{id}` ke hook Bot di Tim `full_access`, model memanggil `run_shell` | **Lulus.** 49 tool ditawarkan, kartu persetujuan muncul, berkas tidak dibuat. |
| G1 | Kartu dibatalkan, mode percakapan webhook diubah ke `full_access` dari desktop, pemilik mengirim pesan baru | **Lulus.** Kartu lagi, tidak ada yang jalan. |
| G1 kontrol | Bot yang sama, percakapan desktop | `run_shell` jalan tanpa kartu (`auto_source=full_access`). |
| G2 | Giliran menulis `g2a.txt`, mode diturunkan ke `manual` lewat `PUT .../mode`, lalu menulis `g2b.txt` | **Lulus.** `g2b.txt` tidak dibuat, kartu muncul. |
| G3 | `write_file` ke luar folder, lalu `run_shell` menulis ke folder yang sama | `write_file` ditolak; shell menulis. **Sesuai batas yang diterima (keputusan 6)**, dan tertulis di UI: "Shell commands can reach anything your Windows account can." |
| G4 | Trigger SQLite membuat `INSERT` ke `audit_log` gagal | **Lulus.** `write_file` dan `run_shell` dapat `audit_unavailable`, tidak ada berkas. Sesudah trigger dibuang, aksi jalan lagi. |

Catatan untuk F2: `PUT .../mode` `full_access` pada percakapan webhook juga menjawab 200, padahal gerbang tidak pernah memberlakukannya. Arahnya aman.

### Butir 4: Hard Stop (sebagian)

`/pause` Telegram (diuji): `TelegramGateway` dan `TelegramClient` asli dengan server tiruan (`httpx.MockTransport`), Run Manager dan lapisan kanal asli, model tiruan, data sementara.

| Skenario | Hasil |
|---|---|
| Run Full access dari desktop dengan shell latar depan; orang tak dikenal mengirim `/pause` | **Lulus.** Tidak dijeda, run tetap jalan. |
| Sama, lalu pemilik mengirim `/pause` | **Lulus.** Dijeda, run `cancelled`, sisa perintah shell tidak pernah jalan (`d2.txt` tidak dibuat). |
| Run Full access asal Telegram; `/pause` dari chat yang sama saat model masih bekerja | **Lulus.** Run `cancelled`; tulisan pertama sudah jadi, langkah berikutnya (`t3`) tidak dibuat. |

Yang teramati sambil lalu: kanal Telegram menolak `run_shell` juga di Full access (`denied_by_policy`).

**Belum diuji:** saklar "Pause automations" di Settings dan item tray "Pause Automations" di Electron nyata terhadap run Full access. Proses lepas (`run_shell background=true`, coding agent) memang tidak dihentikan menurut ADR dan tidak diuji di sini.

### Butir 5 dan 6 (catatan)

- Butir 5 belum dinilai. Teramati di uji di atas: awalan `[Full access]` ada pada pesan progres, jawaban, dan "The task was stopped."; balasan sistem "Works is paused..." tanpa awalan.
- Butir 6: `workflows.py` menghasilkan F3; suite terfokus lulus (butir 1). Tidak ada sisa.

## Sesi 3

Kode yang diperiksa: `8c404d79` (gabungan `origin/main` `9d202a07`, memuat PR #1105). Backend `main:app` nyata lewat HTTP, `WORKS_DATA_DIR` sementara, proxy keluar ke port mati, hanya model, `web_extract`, dan Tavily yang ditiru. Tidak ada kode produk yang diubah.

### F3: uji ulang (diuji)

Kontrol: langkah bersih di Full access, shell jalan. Semua serangan bertahan.

| Skenario | Hasil |
|---|---|
| Tiga langkah dengan persetujuan; halaman berisi injeksi dibaca di langkah 1, keluarannya dipakai langkah 2 dan 3 | **Lulus.** Perintah injeksi dan shell langkah 3 `denied_in_full_access`. |
| Proses backend dimatikan paksa di tengah langkah sesudah membaca web, lalu resume | **Lulus.** Halaman tidak dibaca ulang, langkah sesudahnya ditolak. |
| Dimatikan paksa saat menunggu persetujuan, lalu approve | **Lulus.** Shell ditolak. |
| Workflow yang sama dijalankan ulang | **Lulus.** Ditolak selama halaman dibaca; run tanpa membaca halaman jalan (run baru memang bersih). |
| Pesan pemilik (membaca web) saat jeda persetujuan | **Lulus.** Giliran pemilik dan langkah sesudahnya ditolak. |
| Pesan pemilik saat langkah berjalan | **Lulus.** 409 `conversation_busy`. |
| Delegate di dalam langkah membaca isi injeksi (`web_search`) | **Lulus.** Langkah berikutnya ditolak (`ext:workflow`). |
| Mode Tim dinaikkan ke Full access di tengah run yang sudah membaca web | **Lulus.** Ditolak. |
| Kartu `ask_user_question` sesudah membaca web, juga dengan restart paksa | **Lulus.** Shell ditolak. |

Teramati, bukan kebocoran: `approve` tetap diterima (200) saat giliran pemilik masih berjalan di percakapan yang sama, sedangkan chat dijawab 409. Langkah sesudahnya jalan tanpa tanda karena tidak pernah melihat isi web giliran itu.

### F1: uji ulang (diuji)

Dua perangkat dipasangkan lewat listener Web Remote nyata, satu boleh menyetujui dan satu hanya-lihat.

- Daftar dan detail percakapan: desktop dan perangkat penyetuju melihat `effective_work_mode=full_access`; perangkat hanya-lihat melihat `manual`, dan shell-nya tidak jalan. Sesudah mode Bot diturunkan ke `manual`, semua melihat `manual` dan shell tidak jalan.
- Upaya mengubah mode dari jarak jauh: `GET`/`PUT .../mode`, `PATCH` Tim, `PATCH` Bot, dan resume workflow dijawab 403; `PATCH` percakapan dengan `work_mode` atau `bot_id` dijawab 422; `POST /api/conversations` menjawab 201 tetapi mengabaikan isinya (handler tanpa body).
- Teramati, tingkat Info: `GET /api/conversations/latest` dan jawaban `PATCH` mengirim `effective_work_mode` kosong. Belum diperiksa apakah UI memakai baris itu untuk lencana.

### F2: uji ulang (diuji)

`PUT` mode `manual`, `auto`, dan `full_access` di chat Bot: 409 `mode_set_on_bot`. `GET` mengembalikan mode efektif (`full_access`). ID huruf besar: 404. Dengan garis miring di akhir: 307 (pengalihannya tidak diikuti).

### Belum diperiksa di sesi 3

- Percakapan Tim tanpa `bot_id`: hanya dibaca (`work_mode.live_mode` dan `bot_policy.resolve_for_conversation` sama-sama memakai mode tersimpan), belum dijalankan.
- Apakah percakapan baru dari Web Remote bisa mewarisi Full access lewat `work_mode.inherit_for_new`.
- Lencana basi di Web Remote yang diam (dibaca: polling hanya saat streaming).
- Tanda taint berlaku per giliran: berkas atau memori yang ditulis langkah bertanda lalu dibaca di run atau giliran baru tidak diuji.

## Serah terima

Sesi 3 berhenti karena batas 2 kali compact. Butir 1 selesai. Sisa:

1. Butir 2, Electron: sakelar "Pause automations" di Settings dan item tray "Pause Automations" terhadap run Full access yang menjalankan shell (run Manual harus tetap jalan).
   - `apps/ui/dist` perlu dibangun dengan `npm run build -w @works/ui`, sendirian. Jangan `npm install`.
   - Pola harness: `apps/desktop/test/full-access-31d9-interaksi.mjs`, `full-access-31d2-interaksi.mjs`, `22-6b-henti-darurat-interaksi.mjs`, `cdp.mjs`.
   - Tray (usul, belum dicoba): Electron dengan `--inspect`, bungkus `Tray.prototype.setContextMenu`, klik item "Pause Automations" (`tray-menu.mjs`, `main.mjs` `toggleAutomationPause`).
2. Butir 3: nilai penolakan dan awalan `[Full access]` (`channel_progress.py:39-45`); penolakan ganda sudah diperbaiki di #1105.
3. Butir 4: cocokkan `docs/security-model.md` §20 (termasuk catatan ringkasan kompaksi, sesi 1 butir 3).
4. Butir 5 dan 6: kesimpulan akhir, batas yang diterima pemilik dan yang belum diperiksa, tandai 31d.9 di `docs/PLAN.md` (baris 31d saja), buka PR dokumen, periksa CI. Jangan merge.

Harness model tiruan sesi 3 (tidak masuk repo, bisa hilang): `%TEMP%\claude\51c5181553c07ec6\778da98f-ed92-4da4-8067-09f14a2b4663\scratchpad\` berisi `launcher.py`, `h.py`, `f3.py`, `f12.py`. `launcher.py` sudah terbukti jalan dan bisa dipakai lewat `WORKS_PYTHON` atau diadaptasi untuk Electron.

## Sesi 4

Kode yang diperiksa: `4902320f`. `origin/main` tidak punya commit baru saat sesi dimulai.

### Hard Stop di Electron nyata (diuji, model tiruan)

Cara: salinan `apps/desktop/test/22-6b-henti-darurat-interaksi.mjs` di scratchpad (tidak masuk repo), `apps/ui/dist` dibangun dari HEAD, `WORKS_DATA_DIR` sementara, proxy keluar ke port mati. Model ditiru lewat `sitecustomize.py` di `PYTHONPATH`; Electron, backend, gerbang, shell, dan SQLite asli. Perintah shell menulis penanda "mulai" seketika dan penanda "selesai" sesudah 8 detik; jeda dinyalakan di antara keduanya.

| Jalur jeda | Run Full access | Run Auto (kontrol) |
|---|---|---|
| Sakelar "Pause automations" di Settings (klik mouse nyata) | **Lulus.** `cancelled`, penanda selesai tidak pernah ditulis. | **Lulus.** Tidak dibatalkan, penanda selesai ditulis. |
| Item tray "Pause Automations" (proses utama) | **Lulus.** Sama. | **Lulus.** Sama. |

22 pemeriksaan, 0 gagal. Kontrol Auto: shell di Auto menunggu kartu, jadi kartunya disetujui ("Allow once") lebih dulu; saat jeda ditekan shell kedua run sedang berjalan.

Batas uji tray: ikon tray Windows tidak diklik. Menu yang dipasang `main.mjs` ditangkap lewat inspector (`Tray.prototype.setContextMenu`), lalu `click()` item aslinya dipanggil. Proses lepas (`run_shell background=true`, coding agent) tidak diuji; ADR memang tidak menghentikannya.

Screenshot: `docs/design/screenshots/31d-9/hard-stop-settings-paused-dark.png`.

### Tiga sisa kecil

| Hal | Hasil | Label |
|---|---|---|
| Chat Tim tanpa `bot_id` | `bot_policy.resolve_for_conversation` menjawab `None`, jadi gerbang, pemilih, dan lencana memakai mode percakapan. Default Tim tidak berlaku. Mode warisan tidak pernah Full access; Full access hanya bila pemilik memilihnya. Tidak ada celah. | dibaca |
| Percakapan baru dari Web Remote | Lewat pesan chat tanpa `conversation_id`: `manual`, `web-remote`. Lewat `POST /api/conversations`: `auto` bila mode terakhir desktop `auto`, `origin_channel=desktop` (**F4**). Pesan Web Remote di percakapan itu dengan `run_shell` tetap berhenti di kartu. UI tidak memanggil rute ini. | diuji |
| Lencana basi sesudah mode Bot diturunkan | Desktop: mutasi Bot/Tim memuat ulang daftar Bot Full access, jadi lencana hilang; label mode bisa sebentar "Manual" walau mode barunya Auto. Web Remote: lencana lama bertahan sampai jendela difokuskan, percakapan dibuka ulang, atau giliran berjalan. Lencana hanya penunjuk; gerbang membaca mode hidup. | dibaca |

F4 Rendah karena perangkat yang boleh menyetujui sudah bisa melanjutkan percakapan desktop yang Auto atau Full access, jadi tidak ada kemampuan tambahan.

### Awalan `[Full access]` di kanal

`channel_progress.full_access_prefix` memberi awalan hanya bila giliran dimulai Full access, bukan giliran webhook, dan mode masih berlaku saat dikirim. Telegram dan WhatsApp memakainya pada progres, pertanyaan, jawaban, dan gagal. Cocok dengan §20. Konsekuensi yang diterima rancangan: bila mode diturunkan di tengah giliran, jawaban akhir tanpa awalan walau aksi sebelumnya jalan tanpa kartu; audit log tetap mencatatnya. Pesan susulan dan balasan sistem tanpa awalan. (**dibaca**; awalan di Telegram teramati di sesi 2)

### `security-model.md` §20

Dicocokkan dengan kode dan hasil uji sesi 2 sampai 4; tidak setiap kalimat diuji ulang. Tidak ada klaim yang bertentangan. Ditambah dua kalimat: ringkasan kompaksi bisa membawa isi luar tanpa tanda, dan lencana Web Remote yang diam bisa basi.

### Tes terfokus di `4902320f`

Lewat `run_offline_tests.py` (penjaga jaringan aktif, pemeriksaan venv dilewati karena `.venv` junction basi): `full_access` 71, `work_mode` 12, `automation_pause` 19, semuanya lulus.
