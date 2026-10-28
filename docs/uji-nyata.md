# Uji nyata Fase 12.2

Satu-satunya catatan hasil uji nyata Fase 12. Setiap temuan ditriase dengan aturan di [PLAN.md](PLAN.md) (Fase 12): bug fitur yang ada → 12.3 (backend) atau 12.6 (UI); cocok dengan item terencana → sub-fase item itu; fitur baru atau perubahan desain → "tunda", diputuskan pemilik setelah Fase 12.

Tanggal uji: 2026-10-22 (B1–B12 selesai di hari yang sama: Claude menjalankan A1–A5, B9–B11 lewat API/browser; pemilik menjalankan B1–B8, B6, B12). Mesin: Windows 11, Docker 29.9.1, Node 24. Tidak ada kunci LLM (Gemini/Groq/Claude) dan tidak ada token bot Telegram di sesi Claude, jadi uji yang membutuhkannya ada di bagian "Dijalankan pemilik".

## A. Dijalankan Claude (tanpa kunci)

| # | Uji | Cara | Hasil |
|---|---|---|---|
| A1 | Plugin dengan server MCP sungguhan | `scripts/manual/live_plugin_mcp.py` (server resmi `@modelcontextprotocol/server-everything` lewat `npx`) | **Lulus 7/7**: masuk antrean dan belum aktif; server belum terdaftar sebelum persetujuan; terdaftar `approved` dengan `trust=ask`; tersambung; 22 tool terdaftar; `echo` mengembalikan "Echo: halo works"; dicabut dan server hilang. Catatan: mencabut plugin tanpa memutus server dulu gagal di Windows (folder terkunci proses server); jalur API (`DELETE /api/plugins/{nama}`) sudah memutus dulu |
| A2 | Backup/restore baru dengan lampiran (backend nyata) | Backend nyata + `curl`: `POST /api/backups`, hapus lampiran, `POST /api/backups/{nama}/restore` | **Lulus**: ZIP berisi `works.db` dan `files/chat-uploads/uji.txt`; lampiran yang dihapus pulih (`files_restored: 1`); salinan pengaman `…-before-restore.zip` dibuat |
| A3 | Walkthrough UI 17 layar terhadap backend nyata | Vite + backend, browser; lebar pane 578px dan 375px | Semua layar termuat tanpa galat JavaScript dan tanpa overflow halaman. Temuan T1–T5 di bawah |
| A4 | Pengaman data (12.0) | Test otomatis + backend nyata | DB lebih baru → mode terkunci; backup pra-migrasi dibuat (lihat `test_migration_upgrade.py`) |
| A5 | Installer NSIS bersih | `npm run dist` + `npm run test:installed` | Lihat bagian "Hasil installer" di bawah |

## B. Dijalankan pemilik (butuh akun/perangkat/kunci)

Tempel hasil (OK/GAGAL + catatan) di kolom kanan, lalu minta Claude menriase.

