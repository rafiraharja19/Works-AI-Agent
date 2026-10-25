# Rencana: status run + feed aktivitas (15.11) dan delegasi agent coding eksternal (15.12)

Draf usulan; tiga keputusan pemilik tercatat di bawah (2026-10-25). Turunan dari [audit-orca.md](audit-orca.md) dan [audit-orca-lanjutan.md](audit-orca-lanjutan.md). Belum dimasukkan ke `docs/PLAN.md` karena berkas itu sedang diubah sesi lain; baris siap-tempel ada di §5. Format mengikuti PLAN: irisan kecil, satu commit per irisan, test dulu, dokumen ikut berubah, BERHENTI di titik yang menyentuh keamanan.

> **Status (audit ulang 2026-10-25): `docs/PLAN.md` menang bila berbeda dari dokumen ini.** Sudah masuk PLAN.md (§15.11, §15.12, §8). Koreksi utama: tab Activity di Tasks diganti (tanpa sidebar/`Ctrl+5`); `waiting` diturunkan dari `pending_tool_calls`/`needs_approval`, tanpa frame `run_status` dan tanpa tabel `activity_reads` (pakai `seen_at`); ada status `paused` dan sumber tambahan (background, workflow, goal); notifikasi latar → desktop (keputusan pemilik, tanpa titik BERHENTI); git lewat `subprocess` argv langsung, bukan `executor`; retensi `agent_runs` = `log_days`; token Claude Code satu token bersama penilai; 15.11 dikerjakan setelah 15.10, 15.12 setelah 15.11 (didahului 15.13 dan 15.9).

Fakta kode yang menjadi dasar (dibaca 2026-10-25):
- `run_manager.py`: status run hanya `running` lalu salah satu akhir (`completed`, `failed`, `cancelled`, `interrupted`, `budget_exceeded`); event `task_status` hanya untuk akhir tak normal. Permintaan izin/pertanyaan lewat frame `ask_user_question` dan `pending_tool_calls`, belum dipetakan ke status run.
- `inbox.py` sudah mengumpulkan antrean keputusan; `notifier.py` + `notifications` melayani desktop/Telegram/history; Electron membaca `GET /api/notifications/stream`.
- `process_manager.py`: maks 4 proses latar, hanya executor `host`. `executor.py` menyediakan host dan Docker.
- `subagent_runs`, `agent_tasks`, `job_runs` sudah ada; `channels.py` menjaga kanal tidak menyentuh inti.

## Bagian A: 15.11 Status run dan feed aktivitas (`fase-15-11-status`)

**Tujuan.** Setiap pekerjaan agent (chat, jadwal, subagent, proses latar, kelak agent eksternal) punya satu status yang sama, terlihat di satu layar, dan sampai ke kanal yang dipakai pengguna. Dikerjakan **setelah 15.10** (15.5-f `/bg` dan delegate async sudah selesai dan memakai jalur inbox; kamus status diselaraskan di sini).

**Baca:** `services/agent/docs/` untuk `run_manager`, `notifier`, `inbox`; `apps/ui/src/routes/inbox.tsx`; `apps/desktop/src/notifications.mjs`; audit-orca-lanjutan §2-3 (A2).

**Skema status (satu kamus, di `run_status.py`)**
| Status | Arti | Sumber |
|---|---|---|
| `running` | sedang bekerja | `Run.status` |
| `waiting` | berhenti menunggu pengguna; `reason`: `approval` (kartu izin), `question` (`ask_user_question`), `auth` (kunci/login) | `pending_tool_calls`, frame tanya |
| `done` | selesai normal | `completed` |
| `failed` | gagal / `budget_exceeded` / `interrupted` | status akhir |
| `cancelled` | dihentikan pengguna | `cancelled` |
Plus `summary` (satu baris, disamarkan rahasia, maks 160 karakter) dan `updated_at`. Status lama di `agent_tasks` tidak diubah; kamus ini dipetakan di atasnya sehingga tidak ada migrasi data lama.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.11-a | Modul murni `run_status.py`: kamus di atas, `from_task(row)`, `from_job_run(row)`, `from_subagent_run(row)`, `from_process(info)`; urutan tampil (`waiting` > `running` > `failed` > `done`). Tanpa I/O. | Test pemetaan semua status lama; status tak dikenal jatuh ke `failed`, bukan galat |
| 15.11-b | *(dikoreksi)* `waiting` diturunkan dari `pending_tool_calls` + status `needs_approval`; tanpa frame baru di log Run dan tanpa tabel `activity_reads`; belum dibaca memakai `seen_at`. | Test: kartu izin memunculkan `waiting/approval`, jawaban menghilangkannya; tahan restart |
| 15.11-c | `GET /api/activity` (`?status=`, `?limit=`): gabungan tugas chat, jadwal, subagent, proses latar; terbaru dulu, dikelompokkan menurut urutan tampil; `POST /api/activity/read`. Kamus rute: route inventory + `api-endpoints.md`. | Test gabungan 4 sumber; paginasi; `read` menurunkan hitungan belum dibaca |
| 15.11-d | UI: isi tab **Activity** di Tasks diganti (tanpa sidebar dan tanpa `Ctrl+5`), daftar dikelompokkan menurut status dengan baris `summary`, klik membuka percakapan/tugas terkait, `Ctrl+F` memfilter. Pakai `Card`, `Badge`, `EmptyState`, token; satu tombol primary paling banyak. | Test UI; pemindai string Indonesia dan token hijau; tampilan 720/1280/1920 |
| 15.11-e | Kanal: `waiting` dan `done` untuk pekerjaan latar menjadi notifikasi OS (aturan sekarang: hanya jadwal) dan pesan Telegram dengan tombol Approve/Deny yang sudah ada; ada sakelar per jenis di Settings > Automation (atau pane yang ada). Notifikasi tidak berisi isi tool, hanya `summary`. | Test: waiting latar -> satu notifikasi, tanpa duplikat saat restart; teks disanitasi (`notificationText`) |
| 15.11-f | Tray: tooltip/menu menunjukkan jumlah `waiting`; klik membuka Activity. Kasus katalog live. | Test menu tray; kasus katalog C-baru |

