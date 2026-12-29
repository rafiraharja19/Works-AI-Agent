"""Web Push ke HP berpasangan (Fase 32.2; ADR docs/ARCHITECTURE.md 11).

* Pemicu: ``store.jobs.add_notification`` memanggil ``notify_event`` setelah baris BARU ditulis (``dedupe_key`` mencegah kirim ulang sesudah restart).
* Isi push hanya judul umum dan jumlah, tanpa isi pesan, nama tool, path, atau ID. Isi dienkripsi ujung ke ujung (RFC 8291) oleh pywebpush.
* ``endpoint`` dikirim klien lalu backend melakukan POST ke sana: hanya https ke layanan push yang dikenal (``validate_endpoint``), tanpa redirect.
* Kunci privat VAPID hanya di ``secret_store``; ke HP hanya kunci publik. Endpoint dan kunci tidak pernah masuk log atau respons.
* Kegagalan push tidak boleh menggagalkan pekerjaan asalnya: semua galat ditelan dan hanya jenisnya yang dicatat.
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Optional
from urllib.parse import urlsplit

import requests
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid01
from pywebpush import WebPushException, webpush

import secret_store
from store import db, remote

logger = logging.getLogger(__name__)

SECRET_NAME = "webpush_vapid_private"
VAPID_SUB = "mailto:works@example.com"  # D-5 (rekomendasi): alamat generik; diterima Apple atau tidak belum diuji (spike HP ditunda)
PUSH_HOST_SUFFIXES = (".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com")
PUSH_HOSTS = frozenset({"fcm.googleapis.com"})
MAX_ENDPOINT_LENGTH = 2048
TTL_SECONDS = 3600
SEND_TIMEOUT_SECONDS = 10
TOPIC = "works"  # notifikasi tertunda saling menggantikan
# event notifikasi -> jenis push; selain ini tidak memicu push
EVENT_KINDS = {"needs_approval": "waiting", "completed": "done", "failed": "done"}
TRIGGER_CHANNEL = "desktop"  # satu push per peristiwa: kanal lain menulis baris yang sama

_key_lock = threading.Lock()
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="web-push")


class PushError(ValueError):
    """Masukan langganan tidak valid; pesannya aman ditampilkan (tidak memuat nilai masukan)."""


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


# --- validasi masukan tak dipercaya ---------------------------------------------------------------------------------


def validate_endpoint(endpoint: Any) -> str:
    """Endpoint https milik layanan push yang dikenal. Menolak userinfo, port selain 443, backslash, spasi/kontrol, dan IP."""
    if not isinstance(endpoint, str) or not 12 <= len(endpoint) <= MAX_ENDPOINT_LENGTH:
        raise PushError("The push endpoint is not valid.")
    if any(ch.isspace() or ord(ch) < 32 or ord(ch) > 126 or ch in "\\@" for ch in endpoint):
        raise PushError("The push endpoint is not valid.")
    try:
        parts = urlsplit(endpoint)
        port = parts.port
    except ValueError:
        raise PushError("The push endpoint is not valid.") from None
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or parts.username is not None or parts.password is not None or port not in (None, 443) or not host:
        raise PushError("The push endpoint is not valid.")
    if host not in PUSH_HOSTS and not host.endswith(PUSH_HOST_SUFFIXES):
        raise PushError("This push service is not supported.")
    return endpoint


def validate_keys(p256dh: Any, auth: Any) -> tuple[str, str]:
    try:
        if not isinstance(p256dh, str) or not isinstance(auth, str):
            raise ValueError
        point, secret = _b64url_decode(p256dh), _b64url_decode(auth)
    except (ValueError, binascii.Error):
        raise PushError("The push keys are not valid.") from None
    if len(point) != 65 or point[0] != 4 or len(secret) != 16:
        raise PushError("The push keys are not valid.")
    return p256dh, auth


# --- kunci VAPID ----------------------------------------------------------------------------------------------------


def _vapid() -> Vapid01:
    """Muat kunci dari ``secret_store``; bila belum ada (atau nilainya rusak) buat baru dan hapus semua langganan lama
    (RFC 8292 4: ganti kunci mematikan langganan). HP mendaftar ulang. Bila tersimpan tetapi tidak terdekripsi: ``PushError``."""
    with _key_lock:
        stored = secret_store.get(SECRET_NAME)
        if stored:
            try:
                return Vapid01.from_string(private_key=stored)
            except Exception:  # noqa: BLE001 - nilai rusak diperlakukan seperti hilang
                logger.warning("kunci VAPID tidak terbaca; dibuat ulang")
        elif secret_store.is_stored(SECRET_NAME):  # ada tetapi kunci utama tidak membukanya: jangan diganti dan jangan hapus langganan
            raise PushError("Phone notifications are paused because their key cannot be opened. Reset them in Settings › Models & keys.")
        vapid = Vapid01()
        vapid.generate_keys()
        raw = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
        secret_store.put(SECRET_NAME, _b64url(raw))
        remote.delete_all_push_subscriptions()  # langganan hanya sah untuk kunci yang dipakai saat mendaftar
        return vapid


def public_key() -> str:
    """Kunci publik VAPID (applicationServerKey) dalam base64url; satu-satunya bagian kunci yang keluar dari backend."""
    point = _vapid().public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return _b64url(point)


# --- pengiriman -----------------------------------------------------------------------------------------------------


class _NoRedirectSession(requests.Session):
    def request(self, *args: Any, **kwargs: Any) -> requests.Response:  # type: ignore[override]
        kwargs["allow_redirects"] = False  # endpoint berasal dari klien: jangan ikuti redirect ke tempat lain
        return super().request(*args, **kwargs)


def payload(kind: str, count: int, navigate: Optional[str]) -> str:
    """Declarative Web Push (RFC 8030 + WebKit). Hanya field ini; tidak ada isi pesan, nama tool, path, atau ID."""
    body = f"{count} item{'s' if count != 1 else ''} waiting for you" if kind == "waiting" else f"{count} background task{'s' if count != 1 else ''} finished"
    notification: dict[str, Any] = {"title": "Works", "body": body}
    if navigate:
        notification["navigate"] = navigate
    return json.dumps({"web_push": 8030, "notification": notification}, separators=(",", ":"))


def _navigate() -> Optional[str]:
    hostname = remote.get_settings().get("remote_hostname")
    return f"https://{hostname}/#/inbox" if hostname else None


def _count(kind: str) -> int:
    events = [event for event, mapped in EVENT_KINDS.items() if mapped == kind]
    marks = ",".join("?" * len(events))
    row = db.row(f"SELECT COUNT(*) AS n FROM notifications WHERE channel = ? AND read_at IS NULL AND event IN ({marks})", (TRIGGER_CHANNEL, *events))
    return max(int(row["n"]) if row else 0, 1)


def send_kind(kind: str) -> int:
    """Kirim satu push ke tiap perangkat berlangganan (sinkron). Hasil: jumlah yang diterima layanan push."""
    if not remote.push_targets():
        return 0
    vapid = _vapid()  # sebelum push_targets: bila kunci dibuat ulang, langganan lama sudah terhapus dan tidak dikirimi kunci baru
    targets = remote.push_targets()
    data, sent = payload(kind, _count(kind), _navigate()), 0
    session = _NoRedirectSession()
    for target in targets:
        try:
            validate_endpoint(target["endpoint"])  # baris lama pun diperiksa ulang sebelum backend mengirim ke sana
            webpush(
                {"endpoint": target["endpoint"], "keys": {"p256dh": target["p256dh"], "auth": target["auth"]}},
                data=data,
                vapid_private_key=vapid,
                vapid_claims={"sub": VAPID_SUB},
                ttl=TTL_SECONDS,
                timeout=SEND_TIMEOUT_SECONDS,
                headers={"Topic": TOPIC, "Urgency": "high"},
                requests_session=session,
            )
            remote.mark_push_success(target["id"])
            sent += 1
        except PushError:
            remote.drop_push_subscription(target["id"])
        except WebPushException as exc:
            status = getattr(exc.response, "status_code", None)
            if status in (404, 410):
                remote.drop_push_subscription(target["id"])
            else:
                logger.warning("web push gagal: status %s", status)  # 429 dan 5xx dilewati sampai peristiwa berikutnya
        except Exception as exc:  # noqa: BLE001 - jaringan/enkripsi; hanya jenis galat yang dicatat (pesan bisa memuat endpoint)
            logger.warning("web push gagal: %s", type(exc).__name__)
    return sent


def notify_event(channel: str, event: str, dedupe_key: Optional[str]) -> None:
    """Dipanggil ``add_notification`` setelah baris baru tertulis. Tidak pernah melempar dan tidak memblokir pemanggil."""
    kind = EVENT_KINDS.get(event)
    if kind is None or channel != TRIGGER_CHANNEL or not dedupe_key:
        return
    try:
        if db.row("SELECT 1 AS x FROM push_subscriptions LIMIT 1") is None:
            return
        _executor.submit(_safe_send, kind)
    except Exception as exc:  # noqa: BLE001
        logger.warning("web push tidak dijadwalkan: %s", type(exc).__name__)


def _safe_send(kind: str) -> None:
    try:
        send_kind(kind)
    except Exception as exc:  # noqa: BLE001
        logger.warning("web push gagal: %s", type(exc).__name__)
