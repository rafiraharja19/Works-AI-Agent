"""Manual (Windows, Ollama asli terpasang, Ollama TIDAK sedang berjalan): server yang dinyalakan Works tetap hidup sesudah `taskkill /PID <backend> /T /F`.

Meniru Quit Works: proses "backend" tiruan (interpreter yang sama) memanggil `local_runtime.start("ollama")`, lalu tes mematikan seluruh pohonnya
seperti `apps/desktop/src/backend.mjs` dan memeriksa 127.0.0.1:11434 masih menjawab. Ollama yang dijalankan tes ini dimatikan di akhir.

    cd services/agent && .venv/Scripts/python.exe scripts/manual/local_runtime_survives_taskkill.py
"""

import os
import subprocess
import sys
import time
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AGENT_DIR))

import local_runtime as lr  # noqa: E402

CHILD = "import local_runtime as lr, json; print(json.dumps(lr.start('ollama')), flush=True); import time; time.sleep(600)"


def main() -> int:
    if sys.platform != "win32":
        print("hanya Windows")
        return 2
    if lr.port_alive(11434) or lr.locate("ollama") is None:
        print("syarat: Ollama terpasang dan tidak sedang berjalan")
        return 2
    env = {**os.environ, "WORKS_API_TOKEN": "uji-rahasia", "PYTHONPATH": str(AGENT_DIR)}
    backend = subprocess.Popen([sys.executable, "-c", CHILD], cwd=AGENT_DIR, env=env, stdout=subprocess.PIPE, text=True)
    try:
        print("hasil start:", backend.stdout.readline().strip())
        deadline = time.monotonic() + 60  # start lambat (mis. pertama kali) boleh melewati 20 detik rute; tunggu sampai menjawab
        while not (ok_before := lr.port_alive(11434)) and time.monotonic() < deadline:
            time.sleep(1)
        subprocess.run(["taskkill", "/PID", str(backend.pid), "/T", "/F"], capture_output=True, check=False)
        backend.wait(timeout=10)
        time.sleep(2)
        ok_after = lr.port_alive(11434)
        print(f"menjawab sebelum taskkill: {ok_before}; sesudah taskkill /T /F backend: {ok_after}")
        return 0 if ok_before and ok_after else 1
    finally:
        subprocess.run(["taskkill", "/F", "/T", "/IM", "ollama.exe"], capture_output=True, check=False)
        if backend.poll() is None:
            backend.kill()


if __name__ == "__main__":
    sys.exit(main())
