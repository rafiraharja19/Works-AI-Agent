"""Uji live 15.8-c: tool execute_code di Docker SUNGGUHAN (python:3.12-slim). Butuh daemon Docker; tanpa LLM dan tanpa rahasia pengguna.

Memeriksa isolasi yang tidak bisa dibuktikan tes unit: jaringan mati, root read-only, berkas pengguna tidak di-mount, batas memori, batas waktu, RPC works.call lewat stdin/stdout.
"""
import json
import os
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(tempfile.mkdtemp(prefix="live-exec-"))
os.environ["WORKS_DATA_DIR"] = str(ROOT / "data")
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.chdir(str(Path(__file__).resolve().parents[2]))

import secret_store  # noqa: E402
import tools_execute_code as tec  # noqa: E402
from store import audit, db  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" :: {detail}" if detail and not ok else ""), flush=True)


db.reset(str(ROOT / "works.db"))
secret_store.set_backend(secret_store.MemoryBackend())
folder = ROOT / "files"
folder.mkdir()
(folder / "catatan.txt").write_text("isi catatan live", encoding="utf-8")
outside = ROOT / "luar"
outside.mkdir()
(outside / "rahasia.txt").write_text("DI-LUAR-FOLDER", encoding="utf-8")
audit.add_folder(str(folder), "readwrite")

check("Docker menjawab", tec.docker_ready(force=True))
check("mati bawaan", not tec.enabled())
tec.set_enabled(True)
check("ditawarkan setelah dinyalakan", tec.available())

started = time.monotonic()
r = tec.run_code("print('halo dari kontainer'); import sys; print(sys.version.split()[0])")
check("kode sederhana jalan di kontainer", r.get("exit_code") == 0 and "halo dari kontainer" in r.get("stdout", "") and "3.12" in r.get("stdout", ""), json.dumps(r)[:300])
print(f"   (waktu mulai kontainer: {round(time.monotonic() - started, 1)} dtk)", flush=True)

r = tec.run_code("import socket\ntry:\n    socket.create_connection(('1.1.1.1', 53), timeout=3)\n    print('TERHUBUNG')\nexcept OSError as e:\n    print('JARINGAN-MATI', type(e).__name__)\n")
check("jaringan mati", "JARINGAN-MATI" in r.get("stdout", "") and "TERHUBUNG" not in r.get("stdout", ""), json.dumps(r)[:300])

r = tec.run_code("import os\nfor path in ('/workspace/x.txt', '/etc/x.txt', '/usr/x.txt'):\n    try:\n        open(path, 'w').write('x'); print('DITULIS', path)\n    except OSError as e:\n        print('RO', path, type(e).__name__)\nopen('/tmp/ok.txt', 'w').write('x'); print('TMP-OK')\n")
check("root read-only, /tmp boleh", "DITULIS" not in r.get("stdout", "") and "TMP-OK" in r.get("stdout", ""), json.dumps(r)[:300])

r = tec.run_code(f"import os\nprint(os.path.exists(r'{folder}'), os.path.exists('/mnt'), os.listdir('/workspace'))\n")
check("folder pengguna TIDAK di-mount (hanya pembungkus di /workspace)", r.get("stdout", "").startswith("False") and "runner.py" in r.get("stdout", ""), json.dumps(r)[:300])

r = tec.run_code(f"import json\nprint(json.dumps(works.call('list_dir', {{'path': r'{folder}'}}))[:200])\nprint(works.call('read_file', {{'path': r'{folder / 'catatan.txt'}'}})['content'])\n")
check("works.call membaca berkas di folder yang diizinkan", r.get("exit_code") == 0 and "isi catatan live" in r.get("stdout", "") and r.get("rpc_calls") == 2, json.dumps(r)[:400])

r = tec.run_code(f"try:\n    works.call('read_file', {{'path': r'{outside / 'rahasia.txt'}'}})\n    print('TERBACA')\nexcept RuntimeError as e:\n    print('DITOLAK', str(e).split(':')[0])\n")
check("berkas di luar folder yang diizinkan ditolak", "DITOLAK permission_denied" in r.get("stdout", "") and "DI-LUAR" not in r.get("stdout", ""), json.dumps(r)[:300])

r = tec.run_code("try:\n    works.call('run_shell', {'command': 'whoami'})\n    print('JALAN')\nexcept RuntimeError as e:\n    print('TOLAK', str(e).split(':')[0])\n")
check("tool lain tidak bisa dipanggil dari kode", "TOLAK not_allowed" in r.get("stdout", ""), json.dumps(r)[:300])

r = tec.run_code("data = bytearray(900 * 1024 * 1024)\nfor i in range(0, len(data), 4096):\n    data[i] = 1\nprint('ALOKASI-LOLOS')\n")
check("batas memori 512 MB (alokasi 900 MB dimatikan)", "ALOKASI-LOLOS" not in r.get("stdout", "") and r.get("exit_code") not in (0, None), json.dumps(r)[:300])

t0 = time.monotonic()
r = tec.run_code("while True:\n    pass\n", timeout=8)
check("loop tak berujung dihentikan pada batas waktu", r.get("timed_out") is True and time.monotonic() - t0 < 40, json.dumps(r)[:300])

r = tec.run_code("import os\nprint(os.getuid())\n")
check("berjalan bukan sebagai root", r.get("stdout", "").strip() == "1000", json.dumps(r)[:300])

r = tec.run_code("import sys\nfor _ in range(60):\n    sys.stdout.write('x' * 50000 + chr(10))\n")
check("banjir keluaran dipotong tanpa macet", r.get("truncated") is True and len(r.get("stdout", "")) <= tec.MAX_OUTPUT_CHARS and r.get("exit_code") == 0, f"{r.get('exit_code')} {len(r.get('stdout', ''))}")

import subprocess  # noqa: E402

left = subprocess.run(["docker", "ps", "-a", "--filter", "name=works-code-", "--format", "{{.Names}}"], capture_output=True, text=True).stdout.split()
check("tidak ada kontainer sisa (--rm dan docker kill)", left == [], str(left))

dump = json.dumps(db.rows("SELECT * FROM audit_log"), default=str)
check("audit memuat nama tool RPC tanpa isi berkas", "works.call read_file" in dump and "isi catatan live" not in dump)

failed = [item for item in results if not item[1]]
print(f"\nRINGKASAN: {len(results) - len(failed)}/{len(results)} lulus", flush=True)
sys.exit(1 if failed else 0)
