"""Spike 32.0: Web Push ke HP pemilik lewat Tailscale Serve. Tidak ikut dikirim di rilis.

Berdiri sendiri: tidak mengimpor backend Works, tidak membuka works.db, tidak menulis berkas apa pun.
Kunci VAPID dibuat di memori setiap kali jalan dan hilang saat skrip berhenti.
ADR: docs/ARCHITECTURE.md §11 (§11.10 memuat kriteria lulus).

Syarat: Tailscale aktif di laptop dan HP; HTTPS tailnet sudah menyala (seperti untuk akses jarak jauh Works);
`uv` terpasang; iPhone minimal iOS 16.4 (Declarative Web Push butuh 18.4, tetapi spike ini memakai service worker
biasa, jadi 16.4 cukup); Android memakai Chrome. Port 8443 sengaja beda dari Works (443), jadi akses jarak jauh
Works boleh tetap menyala.

Langkah (PowerShell, di akar repo):
  1. tailscale serve --bg --https=8443 http://127.0.0.1:8787
  2. uv run --no-project --with pywebpush==2.5.0 --with http-ece==1.2.2 python scripts/manual/spike_web_push.py
     (mengunduh tiga paket dari PyPI ke cache uv, tidak menyentuh venv Works.)
  3. Di HP buka https://<nama-laptop>.<tailnet>.ts.net:8443
     - iPhone: Safari > Bagikan > Tambahkan ke Layar Utama, buka dari IKON (bukan dari Safari), ketuk tombol, Izinkan.
     - Android: Chrome, ketuk tombol, Izinkan. Tidak perlu dipasang.
  4. Di terminal ketik jumlah (atau langsung Enter) untuk mengirim.

Ekspektasi: iPhone WAJIB lewat ikon Layar Utama, jika tidak tombol izin tidak muncul atau ditolak. Android muncul
tanpa pemasangan. Notifikasi hanya berisi judul dan jumlah. Kegagalan di salah satu butir di bawah bukan kesalahan
Anda: itu hasil spike dan justru yang dicari.

Laporkan balik (salin ke pesan; satu baris per butir, jawab "ya/tidak" + angka bila ada):
  Perangkat: model dan versi OS (iPhone/Android), browser.
  1. HP terkunci, aplikasi ditutup: notifikasi tiba? Berapa detik?
  2. Ketuk notifikasi: halaman terbuka?
  3. Matikan Tailscale di HP lalu kirim lagi: notifikasi tetap tiba, tetapi halaman tidak bisa dibuka?
  4. iPhone: di aplikasi terpasang, baris "penanda dari kunjungan sebelumnya" berbunyi "tidak ada"
     pada pembukaan pertama walau Safari sudah pernah membuka halaman ini?
  5. Hapus ikon (iPhone) atau blokir notifikasi (Android), kirim lagi: terminal melaporkan 404/410? (iOS bisa tertunda.)
  6. Kode status yang dicetak terminal (201 = diterima layanan push) dan tulisan galat lengkap bila bukan 201.
  7. Apple menerima `sub` generik (`mailto:` pada domain contoh)? (iPhone saja; menentukan D-5.)
Lulus: butir 1, 2, 6 (201), dan 5 sesuai §11.10. Selain itu catat apa adanya; D-1 putus berdasarkan laporan ini.

Selesai: ketik q, lalu
    tailscale serve --https=8443 off
Di HP hapus ikon "Works Spike" atau cabut izin notifikasi situs tersebut.

Cek mandiri tanpa HP dan tanpa jaringan:
    python scripts/manual/spike_web_push.py --selftest
"""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

MAX_BODY = 4096
MAX_SUBSCRIPTIONS = 5
PUSH_HOSTS = ("fcm.googleapis.com",)
PUSH_SUFFIXES = (".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com")
# Regex ketat: tanpa "@", "\" atau spasi, supaya urllib dan requests tidak bisa berbeda membaca host.
ENDPOINT_RE = re.compile(r"https://([a-z0-9.-]+)(?::443)?/[A-Za-z0-9._~:/?=&%+,;-]*")
KEY_RE = re.compile(r"[A-Za-z0-9_-]{16,128}=*")
ORIGIN_RE = re.compile(r"https://[a-z0-9.-]+(?::\d{1,5})?")

CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'"

PAGE = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Works Spike</title><link rel="manifest" href="/manifest.webmanifest">
<h1>Works Spike</h1><p id="info"></p><button id="enable">Aktifkan notifikasi</button><p id="status" role="status"></p>
<script src="/app.js"></script>
"""

APP_JS = """const $ = (id) => document.getElementById(id);
const mode = matchMedia("(display-mode: standalone)").matches ? "terpasang" : "tab browser";
const marker = localStorage.getItem("spike-marker");
localStorage.setItem("spike-marker", mode);
$("info").textContent = `mode: ${mode}; penanda dari kunjungan sebelumnya: ${marker || "tidak ada"}; ` +
  `PushManager: ${"PushManager" in window ? "ada" : "tidak ada (iPhone: pasang ke Layar Utama dulu)"}`;