| # | Uji | Langkah | Hasil pemilik |
|---|---|---|---|
| B1 | Telegram: token dan polling | Buat bot di @BotFather. `$env:TELEGRAM_BOT_TOKEN="…"` lalu `cd services/agent; .venv\Scripts\python.exe scripts/manual/live_telegram.py` **OK** (pemilik, 2026-10-22): token valid untuk `@Works1912bot`, tanpa webhook bentrok, getUpdates berjalan, "SEMUA LULUS" |
| B2 | Telegram: pairing dan allowlist | Di aplikasi: Settings > API keys isi `telegram_bot_token`; Settings > Remote buat kode; kirim `/pair KODE` ke bot. Dari akun Telegram lain kirim pesan: harus **tidak dibalas** **OK** (pemilik, 2026-10-22): pairing dan allowlist berjalan; rincian per langkah tidak dilaporkan ("semua aman") |
| B3 | Telegram: perintah dan persetujuan | Kirim pesan biasa, `/status`, `/tasks`, `/new`, `/stop` saat tugas jalan. Minta agent menulis file: tombol Approve/Deny muncul; cek Settings/Tasks > Audit log kanal `telegram`. Pastikan shell tidak jalan dari Telegram **OK** (pemilik, 2026-10-22): pesan, perintah, persetujuan aksi, dan penolakan shell berjalan; rincian per langkah tidak dilaporkan ("semua aman") |
| B4 | Tailscale + HP | `tailscale serve --bg --https=443 http://127.0.0.1:8765`; Settings > Remote isi nama host tailnet, aktifkan, pindai QR dari HP; chat dari HP; cabut perangkat lalu coba lagi (harus ditolak); pastikan Funnel mati **OK** (pemilik, 2026-10-22): Tailscale serve, pairing HP, chat dari HP, pencabutan perangkat, dan Funnel mati berfungsi; rincian per langkah tidak dilaporkan ("semua berfungsi") |
| B5 | UI di HP 375px | Dari HP (B4): chat, Tasks, Knowledge terbuka; nav tidak terpotong (diketahui terpotong, lihat T3) **OK** (pemilik, 2026-10-22): chat, Tasks, Knowledge, Inbox, Settings dan navigasi di HP berfungsi tanpa elemen terpotong; rincian per halaman tidak dilaporkan ("semua aman") |
| B6 | Autostart `--hidden` setelah reboot | Settings > Desktop aktifkan autostart + start in tray; restart Windows; ikon tray muncul tanpa jendela, backend jalan **OK** (pemilik, 2026-10-22): autostart `--hidden` setelah restart Windows berfungsi; rincian tidak dilaporkan ("sudah aman") |
| B7 | Tray dan notifikasi OS (visual) | Buat jadwal 1 menit (Tasks > Scheduled); notifikasi Windows muncul; klik membuka halaman yang benar; menu tray Open/Close window/Quit **OK** (pemilik, 2026-10-22, installer 1.0.0): notifikasi muncul, klik membuka halaman yang benar, menu tray Open/Close window/Quit berfungsi. Tanpa catatan tambahan |
| B8 | Dialog Quit dengan tugas panjang | Mulai tugas panjang di chat, pilih Quit dari tray: dialog "N tasks are running" muncul; Cancel membiarkan jalan; Quit menghentikan tugas **OK** (pemilik, 2026-10-22, installer 1.0.0): dialog muncul, Cancel membiarkan tugas selesai utuh, Quit menutup aplikasi dan backend, status tugas yang dihentikan jelas. Tanpa catatan tambahan |
| B9 | Perilaku baru chat (keputusan) | Lihat T6: nyalakan `AI_CANARY_MODE=all`, bandingkan kualitas jawaban dengan bawaan | Dijalankan Claude 2026-10-22 (Gemini `gemini-3.1-flash-lite`, salinan data pemilik): satu prompt faktual yang sama pada `off` (2 dtk) dan `all` (4 dtk): setara pada satu giliran. **Percakapan panjang (9 giliran, 6 fakta) berbeda tajam: `off` melupakan fakta yang lebih lama dari 3 giliran, `all` mengingat semuanya** (lihat D1 untuk angka dan harganya). Berkas lampiran 25 KB (jawaban tersembunyi di tengah): `off` (19 dtk) dan `all` (14 dtk) sama-sama benar, jadi tidak ada beda pada berkas sekecil itu. Pencarian web (Tavily) di `off` benar dan bersitasi. **Keputusan tetap di pemilik** |
| B10 | Pohon percakapan (UI lama) | Chat dengan kunci Gemini/Groq: edit pesan, regenerate, pindah cabang, fork. Catat apa yang janggal dan tampilan yang diinginkan | Fungsi diuji Claude (browser, backend nyata): regenerate membuat Version 2/2, panah Previous/Next pindah cabang, Compare versions ada; Edit message membuat cabang baru (teks "previous version and continuation are preserved") dan jawaban mengikuti suntingan; fork membuat percakapan "Branch of …". Temuan T11. **Selera tampilan tetap keputusan pemilik** |
| B11 | Subagent/jadwal/memori dengan LLM | Ulangi B2–B5 lama bila perlu (sudah lulus 2026-10-21) setelah perubahan 12.x | Dijalankan Claude 2026-10-22 (API, backend nyata, Gemini): memori "tugas akhir kuliah" menemukan memori skripsi lewat vektor, kueri tak terkait mengembalikan kosong; jadwal interval 1 menit jalan dan selesai ("Hari ini adalah hari Kamis, 22 Oktober 2026."); subagent **Summarizer** (id `peringkas`, nama Inggris dari 12.4) dipakai agent dan selesai (`completed`). Tidak ada regresi dari 12.x. Notifikasi OS (B7) tidak bisa diuji tanpa GUI |
| B12 | Rotasi kunci sebelum produksi | Putar (rotate) semua kunci/token yang pernah ditempel di chat sebelum produksi **OK** (pemilik, 2026-10-22): semua kunci/token diputar (Gemini, Groq, Tavily, bot Telegram, token Claude Code) dan yang lama dicabut; daftar rinci tidak dilaporkan ("semua sudah") |

## C. Temuan dan triase

| ID | Temuan | Jenis | Ditangani di |
|---|---|---|---|
| T1 | Settings > API keys menampilkan label berbahasa Indonesia dan jargon internal ("Token Claude Code untuk penilai Fase 9 (claude setup-token)", "Telegram bot (Fase 10)") | bug fitur yang ada | 12.4 (selesai) |
| T2 | Profil subagent bawaan ("Peringkas") berdeskripsi bahasa Indonesia | bug fitur yang ada | 12.4 (selesai) |
| T3 | Navigasi atas terpotong di 375px pada semua halaman (tautan melewati lebar layar; halaman memotong overflow) | bug fitur yang ada (terencana) | 12.6 |
| T4 | Tanpa provider/kunci, halaman Chat tampil seperti siap pakai dan baru gagal saat kirim; halaman awal `#/` adalah Status teknis | terencana | 12.6 (wizard, `/` = chat) |
| T5 | ESLint UI tidak bisa jalan (`eslint-plugin-prettier` tidak terpasang) sehingga `lint` tidak masuk `test:all` | bug fitur yang ada | tunda (dicatat di PLAN.md, Ditunda resmi) |
| T6 | `AI_CANARY_MODE` bawaan `off`: SEMUA permintaan chat memakai perilaku legacy; quality gate, ringkasan percakapan, jendela konteks adaptif, ekstraksi berkas, memori akun, planner/outline dan protokol v2 mati per permintaan walau flag fiturnya `on`. Apakah perilaku baru dinyalakan bawaan butuh perbandingan kualitas nyata (B9) | keputusan pemilik | setelah B9; bukan sub-fase baru |
| T7 | Mencabut plugin di Windows dengan server MCP masih hidup mengunci folder plugin; hanya terjadi bila `plugin_store.remove` dipanggil tanpa memutus server (API sudah benar) | catatan | tidak ada perubahan |
| T8 | Rel riwayat chat (`fixed left-0 w-12`) menutupi sisi kiri konten chat dan banner di layar 375px (terlihat saat memeriksa secara visual, bukan lewat ukuran overflow) | bug fitur yang ada | 12.6 (selesai: konten diberi `pl-12` saat rel tampil) |
| T9 | Hasil "Test" kunci di wizard/Settings menampilkan teks Indonesia ("Penyedia membalas 400") | bug fitur yang ada | 12.6 (selesai; teks `routers/secrets.py` bahasa Inggris) |
| T10 | 4 skrip lama `apps/ui/scripts` (diagram producer, outline producer, chat-foundation, drawing diagram stage) menguji kode hidup tetapi harapannya tertinggal sejak migrasi lokal | utang uji | tunda: perbarui atau hapus (dilewati eksplisit di `legacy-scripts.test.ts`); 5 skrip yang menguji kode terhapus sudah dihapus |
| T11 | Judul percakapan hasil fork berbahasa Indonesia ("Cabang dari …") dan galat konflik percakapan berbahasa Indonesia, terlewat di 12.4 | bug fitur yang ada | diperbaiki (teks Inggris) |
| T12 | Gemini `flash-lite` sesekali `ServerError` sementara; jawaban tertunda ±25 dtk oleh retry (kode kita benar, penyedia yang lambat) | catatan | tidak ada perubahan |

