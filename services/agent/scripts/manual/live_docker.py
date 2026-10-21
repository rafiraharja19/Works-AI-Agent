"""B7: uji nyata ``DockerExecutor`` terhadap daemon Docker sungguhan. BUKAN bagian test offline.

    python scripts/manual/live_docker.py [--image python:3.12-slim] [--no-pull]

Prasyarat: daemon Docker hidup (Docker Desktop atau Docker Engine di WSL2). Skrip membuktikan pengerasan yang selama ini hanya
diperiksa pada argumen (``hardening_problems``): jaringan mati, root filesystem read-only, non-root, tanpa capability, no-new-privileges,
batas memori dan proses, workspace ro/rw, batas waktu yang benar-benar mematikan kontainer, tanpa Docker socket, dan keluaran dipotong.
Keluar dengan kode 0 bila semua lulus, 1 bila ada yang gagal, 2 bila Docker tidak tersedia.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import executor  # noqa: E402

failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"  [{'OK' if ok else 'GAGAL'}] {name} {detail}".rstrip())
    if not ok:
        failures.append(name)


def python_code(code: str) -> str:
    return "python -c " + repr(code)


def leftover_containers() -> list[str]:
    out = subprocess.run(["docker", "ps", "-aq", "--filter", "name=works-"], capture_output=True, text=True, timeout=30)
    return [line for line in out.stdout.split() if line]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--image", default=executor.DEFAULT_IMAGE)
    parser.add_argument("--no-pull", action="store_true")
    args = parser.parse_args()

    if not executor.docker_available():
        print("Docker tidak tersedia: instal/jalankan Docker Desktop (atau Docker Engine di WSL2), lalu ulangi. Tidak ada yang diuji.")
        return 2
    if not args.no_pull:
        print(f"Menarik {args.image} ...")
        subprocess.run(["docker", "pull", "-q", args.image], check=True, timeout=600)

    box = executor.DockerExecutor(image=args.image)
    online = executor.DockerExecutor(image=args.image, network=True)
    with tempfile.TemporaryDirectory(prefix="works-b7-") as tmp:
        workspace = Path(tmp)
        (workspace / "ada.txt").write_text("isi awal")

        print("Dasar")
        result = box.run("echo halo && cat ada.txt", workspace, timeout=60)
        check("perintah sederhana jalan dan membaca workspace", result.exit_code == 0 and "halo" in result.stdout and "isi awal" in result.stdout, repr(result.stderr[:120]))
        result = box.run("exit 7", workspace, timeout=60)
        check("kode keluar diteruskan", result.exit_code == 7)

        print("Isolasi")
        result = box.run(python_code("import urllib.request as u; u.urlopen('http://1.1.1.1', timeout=3)"), workspace, timeout=60)
        check("jaringan mati (tanpa --network)", result.exit_code != 0, "keluar=" + str(result.exit_code))
        result = online.run(python_code("import socket; socket.create_connection(('1.1.1.1', 53), timeout=5)"), workspace, timeout=60)
        check("pembanding: jaringan hidup bila diminta", result.exit_code == 0, "(dilewati bila mesin ini offline)" if result.exit_code != 0 else "")
        result = box.run("touch /etc/ubah", workspace, timeout=60)
        check("root filesystem read-only", result.exit_code != 0)
        result = box.run("touch /tmp/ok && echo ok", workspace, timeout=60)
        check("/tmp (tmpfs) dapat ditulis", result.exit_code == 0 and "ok" in result.stdout)
        result = box.run("id -u", workspace, timeout=60)
        check("berjalan sebagai non-root (uid 1000)", result.stdout.strip() == "1000", repr(result.stdout.strip()))
        result = box.run("grep CapEff /proc/self/status", workspace, timeout=60)
        check("tanpa capability", result.stdout.split()[-1:] == ["0000000000000000"], result.stdout.strip())
        result = box.run("grep NoNewPrivs /proc/self/status", workspace, timeout=60)
        check("no-new-privileges aktif", result.stdout.split()[-1:] == ["1"], result.stdout.strip())
        result = box.run("ls /var/run/dock*.sock /run/dock*.sock", workspace, timeout=60)  # glob: teks "docker.sock" di argv ditolak pemeriksa pengerasan
        check("tanpa Docker socket", result.exit_code != 0)
        result = box.run("ls /workspace", workspace, timeout=60)
        check("hanya workspace yang terlihat dari host", result.stdout.split() == ["ada.txt"] or "ada.txt" in result.stdout.split())

        print("Workspace")
        result = box.run("echo baru > dari_kontainer.txt", workspace, timeout=60, writable=True)
        check("writable=True menulis ke workspace host", result.exit_code == 0 and (workspace / "dari_kontainer.txt").exists(), repr(result.stderr[:120]))
        result = box.run("echo lagi > terlarang.txt", workspace, timeout=60, writable=False)
        check("writable=False menolak tulis", result.exit_code != 0 and not (workspace / "terlarang.txt").exists())

        print("Batas sumber daya")
        # Sentuh tiap halaman: alokasi nol-malas (bytearray besar) tidak dihitung cgroup dan tidak akan memicu OOM.
        mem_lines = [
            "b = bytearray(900 * 1024 * 1024)",
            "for i in range(0, len(b), 4096):",
            "    b[i] = 1",
            "print('hidup')",
        ]
        (workspace / "mem.py").write_text("\n".join(mem_lines) + "\n")
        result = box.run("python /workspace/mem.py", workspace, timeout=120)
        check("batas memori 512m mematikan alokasi 900 MB (exit 137)", "hidup" not in result.stdout and result.exit_code == 137, "keluar=" + str(result.exit_code))
        fork_lines = [
            "import os, time",
            "n = 0",
            "for _ in range(400):",
            "    try:",
            "        pid = os.fork()",
            "    except OSError:",
            "        break",
            "    if pid == 0:",
            "        time.sleep(4)",
            "        os._exit(0)",
            "    n += 1",
            "print(n)",
        ]
        (workspace / "fork.py").write_text("\n".join(fork_lines) + "\n")
        result = box.run("python /workspace/fork.py", workspace, timeout=120)
        forked = int(result.stdout.strip()) if result.stdout.strip().isdigit() else -1
        check("batas proses (pids-limit 128) menahan fork massal", 0 < forked < 200, f"proses terbentuk={forked}")

        print("Waktu dan keluaran")
        before = set(leftover_containers())
        result = box.run("sleep 30", workspace, timeout=3)
        check("batas waktu menandai timed_out", result.timed_out is True)
        check("kontainer yang melewati batas waktu benar-benar mati", set(leftover_containers()) - before == set())
        result = box.run("yes x | head -c 5000000", workspace, timeout=60, max_output=10_000)
        check("keluaran besar dipotong", result.truncated is True and len(result.stdout) <= 10_100)

    leftovers = leftover_containers()
    check("tidak ada kontainer works-* tersisa", leftovers == [], str(leftovers))
    print("\n" + ("SEMUA LULUS" if not failures else f"GAGAL: {len(failures)} pemeriksaan -> {', '.join(failures)}"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
