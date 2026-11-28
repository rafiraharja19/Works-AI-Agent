"""Proxy REST Google Drive v3 di sisi server (25d.5, ADR §10 D-2).

* Access token ``drive.file`` hanya dipakai di sini (header ``Authorization`` keluar ke ``www.googleapis.com``); renderer tidak pernah memegangnya.
* Unduh/ekspor dibatasi ``MAX_DOWNLOAD_BYTES``, unggahan dibatasi ``MAX_UPLOAD_BYTES``; galat Google diubah jadi ``DriveError`` tanpa isi token.
* ``TRANSPORT`` hanya untuk tes (``httpx.MockTransport``): tidak ada akses jaringan nyata saat tes otomatis.
"""

from __future__ import annotations

import json
import re
import secrets
import urllib.parse
from typing import Any, Optional

import httpx

import google_oauth
from upload_limits import MAX_JSON_BODY_BYTES, MB

API = "https://www.googleapis.com/drive/v3"
UPLOAD = "https://www.googleapis.com/upload/drive/v3"
UPLOAD_HOST = "www.googleapis.com"
MAX_DOWNLOAD_BYTES = 50 * MB  # selaras MAX_RAW_FILE_BYTES di apps/ui/src/lib/upload-limits.ts
MAX_UPLOAD_BYTES = MAX_JSON_BODY_BYTES  # BodySizeLimitMiddleware menolak body lebih besar sebelum sampai ke sini
MULTIPART_MAX_BYTES = 5 * MB
JSON_LIMIT_BYTES = 2 * MB
HTTP_TIMEOUT_SECONDS = 60
FOLDER_MIME = "application/vnd.google-apps.folder"
GOOGLE_APPS_PREFIX = "application/vnd.google-apps."
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,200}\Z")
MIME_RE = re.compile(r"^[a-z0-9][a-z0-9.+-]*/[a-z0-9][a-z0-9.+*-]*\Z")
TRANSPORT: Optional[httpx.BaseTransport] = None