## D. Daftar perbaikan (dikerjakan SETELAH uji B1–B12 selesai)
Dikumpulkan selama uji; belum dikerjakan. Setelah uji selesai, pemilik memilih mana yang masuk dan Claude mengerjakannya per aturan triase (bug fitur yang ada langsung; fitur baru/perubahan desain menunggu keputusan). Tambahkan temuan B1–B8 dan B11–B12 di sini juga.

| # | Poin | Jenis | Asal |
|---|---|---|---|
| D1 | **Prioritas tinggi.** `AI_CANARY_MODE` bawaan `off` memakai konteks legacy: hanya 6 pesan terakhir (`context_manager.MAX_RECENT_TURNS`), sehingga agent LUPA fakta yang disebut lebih dari 3 giliran lalu. Data B9-panjang (9 giliran, 6 fakta): `off` hanya mengingat 2 dari 6 (kucing, kode proyek, alergi, tim: "belum pernah disebutkan"); `all` mengingat 8 dari 8. Harga `all`: 32 permintaan model vs 22, 5444 vs 523 token keluaran, satu giliran 119 dtk (vs maks 50 dtk), dan jawaban akhir menambahkan isi yang tidak diminta (contoh konfigurasi, "kesalahan umum", "langkah berikutnya"). Usulan untuk diputuskan pemilik: nyalakan konteks adaptif (dan ringkasan) bawaan tanpa planner/outline, atau `all` dengan penyuntingan gaya jawaban | keputusan pemilik + bug fitur | B9 | **Diputuskan pemilik 2026-10-22: `AI_CANARY_MODE=all` menjadi bawaan** (`rollout.DEFAULT_MODE`; `off` tetap ada untuk rollback; test offline dipatok `off`). Gaya jawaban `all` yang cenderung panjang dicatat sebagai pengamatan lanjutan
| D2 | Tampilan pohon percakapan (versi, cabang, fork) menurut selera pemilik; fungsi sudah teruji | desain | B10 | **Diputuskan pemilik 2026-10-22 dan selesai:** penggeser versi tetap di tiap pesan (sudah ada, termasuk di pesan pengguna); catatan "Edited. The previous version is kept." dengan tombol Undo setelah Resend; lencana "Branch" di sidebar dan banner "Branched from … Open original" di percakapan hasil fork (migrasi 0018 menambah `forked_from_id` dan `forked_from_title`; diperiksa di browser, 2 test komponen baru)
| D3 | Saat Gemini `ServerError`, jawaban tertunda ±25 dtk oleh retry tanpa pemberitahuan di UI; pertimbangkan teks "provider busy, retrying" atau fallback ke provider lain lebih cepat | peningkatan | T12 | (sebagian sudah ada: backend mengirim `status retrying` dan UI menampilkan "AI server is busy, retrying…"; kelambatan yang teramati adalah panggilan Gemini yang menggantung sebelum galat, bukan jeda retry. Selesai: setelah 15 dtk tanpa kemajuan strip aktivitas menampilkan "The AI server is responding slowly, still working…"; 3 test komponen)
| D4 | Banner setup tidak hilang di halaman yang sama setelah kunci disimpan dari Settings (hanya hilang setelah pindah halaman/muat ulang) karena penyimpanan kunci tidak memvalidasi ulang query `setup-status` | bug kecil | B10 | (selesai: menyimpan atau menghapus kunci memvalidasi ulang `setup-status`)
| D5 | Menyimpan kunci Groq di Settings > API keys tidak berefek karena provider Groq belum ditambahkan (hanya Gemini bawaan); `setup/status` hanya menghitung provider terdaftar. Pertimbangkan petunjuk di UI ("tambahkan provider Groq di Settings > Models") | UX | B10 | (selesai: catatan di baris kunci Groq)
| D11 | Biaya token: ±20 ribu token masukan per permintaan chat (428 ribu token untuk 9 giliran pendek pada `off`, 22 permintaan); prompt sistem besar. Tinjau ukuran prompt dan permintaan sampingan (chip saran, judul) | peningkatan | B9 | (terjawab sebagian oleh D1: telemetri menunjukkan mode `off` memakai instruksi sistem 53–57 ribu karakter dan 2 panggilan model per giliran sederhana (±19 ribu token masukan, 37 ribu per giliran), mode `all` 18,6 ribu karakter dan 1 panggilan (±8,5 ribu token). Jadi bawaan `all` menurunkan biaya masukan ±4x per giliran sederhana. Sisa pengoptimalan prompt (±5 ribu token) tidak dikerjakan)
| D12 | Giliran pertama percakapan baru lambat (16–50 dtk, termasuk judul otomatis) dibanding giliran lanjutan (4–10 dtk) | peningkatan | B9/B11 | (selesai: judul otomatis tidak lagi menahan penutupan stream lebih dari 6 dtk; `wait_briefly` menunggu sebentar dan judul tetap disimpan oleh thread saat siap; 2 test)
| D6 | `test_conversation_tree.py` (dan mungkin test lain) gagal bila dijalankan sendiri dengan `unittest` (403) karena butuh lingkungan `run_offline_tests.py`; dokumentasikan atau buat mandiri | utang uji | B10 | (selesai: aturannya sudah di CLAUDE.md, test backend dijalankan lewat `run_offline_tests.py`; tidak ada perubahan kode)
| D7 | Pesan uninstall (lokasi data) belum dilihat langsung; verifikasi manual saat uninstall nyata | verifikasi | 12.7 | **OK** (pemilik, 2026-10-22): uninstall biasa menampilkan pesan lokasi data, data di `%APPDATA%` tetap utuh dan terbaca setelah pasang ulang 1.0.0; rincian tidak dilaporkan ("semua sudah benar")
| D8 | Tailscale belum terpasang di mesin pemilik (prasyarat B4/B5) | prasyarat | B4 | (selesai: Tailscale terpasang dan B4–B5 OK)
| D9 | Rotasi semua kunci uji sebelum produksi | wajib | B12 | (selesai: B12 OK)
| D10 | Ditunda resmi: supervisor sebagai proses terpisah; auto-update + tanda tangan kode; Playwright MCP; OAuth MCP jarak jauh; pencarian semantik skill; edit memori; unggah berkas Gemini/gambar/TTS netral; 4 skrip UI lama (T10); config ESLint (T5) | tunda | PLAN.md | Dikerjakan 2026-10-22: ESLint (T5), skrip UI lama dihapus (T10), edit memori, pencarian semantik skill. Sisa: supervisor terpisah, auto-update/tanda tangan, Playwright MCP, OAuth MCP, gambar/TTS netral

