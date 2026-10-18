"""Uji url_fetch tanpa jaringan nyata. Jalankan: python Backend/ai/test_url_fetch.py (atau pytest)."""

import os
import socket
import sys

sys.path.insert(0, os.path.dirname(__file__))

import url_fetch  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from upload_limits import UploadLimitError  # noqa: E402

SUPABASE = "https://abc.supabase.co"
GOOD = SUPABASE + "/storage/v1/object/sign/attachments/u1/lampiran%20tugas.pdf?token=t"


class FakeResponse:
    def __init__(self, chunks=(b"data",), status=200, headers=None):
        self._chunks = chunks
        self.status_code = status
        self.headers = headers or {"content-type": "application/pdf"}
        self.is_redirect = 300 <= status < 400
        self.closed = False
        self.read_chunks = 0

    def iter_content(self, chunk_size=0):
        for chunk in self._chunks:
            self.read_chunks += 1
            yield chunk

    def close(self):
        self.closed = True


class Env:
    """Atur env + resolver + requests.get palsu, lalu pulihkan."""

    def __init__(self, ips=("93.184.216.34",), response=None, extra_env=None):
        self.ips = ips
        self.response = response or FakeResponse()
        self.extra_env = extra_env or {}
        self.calls = []

    def __enter__(self):
        self._saved_env = {k: os.environ.get(k) for k in
                           ("SUPABASE_URL", "FILE_URL_ALLOWED_HOSTS", "ALLOW_INSECURE_FILE_URL")}
        for key in self._saved_env:
            os.environ.pop(key, None)
        os.environ["SUPABASE_URL"] = SUPABASE
        os.environ.update(self.extra_env)
        self._getaddrinfo = socket.getaddrinfo
        self._get = url_fetch.requests.get
        socket.getaddrinfo = lambda host, *a, **k: [(2, 1, 6, "", (ip, 0)) for ip in self.ips]

        def fake_get(url, **kwargs):
            self.calls.append((url, kwargs))
            return self.response

        url_fetch.requests.get = fake_get
        return self

    def __exit__(self, *exc):
        socket.getaddrinfo = self._getaddrinfo
        url_fetch.requests.get = self._get
        for key, value in self._saved_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def _rejected(url, exc_type=HTTPException, **env_kwargs):
    with Env(**env_kwargs) as env:
        try:
            url_fetch.fetch_allowed_file(url)
        except exc_type as exc:
            assert env.calls == [], "tidak boleh ada request keluar"
            return exc
    raise AssertionError(f"seharusnya ditolak: {url}")


def test_host_supabase_lolos_dan_nama_file_didekode():
    with Env() as env:
        body, ctype, name = url_fetch.fetch_allowed_file(GOOD)
    assert body == b"data" and ctype == "application/pdf"
    assert name == "lampiran tugas.pdf"
    assert env.calls[0][1]["allow_redirects"] is False
    assert env.calls[0][1]["stream"] is True


def test_host_tambahan_dari_env():
    with Env(extra_env={"FILE_URL_ALLOWED_HOSTS": "cdn.contoh.id, lain.id"}) as env:
        url_fetch.fetch_allowed_file("https://cdn.contoh.id/a.png")
    assert env.calls


def test_host_asing_ditolak():
    assert _rejected("https://evil.example.com/a.pdf").status_code == 400


def test_pencocokan_host_persis_bukan_endswith():
    _rejected("https://abc.supabase.co.evil.com/a.pdf")
    _rejected("https://evilabc.supabase.co/a.pdf")


def test_ip_metadata_dan_privat_ditolak():
    for target in ("http://169.254.169.254/latest/meta-data", "https://10.0.0.5/a", "https://127.0.0.1/a"):
        _rejected(target)


def test_host_diizinkan_tapi_resolve_ke_ip_privat_ditolak():
    for ip in ("127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.1.1", "::1"):
        _rejected(GOOD, ips=(ip,))


def test_skema_selain_https_ditolak():
    for target in ("file:///etc/passwd", "ftp://abc.supabase.co/a", "http://abc.supabase.co/a", "//abc.supabase.co/a"):
        _rejected(target)


def test_http_localhost_hanya_dengan_flag_dev():
    _rejected("http://localhost:9000/a.png")
    with Env(extra_env={"ALLOW_INSECURE_FILE_URL": "1"}) as env:
        url_fetch.fetch_allowed_file("http://localhost:9000/a.png")
    assert env.calls


def test_redirect_tidak_diikuti():
    with Env(response=FakeResponse(status=302, headers={"location": "http://169.254.169.254/"})) as env:
        try:
            url_fetch.fetch_allowed_file(GOOD)
        except HTTPException as exc:
            assert exc.status_code == 400
        else:
            raise AssertionError("redirect harus ditolak")
    assert env.response.closed


def test_content_length_melebihi_batas_ditolak_sebelum_dibaca():
    response = FakeResponse(headers={"content-length": str(11 * 1024 * 1024)})
    with Env(response=response):
        try:
            url_fetch.fetch_allowed_file(GOOD, max_bytes=10 * 1024 * 1024)
        except UploadLimitError as exc:
            assert exc.status_code == 413
        else:
            raise AssertionError("harus ditolak")
    assert response.read_chunks == 0


def test_body_melebihi_batas_dihentikan_di_tengah():
    response = FakeResponse(chunks=[b"x" * 600] * 100)
    with Env(response=response):
        try:
            url_fetch.fetch_allowed_file(GOOD, max_bytes=1000)
        except UploadLimitError:
            pass
        else:
            raise AssertionError("harus ditolak")
    assert response.read_chunks < 100, "tidak boleh membaca seluruh body"
    assert response.closed


def test_status_error_dipetakan_502():
    with Env(response=FakeResponse(status=404)):
        try:
            url_fetch.fetch_allowed_file(GOOD)
        except HTTPException as exc:
            assert exc.status_code == 502
        else:
            raise AssertionError("harus gagal")


def test_pesan_error_tidak_membocorkan_detail_internal():
    exc = _rejected("https://10.0.0.5/secret")
    assert "10.0.0.5" not in str(exc.detail)


if __name__ == "__main__":
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"ok   {name}")
        except Exception as exc:  # noqa: BLE001
            failed += 1
            print(f"FAIL {name}: {exc!r}")
    print(f"{len(tests) - failed}/{len(tests)} lulus")
    sys.exit(1 if failed else 0)
