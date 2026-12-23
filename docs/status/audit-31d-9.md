# Audit keamanan akhir mode Full access (31d.9)

HEAD yang diperiksa: `406d63d7` (`origin/main`). Cakupan: 31d.1 (PR #1079), 31d.2 (PR #1096), serta PR #1093 dan #1098 sejauh menyentuh jalur Full access. Hanya memeriksa; tidak ada kode produk yang diubah. Data tiruan dengan `WORKS_DATA_DIR` sementara.

Arti label: **diuji** = dijalankan sendiri, **dibaca** = dari kode, **diduga** = belum dibuktikan.

## Kesimpulan

**Belum ada kesimpulan.** Audit berhenti karena batas 2 kali compact; lihat "Serah terima". Belum boleh dibaca sebagai "layak rilis".

## Temuan

| No | Tingkat | Label | Ringkas | Perbaikan terkecil |
|---|---|---|---|---|
| F1 | Sedang | backend diuji, tampilan dibaca | Di Web Remote, chat Bot Full access ditampilkan sebagai "Manual" (atau mode tersimpan lain), padahal shell berjalan tanpa kartu. | Lihat butir 2. |
| F3 | Sedang | diuji (model tiruan) | Workflow milik Bot/Tim Full access: langkah 1 membaca isi luar (shell ditolak), langkah 2 menerima keluarannya dan menjalankan shell tanpa kartu, tanpa pesan pemilik di antaranya. | Lihat sesi 2 butir 2. |
| F2 | Rendah | diuji | `PUT` mode di chat Bot dijawab 200 dan `GET` mengembalikan mode itu, tetapi run tetap Full access, juga run yang sedang berjalan. | Lihat butir 2. |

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

## Serah terima

Sudah: butir 1, butir 2, analisis butir 3.

Belum diperiksa:

1. Butir 3: jalankan `ResumeTests`, `OwnerOnlyTests`, dan uji `auto_continue` pada percakapan bertanda.
2. Butir 4: uji nyata G1 sampai G4 (`docs/design/adr-31d-full-access.md` baris 27-32 dan 167-169) dengan `WORKS_DATA_DIR` sementara dan model tiruan. Belum ada satu pun yang dijalankan sebagai uji nyata.
3. Butir 5: Hard Stop dari Settings (`routers/ui_settings.py:41` memanggil `automation_pause.set_paused`), tray (kode tray belum ditemukan; bukan di `apps/desktop/src/*.ts`), dan `/pause` Telegram (`automation_pause.py:49`) dengan server tiruan (`telegram_gateway.py:86` menerima `transport`).
4. Butir 6: awalan `[Full access]` (`channel_progress.py:39-45`; pesan susulan kanal tampaknya tanpa awalan, **diduga**) dan penolakan yang tampil dua kali (`tool_runtime.py:311`).
5. Verifikasi perbaikan di `main`: N1 (audit `run_tool`/`run_skill_script`), N3 (delegasi latar). Yang sudah **dibaca** ada: N2 (`automation_pause` memanggil `stop_full_access`) dan ringkasan lampiran (`chat_file_memory.py:139`).
6. Kanal `workflows.py:379` terhadap Full access.
7. Suite terfokus (`test_full_access`, `test_work_mode`, `test_channel_full_access`, `test_bot_policy`), pembaruan `docs/security-model.md` §20, kesimpulan akhir, dan PR dokumen (belum dibuka).

Cara menjalankan uji di luar runner: pakai env yang sama dengan `run_offline_tests.py` (`WORKS_DATA_DIR` sementara, `WORKS_DISABLE_LOCAL_ACCESS=1`); tanpa itu `TestClient` mendapat 403 `host_not_allowed`. Probe butir 1-2 (6/6 lulus, tidak masuk repo) mewarisi `test_full_access.Base`.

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
