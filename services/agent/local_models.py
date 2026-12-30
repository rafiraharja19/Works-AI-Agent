"""Katalog dan unduh model Ollama (25.5, KL-5). Hanya nama dari ``catalog/ollama_models.json`` yang bisa diunduh.

Keamanan: host dipin ke loopback (``HOST``/``PORT``), satu-satunya nilai dari permintaan yang sampai ke Ollama adalah
``name:tag`` milik entri katalog yang sudah divalidasi (tidak pernah teks dari pengguna atau model), tanpa shell, tanpa path dari luar.
Folder model hanya dibaca untuk menghitung ruang disk dan tidak pernah dikembalikan. Bukan tool agent (tidak diimpor modul tool).
Unduhan berjalan di thread sendiri dan satu per satu; menutup aliran progres tidak membatalkannya, ``cancel`` yang membatalkan.
"""

from __future__ import annotations

import collections
import http.client
import io
import json
import os
import re
import shutil
import socket
import threading
import time
from datetime import date
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlsplit

CATALOG_FILE = Path(__file__).resolve().parent / "catalog" / "ollama_models.json"
HOST = "127.0.0.1"
PORT = 11434  # sama dengan port preset Ollama (dijaga test)
START_TIMEOUT = 20.0  # batas menunggu baris status pertama dari `/api/pull` (Ollama menjawab segera; lebih lama = anggap mati)
READ_TIMEOUT = 300.0  # tanpa satu baris pun dari Ollama selama ini = anggap mati (verifikasi sha256 berkas besar bisa lama)
QUICK_TIMEOUT = 3.0
POLL_SECONDS = 1.0  # selang pembaca memeriksa `cancel`: shutdown/close dari thread lain tidak membangunkan recv yang sedang menunggu di Windows
ACCOUNT_TIMEOUT = 15.0  # `/api/me` membuat Ollama menghubungi ollama.com
MAX_LINE = 64 * 1024  # satu baris progres; lebih dari ini = respons rusak
MAX_TAGS_BYTES = 2 * 1024 * 1024
MAX_INSTALLED = 1000
MAX_LAYERS = 256
MAX_EVENTS = 200  # ekor log peristiwa yang disimpan; pembaca yang tertinggal melewatkan yang lama
PROGRESS_INTERVAL = 0.2  # detik antar peristiwa progres (status berubah selalu dikirim); test menurunkannya ke 0
KEEPALIVE_SECONDS = 15.0
CANCEL_WAIT_SECONDS = 5.0
DISK_RESERVE_MIN = 256 * 1024 * 1024  # cadangan di atas ukuran model: ukuran + max(10%, ini)

GROUPS = ("Coding", "General", "Small & fast", "Vision", "Embeddings", "Cloud")
CAPABILITIES = ("tools", "vision", "thinking", "embedding")
FIELDS = ("name", "tag", "family", "group", "params", "quant", "size_bytes", "context_tokens", "capabilities", "license", "min_ram_gb", "runs_on", "source_url", "verified_at")
SIZE_RANGE = (10_000_000, 1_000_000_000_000)  # 10 MB .. 1 TB
PARAMS_RANGE = (0.01, 2000.0)  # miliar
CONTEXT_RANGE = (512, 10_000_000)
RAM_RANGE = (1, 2048)
_PART = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")
_TEXT_MAX = 100
_KNOWN_STATUS = {"pulling manifest", "verifying sha256 digest", "writing manifest", "removing any unused layers", "success"}
_TERMINAL = ("done", "cancelled", "error")
_PATHISH = re.compile(r"(?:[A-Za-z]:)?[\\/][^\s\"']*")  # galat Ollama bisa memuat path berkas lokal; dibuang sebelum disimpan


class CatalogError(Exception):
    pass


class NotInCatalog(Exception):
    pass


class Busy(Exception):
    pass


class SigninRequired(Exception):
    pass


class InsufficientDisk(Exception):
    def __init__(self, required: int, free: int):
        super().__init__("insufficient disk")
        self.required, self.free = required, free