**Keputusan yang perlu pemilik (BERHENTI sebelum 15.11-e):** apakah `done` pekerjaan latar boleh membunyikan notifikasi OS (bawaan saya: ya untuk latar, tidak untuk chat aktif).

**Risiko:** pemetaan status dari kode lama bisa salah pada kasus tepi (resume, budget). Mitigasi: 15.11-a murni dan diuji lebar; jangan mengubah `Run.status`.

## Keputusan pemilik (2026-10-25)
1. Fitur delegasi agent coding eksternal **diinginkan**.
2. Agent pertama **Claude Code**, diautentikasi **lewat token langganan, bukan API key** (lihat prinsip keamanan 3).
3. Agent eksternal **tidak pernah** jalan tanpa kartu persetujuan, untuk repo mana pun.

**Hal yang harus dicek sebelum 15.12-b (BERHENTI jika gagal):** (a) ketentuan layanan Anthropic untuk memakai token langganan dari program pihak ketiga; saya tidak memverifikasinya dan kebijakan ini bisa berubah. Pakai hanya bila ketentuan terbaru mengizinkan, atau jika Claude Code dijalankan sebagai CLI resmi yang dikendalikan pemilik (bukan Works menyalin token ke klien lain). (b) `claude setup-token` dan variabel `CLAUDE_CODE_OAUTH_TOKEN` ada pada versi terpasang dan berfungsi dengan `claude -p`; ini pengetahuan umum saya, bukan hasil uji. (c) Masa berlaku token dan perilaku bila kedaluwarsa (kartu harus berkata "token perlu dibuat ulang", bukan gagal diam-diam).

## Bagian B: 15.12 Delegasi ke agent coding eksternal (`fase-15-12-delegasi`)

**Tujuan.** Works bisa menitipkan tugas koding kepada CLI agent milik pemilik (Claude Code, Codex, OpenCode) yang bekerja di **git worktree terpisah**, lalu menerima ringkasan dan diff untuk ditinjau. Works tidak menjalankan banyak agent sebagai produk; ini satu tool dengan kartu persetujuan. Dikerjakan **setelah 15.11 dan 15.9**, **BERHENTI: tinjauan keamanan pemilik sebelum merge** (agent eksternal punya izin sendiri).

**Prasyarat:** 15.11 (status), registri tool tunggal (audit-orca-lanjutan B5; lakukan sebagai irisan 15.12-0 bila belum ada), perbaikan junction `search_files` (T1) sudah di `main`, Git terpasang, CLI agent terpasang dan login oleh pemilik (Works tidak menyimpan kredensial CLI).

