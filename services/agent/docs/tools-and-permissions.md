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