$("enable").onclick = async () => {
  try {
    // Izin diminta lebih dulu agar masih dihitung sebagai aksi langsung pengguna.
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error(`izin: ${permission}`);
    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    const old = await registration.pushManager.getSubscription();
    if (old) await old.unsubscribe();
    const { key } = await (await fetch("/vapid")).json();
    const bytes = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    const response = await fetch("/subscribe", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...subscription.toJSON(), origin: location.origin }) });
    if (!response.ok) throw new Error(`server menolak: ${response.status}`);
    $("status").textContent = "Terdaftar. Kirim dari terminal laptop.";
  } catch (error) {
    $("status").textContent = `Gagal: ${error.message}`;
  }
};
"""

# Tanpa handler fetch dan tanpa Cache API: tidak ada data yang disimpan di HP.
SW_JS = """self.addEventListener("push", (event) => {
  let note = { title: "Works" };
  try { note = event.data.json().notification; } catch {}
  // Selalu tampilkan: Safari mencabut izin bila push tidak menghasilkan notifikasi.
  event.waitUntil(self.registration.showNotification(note.title, { body: note.body, tag: "works-spike", data: note.navigate }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data || "/"));
});
"""

MANIFEST = json.dumps({"id": "/", "name": "Works Spike", "short_name": "Works Spike", "start_url": "/", "display": "standalone"})


def allowed_endpoint(endpoint: object) -> bool:
    """Endpoint datang dari klien: tanpa batas ini server bisa disuruh POST ke alamat mana pun (SSRF)."""
    if not isinstance(endpoint, str) or len(endpoint) > 1024:
        return False
    match = ENDPOINT_RE.fullmatch(endpoint)
    return bool(match) and (match[1] in PUSH_HOSTS or match[1].endswith(PUSH_SUFFIXES))


def parse_subscription(data: object) -> tuple[dict, str] | None:
    if not isinstance(data, dict) or not allowed_endpoint(data.get("endpoint")):
        return None
    keys, origin = data.get("keys"), data.get("origin")
    if not isinstance(keys, dict) or not isinstance(origin, str) or not ORIGIN_RE.fullmatch(origin):
        return None
    values = {name: keys.get(name) for name in ("p256dh", "auth")}
    if not all(isinstance(value, str) and KEY_RE.fullmatch(value) for value in values.values()):
        return None
    return {"endpoint": data["endpoint"], "keys": values}, origin


def build_payload(count: int, origin: str) -> str:
    """Hanya judul umum dan jumlah. Bentuk Declarative Web Push; sw.js membaca bentuk yang sama."""
    body = f"{count} item{'' if count == 1 else 's'} waiting for you"
    return json.dumps({"web_push": 8030, "notification": {"title": "Works", "body": body, "navigate": f"{origin}/"}})


class Handler(BaseHTTPRequestHandler):
    public_key = ""
    subscriptions: dict[str, tuple[dict, str]] = {}

    def log_message(self, *args: object) -> None:
        pass

    def reply(self, status: int, body: str = "", kind: str = "text/plain") -> None:
        raw = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        routes = {
            "/": (PAGE, "text/html"),
            "/app.js": (APP_JS, "text/javascript"),
            "/sw.js": (SW_JS, "text/javascript"),
            "/manifest.webmanifest": (MANIFEST, "application/manifest+json"),
            "/vapid": (json.dumps({"key": self.public_key}), "application/json"),
        }
        found = routes.get(urlsplit(self.path).path)
        self.reply(200, *found) if found else self.reply(404)

    def do_POST(self) -> None:
        length = self.headers.get("Content-Length", "")
        # application/json memaksa preflight CORS, jadi situs lain di HP tidak bisa mendaftar diam-diam.
        if self.path != "/subscribe" or self.headers.get("Content-Type") != "application/json" \
                or not length.isdigit() or int(length) > MAX_BODY:
            return self.reply(400)
        try:
            parsed = parse_subscription(json.loads(self.rfile.read(int(length))))
        except ValueError:
            parsed = None
        if parsed is None or len(self.subscriptions) >= MAX_SUBSCRIPTIONS:
            return self.reply(400)
        self.subscriptions[parsed[0]["endpoint"]] = parsed
        print(f"\nTerdaftar: {urlsplit(parsed[0]['endpoint']).hostname} (total {len(self.subscriptions)})")
        self.reply(204)


def new_vapid():
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    from py_vapid import Vapid02

    vapid = Vapid02()
    vapid.generate_keys()
    point = vapid.public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return vapid, base64.urlsafe_b64encode(point).rstrip(b"=").decode()


def send(vapid, contact: str, count: int) -> None:
    import requests
    from pywebpush import WebPushException, webpush

    session = requests.Session()
    session.max_redirects = 0  # redirect bisa keluar dari daftar host yang diizinkan
    for endpoint, (info, origin) in list(Handler.subscriptions.items()):
        host = urlsplit(endpoint).hostname  # endpoint penuh adalah rahasia: jangan dicetak
        try:
            response = webpush(info, build_payload(count, origin), vapid_private_key=vapid, vapid_claims={"sub": contact},
                               ttl=300, timeout=10, headers={"Urgency": "high"}, requests_session=session)
            print(f"{host}: {response.status_code}")
        except WebPushException as error:
            if error.response is None:
                print(f"{host}: gagal ({type(error).__name__})")
                continue
            print(f"{host}: {error.response.status_code} {error.response.text[:200]}")
            if error.response.status_code in (404, 410):
                del Handler.subscriptions[endpoint]
                print("  langganan mati, dihapus")
        except requests.RequestException as error:
            print(f"{host}: gagal ({type(error).__name__})")


def serve(port: int) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def selftest() -> None:
    assert allowed_endpoint("https://fcm.googleapis.com/fcm/send/abc:def")
    assert allowed_endpoint("https://web.push.apple.com/QAbc")
    assert allowed_endpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")
    for bad in ("http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://evil.example/x",
                "https://fcm.googleapis.com.evil.example/x", "https://evilpush.apple.com/x",
                "https://evil.example\\@fcm.googleapis.com/x", "https://a@fcm.googleapis.com/x",
                "https://fcm.googleapis.com:8000/x", "https://fcm.googleapis.com/x\n", None):
        assert not allowed_endpoint(bad), bad
    good = {"endpoint": "https://web.push.apple.com/QAbc", "keys": {"p256dh": "B" * 87, "auth": "a" * 22},
            "origin": "https://laptop.tail.ts.net:8443"}
    assert parse_subscription(good)
    assert not parse_subscription({**good, "origin": "javascript:alert(1)"})
    assert not parse_subscription({**good, "keys": {"p256dh": "B" * 87}})
    payload = json.loads(build_payload(2, good["origin"]))
    assert set(payload) == {"web_push", "notification"} and set(payload["notification"]) == {"title", "body", "navigate"}
    assert payload["notification"]["body"] == "2 items waiting for you"

    server = serve(0)
    base = f"http://127.0.0.1:{server.server_address[1]}"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def post(data: dict, kind: str = "application/json") -> int:
        request = urllib.request.Request(f"{base}/subscribe", json.dumps(data).encode(), {"Content-Type": kind})
        try:
            return opener.open(request, timeout=5).status
        except urllib.error.HTTPError as error:
            return error.code

    for path in ("/", "/app.js", "/sw.js", "/manifest.webmanifest", "/vapid"):
        assert opener.open(base + path, timeout=5).status == 200, path
    assert post(good) == 204
    assert post(good, "text/plain") == 400
    assert post({**good, "endpoint": "https://evil.example/x"}) == 400
    server.shutdown()
    Handler.subscriptions.clear()

    try:
        from pywebpush import WebPusher

        vapid, key = new_vapid()
    except ImportError:
        print("selftest OK (bagian kripto DILEWATI: pywebpush tidak terpasang)")
        return
    _, receiver = new_vapid()
    info = {"endpoint": good["endpoint"], "keys": {"p256dh": receiver, "auth": base64.urlsafe_b64encode(bytes(16)).decode()}}
    assert WebPusher(info).encode(build_payload(2, good["origin"]).encode())["body"]
    assert vapid.sign({"sub": "mailto:spike@example.com", "aud": "https://web.push.apple.com"})["Authorization"].startswith("vapid ")
    assert len(key) == 87
    print("selftest OK (termasuk kripto)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Spike Web Push Works (lihat kepala berkas)")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--sub", default="mailto:spike@example.com", help="kontak VAPID yang dilihat layanan push")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()
    if args.selftest:
        return selftest()
    vapid, Handler.public_key = new_vapid()
    serve(args.port)
    print(f"Melayani http://127.0.0.1:{args.port}. Buka alamat tailnet port 8443 di HP.")
    while True:
        try:
            text = input("Jumlah item (Enter = 1, q = keluar): ").strip()
        except (EOFError, KeyboardInterrupt):
            return
        if text == "q":
            return
        if text and not text.isdigit():
            continue
        if not Handler.subscriptions:
            print("Belum ada HP terdaftar.")
            continue
        send(vapid, args.sub, int(text or 1))


if __name__ == "__main__":
    sys.exit(main())
