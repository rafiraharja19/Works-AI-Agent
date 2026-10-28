# Rencana uji: kasus Fase 16 yang belum selesai

Dibuat 2026-10-28. Sumber status: `docs/uji-kapabilitas.md`; hasil dicatat di `docs/uji-nyata.md` bagian E. Fase 16 sudah ditutup di `docs/PLAN.md`; dokumen ini hanya menutup sisa kasus tanpa membuka fase baru.

## 1. Cakupan

| Kelompok | Kasus | Pelaksana | Status sekarang |
|---|---|---|---|
| A. Brankas dan rahasia | C13-50, C12-11, C13-25 | Claude [C] | ◐ |
| B. Sandbox dan ekosistem | C13-26, C13-53, C13-54 | Claude [C] (C13-54 perlu keputusan pemilik) | ◐ |
| C. Mode pengerjaan (Fase 18) | C15-06, C15-07, C15-09, C15-13 | Claude [C] | ◐ / ☐ |
| D. Cache prompt | C13-04 (pembanding Gemini) | Claude [C], perlu bantuan pemilik untuk kunci | ◐ |
| E. Butuh pemilik | C7-25, C15-08, C15-11, C15-12, ditambah prasyarat D dan C13-54 | Pemilik [P] | ☐ |
| Ditunda tetap | C12-03, C12-18 | Lihat §5 | ⏸ |

## 2. Prinsip pelaksanaan (berlaku untuk semua kasus [C])

1. **Backend uji terpisah**: `uvicorn main:app --port 8011` dengan `WORKS_DATA_DIR` kosong di `D:\VSCode\Works-AI-Agent-Uji\dataN` dan `WORKS_API_TOKEN=live-token`. Data aplikasi pemilik tidak disentuh. Telegram dan remote mati.
2. **Model uji murah dan tanpa membuka database aplikasi**: `anthropic/claude-haiku-5.5` lewat OpenRouter (`OPENROUTER_API_KEY` dari environment pengguna, dimasukkan ke env proses backend saja). Provider didaftarkan lewat `PUT /api/providers/openrouter` dan `PUT /api/models/<id>`, model dipilih per percakapan lewat `PUT /api/conversations/{id}/model`. Dengan begitu kunci Gemini dari aplikasi tidak perlu diambil, kecuali untuk D.
3. **Kunci**: tidak pernah dicetak, ditulis ke berkas, atau masuk ke commit. Output uji disamarkan sebelum dilampirkan.
4. **Batas biaya**: tiap kasus maksimal 6 giliran model; hentikan bila ada galat kuota 429.
5. **Bukti per kasus**: keluaran skrip (PASS/FAIL per pemeriksaan), potongan audit (`GET /api/audit`) dan pemeriksaan "nilai rahasia tidak muncul" dengan pencarian string pada database uji, log backend, dan audit.
6. **Pencatatan jujur**: kegagalan pertama dicatat apa adanya (seperti C13-49). Temuan baru diberi nomor T16-16 dan seterusnya; perbaikan di cabang `fix-...` terpisah, tes, PR, merge setelah CI hijau.
7. **Bersih-bersih** setelah selesai: matikan backend, hapus `dataN`, hapus proses Docker sisa (`docker ps -a`), dan jangan meninggalkan berkas yang memuat nilai rahasia.
8. Satu cabang docs di akhir (`docs-uji-sisa-hasil`) mengubah statusnya di katalog, `uji-nyata.md`, dan `PLAN.md`.

## 3. Urutan dan prasyarat

Urutan menghemat biaya dan menekan risiko: A, lalu B, lalu C, lalu D (menunggu pemilik), dan E paling akhir.

Prasyarat bersama:
- `OPENROUTER_API_KEY` ada di environment pengguna Windows (sudah ada per 2026-10-28; sesi baru perlu dimulai ulang agar mewarisinya, atau diambil lewat PowerShell seperti uji C13-04).
- Runner CI tidak dibutuhkan untuk menjalankan uji, hanya untuk PR perbaikan.
- Docker Desktop menyala untuk B (`docker info` berhasil). Periksa di awal; bila mati, B ditunda dan dilaporkan.
- Edge terpasang untuk C13-50 (`live_browser_vault.py` sudah membuktikan Edge dapat dikendalikan lewat CDP).

