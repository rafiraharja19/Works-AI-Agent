"""Uji nyata Telegram (Fase 12.2): memeriksa token bot dan jalur polling TANPA mengirim pesan ke siapa pun.

Pemakaian (token lewat variabel lingkungan, tidak pernah ditulis ke berkas atau dicetak):
    set TELEGRAM_BOT_TOKEN=...            (PowerShell: $env:TELEGRAM_BOT_TOKEN="...")
    .venv/Scripts/python.exe scripts/manual/live_telegram.py

Memeriksa: token valid (getMe), tidak ada webhook yang bentrok dengan long polling, dan satu putaran getUpdates berhasil.
Dengan TELEGRAM_LIVE_MEDIA=1 (15.6-a): kirim SATU pesan suara, foto, atau dokumen ke bot dalam 90 detik; skrip memeriksa getFile dan mengunduhnya
lewat TelegramClient.download (batas ukuran sama seperti aplikasi), lalu mencetak jenis, tipe MIME, dan ukuran saja (isi tidak dicetak atau disimpan).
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


async def check_media(client: TelegramClient) -> bool:
    """Tunggu satu lampiran dari pemilik, lalu getFile + unduh dengan batas ukuran aplikasi (15.6-a)."""
    import time

    import upload_limits
    from telegram_gateway import attachment_of

    print("Kirim satu pesan suara, foto, atau dokumen ke bot sekarang (menunggu 90 detik)...")
    deadline = time.monotonic() + 90
    offset = None
    while time.monotonic() < deadline:
        params = {"timeout": 10, "allowed_updates": ["message"]}
        if offset is not None:
            params["offset"] = offset
        for update in await client.call("getUpdates", **params) or []:
            offset = int(update["update_id"]) + 1
            attachment = attachment_of(update.get("message") or {})
            if attachment is None:
                continue
            limit = upload_limits.MAX_MEDIA_FILE_BYTES if attachment["kind"] in ("voice", "audio") else upload_limits.MAX_UPLOAD_FILE_BYTES
            info = await client.call("getFile", file_id=attachment["file_id"])
            data = await client.download(info["file_path"], limit)
            return check(f"lampiran {attachment['kind']} terunduh", bool(data), f"{attachment['mime']}, {len(data)} byte (batas {limit // upload_limits.MB} MB)")
    return check("lampiran diterima dalam 90 detik", False)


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
        if os.environ.get("TELEGRAM_LIVE_MEDIA") == "1":
            results.append(await check_media(client))
    except TelegramError as exc:
        results.append(check("panggilan Bot API", False, str(exc)))
    finally:
        await client.close()
    print("SEMUA LULUS" if all(results) else "ADA YANG GAGAL")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