**Prinsip keamanan (tidak boleh ditawar)**
1. Hanya di folder `readwrite` yang diizinkan; selalu di **worktree baru** di bawah folder itu (`.works-worktrees/<id>`), tidak pernah di checkout utama.
2. Selalu kartu persetujuan sebelum jalan: menampilkan agent, perintah persis, folder, prompt (disamarkan), batas waktu. Tidak ada "izinkan selalu" untuk eksekusi.
3. Autentikasi **Claude Code lewat token langganan, bukan API key** (keputusan pemilik): token dibuat pemilik dengan `claude setup-token`, disimpan di `secret_store` (Fernet), disuntik hanya sebagai `CLAUDE_CODE_OAUTH_TOKEN` pada proses anak saat spawn, tidak pernah ke model, log, audit, atau UI (hanya status "terpasang"). `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` dan semua kunci provider Works **dibuang** dari environment anak, sehingga tidak mungkin tertagih lewat API. Lainnya: environment minimal. Kartu menyatakan bahwa pemakaian dihitung ke langganan pemilik.
4. Keluaran agent adalah **data tidak tepercaya** bagi model utama (ditandai `untrusted`); ringkasan dan diff dikembalikan, bukan perintah.
5. Hasil tidak otomatis masuk checkout utama: merge hanya lewat kartu terpisah (diff ditampilkan), dan perubahan terproteksi (`permissions.is_protected`) tidak pernah dimerge oleh agent.
6. Batas: 1 agent eksternal bersamaan (bawaan), maks 30 menit, keluaran 1 MB, timeout membunuh pohon proses; jaringan keluar tidak dibatasi oleh Works (dinyatakan di kartu; pembatasan butuh Docker dan tidak dijanjikan).
7. Semua tercatat di `audit_log` (siapa, agent, folder, hasil, tanpa isi prompt penuh).

| Irisan | Isi | Selesai bila |
|---|---|---|
| 15.12-0 | **Registri tool tunggal** `tool_registry.py` (nama, tingkat izin, boleh-subagent, boleh-skill); `tools_memory`, `subagents`, `skill_format`, `supervisor/pipeline` membaca dari sana. Refactor mekanis tanpa perilaku baru. | Semua test lama hijau; menambah satu tool cukup di satu tempat (test buktikan) |
| 15.12-a | `worktrees.py`: `create(folder, base_ref)`, `list`, `remove`, `diff(worktree)`; hanya di folder `readwrite`, jalur dicek `_stays_inside`/`resolve_path`, nama dari id acak, tolak repo tanpa commit, tolak bila ada perubahan belum tersimpan di repo yang dipakai sebagai basis. Memakai `git` lewat `subprocess` argv langsung (runner yang bisa disuntik, `core.hooksPath` kosong), bukan `executor`. | Test di repo sementara: buat/hapus, folder di luar izin ditolak, junction ditolak, nama berbahaya ditolak |
| 15.12-b | `external_agents.py`: hanya **Claude Code** (`claude -p`; Codex tidak direncanakan kecuali diminta), deteksi biner dan versi, token langganan dari `secret_store` disuntik sebagai `CLAUDE_CODE_OAUTH_TOKEN` dan semua kunci API dibuang dari environment anak, susunan argumen aman (tanpa shell, prompt via stdin/berkas sementara). Pengecekan ketentuan layanan token (bagian Keputusan) dilakukan SEBELUM irisan ini. Tidak ada parsing keluaran proprietari selain kode keluar dan teks akhir. | Test dengan agent palsu (skrip): environment anak tidak memuat `ANTHROPIC_API_KEY`/kunci provider dan memuat token hanya bila terpasang; token tidak muncul di log/audit/hasil tool; biner tak ada -> pesan jelas; argumen berbahaya tidak sampai ke shell |
| 15.12-c | Tabel `agent_runs` (migrasi baru: id, agent, worktree, prompt_hash, status memakai kamus 15.11, mulai/selesai, ringkasan, exit_code) + pemetaan `run_status.from_agent_run`. Pemulihan saat restart: run `running` jadi `interrupted`, proses yatim dibunuh. | Test restart; retensi mengikuti `log_days` |
| 15.12-d | Tool `coding_agent` (`start`, `status`, `diff`, `stop`) lewat registri: `start` memicu kartu persetujuan (§ keamanan 2); berjalan di latar lewat `process_manager` (batas 4 tetap, 1 untuk agent eksternal); status mengalir ke Activity; selesai -> inbox + notifikasi. Hasil dibungkus `untrusted.mark`. Bukan untuk subagent dan bukan di incognito. | Test: tanpa persetujuan tidak jalan; subagent tidak melihat tool; keluaran ditandai tidak tepercaya; `stop` membunuh pohon proses |
| 15.12-e | Tinjauan hasil: `GET /api/agent-runs/{id}/diff`, kartu di chat dengan diff (komponen diff yang ada); anotasi baris dikirim sebagai pesan tindak lanjut ke agent yang sama (`--resume` bila CLI mendukung, jika tidak run baru dengan konteks). Merge ke cabang kerja lewat kartu terpisah (`git merge --no-ff` ke cabang yang dipilih pemilik, tidak pernah ke `main` tanpa kartu). | Test: merge menolak berkas terproteksi; konflik dilaporkan, bukan dipaksa; diff besar dipotong |
| 15.12-f | Pane **Developer > External agents** (atau Access): daftar agent terdeteksi, status login (hanya "terdeteksi/tidak"), batas, sakelar utama **mati bawaan**; teks kartu dan UI Inggris; satu tombol primary. | Test UI; pemindai hijau |
| 15.12-g | Adu hasil (opsional, setelah pemilik memutuskan): satu prompt ke N worktree dengan agent berbeda, tampilan banding, pilih pemenang. Hanya bila 15.12-a..f stabil. | Test banding 2 agent palsu; yang kalah dihapus dengan konfirmasi |
| 15.12-h | Audit sub-fase (`code-review` + `securitymaxxing:diff` + `securitymaxxing:injection` + `llm`), uji live dengan CLI sungguhan (butuh langganan/kunci pemilik), dokumen, katalog. | Kasus katalog live lulus oleh pemilik |