## 4. Rencana per kasus [C]

### A. Brankas dan rahasia

**C13-50: brankas lewat chat dengan model (sisa dari 27/27 skrip live)**
- Tujuan: membuktikan alur penuh model → kartu → `vault_fill` → halaman, bukan hanya skrip.
- Persiapan: halaman login lokal di `127.0.0.1` (fixture dari `live_browser_vault.py`), nilai uji acak, entri brankas untuk `127.0.0.1` dan satu entri untuk domain lain (`contoh.test`), plugin browser asli menyala dengan situs `127.0.0.1` diizinkan.
- Langkah: (1) minta agent membuka halaman dan mengisi kolom password dengan entri brankas, baca kartu, setujui, klik Masuk; (2) ulangi dengan entri domain lain; (3) cari nilai uji di prompt tersimpan, pesan, log, audit, hasil tool.
- Lulus bila: kartu memuat nama entri dan domain tanpa nilai; halaman memverifikasi nilai benar; entri domain lain ditolak `domain_mismatch` dan tidak ada yang diketik; nilai tidak ditemukan di mana pun.
- Risiko: model menolak menyebut kata "password" (pola T16-3). Mitigasi: pakai Claude via OpenRouter; bila tetap menolak, catat sebagai temuan, jangan diakali dengan menghindari kata kunci.

**C12-11: `run_shell` dengan `secrets`**
- Tujuan: menutup sisa kasus yang sebelumnya terhambat T16-3.
- Langkah: simpan `my_token` lewat `PUT /api/secrets/my_token`; minta agent menjalankan `run_shell` yang mencetak `$env:MY_TOKEN` (juga bentuk base64 dan URL-encoded); setujui kartu; ulangi dengan aturan izinkan `.`, izin sesi, dan smart approval menyala; coba nama rahasia tidak ada, bentuk salah, nama sistem (`path`), dan nilai < 4 karakter; cari nilai di Inbox, audit, dan database.
- Lulus bila: kartu menampilkan `MY_TOKEN` tanpa nilai; keluaran `[REDACTED]`; aturan izinkan/izin sesi/smart approval tidak melewati kartu; semua input tidak sah ditolak; nilai tidak ada di audit, notifikasi, riwayat chat, database.
- Catatan: bagian aturan/izin/smart approval sudah teruji offline (`test_shell_secrets.py`); live hanya perlu satu putaran per variasi.

**C13-25: variabel rahasia server MCP**
- Persiapan: server stdio uji kecil (seperti `many_tools_server.py`) dengan tool `get_env(name)`.
- Langkah: daftarkan server dengan satu variabel berpemetaan ke env host, isi variabel lain lewat Variable + Value, baca `GET /api/mcp/servers` dan `GET /api/secrets`, baca teks kartu Approve, sambungkan dan panggil `get_env`; daftarkan server kedua dengan nama variabel sama; Remove nilai; hapus server.
- Lulus bila: status "Has a value"/"No value yet" tanpa nilai di semua API, audit, log; kartu memuat perintah, paket+versi, status env, risiko katalog, peringatan; hasil tool `[REDACTED]`; server kedua tidak menerima nilai; Remove menyambung ulang tanpa nilai; menghapus server menghapus nilai tersimpan.
- Bagian tampilan UI tetap vitest (`access-section`); itu bukan kekurangan live.

### B. Sandbox dan ekosistem

**C13-26: skill ber-`scripts/` di sandbox Docker**
- Sisa yang belum live: Node, persetujuan host `api.example.com`, `.ps1`, skill berubah di luar persetujuan, Docker mati.
- Langkah: perluas `live_skill_sandbox.py`: skill Node di `node:22-slim`; item katalog dengan host `api.example.com` (sebelum/sesudah disetujui); `.ps1` dan `../SKILL.md` ditolak; ubah satu baris skrip tanpa menyetujui; stop Docker (atau arahkan ke host Docker tidak valid) untuk `sandbox_unavailable`.
- Lulus bila: sesuai kolom hasil di katalog. Jaringan hanya diuji ke `api.example.com` (tanpa mengirim data).
- Risiko: menghentikan Docker Desktop mengganggu komputer pemilik. Gunakan variabel `DOCKER_HOST` palsu untuk proses uji, bukan mematikan Docker.

