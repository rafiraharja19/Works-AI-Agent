"""Tes batas unggahan chat (upload_limits.py). Tanpa jaringan/API/DB.

Jalankan dari Backend/ai: python test_upload_limits.py
"""

import io
from types import SimpleNamespace

from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

from upload_limits import (
    MAX_FILES_PER_MESSAGE,
    MAX_UPLOAD_FILE_BYTES,
    UploadLimitError,
    UploadSizeLimitMiddleware,
    validate_uploads,
)


def _upload(name: str, size: int):
    return SimpleNamespace(filename=name, size=size, file=io.BytesIO(b"x" * min(size, 16)))


def _code(exc: UploadLimitError) -> str:
    return exc.detail["code"]


# ---------------------------------------------------------------- validate_uploads


def test_file_wajar_lolos() -> None:
    validate_uploads([_upload("a.pdf", 1024), _upload("b.png", MAX_UPLOAD_FILE_BYTES)])


def test_form_kosong_diabaikan() -> None:
    validate_uploads([None, SimpleNamespace(filename="", size=0, file=io.BytesIO())])
    validate_uploads([])


def test_file_terlalu_besar_ditolak_413() -> None:
    try:
        validate_uploads([_upload("besar.pdf", MAX_UPLOAD_FILE_BYTES + 1)])
    except UploadLimitError as exc:
        assert exc.status_code == 413
        assert _code(exc) == "file_too_large"
        assert exc.detail["filename"] == "besar.pdf"
        assert exc.detail["max_bytes"] == MAX_UPLOAD_FILE_BYTES
        assert "terlalu besar untuk diproses" in exc.detail["message"]
    else:
        raise AssertionError("file besar seharusnya ditolak")


def test_terlalu_banyak_file_ditolak_400() -> None:
    files = [_upload(f"f{i}.txt", 10) for i in range(MAX_FILES_PER_MESSAGE + 1)]
    try:
        validate_uploads(files)
    except UploadLimitError as exc:
        assert exc.status_code == 400
        assert _code(exc) == "too_many_files"
        assert exc.detail["max_files"] == MAX_FILES_PER_MESSAGE
    else:
        raise AssertionError("jumlah file berlebih seharusnya ditolak")


def test_file_kosong_ditolak_400() -> None:
    try:
        validate_uploads([_upload("kosong.txt", 0)])
    except UploadLimitError as exc:
        assert exc.status_code == 400
        assert _code(exc) == "file_empty"
    else:
        raise AssertionError("file kosong seharusnya ditolak")


def test_ukuran_dihitung_dari_file_bila_atribut_size_tidak_ada() -> None:
    handle = io.BytesIO(b"x" * (MAX_UPLOAD_FILE_BYTES + 5))
    tanpa_size = SimpleNamespace(filename="x.bin", file=handle)
    try:
        validate_uploads([tanpa_size])
    except UploadLimitError as exc:
        assert _code(exc) == "file_too_large"
    else:
        raise AssertionError("ukuran harus dihitung lewat seek/tell")
    assert handle.tell() == 0, "posisi file harus dikembalikan"


# ---------------------------------------------------------------- middleware


def _app(limit: int) -> TestClient:
    app = FastAPI()
    # Urutan sama dengan main.py: batas unggahan lebih dulu, CORS setelahnya (di luar).
    app.add_middleware(UploadSizeLimitMiddleware, max_bytes=limit)
    app.add_middleware(CORSMiddleware, allow_origins=["http://asal.test"], allow_methods=["*"], allow_headers=["*"])

    @app.post("/api/chat/stream")
    async def stream(files: list[UploadFile] = File(default=[])):
        return {"n": len(files)}

    @app.post("/api/lain")
    async def lain(files: list[UploadFile] = File(default=[])):
        return {"n": len(files)}

    return TestClient(app)


def test_request_kecil_lolos() -> None:
    client = _app(50_000)
    r = client.post("/api/chat/stream", files=[("files", ("a.txt", b"x" * 1000))])
    assert r.status_code == 200 and r.json() == {"n": 1}


def test_content_length_terlalu_besar_ditolak_sebelum_diproses() -> None:
    client = _app(5_000)
    r = client.post("/api/chat/stream", files=[("files", ("a.bin", b"x" * 20_000))], headers={"Origin": "http://asal.test"})
    assert r.status_code == 413
    detail = r.json()["detail"]
    assert detail["code"] == "request_too_large" and detail["max_bytes"] == 5_000
    # 413 dari middleware harus tetap memuat header CORS, kalau tidak browser hanya melihat galat jaringan.
    assert r.headers.get("access-control-allow-origin") == "http://asal.test"


def test_upload_chunked_tanpa_content_length_dihitung_alirannya() -> None:
    client = _app(5_000)

    def potongan():
        for _ in range(10):
            yield b"x" * 2_000

    r = client.post(
        "/api/chat/stream",
        content=potongan(),
        headers={"Content-Type": "multipart/form-data; boundary=zzz", "Origin": "http://asal.test"},
    )
    assert "content-length" not in {k.lower() for k in r.request.headers.keys()}
    assert r.status_code == 413
    assert r.json()["detail"]["code"] == "request_too_large"


def test_path_lain_tidak_dibatasi() -> None:
    client = _app(5_000)
    r = client.post("/api/lain", files=[("files", ("a.bin", b"x" * 20_000))])
    assert r.status_code == 200 and r.json() == {"n": 1}


def test_get_tidak_dibatasi() -> None:
    client = _app(5_000)
    assert client.get("/api/chat/stream").status_code in (404, 405)


if __name__ == "__main__":
    test_file_wajar_lolos()
    test_form_kosong_diabaikan()
    test_file_terlalu_besar_ditolak_413()
    test_terlalu_banyak_file_ditolak_400()
    test_file_kosong_ditolak_400()
    test_ukuran_dihitung_dari_file_bila_atribut_size_tidak_ada()
    test_request_kecil_lolos()
    test_content_length_terlalu_besar_ditolak_sebelum_diproses()
    test_upload_chunked_tanpa_content_length_dihitung_alirannya()
    test_path_lain_tidak_dibatasi()
    test_get_tidak_dibatasi()
    print("OK")


def test_batas_default_20_file_diterima_21_ditolak() -> None:
    assert MAX_FILES_PER_MESSAGE == 20
    validate_uploads([_upload(f"f{i}.txt", 10) for i in range(20)])
    try:
        validate_uploads([_upload(f"f{i}.txt", 10) for i in range(21)])
    except UploadLimitError as exc:
        assert _code(exc) == "too_many_files"
    else:
        raise AssertionError("21 file seharusnya ditolak")
