# Izin, audit, eksekusi, dan tool lokal (Fase 4)

Dokumen ini tumbuh bersama Fase 4; bagian yang belum dikerjakan ditandai.

## Tingkat izin (`permissions.py`)
| Tingkat | Desktop / web-remote | Telegram |
|---|---|---|
| `read` | otomatis | otomatis |
| `write` | konfirmasi | konfirmasi lewat tombol |
| `exec` (shell, hapus, kirim) | konfirmasi | konfirmasi, atau ditolak kecuali `WORKS_TELEGRAM_EXEC=on` |

Jalur file harus berada di folder yang diizinkan (`allowed_folders`, akses `read` atau `readwrite`). `..`, symlink yang keluar folder,
akar drive, dan path kosong/ber-NUL ditolak. Tanpa folder terdaftar, semua jalur ditolak.

## Log audit (`store/audit.py`, tabel `audit_log`)
Append-only: trigger SQLite menolak `UPDATE` dan `DELETE`. Mencatat kanal, tugas, alat, tingkat, dan keputusan
(`allowed`, `asked`, `approved`, `denied`, `blocked`, `executed`, `failed`) dengan ringkasan pendek tanpa isi file atau rahasia.

## Executor (`executor.py`)
| Backend | Perilaku |
|---|---|
| `HostExecutor` (default, `WORKS_EXEC_BACKEND=host`) | PowerShell di Windows, `sh` di tempat lain; timeout (default 60 dtk, maks 600) membunuh pohon proses; keluaran dipotong (64 KB); environment minimal tanpa kunci API/token; stdin ditutup |
| `DockerExecutor` (`WORKS_EXEC_BACKEND=docker`) | `docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit --memory --cpus --user 1000:1000`; workspace di-mount `ro` kecuali diminta `rw`; argv diperiksa `hardening_problems` (tanpa `--privileged`, `docker.sock`, `--net=host`, `--cap-add`, `--device`) |

Status uji Docker: `DockerExecutor` diuji dengan runner palsu (argv, timeout -> `docker kill`, daemon mati -> `ExecutorError`).
Spike nyata belum bisa dijalankan: Docker Desktop terpasang tetapi daemon (distro WSL `docker-desktop`) sedang berhenti. Jalankan Docker Desktop lalu
`docker run --rm --network none python:3.12-slim echo ok` untuk memverifikasi.

## Tool lokal (`tools_local.py`)
| Tool | Tingkat | Perilaku |
|---|---|---|
| `list_dir`, `read_file` | `read` | otomatis; hanya di folder yang diizinkan; hasil ditandai data tidak tepercaya; file biner/besar ditolak |
| `write_file` | `write` | tidak langsung dieksekusi: dispatcher mengembalikan penanda `__approval__`; tidak menimpa tanpa `overwrite=true` |
| `run_shell` | `exec` | idem; `cwd` harus folder `readwrite`; keluaran ditandai tidak tepercaya; Telegram ditolak kecuali `WORKS_TELEGRAM_EXEC=on` |

Tool ditawarkan ke model hanya bila minimal satu folder sudah diizinkan dan percakapan bukan incognito/side chat.

### Alur persetujuan (memakai ulang jeda `ask_user_question`)
1. Model memanggil `write_file`/`run_shell` -> dispatcher memeriksa jalur dan kebijakan, mencatat `asked`, lalu loop agent berhenti dengan kartu
   `ask_user_question` ("Persetujuan": opsi `Setujui` / `Tolak`). Panggilan lain di giliran yang sama dijawab `deferred`.
2. State jeda membawa `approval` (`tool`, `args`, `slot`, `results`); `resume_guard` memvalidasinya (tool hanya `write_file`/`run_shell`, slot kosong).
3. Jawaban `Setujui` (tepat itu; teks bebas atau jawaban lain = tolak) -> `run_approval` memeriksa ulang jalur lalu mengeksekusi, mencatat
   `approved` (aktor `user`) dan `executed`/`failed`; hasilnya masuk slot dan model melanjutkan. `Tolak` -> hasil `denied_by_user`.
4. Kartu ini bisa dijawab dari kanal mana pun lewat `ChannelLayer.pending_approval/answer_approval` (Telegram memakai tombol inline di Fase 10).

## Data tidak tepercaya (`untrusted.py`)
Hasil `read_file`, `list_dir`, `run_shell`, dan `web_search` diberi `untrusted_notice` + `source`. Penegakan ada di kode (tool berefek samping selalu
minta persetujuan), bukan di prompt, sehingga instruksi tersembunyi di file/web tidak dapat memicu tindakan tanpa persetujuan.