**Keputusan yang perlu pemilik (BERHENTI sebelum 15.12-b)**
- ~~Apakah fitur ini diinginkan~~: ya. ~~Agent pertama~~: Claude Code via token langganan. ~~Jalan tanpa kartu~~: tidak.
- Tersisa: hasil pengecekan ketentuan layanan token langganan (lihat di atas).

**Di luar cakupan:** ACP penuh dan dialek per agent (Orca butuh ±30 modul untuk itu), terminal interaktif tertanam, SSH/WSL/VM, banyak agent paralel sebagai tampilan utama.

**Risiko utama dan mitigasi**
| Risiko | Mitigasi |
|---|---|
| Agent eksternal memodifikasi berkas di luar worktree | Worktree terpisah, cwd dikunci, diff dibandingkan dengan daftar berkas terproteksi sebelum merge; dinyatakan di kartu bahwa Works tidak mengurung proses (kecuali Docker, tidak dijanjikan) |
| Injeksi prompt lewat repo yang dikerjakan | Keluaran agent `untrusted`; ringkasan dibatasi; merge selalu lewat kartu |
| Biaya tak terduga (langganan/kunci CLI) | Batas waktu dan konkurensi 1; catatan di kartu bahwa biaya ada di akun CLI pemilik |
| Proses yatim setelah crash | `agent_runs` + pembunuhan pohon proses saat start; `stop_all` saat berhenti |
| Perubahan format keluaran CLI | Hanya kode keluar + teks akhir yang dipakai; versi CLI dicatat di run |

## Bagian C: urutan, ukuran, dan titik BERHENTI
1. (Terpisah, segera) `fix-search-files-junction` untuk T1. Prasyarat keamanan bagi 15.12-a.
2. 15.11-a..d (nilai besar, aman), lalu BERHENTI 15.11-e untuk keputusan notifikasi, lalu 15.11-f. Audit sub-fase, PR, merge sesuai D2.
3. 15.12-0 (registri tool) boleh dikerjakan kapan saja sebelum tool baru berikutnya; lebih baik sebelum 15.9-e.
4. 15.12-a..f setelah keputusan pemilik; 15.12-g hanya bila diminta.
5. Rilis: 15.11 ikut rilis berikutnya (1.4.0); 15.12 sebaiknya rilis sendiri dengan sakelar mati bawaan.

Perkiraan: 15.11 ±6 irisan (kecil-sedang), 15.12 ±8 irisan (sedang, dengan tinjauan keamanan). Ini perkiraan kasar, bukan komitmen.

## 5. Baris siap-tempel untuk `docs/PLAN.md`
Tabel fase (§8):
```
| 15.11 | a–f *(setelah 15.10)* | ☐ |
| 15.12 | 0, a–h *(setelah 15.11 dan 15.9; BERHENTI tinjauan keamanan)* | ☐ |
```
Bagian sub-fase: salin tabel irisan §A dan §B di atas di bawah judul `#### 15.11 Status run dan feed aktivitas (`fase-15-11-status`)` dan `#### 15.12 Delegasi agent coding eksternal (`fase-15-12-delegasi`) — **BERHENTI: tinjauan keamanan pemilik sebelum merge**`.
Parameter baru untuk §3.4: konkurensi agent eksternal 1; batas waktu 30 menit; keluaran 1 MB; panjang `summary` 160 karakter.

## 6. Yang belum saya verifikasi
- Perilaku `claude -p` dan `codex exec` (argumen, kode keluar, `--resume`) berasal dari pengetahuan umum; harus dicek pada versi terpasang pemilik di 15.12-b.
- Tidak ada kode yang saya jalankan untuk rencana ini; semua baris tabel adalah usulan.
- Sesi utama sedang mengerjakan `fase-15-5-otomasi` dan mengubah `docs/PLAN.md`; urutan di atas perlu disesuaikan dengan keadaan terbaru sebelum dimasukkan.
