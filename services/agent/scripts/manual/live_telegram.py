"""Uji nyata Telegram (Fase 12.2): memeriksa token bot dan jalur polling TANPA mengirim pesan ke siapa pun.

Pemakaian (token lewat variabel lingkungan, tidak pernah ditulis ke berkas atau dicetak):
    set TELEGRAM_BOT_TOKEN=...            (PowerShell: $env:TELEGRAM_BOT_TOKEN="...")
    .venv/Scripts/python.exe scripts/manual/live_telegram.py

Memeriksa: token valid (getMe), tidak ada webhook yang bentrok dengan long polling, dan satu putaran getUpdates berhasil.
Sisanya (pairing, allowlist, perintah, tombol inline) dijalankan pemilik lewat aplikasi: lihat docs/uji-nyata.md bagian Telegram.
"""

import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from telegram_gateway import TelegramClient, TelegramError  # noqa: E402


def check(label: str, ok: bool, detail: str = "") -> bool:
    print(f"[{'OK' if ok else 'GAGAL'}] {label}" + (f" - {detail}" if detail else ""))
    return ok


async def main() -> int:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        print("Set TELEGRAM_BOT_TOKEN dulu (dari @BotFather).")
        return 2
    client = TelegramClient(token)
    results: list[bool] = []
    try:
        me = await client.call("getMe")
        results.append(check("token valid", bool(me.get("id")), f"bot @{me.get('username')}"))
        hook = await client.call("getWebhookInfo")
        results.append(check("tidak ada webhook yang bentrok", not hook.get("url"), hook.get("url", "") and "webhook aktif: hapus dulu (deleteWebhook)"))
        updates = await client.call("getUpdates", timeout=1, limit=1)
        results.append(check("getUpdates (long polling) berjalan", isinstance(updates, list)))
    except TelegramError as exc:
        results.append(check("panggilan Bot API", False, str(exc)))
    finally:
        await client.close()
    print("SEMUA LULUS" if all(results) else "ADA YANG GAGAL")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
