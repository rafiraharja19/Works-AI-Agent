"""Proxy keluar allowlist (Fase 9.1): hanya ``CONNECT host:443`` untuk host yang diizinkan; selain itu 403.

Dijalankan di kontainer terpisah yang tersambung ke jaringan ``internal`` (tanpa rute keluar) dan jaringan ``egress``. Kontainer penilai hanya
ada di jaringan ``internal``, jadi satu-satunya jalan keluarnya adalah proxy ini. Sengaja kecil dan hanya memakai pustaka standar.
"""

from __future__ import annotations

import os
import select
import socket
import threading
from typing import Optional

DEFAULT_ALLOW = "api.anthropic.com"
MAX_HEAD_BYTES = 8192
IDLE_SECONDS = 120


def parse_allow(value: Optional[str]) -> frozenset[str]:
    return frozenset(host.strip().lower() for host in (value or DEFAULT_ALLOW).split(",") if host.strip())


def parse_connect(line: str) -> Optional[tuple[str, int]]:
    """``CONNECT host:port HTTP/1.1`` -> (host, port); selain itu None."""
    parts = line.split()
    if len(parts) != 3 or parts[0] != "CONNECT" or not parts[2].startswith("HTTP/"):
        return None
    host, _, port = parts[1].rpartition(":")
    if not host or not port.isdigit():
        return None
    return host.strip("[]").lower(), int(port)


def is_allowed(target: Optional[tuple[str, int]], allow: frozenset[str]) -> bool:
    return target is not None and target[1] == 443 and target[0] in allow


def is_public_address(text: str) -> bool:
    import ipaddress

    try:
        ip = ipaddress.ip_address(text)
    except ValueError:
        return False
    if getattr(ip, "ipv4_mapped", None) is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified)


def resolve_public(host: str) -> Optional[str]:
    """Resolve SEKALI dan kembalikan alamat publik pertama; None bila ada satu saja jawaban yang tidak publik (tolak, jangan pilih-pilih)."""
    try:
        infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError:
        return None
    addresses = [info[4][0] for info in infos]
    if not addresses or not all(is_public_address(address) for address in addresses):
        return None
    return addresses[0]


def _pipe(a: socket.socket, b: socket.socket) -> None:
    try:
        while True:
            ready, _, _ = select.select([a, b], [], [], IDLE_SECONDS)
            if not ready:
                return
            for source in ready:
                data = source.recv(65536)
                if not data:
                    return
                (b if source is a else a).sendall(data)
    except OSError:
        pass
    finally:
        a.close()
        b.close()


def _handle(client: socket.socket, allow: frozenset[str]) -> None:
    try:
        head = b""
        while b"\r\n\r\n" not in head and len(head) < MAX_HEAD_BYTES:
            chunk = client.recv(4096)
            if not chunk:
                client.close()
                return
            head += chunk
        target = parse_connect(head.split(b"\r\n", 1)[0].decode("latin-1"))
        if not is_allowed(target, allow):
            print("DENY", target, flush=True)
            client.sendall(b"HTTP/1.1 403 Forbidden\r\n\r\n")
            client.close()
            return
        assert target is not None
        address = resolve_public(target[0])
        if address is None:  # EGRESS-IP: host yang diizinkan tetap tidak boleh menunjuk alamat privat/loopback/link-local/metadata (DNS rebinding)
            print("DENY", target, "alamat bukan publik", flush=True)
            client.sendall(b"HTTP/1.1 403 Forbidden\r\n\r\n")
            client.close()
            return
        upstream = socket.create_connection((address, 443), timeout=15)
        print("ALLOW", f"{target[0]}:443", flush=True)
        client.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
        _pipe(client, upstream)
    except Exception as exc:  # noqa: BLE001 - satu sambungan buruk tidak boleh mematikan proxy
        print("ERR", type(exc).__name__, flush=True)
        client.close()


def serve(port: int, allow: frozenset[str]) -> None:
    server = socket.socket()
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("0.0.0.0", port))
    server.listen(64)
    print("proxy listening", port, sorted(allow), flush=True)
    while True:
        connection, _ = server.accept()
        threading.Thread(target=_handle, args=(connection, allow), daemon=True).start()


if __name__ == "__main__":
    serve(int(os.environ.get("PORT", "3128")), parse_allow(os.environ.get("ALLOW_HOSTS")))