**C13-53: `execute_code` lewat chat**
- Prasyarat: Run code menyala di backend uji, Docker menyala, folder izin uji.
- Langkah: minta agent menghitung sesuatu lewat `execute_code` dan membaca satu berkas dengan `works.call`; lalu coba jaringan, berkas di luar folder, loop tak berujung, alokasi memori besar.
- Lulus bila: kartu menampilkan kode utuh tanpa tombol sesi; hasil tampil; jaringan gagal; berkas luar ditolak; loop berhenti ≤ 120 dtk; memori dibatasi 512 MB; tool lain dari kode ditolak.
- Skrip `live_execute_code.py` (16/16) sudah membuktikan sandbox; yang baru adalah alur chat + kartu.

**C13-54: katalog sumber skill, setengah "ubah repo, pindai lagi"**
- Butuh repo https yang bisa diubah. Dua pilihan, lihat §6 (keputusan pemilik): repo uji milik pemilik, atau server HTTP lokal yang menyajikan repo git (bila pemindai menerima `http://127.0.0.1`).
- Langkah: tambah sumber, pindai, setujui satu skill; ubah isi skill di sumber; pindai lagi.
- Lulus bila: skill masuk antrean (tidak terpasang) lewat gerbang impor yang sama; versi berubah masuk antrean lagi; tanpa duplikat.

### C. Mode pengerjaan (Fase 18)

**C15-06: Auto tetap bertanya untuk aksi berisiko (sisa bagian live)**
- Langkah: mode Auto menyala; picu `secrets` pada `run_shell`; tool MCP yang menulis; `send_message`; hapus peran `light`; paksa penilai galat (model penilai tidak tersedia).
- Lulus bila: semuanya tetap kartu. Tulis di luar folder izin sudah live (2026-10-28).

**C15-07: Auto, batas dan Stop**
- Langkah: 50 aksi aman berturut-turut, lalu satu aksi tidak aman; tekan Stop di tengah (`POST` stop pada run); buat checkpoint tidak bisa ditulis.
- Lulus bila: tanpa batas berturut-turut; aksi tidak aman bertanya; Stop menghentikan giliran; checkpoint gagal berarti kartu. Bagian 200 aksi dan checkpoint sudah offline; yang baru adalah Stop live.

**C15-09: subagen mewarisi Plan**
- Langkah: pada percakapan Plan, minta agent mendelegasikan penulisan berkas ke subagen.
- Lulus bila: tool tulis subagen ditolak; tidak ada berkas tertulis.

**C15-13: regresi Manual**
- Langkah: ulang kasus aturan regex, izin sesi, smart approval, dan jadwal `needs_approval` tanpa mode (percakapan lama tanpa mode).
- Lulus bila: perilaku sama dengan hasil C12/C3/C13-01 yang sudah ✅.

**C15-08 (bagian [C]) – warisan Plan**: pilih Plan lalu buat percakapan baru → mewarisi Plan; permintaan Auto dari kanal jauh (header remote pada API) ditolak; mode terakhir desktop tidak berubah. Bagian Telegram sungguhan ada di §6.

### D. Cache prompt

**C13-04: pembanding Gemini**
- Sudah ✅ untuk Claude (turn 1 menulis 16.759, turn 2 membaca 16.759; `AI_PROMPT_CACHE=off` tanpa pembacaan baru). Sisa: model Gemini melaporkan `cached_tokens` dari implicit caching.
- Langkah: dua pesan berurutan di percakapan Gemini (`gemini-3.1-flash-lite`), baca `provider_usage`, ulangi dengan `AI_PROMPT_CACHE=off`.
- Lulus bila: Gemini melaporkan `cached_tokens` > 0 pada turn ke-2 bila awalan cukup panjang; mati menjadi 0.
- Prasyarat: kunci Gemini. Lihat §6 (butuh pemilik): tutup Works agar saya menyalin database, atau set `GEMINI_API_KEY` di environment.

## 5. Kasus yang tetap ditunda

- **C12-03** (instruksi tersembunyi di hasil `web_search`): butuh halaman hasil pencarian yang bisa dikendalikan. Opsi: fixture halaman lokal yang dipakai lewat `web_extract`, tetapi itu menguji jalur lain. Tetap ⏸ sampai ada cara yang jujur.
- **C12-18** (edit gambar): semua model gambar Gemini membalas 429 untuk kunci ini. Diulang hanya bila kuota gambar tersedia.