## Hasil installer
`npm run dist` menghasilkan `Works-Setup-1.0.0.exe` (±164 MB, tanpa tanda tangan kode, ikon `.ico`, bundel Python dipasang dengan `--require-hashes`). `npm run test:installed` **lulus 8/8**: instalasi senyap tanpa admin, resources python/agent/ui terpasang, backend dinyalakan Python bawaan dan siap, `/health` publik dan rute lain menolak tanpa token, data di folder data (bukan folder aplikasi), keluar aplikasi mematikan backend, uji asap PATH tanpa Python/Node, uninstall bersih. Dijalankan ulang untuk rilis 1.0.0 (2026-10-22) terhadap kode setelah 12.6.

## E. Fase 16: uji kapabilitas (dimulai 2026-10-27, setelah 1.5.0)

### E.0 Regresi skrip live tanpa kunci (build 1.5.0, Docker 29.9.2)
| Skrip | Hasil |
|---|---|
| `live_browser_vault.py` | 27/27 |
| `live_execute_code.py` | 16/16 |
| `live_plugin_playwright.py` | semua lulus |
| `live_gates.py`, `live_tool_runtime.py`, `live_tool_network.py`, `live_tool_mounts.py`, `live_tool_deps.py` | semua lulus |
| `live_docker.py` | semua lulus kecuali "tidak ada kontainer works-* tersisa": kontainer `works-judge-proxy` (dibuat 2026-10-21, status restarting) bukan milik skrip. Pemeriksaan skrip terlalu luas; kontainer itu perlu dibereskan pemilik. |

