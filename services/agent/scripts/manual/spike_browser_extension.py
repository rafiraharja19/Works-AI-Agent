"""Spike 19.10b (dijalankan PEMILIK, tidak ikut installer): membuktikan dua hal tentang browser harian sebelum mode ``personal`` dipakai.

1. ``cdp``: Edge/Chrome yang dijalankan dengan ``--remote-debugging-port`` TANPA ``--user-data-dir`` (profil harian) mengabaikan port itu, sehingga CDP biasa tidak bisa menjangkau profil harian.
   Langkah: TUTUP SEMUA jendela Edge/Chrome dulu. Skrip membuka browser dengan profil harian dan port uji, menunggu, lalu memeriksa apakah port menjawab. Browser yang dibukanya ditutup lagi.
2. ``extension``: ``@playwright/mcp --extension`` benar-benar memakai Playwright Extension di browser harian. Langkah: pasang "Playwright Extension" dari Chrome Web Store di browser harian,
   biarkan browser terbuka, jalankan skrip, lalu izinkan sambungan di browser bila diminta. Skrip memanggil ``browser_tabs list`` (baca saja) dan mencetak hasilnya. Tidak ada yang diubah di halaman.

Contoh (dari ``services/agent``):
    .venv/Scripts/python.exe scripts/manual/spike_browser_extension.py cdp
    .venv/Scripts/python.exe scripts/manual/spike_browser_extension.py extension --browser msedge

Skrip tidak membaca cookie, tidak menyalin profil, dan tidak menulis apa pun ke folder profil. Hasil yang diharapkan: ``cdp`` melaporkan port TIDAK menjawab; ``extension`` mencetak daftar tab.
"""

import argparse
import asyncio
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import browser_control  # noqa: E402

TEST_PORT = 9223
PACKAGE = "@playwright/mcp@0.0.83"


def cdp_step() -> int:
    executable = browser_control.find_browser()
    if not executable:
        print("Edge atau Chrome tidak ditemukan.")
        return 2
    print(f"Browser: {executable}")
    print("Pastikan SEMUA jendela browser itu sudah ditutup (cek Task Manager). Tekan Enter untuk melanjutkan, Ctrl+C untuk batal.")
    input()
    process = subprocess.Popen([executable, f"--remote-debugging-port={TEST_PORT}", "--remote-debugging-address=127.0.0.1", "about:blank"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)  # noqa: S603
    try:
        answered = False
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{TEST_PORT}/json/version", timeout=1.5) as response:  # noqa: S310 - hanya 127.0.0.1
                    answered = response.status == 200
                    break
            except Exception:  # noqa: BLE001
                time.sleep(0.5)
        print("HASIL: port debugging MENJAWAB pada profil harian." if answered else "HASIL: port debugging TIDAK menjawab pada profil harian (sesuai dugaan: CDP biasa tidak bisa dipakai di profil harian).")
        return 1 if answered else 0
    finally:
        process.terminate()


async def extension_step(browser: str, profile: str) -> int:
    from mcp import StdioServerParameters
    from mcp.client.client import Client

    import executor

    args = ["-y", PACKAGE, "--extension", "--browser", browser]
    if profile:
        args += ["--profile-dir-name", profile]
    print("Menjalankan: npx " + " ".join(args))
    print("Bila browser harian menampilkan permintaan untuk mengizinkan sambungan, izinkan. Menunggu sampai 60 detik...")
    params = StdioServerParameters(command="npx.cmd" if sys.platform == "win32" else "npx", args=args, env=executor.minimal_env({}))
    try:
        async with Client(params) as client:
            tools = await asyncio.wait_for(client.list_tools(), 60)
            print(f"Server menjawab: {len(tools.tools)} tool.")
            result = await asyncio.wait_for(client.call_tool("browser_tabs", {"action": "list"}), 60)
            texts = [getattr(block, "text", "") for block in result.content]
            print("HASIL browser_tabs list:\n" + "\n".join(texts)[:1500])
            return 0 if not result.is_error else 1
    except Exception as exc:  # noqa: BLE001
        print(f"HASIL: gagal ({type(exc).__name__}). Apakah Playwright Extension terpasang dan browser harian terbuka?")
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("step", choices=("cdp", "extension"))
    parser.add_argument("--browser", default="msedge", choices=("msedge", "chrome"))
    parser.add_argument("--profile", default="", help="nama folder profil, mis. 'Profile 1' (opsional)")
    args = parser.parse_args()
    return cdp_step() if args.step == "cdp" else asyncio.run(extension_step(args.browser, args.profile))


if __name__ == "__main__":
    raise SystemExit(main())