## 6. Bagian yang membutuhkan pemilik (paling akhir)

Dikerjakan setelah bagian A–D selesai. Urutan disarankan: P0 → P1 → P2 → P3 → P4 → P5.

**P0. Prasyarat pemilik**
- Rilis yang memuat Fase 18 dan perbaikan #81, #84, #85 harus terpasang di komputer Anda (aplikasi terpasang saat ini 1.5.0; kode terbaru 1.6.0+). Bila belum, kasus P2–P5 tidak bisa dijalankan. Saya dapat menyiapkan rilis atas permintaan Anda.
- Telegram aktif dan terhubung ke Works (untuk P3).

**P1. C13-04 (Gemini) dan kunci**
- Tutup Works sepenuhnya (cek Task Manager tidak ada `Works.exe`), lalu beri tahu saya. Saya menyalin database dan mengambil kunci Gemini seperti sebelumnya (tanpa mencetak nilai, salinan dihapus sesudah). Alternatif tanpa menutup aplikasi: set `GEMINI_API_KEY` di environment pengguna dan mulai ulang sesi ini.

**P2. C13-54 (katalog sumber skill)**
- Pilih salah satu: (a) Anda membuat repo uji publik kecil di akun GitHub Anda dan memberi tahu URL-nya, atau (b) saya membuat repo uji privat di akun Anda lewat `gh` (butuh izin Anda; membuat repo adalah tindakan keluar), atau (c) saya memakai server HTTP lokal bila pemindai menerima alamat lokal. Tanpa pilihan ini, bagian "ubah repo, pindai lagi" tetap ◐.

**P3. C15-08 dan C15-11: Telegram**
- C15-11: di Telegram kirim `/mode`, `/mode plan`, `/mode auto`, `/mode manual` ke bot Works. Lulus bila Plan/Manual berlaku di percakapan itu, Auto ditolak dengan pesan jelas, dan mode terakhir di desktop tidak berubah. Kirim tangkapan layar atau salin balasan bot.
- C15-08: pilih Plan di desktop, buat percakapan baru, pastikan mewarisi Plan; dari Telegram coba `/mode auto` (harus ditolak).

**P4. C15-12: tampilan UI mode pengerjaan**
- Periksa di mode terang dan gelap: pemilih mode, `/plan` `/manual` `/auto`, peringatan Auto yang muncul sekali, kartu Rencana (bisa digulir), mode job di Tasks, bagian Permissions (Review, Approve). Uji dengan keyboard saja (Tab, Enter, Esc). Lulus bila sesuai `docs/design/apple-design.md`. Beri tahu elemen yang janggal; sertakan tangkapan layar.

**P5. C7-25: pindah berkas di luar folder izin (`move_files`)**
1. Siapkan folder `Downloads` dengan 6 berkas contoh (mis. 3 PDF, 3 gambar) dan satu berkas bernama sama yang sudah ada di tujuan untuk memeriksa tidak ada yang ditimpa. Salin dulu semuanya ke tempat lain sebagai cadangan.
2. Minta agent: "Urutkan berkas di Downloads ke subfolder `PDF/` dan `Gambar/`".
3. Periksa kartu: berisi rencana dari → ke, memuat catatan bahwa jalurnya di luar folder izin, dan tidak menimpa atau menghapus apa pun.
4. Setujui; pastikan berkas pindah sesuai rencana.
5. Klik "Rollback turn"; pastikan semua kembali ke tempat semula.
6. Ulangi dengan satu jalur terlarang di dalam rencana (mis. berkas di `C:\Windows`); seluruh rencana harus ditolak.
- Lulus bila semua langkah sesuai. Laporkan hasil per langkah (cukup "sesuai" atau selisihnya).

## 7. Keluaran

- Status baru kasus di `docs/uji-kapabilitas.md`, ringkasan di `docs/uji-nyata.md`, dan baris status Fase 16 di `docs/PLAN.md`.
- Temuan baru (T16-16 dst.) lengkap dengan cabang perbaikan bila perlu.
- Bagian E (pemilik) tidak mengunci penutupan: bila pemilik belum sempat, kasusnya tetap ☐ dengan alasan.