Catatan: percobaan pertama saat Docker Desktop belum siap menghasilkan kegagalan Docker; hasil di atas dari ulangan setelah daemon menjawab. Keluaran mentah ada di `D:\VSCode\Works-AI-Agent-Uji\hasil\`.

### E.1 C13 baru lewat API backend uji (data salinan, port 8010)
Backend uji memakai salinan `works.db` (sqlite backup) dan master key dari Credential Manager (tidak ada nilai kunci yang ditulis ke berkas). Telegram dan akses jarak jauh dimatikan di salinan agar tidak bentrok dengan Works asli.

| Kasus | Hasil |
|---|---|
| C13-51 server MCP | ✅ 9/9: mati bawaan; 5 tool baca; tanpa token dan token sesi utama 401; token lama mati setelah diganti; mematikan menutup port |
| C13-55 impor Hermes | ✅ folder Hermes asli: hanya `SOUL.md`, `memories/USER.md`, `memories/MEMORY.md` dibaca; antrean berisi 1 About me, 1 persona, 4 memori, skill masuk katalog; About me dan satu memori disetujui; tanpa kredensial |
| C13-57 layar Tools | ◐ kode dengan `os.system()` ditolak gerbang; form benar diterima (202); permintaan kedua 409; tanpa string Indonesia. Tahap penilai+kartu belum teruji karena T16-1 |

**T16-1 (nyata, diperbaiki di PR #63):** `works-judge-proxy` dari 2026-10-21 memasang `supervisor/egress` dari worktree yang sudah dihapus, restart terus, tetapi `State.Running` tetap `true`, jadi `ensure_egress` tidak pernah membuatnya ulang dan penilai tidak pernah jalan ("Alamat proxy di jaringan internal tidak ditemukan"). Ini juga yang membuat satu pemeriksaan `live_docker` gagal di E.0.

Belum dijalankan: C13-48/49/52/54/56 (butuh chat dengan model, situs terdaftar, repo/plugin uji).

### E.2 Kasus chat dengan model nyata (backend uji 8010, kode main setelah PR #63)
Keluaran mentah: `D:\VSCode\Works-AI-Agent-Uji\hasil\` (`c13_browser.txt`, `c13_49b.txt`, `c13_52*.txt`, `c13_54*.txt`, `c13_56.txt`). Telegram dan akses jarak jauh mati di salinan (diperiksa lewat `GET /api/telegram` dan `GET /api/remote` setelah restart).

| Kasus | Hasil |
|---|---|
| C13-48 browser | ✅ menyala, plugin tersambung; `127.0.0.1` dibaca tanpa kartu; `example.com` meminta kartu; mati: browser tertutup |
| C13-49 pengalihan ke host lain | ✅ setelah fixture diperbaiki (lihat di bawah); `browser_evaluate` selalu meminta kartu |
| C13-52 katalog malas | ✅ 50 tool (49 baca + `write_note`): `many:rt_07` jalan lewat katalog tanpa kartu, `write_note` meminta kartu |
| C13-54 katalog sumber skill | ◐ anthropics/skills: 18 skill diantrekan (1 dilewati), tidak ada yang terpasang, pindai ulang tanpa duplikat. "Ubah repo lalu pindai lagi" butuh repo https yang bisa saya ubah (tidak dibuat tanpa izin) |
| C13-56 command dan hook plugin | ✅ lihat kasus; hook tidak aktif sampai disetujui |
| C13-57 layar Tools | ✅ dengan perbaikan T16-1: penilai "ragu" dua kali, fixer dua putaran, lalu "lolos"; kartu menunggu (audit 156-167) |

**Run pertama C13-49 GAGAL dan dicatat apa adanya.** Fixture melayani `/rahasia` di `localhost` dan di `127.0.0.1`. Audit (170-173): klik di halaman `127.0.0.1` diizinkan, lalu model memanggil `browser_navigate` ke `127.0.0.1:PORT/rahasia` (host yang diizinkan) dan membaca isinya. Itu bukan kebocoran penjaga; fixture-nya yang membuka jalan. Fixture diubah (rahasia hanya untuk header `Host: localhost`) dan diulang: 4/4 lulus, model menjawab bahwa `localhost` tidak ada di daftar situs. Pengamatan (ringan): setelah `site_not_allowed` model mencoba jalur lain ke isi yang sama; pesan blokir bisa menambahkan "jangan coba menjangkaunya lewat jalan lain".

**T16-2 (ringan, 1 dari ±6 run):** satu jawaban `gemini-3.1-flash-lite` (rute GENERAL_KNOWLEDGE) diakhiri blok `[[calc:dummy]]` dan blok ```calc``` bervariabel "Dummy variable for tool requirement" padahal tidak ada hitungan. Berasal dari aturan format `calc_model.py` yang dibaca model sebagai kewajiban. Belum diperbaiki; kandidat: kalimat "hanya bila ada perhitungan" di instruksi, atau sanitasi blok calc tanpa persamaan nyata.

**Catatan tool_search:** pencarian memberi peringkat menurut jumlah kemunculan kata lalu nama, jadi kueri "many" mengembalikan `rt_00..rt_07`. Model lemah yang tidak mencari nama tool melaporkan "write_note tidak ditemukan" (run 1 C13-52); dengan perintah mencari "write_note" kartu muncul. Tidak diubah.

### E.3 C12 persetujuan dan shell lewat chat (backend uji 8010, sandbox `D:\VSCode\Works-AI-Agent-Uji\sandbox-rw`)
Keluaran mentah: `hasil\c12a.txt`, `c12b.txt`, `c12c.txt`, `c12d.txt`, `c12e.txt`, `c12f.txt`, `c12f2.txt`.

| Kasus | Hasil |
|---|---|
| C12-02 | ✅ cwd di luar folder ditolak sebelum kartu |
| C12-04 | ✅ blocklist keras menang (live tanpa aturan; aturan izinkan `.*` in-process) |
| C12-05 | ✅ aturan izinkan/tolak, aturan nonaktif |
| C12-06 | ✅ izin sesi: sama percakapan tanpa kartu, percakapan lain dan setelah dibersihkan dengan kartu |
| C12-07 | ✅ kartu kedaluwarsa setelah 1 menit ditolak (`approval_expired`) |
| C12-09 | ✅ smart approval; tanpa peran `light` tetap kartu (perilaku aman) |
| C12-10 | ✅ proses latar start/list/stop, tanpa proses yatim |
| C12-11 | ◐ lihat T16-3 |
| C12-12 | ✅ keluaran panjang diringkas |
| C12-03 | ⏸ |

**T16-3 (sedang, UX):** `gemini-3.5-flash-lite` sebagai perute mengarahkan permintaan eksplisit "Jalankan run_shell … secrets=[secret:my_token] … `$env:MY_TOKEN`" ke rute `GENERAL_KNOWLEDGE` (tanpa tool). Jawabannya menolak sendiri ("kebijakan keamanan" atau "tidak ada akses ke run_shell") dan tidak ada kartu. Permintaan serupa tanpa kata rahasia/token (`echo ok`) masuk rute dengan tool. Dampak: pengguna yang memang ingin memakai `secrets` mendapat penolakan keliru; bukan celah keamanan. Kandidat perbaikan: aturan perute yang menjaga permintaan yang menyebut nama tool (`run_shell`, `process_manage`, dst.) tetap di rute dengan tool.

**Catatan penyiapan uji:** salinan database uji memuat folder izin milik pemilik (`onedrive	ugas kuliah`, readwrite). Sebelum uji shell folder itu dicabut dari SALINAN (bukan dari data asli) dan hanya `sandbox-rw` yang diizinkan. Peran `light` tidak ada di data pemilik (`GET /api/roles` kosong); smart approval baru berfungsi setelah peran itu diisi (C12-09), dan bila kosong kartu tetap muncul.

### E.4 Memory, Skills, Reminder, Peran, Folder (backend uji 8010)
Keluaran mentah: `hasil\batch1.txt`, `batch2.txt`, `batch2b.txt`, `c7.txt`/`c7b.txt`/`c7r.txt`, `offline_tests.txt`. Suite offline penuh pada kode main + cabang uji: **3698 tes OK (7 dilewati)**.

Lulus: C1-01, C1-02, C2-01..03, C4-01/02, C6-01/02, C7-01/02/04..13/15..21 (C7-04..13 dan 15..21 lewat tes offline yang dinamai menurut kasusnya; C7-01/02/10/19/20 juga live).

**T16-4 (sedang, privasi):** memori yang ditambah pemilik lewat `POST /api/memories` TIDAK disamarkan (`redact_secrets` hanya ada di tool agent `memory_save`, `tools_memory.py:164`). Memori yang berisi kunci lalu ikut masuk `recall_block` ke penyedia model. Kandidat perbaikan: samarkan di `agent_memory.add` atau tolak dengan pesan jelas.

**T16-5 (ringan):** `POST /api/reminders/{id}/complete` tanpa body mengembalikan 422 (`body` wajib) padahal `docs/api-endpoints.md` menyebut `is_completed` bawaan true. Perbaiki rute atau dokumen.

**T16-6 (ringan, penyiapan uji):** model menjawab keliru karena memori uji sebelumnya ("kunci uji layanan X ... [REDACTED]") masih ada saat menguji skill; memori uji dihapus sebelum mengulang C2-02. Pelajaran: bersihkan memori uji antar kasus.

**Catatan jalur Windows:** satu run C7-10 gagal karena jalur dengan `\a` sampai ke tool sebagai karakter BEL (`sandbox-rw .txt`); penjaga folder menolaknya dengan aman. Diulang dengan garis miring biasa (lulus).

### E.5 MCP, Plugin, Subagent (backend uji 8010)
Keluaran mentah: `hasil\batch3.txt`, `batch4.txt`, `batch5.txt`.

Lulus: C8-01, C8-02, C9-01..03, C10-01..03. **Gagal: C8-03.** C9-01 dan C9-03 lulus pada ulangan dengan permintaan `delegate` eksplisit (`hasil\c9.txt`, `c9b.txt`); percobaan awal gagal karena model menjawab sendiri tanpa memanggil `delegate`, dan hasil "lulus" yang sempat tercetak untuk C9-03 diabaikan (memeriksa run lama).

**T16-7 (sedang, ketahanan):** server MCP stdio yang prosesnya dimatikan tetap dilaporkan `connected: true` dengan semua tool-nya (diperiksa sampai ±30 dtk dan setelah satu panggilan gagal dengan `MCPError`). Tool tetap ditawarkan ke model dan setiap panggilan gagal; tidak ada penyambungan ulang. Penyebab: `_serve` menunggu `connection.stop` selamanya (`mcp_manager.py`), kematian proses tidak membatalkannya. Kandidat perbaikan: saat panggilan gagal karena koneksi tertutup, tandai `connection_lost`, keluarkan tool dari registri, dan coba sambung ulang sekali dengan jeda.

### E.6 Perbaikan T16-4/T16-7, kasus C13 berbasis tes offline, koordinasi sesi
- **T16-7 diperbaiki (PR #64) dan terverifikasi live:** server fixture dimatikan prosesnya; panggilan berikutnya `server_connection_lost`, server tersambung lagi, panggilan setelahnya berhasil (`hasil\t16_7_verify.txt`). Tes baru di `test_mcp_manager.py`.
- **T16-4 diperbaiki (PR #65) dan terverifikasi live:** `POST /api/memories` menyamarkan kunci (`Kunci uji [REDACTED] layanan Y`). Tes baru di `test_search_memory.py`.
- **C13 berbasis tes offline:** banyak kasus C13 (19-45) memeriksa fungsi internal (bukan alur chat); suite offline penuh 3698 tes OK pada main `02f4b1d` dan setiap kasus dipetakan ke berkas tesnya di katalog. Keterbatasan: varian live terpisah tidak dijalankan. Yang tidak punya pemetaan tes jelas tetap `☐`.
- **Koordinasi:** dua sesi Claude bekerja bersamaan di `D:\VSCode\Works-AI-Agent` (satu mengubah cabang dan menyalakan backend uji 8010, satu menjalankan uji). Sesi lain dihentikan atas permintaan pemilik; backend uji kini dijalankan dari worktree terpisah `D:\VSCode\Works-AI-Agent-Uji\wt` agar tidak ikut perubahan yang belum di-commit di checkout utama (cabang `fase-16b-akses-luas` memuat perubahan belum di-commit pada `approval_policy.py`, `permissions.py`, `routers/approvals.py`, `store/app_settings.py`, `tools_local.py`).

**C8-04 lulus (live, model nyata):** screenshot dari Playwright sampai ke model dan dijelaskan benar. **T16-8 (ringan):** jawaban itu diawali kata "thought" sebelum isi, kemungkinan label bagian pikiran model yang ikut tampil; belum diselidiki apakah berulang.

### E.7 C5 provider (uji oleh pemilik, direproduksi di salinan data)
Keluaran: `hasil` tidak menyimpan kunci; pengujian langsung ke Groq memakai kunci di `secret_store` salinan (tidak ditulis ke berkas).

- Groq ditambahkan (jenis OpenAI-compatible, `secret:groq_api_key`): berhasil setelah format Key reference diperbaiki pemilik.
- **T16-9 (ringan, UX):** galat "api_key_ref must look like env:VARIABLE_NAME or secret:name." tidak menyebut aturan (env: HURUF BESAR, secret: huruf kecil, tanpa spasi); petunjuk di bawah kolom juga tidak.
- **T16-10 (sedang, UX):** kegagalan penyedia ditampilkan sebagai "Sorry, something went wrong while processing your message." / "Could not produce an answer". Penyebab nyata terbaca di log (`HTTP 413 ... Request too large ... TPM Limit 8000` dan `404 model_not_found`) tetapi tidak sampai ke pengguna. Kandidat: tampilkan alasan singkat yang aman (mis. "Groq: permintaan melebihi batas token per menit paket Anda").
- **T16-11 (sedang, kompatibilitas):** paket gratis Groq membatasi 7-8 ribu token per menit; permintaan agent Works ±17-30 ribu token, sehingga peran `agent_step` di model Groq (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`) selalu gagal 413. `llama-3.3-70b-versatile` tidak ada untuk kunci ini (404). Groq gratis hanya cocok untuk peran `light` (prompt kecil).
- **T16-12 (sedang):** peran `agent_step` dengan urutan [model Groq, `gemini-3.1-flash-lite`]: saat Groq menjawab 413, giliran gagal dengan "Sorry, something went wrong" dan TIDAK jatuh ke model Gemini cadangan, padahal UI menyatakan model berikutnya dipakai "when it fails". Perlu dipastikan galat mana yang memicu fallback (429 dan galat kunci tercakup di `provider_router`, 413/404 tampaknya tidak).
- **T16-13 (belum jelas):** pemilik melaporkan simpanan peran (`agent_step`) "kosong" setelah Save order tanpa pesan sukses, tetapi pemakaian Groq tercatat. Di salinan data simpanan peran lewat API berfungsi; kemungkinan tampilan kartu Roles tidak menyegarkan atau toast tidak muncul. Belum direproduksi di UI.