# Berkas Google-native tidak bisa diunduh langsung: diekspor ke tipe yang didukung lampiran chat.
EXPORTS: dict[str, tuple[str, str]] = {
    f"{GOOGLE_APPS_PREFIX}document": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    f"{GOOGLE_APPS_PREFIX}spreadsheet": ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"),
    f"{GOOGLE_APPS_PREFIX}presentation": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx"),
    f"{GOOGLE_APPS_PREFIX}drawing": ("image/png", "png"),
}
_WILDCARDS = {"image/*": ["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "image/bmp"]}


class DriveError(Exception):
    """Galat yang aman ditampilkan ke pemilik (tanpa token, kunci, atau isi berkas)."""

    def __init__(self, code: str, message: str, status: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def valid_id(value: Optional[str]) -> bool:
    return bool(value) and bool(ID_RE.match(value or ""))


def picker_mime_types(accept: Optional[str]) -> list[str]:
    """Nilai ``accept`` (``image/*,.pdf``) -> daftar MIME untuk Picker; kosong = semua tipe tampil."""
    result: list[str] = []
    for token in (accept or "").split(","):
        value = token.strip().lower()
        if not value or value.startswith("."):
            continue
        for mime in _WILDCARDS.get(value, [value]):
            if not mime.endswith("/*") and MIME_RE.match(mime) and mime not in result:
                result.append(mime)
    if not result:
        return []
    return result + [mime for mime in EXPORTS if mime not in result]


def access_token() -> str:
    """Access token Drive (disegarkan dari refresh token terenkripsi); galat OAuth dipetakan ke ``DriveError``."""
    try:
        return google_oauth.drive_access_token(TRANSPORT)
    except google_oauth.GoogleOAuthError as exc:
        if exc.code == "not_connected":
            raise DriveError("drive_not_connected", "Connect Google Drive in Settings first.", 409) from None
        if exc.code == "network_error":
            raise DriveError("drive_network", str(exc), 502) from None
        raise DriveError("drive_auth", "Google Drive sign-in expired. Connect again in Settings.", 409) from None


def _raise_for(status: int) -> None:
    if status == 401:
        raise DriveError("drive_auth", "Google Drive sign-in expired. Connect again in Settings.", 409)
    if status in (403, 404):
        raise DriveError("drive_denied", "Google Drive denied access to this file or folder.", 403)
    if status == 429 or status >= 500:
        raise DriveError("drive_network", "Google Drive is busy. Please try again.", 502)
    raise DriveError("drive_unavailable", f"Google Drive refused the request ({status}).", 502)


def _exchange(
    method: str,
    url: str,
    *,
    params: Optional[dict[str, str]] = None,
    headers: Optional[dict[str, str]] = None,
    content: Optional[bytes] = None,
    json_body: Optional[dict[str, Any]] = None,
    limit: int = JSON_LIMIT_BYTES,
) -> tuple[int, httpx.Headers, bytes]:
    """Satu panggilan ke Google dengan token di sisi server. 401 => token di memori dibuang dan dicoba sekali lagi."""
    for attempt in (0, 1):
        sent = {"Authorization": f"Bearer {access_token()}", **(headers or {})}
        chunks: list[bytes] = []
        total = 0
        try:
            with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS, transport=TRANSPORT) as client:
                with client.stream(method, url, params=params, headers=sent, content=content, json=json_body) as response:
                    for chunk in response.iter_bytes():
                        total += len(chunk)
                        if total > limit:
                            raise DriveError("drive_too_large", "The file is too large.", 413)
                        chunks.append(chunk)
                    status, received = response.status_code, response.headers
        except httpx.HTTPError as exc:
            raise DriveError("drive_network", f"Could not reach Google Drive ({type(exc).__name__}).", 502) from None
        if status == 401 and attempt == 0:
            google_oauth.drive_forget_access()
            continue
        if status >= 400:
            _raise_for(status)
        return status, received, b"".join(chunks)
    raise DriveError("drive_auth", "Google Drive sign-in expired. Connect again in Settings.", 409)  # tak tercapai


def _json(raw: bytes) -> dict[str, Any]:
    try:
        parsed = json.loads(raw or b"{}")
    except ValueError:
        raise DriveError("drive_unavailable", "Google Drive sent an unexpected reply.", 502) from None
    if not isinstance(parsed, dict):
        raise DriveError("drive_unavailable", "Google Drive sent an unexpected reply.", 502)
    return parsed


def _size(value: Any) -> Optional[int]:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _describe(raw: dict[str, Any]) -> dict[str, Any]:
    mime = str(raw.get("mimeType") or "")
    target = EXPORTS.get(mime)
    return {
        "id": str(raw.get("id") or ""),
        "name": str(raw.get("name") or ""),
        "mime_type": mime,
        "size": _size(raw.get("size")),
        "native": mime.startswith(GOOGLE_APPS_PREFIX),
        "export": {"mime": target[0], "ext": target[1]} if target else None,
        "modified_time": raw.get("modifiedTime"),
    }


def file_meta(file_id: str) -> dict[str, Any]:
    if not valid_id(file_id):
        raise DriveError("invalid_id", "That Google Drive file ID is not valid.", 422)
    _, _, raw = _exchange("GET", f"{API}/files/{file_id}", params={"fields": "id,name,mimeType,size,modifiedTime", "supportsAllDrives": "true"})
    return _describe(_json(raw))


def file_content(file_id: str) -> tuple[bytes, str]:
    """Isi berkas (Google-native diekspor ke OOXML/PNG). Berkas di atas ``MAX_DOWNLOAD_BYTES`` ditolak sebelum/selama unduh."""
    meta = file_meta(file_id)
    if meta["native"]:
        if meta["export"] is None:
            raise DriveError("drive_unsupported", "This kind of Google file cannot be attached.", 422)
        mime = meta["export"]["mime"]
        _, _, data = _exchange("GET", f"{API}/files/{file_id}/export", params={"mimeType": mime}, limit=MAX_DOWNLOAD_BYTES)
        return data, mime
    if meta["size"] is not None and meta["size"] > MAX_DOWNLOAD_BYTES:
        raise DriveError("drive_too_large", "The file is too large.", 413)
    _, _, data = _exchange("GET", f"{API}/files/{file_id}", params={"alt": "media", "supportsAllDrives": "true"}, limit=MAX_DOWNLOAD_BYTES)
    return data, meta["mime_type"] or "application/octet-stream"


def list_files(*, folder_id: Optional[str] = None, page_token: Optional[str] = None, page_size: int = 50) -> dict[str, Any]:
    """Daftar berkas yang terlihat oleh scope ``drive.file`` (dibuat/dipilih lewat Works). Bukan seluruh Drive."""
    if folder_id and not valid_id(folder_id):
        raise DriveError("invalid_id", "That Google Drive folder ID is not valid.", 422)
    query = f"'{folder_id}' in parents and trashed = false" if folder_id else "trashed = false"
    params = {
        "q": query,
        "pageSize": str(max(1, min(page_size, 100))),
        "fields": "nextPageToken,files(id,name,mimeType,size,modifiedTime)",
        "supportsAllDrives": "true",
        "includeItemsFromAllDrives": "true",
    }
    if page_token:
        params["pageToken"] = page_token[:2000]
    _, _, raw = _exchange("GET", f"{API}/files", params=params)
    body = _json(raw)
    files = body.get("files")
    return {
        "files": [_describe(item) for item in files if isinstance(item, dict)] if isinstance(files, list) else [],
        "next_page_token": body.get("nextPageToken") if isinstance(body.get("nextPageToken"), str) else None,
    }


def create_folder(name: str, parent_id: Optional[str] = None) -> dict[str, Any]:
    clean = _clean_name(name)
    if parent_id and not valid_id(parent_id):
        raise DriveError("invalid_id", "That Google Drive folder ID is not valid.", 422)
    meta: dict[str, Any] = {"name": clean, "mimeType": FOLDER_MIME}
    if parent_id:
        meta["parents"] = [parent_id]
    _, _, raw = _exchange("POST", f"{API}/files", params={"fields": "id,name,mimeType", "supportsAllDrives": "true"}, json_body=meta)
    return _describe(_json(raw))


def _clean_name(name: str) -> str:
    clean = re.sub(r"[\x00-\x1f]+", " ", name or "").strip()
    if not clean or len(clean) > 255:
        raise DriveError("invalid_name", "The file name must be 1 to 255 characters.", 422)
    return clean


def upload_file(data: bytes, name: str, content_type: str = "application/octet-stream", folder_id: Optional[str] = None) -> dict[str, Any]:
    """Unggah ke My Drive atau ``folder_id``: multipart bila kecil, sesi resumable bila besar."""
    clean = _clean_name(name)
    if folder_id and not valid_id(folder_id):
        raise DriveError("invalid_id", "That Google Drive folder ID is not valid.", 422)
    if not data:
        raise DriveError("empty_file", "The file is empty.", 422)
    if len(data) > MAX_UPLOAD_BYTES:
        raise DriveError("drive_too_large", "The file is too large.", 413)
    ctype = content_type if MIME_RE.match((content_type or "").split(";")[0].strip().lower()) else "application/octet-stream"
    meta: dict[str, Any] = {"name": clean}
    if folder_id:
        meta["parents"] = [folder_id]
    fields = {"fields": "id,name,webViewLink", "supportsAllDrives": "true"}
    if len(data) <= MULTIPART_MAX_BYTES:
        boundary = f"works-{secrets.token_hex(12)}"
        body = b"".join(
            [
                f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode(),
                json.dumps(meta).encode(),
                f"\r\n--{boundary}\r\nContent-Type: {ctype}\r\n\r\n".encode(),
                data,
                f"\r\n--{boundary}--".encode(),
            ]
        )
        _, _, raw = _exchange("POST", f"{UPLOAD}/files", params={**fields, "uploadType": "multipart"}, headers={"Content-Type": f"multipart/related; boundary={boundary}"}, content=body)
    else:
        _, started, _ = _exchange(
            "POST",
            f"{UPLOAD}/files",
            params={**fields, "uploadType": "resumable"},
            headers={"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": ctype, "X-Upload-Content-Length": str(len(data))},
            json_body=meta,
        )
        location = started.get("location") or ""
        parsed = urllib.parse.urlparse(location)
        if parsed.scheme != "https" or parsed.hostname != UPLOAD_HOST:  # token tidak boleh ikut ke host lain
            raise DriveError("drive_unavailable", "Google Drive sent an unexpected reply.", 502)
        _, _, raw = _exchange("PUT", location, headers={"Content-Type": ctype}, content=data)
    result = _json(raw)
    return {"id": str(result.get("id") or ""), "name": str(result.get("name") or clean), "web_view_link": result.get("webViewLink") if isinstance(result.get("webViewLink"), str) else None}
