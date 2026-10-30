"""Klien Gmail API tipis untuk kanal Email (19.8): hanya yang dibutuhkan kanal (profil, riwayat masuk, baca surat, balas, tandai dibaca).

Tanpa pustaka tambahan (httpx). Access token diminta ke ``google_oauth`` untuk tiap panggilan. Pesan galat tidak memuat URL, header, atau isi surat.
"""

from __future__ import annotations

import asyncio
import base64
import logging
from typing import Any, Callable, Optional

import httpx

import google_oauth

logging.getLogger("httpx").setLevel(logging.WARNING)

API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"
HTTP_TIMEOUT_SECONDS = 30
MAX_HISTORY_PAGES = 5
MAX_MESSAGE_BYTES = 2_000_000  # surat yang lebih besar tidak diproses (lampiran besar)


class GmailError(Exception):
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code


class HistoryExpired(GmailError):
    """``historyId`` terlalu lama (Gmail menyimpan riwayat ±1 minggu): mulai lagi dari profil."""


class GmailClient:
    def __init__(self, token_provider: Optional[Callable[[], str]] = None, *, transport: Optional[httpx.AsyncBaseTransport] = None) -> None:
        self._token_provider = token_provider or google_oauth.access_token
        self._http = httpx.AsyncClient(base_url=API_BASE, timeout=HTTP_TIMEOUT_SECONDS, transport=transport)

    async def _request(self, method: str, path: str, *, params: Optional[dict[str, Any]] = None, json: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        try:
            token = await asyncio.to_thread(self._token_provider)
        except google_oauth.GoogleOAuthError as exc:
            raise GmailError(exc.code, str(exc)) from None
        try:
            response = await self._http.request(method, path, params=params, json=json, headers={"Authorization": f"Bearer {token}"})
        except httpx.HTTPError as exc:
            raise GmailError("network_error", type(exc).__name__) from None
        if response.status_code == 404 and path.startswith("/history"):
            raise HistoryExpired("history_expired")
        if response.status_code == 401:
            raise GmailError("unauthorized", "Gmail refused the sign-in.")
        if response.status_code >= 400:
            raise GmailError(f"http_{response.status_code}", "Gmail returned an error.")
        try:
            return response.json() if response.content else {}
        except ValueError:
            raise GmailError("bad_response") from None

    async def profile(self) -> dict[str, Any]:
        return await self._request("GET", "/profile")

    async def new_message_ids(self, start_history_id: str) -> tuple[list[str], str]:
        """Id surat baru di INBOX sejak ``start_history_id`` dan ``historyId`` terbaru. Urut dari yang terlama."""
        ids: list[str] = []
        latest = start_history_id
        page_token: Optional[str] = None
        for _ in range(MAX_HISTORY_PAGES):
            params: dict[str, Any] = {"startHistoryId": start_history_id, "historyTypes": "messageAdded", "labelId": "INBOX"}
            if page_token:
                params["pageToken"] = page_token
            data = await self._request("GET", "/history", params=params)
            latest = str(data.get("historyId") or latest)
            for record in data.get("history") or []:
                for added in record.get("messagesAdded") or []:
                    message = added.get("message") or {}
                    identifier = message.get("id")
                    if isinstance(identifier, str) and "INBOX" in (message.get("labelIds") or ["INBOX"]) and identifier not in ids:
                        ids.append(identifier)
            page_token = data.get("nextPageToken")
            if not page_token:
                break
        return ids, latest

    async def get_message(self, message_id: str) -> dict[str, Any]:
        data = await self._request("GET", f"/messages/{message_id}", params={"format": "full"})
        if int(data.get("sizeEstimate") or 0) > MAX_MESSAGE_BYTES:
            raise GmailError("too_large")
        return data

    async def send_raw(self, raw_message: bytes, thread_id: Optional[str]) -> dict[str, Any]:
        body: dict[str, Any] = {"raw": base64.urlsafe_b64encode(raw_message).decode("ascii")}
        if thread_id:
            body["threadId"] = thread_id
        return await self._request("POST", "/messages/send", json=body)

    async def mark_read(self, message_id: str) -> None:
        await self._request("POST", f"/messages/{message_id}/modify", json={"removeLabelIds": ["UNREAD"]})

    async def close(self) -> None:
        await self._http.aclose()