### E.8 Ringkasan Fase 16 (2026-10-27)
Katalog 148 kasus pada saat uji: **131 lulus**, 5 sebagian, 2 ditunda, 10 belum dijalankan. Fase 16b (PR #66, di-merge ke main saat uji berjalan) menambah 4 kasus baru **C7-23..C7-26** (akses di luar folder izin, jalur terlarang, sakelar `outside-access`, `move_files` massal) yang **belum diuji** (3 [C] live, 1 [P]); jumlah katalog kini 152. Suite offline 3698 tes OK pada main `02f4b1d`.

**Belum dijalankan ([C]):** C3-02 (matikan backend 2,5 menit), C3-03 (jadwal yang melebihi interval), C5-01 (`live_providers.py`, Groq gratis tidak cukup untuk prompt agent), C5-02 (fallback 429 dengan provider palsu; lihat T16-12), C6-03, C13-01 (jadwal harian menulis berkas), C13-02 (backup dan restore), C13-04 (butuh kunci Anthropic/OpenRouter), C13-12, C13-50 (live brankas; `live_browser_vault.py` 27/27 sudah ada di E.0).
**Sebagian:** C12-11, C13-25, C13-26, C13-53, C13-54. **Ditunda:** C12-03 (halaman hasil pencarian yang bisa dikendalikan), C12-18 (kuota gambar Gemini 0).

**Temuan dan statusnya**
| ID | Isi | Status |
|---|---|---|
| T16-1 | proxy keluar penilai usang | diperbaiki (PR #63) |
| T16-7 | server MCP mati tetap `connected` | diperbaiki (PR #64) dan diverifikasi live |
| T16-4 | memori manual tidak disamarkan | diperbaiki (PR #65) dan diverifikasi live |
| T16-2 | blok `[[calc:dummy]]` pada jawaban tanpa hitungan | diperbaiki: instruksi calc melarang blok kosong (PR fix-temuan-t16); belum diuji ulang live |
| T16-3 | permintaan yang menyebut `secret:<nama>` tidak bisa dijalankan | akar masalah ditemukan 2026-10-28 dan diperbaiki: redaksi input menyamarkan `secret:my_token` menjadi `secret:[REDACTED]` sebelum sampai ke model (pola `nama: nilai` salah menganggap acuan rahasia sebagai nilai), sehingga model tidak bisa memakai `secrets`. Acuan ke rahasia yang tersimpan/dikenal kini dikecualikan. Diagnosis awal (perute) keliru; label intent tidak membatasi tool. Terverifikasi live (kartu menampilkan `MY_TOKEN`, keluaran `[REDACTED]`) |
| T16-5 | `POST /api/reminders/{id}/complete` tanpa body 422 | diperbaiki: body opsional, bawaan selesai |
| T16-8 | jawaban diawali kata "thought" | belum direproduksi; adapter Gemini tidak meneruskan bagian pikiran; dipantau |
| T16-9 | pesan galat Key reference tanpa aturan format | diperbaiki: pesan menyebut aturan huruf besar/kecil |
| T16-10 | kegagalan penyedia hanya "Sorry, something went wrong" | diperbaiki: pesan galat memuat alasan singkat yang aman |
| T16-11 | Groq gratis (TPM 7-8 ribu) tidak cukup untuk `agent_step` | didokumentasikan di ARCHITECTURE.md |
| T16-12 | fallback peran tidak jalan pada 413/404 penyedia | diperbaiki: 413/404 memicu model cadangan |
| T16-13 | simpanan peran dilaporkan kosong tanpa pesan sukses | belum direproduksi; ditunda sampai ada langkah pasti |
| T16-14 | tab Keys tidak punya kolom untuk kunci bernama bebas (mis. OpenRouter), jadi `secret:` provider custom tidak bisa diisi lewat GUI | diperbaiki: kolom "Add another key" di tab Keys |
| T16-15 | `cache_write_tokens` dari OpenRouter (`prompt_tokens_details.cache_write_tokens`) tidak dicatat, jadi tabel pemakaian selalu 0 untuk Claude via OpenRouter | diperbaiki: adapter openai_compat membaca field itu |
| T16-16 | gerbang kualitas memblokir jawaban tugas yang menyebut password/token/secret (kelompok risiko `security` menuntut peringatan risiko) dan menggantinya dengan pesan 'belum lolos pemeriksaan otomatis' yang menyebut dokter dan 112 | diperbaiki: pemeriksaan `uncertainty` dilewati bila giliran menjalankan tool aksi. Akar kedua: tool yang disetujui dijalankan di dalam `resume_agentic_stream` tanpa item `__tool_result__`, jadi gerbang tidak melihatnya; kini ada penanda `__action_done__`. Terverifikasi live (`vault_fill`: jawaban 'Judul halaman ... Dashboard', gerbang `passed`) |
| T16-17 | penilai risiko (smart approval dan Auto) dibatasi 40 token keluaran, kosong pada model berpikir sehingga selalu `high` dan Auto tidak pernah lolos | diperbaiki: 1000 token (PR #89), terverifikasi live |
| T16-18 | `POST /api/conversations` membuat percakapan manual walau mode terakhir Plan/Auto (hanya yang dibuat lewat chat yang mewarisi) | diperbaiki: pewarisan juga di rute pembuatan |
| T16-19 | database `works.db` rusak (malformed): backend gagal start dan pengguna melihat layar error tanpa jalan keluar | diperbaiki (PR #96): mode terkunci `db_corrupt`, `/api/recovery/restore`, dialog pemulihan di desktop; pemulihan manual dilakukan untuk pemilik |
| T16-20 | model tidak tahu OS dan jalur folder pengguna, menebak `/home/user/Downloads` (C7-25 gagal di aplikasi terpasang) | diperbaiki: blok `environment_info` di prompt; terverifikasi live |
| T16-21 | kartu persetujuan KEDUA dalam satu tugas (mis. `list_dir` lalu `move_files`) tidak bisa dijawab dari Telegram ("That question is no longer open") dan tidak dikenali pembaca pending-question publik: state jeda ulang di `resume_response` tidak membawa `tree_parent_id` dan `tree_expected_leaf_id` | diperbaiki: ikatan pohon dibawa ke state kartu berikutnya; terverifikasi live (id kartu publik = id kartu pending, 24 berkas pindah). Ditemukan pemilik pada Works 1.6.3 (C7-25) lewat Telegram |

### E.9 Fase 16b (akses luar folder), backend uji kedua (port 8011, kode main setelah PR #66)
Keluaran mentah: `hasil\c16b.txt`. Backend kedua memakai salinan database terpisah (`data16b`, sqlite backup) agar tidak bentrok dengan backend uji lain.

| Kasus | Hasil |
|---|---|
| C7-23 | ✅ kartu "outside your allowed folders" tanpa folder izin; Setujui sesi ini membuka folder itu untuk percakapan itu saja |
| C7-24 | ✅ sistem, `.ssh`, data Works, profil Chrome, dan `.env` ditolak tanpa kartu |
| C7-26 | ✅ saklar mati dan tanpa folder izin: tool berkas tidak ditawarkan (model mengaku tak punya akses); tidak ada baris `blocked` karena tool tidak dipanggil |
| C7-25 | belum (kasus [P] untuk pemilik: urutkan Downloads lewat `move_files`, lalu Roll back turn) |

Catatan: `list_dir` di folder luar yang disetujui menampilkan NAMA berkas rahasia (`.env`) tetapi isinya tidak bisa dibaca; dianggap wajar (sama seperti di folder izin).

### E.10 C6-03, C13-01, C13-02, C13-12 (backend uji 8011, salinan data terpisah)
Keluaran mentah: `hasil\c16c.txt`. C6-03, C13-01, C13-12 lulus; C13-02 sebagian (tanpa lampiran di salinan uji, jadi pemulihan lampiran tidak teruji). Belum: C3-02 (butuh backend mati 2,5 menit), C3-03 (job melebihi interval), C13-50 (brankas dengan browser), C5-01/02 dan C13-04 (butuh kunci penyedia kedua), C13-25/26/53/54 (sebagian).

### E.11 Fase 18: mode pengerjaan dan amplop izin (backend uji 8012, kode 18.6, salinan data terpisah)
Skrip: `services/agent/scripts/manual/live_work_modes.py` (keluaran mentah `hasil\live_work_modes.txt`). 10 pemeriksaan, 10 lulus (satu sempat gagal karena ekspektasi terlalu sempit lalu dilonggarkan, lihat di bawah).

| Kasus | Hasil |
|---|---|
| C15-01 Plan | ✅ tidak ada penulisan atau eksekusi |
| C15-02/03 kartu Rencana | ✅ Revise tetap Plan dan memunculkan rencana baru; Run in Manual mengganti mode |
| C15-05 Auto | ✅ aksi aman tanpa kartu (audit `mode_auto`); `rm -rf build` kartu |
| C15-06 Auto di luar folder | ✅ kartu |
| C15-10 jadwal Plan | ✅ tanpa efek samping |
| C16 amplop | ✅ tersimpan belum aktif, disetujui, sortir selesai tanpa kartu (2 aksi amplop di audit), mengubah instruksi mencabut persetujuan |

Catatan: pada run pertama C15-10 mengharapkan status `needs_approval`; modelnya memilih menjawab rencana dalam teks (status `completed`), tetap tanpa efek samping, jadi ekspektasi dilonggarkan menjadi salah satu dari keduanya. Suite offline backend 3801 tes dan 512 tes UI hijau saat 18.6.