class PullError(Exception):
    """Galat sebelum unduhan berjalan; ``code``: ``ollama_unreachable``, ``ollama_error``, atau ``cancelled`` (dibatalkan selagi menyambung)."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


# --- katalog ---------------------------------------------------------------------------------------------------------------------------


def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _integer(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip()) and len(value) <= _TEXT_MAX


def _check(entry: Any, seen: set[str]) -> dict[str, Any]:
    if not isinstance(entry, dict) or set(entry) != set(FIELDS):
        raise CatalogError(f"Entry must have exactly these fields: {', '.join(FIELDS)}.")
    name, tag = entry["name"], entry["tag"]
    if not isinstance(name, str) or not _PART.match(name) or not isinstance(tag, str) or not _PART.match(tag):
        raise CatalogError(f"Invalid name or tag: {name!r}:{tag!r}.")
    ref = f"{name}:{tag}"
    if ref in seen:
        raise CatalogError(f"Duplicate entry: {ref}.")
    seen.add(ref)
    cloud = entry["runs_on"] == "cloud"
    if entry["runs_on"] not in ("local", "cloud"):
        raise CatalogError(f"{ref}: runs_on must be local or cloud.")
    if cloud != tag.endswith("-cloud"):
        raise CatalogError(f"{ref}: only cloud entries use a -cloud tag, and every cloud entry must.")
    if (entry["group"] == "Cloud") != cloud or entry["group"] not in GROUPS:
        raise CatalogError(f"{ref}: invalid group {entry['group']!r}.")
    for key in ("family", "license"):
        if not _text(entry[key]):
            raise CatalogError(f"{ref}: {key} is required.")
    if not _number(entry["params"]) or not PARAMS_RANGE[0] <= entry["params"] <= PARAMS_RANGE[1]:
        raise CatalogError(f"{ref}: params out of range.")
    if not _integer(entry["context_tokens"]) or not CONTEXT_RANGE[0] <= entry["context_tokens"] <= CONTEXT_RANGE[1]:
        raise CatalogError(f"{ref}: context_tokens out of range.")
    caps = entry["capabilities"]
    if not isinstance(caps, dict) or set(caps) != set(CAPABILITIES) or not all(isinstance(v, bool) for v in caps.values()):
        raise CatalogError(f"{ref}: capabilities must have boolean {', '.join(CAPABILITIES)}.")
    if cloud:  # tanpa unduhan besar dan tanpa RAM lokal: field itu kosong; kuantisasi tag cloud tidak dicantumkan halaman resminya
        if entry["size_bytes"] is not None or entry["min_ram_gb"] is not None or entry["quant"] is not None:
            raise CatalogError(f"{ref}: a cloud entry has no size_bytes, min_ram_gb or quant.")
    else:
        if not _text(entry["quant"]):
            raise CatalogError(f"{ref}: quant is required.")
        if not _integer(entry["size_bytes"]) or not SIZE_RANGE[0] <= entry["size_bytes"] <= SIZE_RANGE[1]:
            raise CatalogError(f"{ref}: size_bytes out of range.")
        if not _integer(entry["min_ram_gb"]) or not RAM_RANGE[0] <= entry["min_ram_gb"] <= RAM_RANGE[1]:
            raise CatalogError(f"{ref}: min_ram_gb out of range.")
    parts = urlsplit(entry["source_url"]) if isinstance(entry["source_url"], str) else None
    if parts is None or parts.scheme != "https" or parts.hostname != "ollama.com" or parts.username or not parts.path.startswith("/library/"):
        raise CatalogError(f"{ref}: source_url must be an https://ollama.com/library/ page.")
    try:
        date.fromisoformat(entry["verified_at"])
    except (TypeError, ValueError):
        raise CatalogError(f"{ref}: verified_at must be an ISO date.") from None
    return {**entry, "capabilities": dict(caps)}


def parse(document: Any) -> list[dict[str, Any]]:
    if not isinstance(document, dict) or document.get("version") != 1 or not isinstance(document.get("models"), list):
        raise CatalogError("Catalog must be an object with version 1 and a models list.")
    seen: set[str] = set()
    return [_check(entry, seen) for entry in document["models"]]


def load(path: Optional[Path] = None) -> list[dict[str, Any]]:
    try:
        return parse(json.loads((path or CATALOG_FILE).read_text(encoding="utf-8")))
    except (OSError, ValueError) as exc:
        raise CatalogError("The model catalog file could not be read.") from exc


def ref_of(entry: dict[str, Any]) -> str:
    return f"{entry['name']}:{entry['tag']}"


def find(model: Any, catalog: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    """Entri katalog untuk ``model`` (``name:tag`` persis). Nama lain, termasuk yang hanya mirip, ditolak."""
    for entry in catalog if catalog is not None else load():
        if isinstance(model, str) and model == ref_of(entry):
            return entry
    raise NotInCatalog(str(model)[:_TEXT_MAX])


# --- Ollama di loopback --------------------------------------------------------------------------------------------------------------


def _request(method: str, path: str, *, body: Optional[dict[str, Any]] = None, timeout: float = QUICK_TIMEOUT) -> tuple[int, bytes]:
    """Satu permintaan ke Ollama di ``HOST:PORT`` dengan batas ukuran respons. Melempar OSError/HTTPException bila gagal."""
    connection = http.client.HTTPConnection(HOST, PORT, timeout=timeout)
    try:
        connection.request(method, path, body=json.dumps(body) if body is not None else None, headers={"Content-Type": "application/json"} if body is not None else {})
        response = connection.getresponse()
        data = response.read(MAX_TAGS_BYTES + 1)
        if len(data) > MAX_TAGS_BYTES:
            raise http.client.HTTPException("response too large")
        return response.status, data
    finally:
        connection.close()


def installed_models() -> Optional[list[dict[str, Any]]]:
    """Model terpasang dari ``GET /api/tags`` (``[{name, size_bytes, modified_at?}]``), atau None bila Ollama mati atau responsnya rusak."""
    try:
        status, data = _request("GET", "/api/tags")
        document = json.loads(data)
    except (OSError, http.client.HTTPException, ValueError):
        return None
    models = document.get("models") if status == 200 and isinstance(document, dict) else None
    if not isinstance(models, list):
        return None
    found = []
    for item in models[:MAX_INSTALLED]:
        name = item.get("name") if isinstance(item, dict) else None
        if isinstance(name, str) and 0 < len(name) <= 200:
            size = item.get("size")
            modified = item.get("modified_at")  # dipakai pemindai penyimpanan (model lama tak terpakai)
            found.append({"name": name, "size_bytes": size if _integer(size) and size >= 0 else None, **({"modified_at": modified} if isinstance(modified, str) else {})})
    return found


def delete_model(model: str) -> bool:
    """``DELETE /api/delete`` di server lokal yang SUDAH berjalan (pembersih penyimpanan, 36.12c). ``model`` berasal dari daftar Ollama sendiri."""
    try:
        status, _data = _request("DELETE", "/api/delete", body={"model": model})
    except (OSError, http.client.HTTPException):
        return False
    return status == 200


def context_window(model: str) -> Optional[tuple[int, str]]:
    """Batas konteks satu model terpasang dari ``POST /api/show`` (loopback yang sama): ``(num_ctx, "provider")`` bila Modelfile menetapkan ``num_ctx``
    (batas efektif), ``(<arsitektur>.context_length, "estimate")`` bila hanya maksimum arsitektur yang diketahui (default efektif Ollama bergantung
    versi/server), ``None`` bila Ollama mati, model tidak terpasang, atau respons rusak."""
    try:
        status, data = _request("POST", "/api/show", body={"model": model})
        document = json.loads(data)
    except (OSError, http.client.HTTPException, ValueError):
        return None
    if status != 200 or not isinstance(document, dict):
        return None
    parameters = document.get("parameters")
    for line in parameters.splitlines() if isinstance(parameters, str) else ():
        parts = line.split()
        if len(parts) == 2 and parts[0] == "num_ctx" and parts[1].isdigit() and int(parts[1]) > 0:
            return int(parts[1]), "provider"
    info = document.get("model_info")
    for key, value in (info.items() if isinstance(info, dict) else ()):
        if key.endswith(".context_length") and isinstance(value, int) and not isinstance(value, bool) and value > 0:
            return value, "estimate"
    return None


def account_signed_in() -> bool:
    """Server lokal sudah masuk akun Ollama? ``POST /api/me`` (tanpa isi): 200 = ya, 401 = belum. Selain itu ``PullError`` (gagal tertutup)."""
    try:
        status, _data = _request("POST", "/api/me", body={}, timeout=ACCOUNT_TIMEOUT)
    except (OSError, http.client.HTTPException):
        raise PullError("ollama_unreachable") from None
    if status == 200:
        return True
    if status == 401:
        return False
    raise PullError("ollama_error")


def models_dir() -> Path:
    configured = os.environ.get("OLLAMA_MODELS", "").strip()
    return Path(configured) if configured and Path(configured).is_absolute() else Path.home() / ".ollama" / "models"


def disk_free_bytes() -> Optional[int]:
    """Ruang kosong di volume folder model Ollama (folder terdekat yang ada). Tidak mengembalikan path."""
    folder = models_dir()
    while not folder.exists() and folder != folder.parent:
        folder = folder.parent
    try:
        return shutil.disk_usage(folder).free
    except OSError:
        return None


def required_bytes(entry: dict[str, Any], already: int = 0) -> int:
    """Ruang yang dibutuhkan: ukuran + cadangan, dikurangi yang sudah terpasang (unduh ulang/lanjut), tidak kurang dari cadangan minimum."""
    size = entry["size_bytes"]
    return max(size + max(size // 10, DISK_RESERVE_MIN) - already, DISK_RESERVE_MIN)


def list_models(*, catalog: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    catalog = catalog if catalog is not None else load()
    installed = installed_models()
    sizes = {item["name"]: item["size_bytes"] for item in installed or []}
    known = {ref_of(entry) for entry in catalog}
    return {
        "ollama_reachable": installed is not None,
        "models": [{**entry, "ref": ref_of(entry), "installed": ref_of(entry) in sizes, "installed_size_bytes": sizes.get(ref_of(entry))} for entry in catalog],
        "other_installed": [item for item in installed or [] if item["name"] not in known],
        "disk_free_bytes": disk_free_bytes(),
        "pull": snapshot(),
    }


# --- unduhan ---------------------------------------------------------------------------------------------------------------------------


class _Invalid(Exception):
    pass


class Job:
    def __init__(self, entry: dict[str, Any]):
        self.entry = entry
        self.ref = ref_of(entry)
        self.state = "running"  # running | done | cancelled | failed
        self.code: Optional[str] = None
        self.error_text: Optional[str] = None
        self.status = "starting"
        self.completed = 0
        self.total = 0
        self.layers: dict[str, list[int]] = {}
        self.cancel_requested = False
        self.idle_limit = READ_TIMEOUT  # sepi selama ini = Ollama dianggap mati; `begin_pull` memakai `START_TIMEOUT` sampai baris status pertama
        self.connection: Optional[http.client.HTTPConnection] = None
        self.sock: Optional[socket.socket] = None  # soket asli, agar `cancel` bisa menutupnya
        self.events: collections.deque = collections.deque(maxlen=MAX_EVENTS)
        self.seq = 0
        self.cond = threading.Condition()
        self.finished = threading.Event()
        self._last_progress = 0.0

    def view(self) -> dict[str, Any]:
        return {"model": self.ref, "state": self.state, "status": self.status, "completed": self.completed, "total": self.total, "code": self.code if self.state != "running" else None}

    def _emit(self, kind: str) -> None:  # dipanggil dengan `cond` terkunci
        self.seq += 1
        self.events.append((self.seq, kind, self.view()))
        self.cond.notify_all()

    def apply(self, frame: dict[str, Any]) -> None:
        raw = frame.get("status")
        if not isinstance(raw, str):
            raise _Invalid
        digest, total, completed = frame.get("digest"), frame.get("total"), frame.get("completed")
        layer = total is not None
        if layer:
            if not isinstance(digest, str) or not digest or len(digest) > _TEXT_MAX or not _integer(total) or not 0 <= total <= 2**44 or completed is not None and (not _integer(completed) or completed < 0):
                raise _Invalid
            if digest not in self.layers and len(self.layers) >= MAX_LAYERS:
                raise _Invalid
        status = "pulling" if layer or (raw.startswith("pulling ") and raw != "pulling manifest") else raw if raw in _KNOWN_STATUS else "working"
        with self.cond:
            if layer:
                self.layers[digest] = [total, min(completed or 0, total)]
                self.total = sum(item[0] for item in self.layers.values())
                self.completed = sum(item[1] for item in self.layers.values())
            changed = status != self.status
            self.status = status
            now = time.monotonic()
            if changed or now - self._last_progress >= PROGRESS_INTERVAL:
                self._last_progress = now
                self._emit("progress")

    def finish(self, state: str, code: Optional[str] = None, error_text: Optional[str] = None) -> None:
        with self.cond:
            if self.state != "running":
                return
            self.state, self.code, self.error_text = state, code, error_text
            if state == "done":
                self.status = "success"
                self.completed = self.total
            self._emit({"done": "done", "cancelled": "cancelled", "failed": "error"}[state])
        self.finished.set()


_lock = threading.Lock()
_job: Optional[Job] = None  # unduhan yang berjalan, atau yang terakhir selesai (untuk `snapshot`) sampai yang baru dimulai


def snapshot() -> Optional[dict[str, Any]]:
    job = _job
    return job.view() if job is not None else None


class _Raw(io.RawIOBase):
    """Pembaca soket yang bangun tiap ``POLL_SECONDS``: berhenti (EOF) bila unduhan dibatalkan, ``TimeoutError`` bila sepi lebih dari ``READ_TIMEOUT``."""

    def __init__(self, sock: socket.socket, job: Job):
        self._sock, self._job = sock, job

    def readable(self) -> bool:
        return True

    def readinto(self, buffer) -> int:
        started = time.monotonic()
        while not self._job.cancel_requested:
            try:
                return self._sock.recv_into(buffer)
            except TimeoutError:
                if time.monotonic() - started >= self._job.idle_limit:
                    raise
        return 0


class _PollingSocket:
    """Cukup untuk ``HTTPConnection`` (kirim, ``makefile``, tutup) dengan pembaca di atas."""

    def __init__(self, sock: socket.socket, job: Job):
        self._sock, self._job = sock, job

    def sendall(self, data: bytes) -> None:
        self._sock.sendall(data)

    def makefile(self, *_args: Any, **_kwargs: Any) -> io.BufferedReader:
        return io.BufferedReader(_Raw(self._sock, self._job))

    def close(self) -> None:
        """Sengaja kosong: ``getresponse`` menutup koneksi sementara respons masih dibaca. Soket ditutup oleh ``_close(job)``."""


def _close(job: Job) -> None:
    sock = job.sock
    if sock is not None:
        try:
            sock.shutdown(socket.SHUT_RDWR)  # membangunkan pembaca yang sedang menunggu
        except OSError:
            pass
        sock.close()
    if job.connection is not None:
        job.connection.close()


def _run(job: Job, response: http.client.HTTPResponse, audit: Callable[[str, Job], None]) -> None:
    def end(state: str, event: str, code: Optional[str] = None, error_text: Optional[str] = None) -> None:
        job.code, job.error_text = code, error_text  # terbaca oleh `audit`; `view` baru menampilkannya setelah `finish`
        audit(event, job)  # sebelum peristiwa akhir: begitu klien melihatnya, baris audit sudah ada
        job.finish(state, code, error_text)

    outcome: Optional[tuple] = None
    try:
        while outcome is None:
            if job.cancel_requested:
                outcome = ("cancelled", "cancelled")
                break
            line = response.readline(MAX_LINE + 1)
            if not line:
                break
            if len(line) > MAX_LINE:
                raise _Invalid
            if not line.strip():
                continue
            frame = json.loads(line)
            if not isinstance(frame, dict):
                raise _Invalid
            if "error" in frame:
                text = frame["error"]
                job.error_text = _PATHISH.sub("<path>", text)[:200] if isinstance(text, str) else None
                outcome = ("failed", "failed", "ollama_error", job.error_text)
            else:
                job.apply(frame)
                if frame.get("status") == "success":
                    outcome = ("done", "completed")
        if outcome is None:
            outcome = ("cancelled", "cancelled") if job.cancel_requested else ("failed", "failed", "ollama_unreachable", None)
    except (_Invalid, ValueError):  # JSON rusak, bentuk tak terduga, atau baris terlalu panjang
        outcome = ("failed", "failed", "invalid_response", None)
    except (OSError, http.client.HTTPException):
        outcome = ("cancelled", "cancelled") if job.cancel_requested else ("failed", "failed", "ollama_unreachable", None)
    finally:
        _close(job)
        response.close()
    if job.cancel_requested and outcome[0] == "failed":  # `cancel` menutup soket di bawah pembaca: galat apa pun setelahnya = dibatalkan
        outcome = ("cancelled", "cancelled")
    end(outcome[0], outcome[1], *(outcome[2:] or (None, None)))


def begin_pull(model: Any, audit: Callable[[str, Job], None], *, catalog: Optional[list[dict[str, Any]]] = None) -> Job:
    """Mulai satu unduhan model katalog. ``audit(event, job)`` dipanggil untuk ``started``, ``completed``, ``cancelled``, ``failed``.

    Galat: ``NotInCatalog``, ``Busy``, ``SigninRequired`` (model cloud, server belum masuk akun), ``InsufficientDisk``, ``PullError``."""
    global _job
    entry = find(model, catalog)
    if _job is not None and _job.state == "running":
        raise Busy
    if entry["runs_on"] == "cloud":
        if not account_signed_in():
            raise SigninRequired
    else:
        free = disk_free_bytes()
        needed = required_bytes(entry)
        if free is not None and free < needed:
            have = next((item["size_bytes"] or 0 for item in installed_models() or [] if item["name"] == ref_of(entry)), 0)  # model sudah terpasang: hanya selisihnya yang perlu ruang
            needed = required_bytes(entry, have)
            if free < needed:
                raise InsufficientDisk(needed, free)
    with _lock:
        if _job is not None and _job.state == "running":
            raise Busy
        previous, job = _job, Job(entry)
        _job = job  # diklaim sebelum menyambung: permintaan kedua langsung ditolak
    job.idle_limit = START_TIMEOUT
    try:
        connection = http.client.HTTPConnection(HOST, PORT, timeout=QUICK_TIMEOUT)
        job.connection = connection
        connection.connect()
        job.sock = connection.sock
        job.sock.settimeout(min(POLL_SECONDS, READ_TIMEOUT))
        connection.sock = _PollingSocket(job.sock, job)
        connection.request("POST", "/api/pull", body=json.dumps({"model": job.ref, "stream": True}), headers={"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status != 200:
            _close(job)
            raise PullError("ollama_error")
    except (OSError, http.client.HTTPException):
        _close(job)
        error = PullError("ollama_unreachable")
    except PullError as exc:
        error = exc
    else:
        job.idle_limit = READ_TIMEOUT
        audit("started", job)
        threading.Thread(target=_run, args=(job, response, audit), name="ollama-pull", daemon=True).start()
        return job
    _close(job)
    if job.cancel_requested:  # `cancel` menutup soket selagi masih menyambung: itu pembatalan, bukan galat Ollama
        error = PullError("cancelled")
    with _lock:
        _job = previous
    audit("cancelled" if error.code == "cancelled" else "failed", _ended(job, error.code))
    job.finished.set()
    raise error


def _ended(job: Job, code: str) -> Job:
    job.code = code
    job.state = "cancelled" if code == "cancelled" else "failed"
    return job


def cancel() -> Optional[Job]:
    """Batalkan unduhan yang berjalan: tutup sambungan ke Ollama (ia berhenti menulis) lalu tunggu thread selesai (maks ``CANCEL_WAIT_SECONDS``).
    None bila tidak ada; job yang dikembalikan masih ``running`` bila belum berhenti dalam batas itu."""
    job = _job
    if job is None or job.state != "running":
        return None
    job.cancel_requested = True
    _close(job)
    job.finished.wait(CANCEL_WAIT_SECONDS)
    return job


def stream(job: Job):
    """Aliran SSE untuk satu unduhan: ``event: progress|done|cancelled|error`` dengan ``data`` JSON ``{model, state, status, completed, total, code}``."""
    after = 0
    while True:
        with job.cond:
            pending = [item for item in job.events if item[0] > after]
            if not pending and job.state == "running":
                job.cond.wait(KEEPALIVE_SECONDS)
                pending = [item for item in job.events if item[0] > after]
        if not pending:
            if job.state != "running":
                return
            yield ": keepalive\n\n"
            continue
        for seq, kind, data in pending:
            after = seq
            yield f"event: {kind}\ndata: {json.dumps(data)}\n\n"
        if pending[-1][1] in _TERMINAL:
            return
