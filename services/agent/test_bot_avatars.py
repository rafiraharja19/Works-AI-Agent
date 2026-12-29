"""Fase 35.6f: validasi biner foto profil Bot dan API unggah/sajikan."""

from __future__ import annotations

import base64
import os
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

_OFFLINE_ENV = {
    "ANTHROPIC_API_KEY": "",
    "OPENAI_API_KEY": "",
    "NO_PROXY": "127.0.0.1,localhost",
}

with mock.patch.dict(os.environ, {**_OFFLINE_ENV, "WORKS_DATA_DIR": tempfile.mkdtemp()}):
    import avatar_media
    import main
    from store import bot_teams, bots, db


# --- pembuat berkas minimal ------------------------------------------------------------------------------------------


def chunk(kind: bytes, body: bytes) -> bytes:
    return kind + struct.pack("<I", len(body)) + body + b"\x00" * (len(body) & 1)


def riff(*chunks: bytes) -> bytes:
    body = b"WEBP" + b"".join(chunks)
    return b"RIFF" + struct.pack("<I", len(body)) + body


def vp8l(width: int = 64, height: int = 64) -> bytes:
    return chunk(b"VP8L", b"\x2f" + struct.pack("<I", (width - 1) | ((height - 1) << 14)) + b"\x00")


def u24(value: int) -> bytes:
    return value.to_bytes(3, "little")


def webp(width: int = 64, height: int = 64) -> bytes:
    return riff(vp8l(width, height))


def webp_anim(ms: int = 500, frames: int = 2) -> bytes:
    frame = chunk(b"ANMF", u24(0) + u24(0) + u24(63) + u24(63) + u24(ms) + b"\x00" + vp8l())
    header = chunk(b"VP8X", b"\x02\x00\x00\x00" + u24(63) + u24(63))
    return riff(header, chunk(b"ANIM", b"\x00" * 6), frame * frames)


def gif(delay_cs: int = 50, frames: int = 2, width: int = 64) -> bytes:
    control = b"\x21\xf9\x04\x00" + struct.pack("<H", delay_cs) + b"\x00\x00"
    image = b"\x2c" + struct.pack("<HHHHB", 0, 0, width, 64, 0) + b"\x02\x02\x44\x01\x00"
    return b"GIF89a" + struct.pack("<HHBBB", width, 64, 0, 0, 0) + (control + image) * frames + b"\x3b"


def box(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I4s", len(body) + 8, kind) + body


def mp4(seconds: float = 2, *, width: int = 64, audio: bool = False, stts_seconds: float | None = None,
        fragmented: bool = False) -> bytes:
    timed = lambda units: b"\x00" * 12 + struct.pack(">II", 1000, int(units * 1000)) + b"\x00" * 8

    def track(handler: bytes, codec: bytes) -> bytes:
        entry = box(codec, b"\x00" * 24 + struct.pack(">HH", width, 64) + b"\x00" * 50)
        stbl = box(b"stbl", box(b"stsd", b"\x00" * 4 + struct.pack(">I", 1) + entry)
                   + box(b"stts", b"\x00" * 4 + struct.pack(">III", 1, 1, int((stts_seconds or seconds) * 1000))))
        mdia = box(b"mdia", box(b"mdhd", timed(seconds)) + box(b"hdlr", b"\x00" * 8 + handler + b"\x00" * 13)
                   + box(b"minf", stbl))
        return box(b"trak", box(b"tkhd", b"\x00" * 76 + struct.pack(">II", width << 16, 64 << 16)) + mdia)

    tracks = track(b"vide", b"avc1") + (track(b"soun", b"mp4a") if audio else b"")
    moov = box(b"moov", box(b"mvhd", timed(seconds)) + tracks + (box(b"mvex", b"") if fragmented else b""))
    return box(b"ftyp", b"isom\x00\x00\x00\x00") + moov + box(b"mdat", b"\x00" * 16)


def el(ident: int, body: bytes) -> bytes:
    raw = ident.to_bytes((ident.bit_length() + 7) // 8, "big")
    return raw + b"\x01" + len(body).to_bytes(7, "big") + body


def num(ident: int, value: int) -> bytes:
    return el(ident, value.to_bytes(4, "big"))


def webm(ms: float = 2000, *, width: int = 64, audio: bool = False, duration: bool = True, block_ms: int = 100) -> bytes:
    info = num(0x2AD7B1, 1_000_000) + (el(0x4489, struct.pack(">d", ms)) if duration else b"")
    video = el(0xAE, num(0xD7, 1) + num(0x83, 1) + el(0x86, b"V_VP9") + el(0xE0, num(0xB0, width) + num(0xBA, 64)))
    sound = el(0xAE, num(0xD7, 2) + num(0x83, 2) + el(0x86, b"A_OPUS")) if audio else b""
    cluster = num(0xE7, 0) + el(0xA3, b"\x81" + struct.pack(">h", block_ms) + b"\x80\x00")
    segment = el(0x1549A966, info) + el(0x1654AE6B, video + sound) + el(0x1F43B675, cluster)
    return el(0x1A45DFA3, el(0x4282, b"webm")) + el(0x18538067, segment)


class AvatarInspectTests(unittest.TestCase):
    def _reject(self, data: bytes, code: str) -> None:
        with self.assertRaises(avatar_media.AvatarRejected) as caught:
            avatar_media.inspect(data)
        self.assertEqual(caught.exception.code, code)

    def test_valid_formats(self) -> None:
        for data, mime, animated in (
            (webp(), "image/webp", False),
            (webp_anim(), "image/webp", True),
            (gif(), "image/gif", True),
            (mp4(), "video/mp4", True),
            (webm(), "video/webm", True),
        ):
            with self.subTest(mime=mime, animated=animated):
                info = avatar_media.inspect(data)
                self.assertEqual((info.mime, info.animated, info.width, info.height), (mime, animated, 64, 64))

    def test_rejects_unsupported_and_oversize(self) -> None:
        self._reject(b'<svg xmlns="http://www.w3.org/2000/svg"/>', "avatar_unsupported")
        self._reject(b"\x89PNG\r\n\x1a\n" + b"\x00" * 20, "avatar_unsupported")
        self._reject(b"RIFF\x04\x00\x00\x00WAVE", "avatar_unsupported")
        self._reject(gif() + b"\x00" * avatar_media.MAX_BYTES, "avatar_too_large")

    def test_rejects_fake_magic_and_truncated(self) -> None:
        for data in (b"GIF89a", b"RIFF\x10\x00\x00\x00WEBPjunk", b"\x00\x00\x00\x08ftyp", b"\x1a\x45\xdf\xa3junk"):
            with self.subTest(data=data):
                with self.assertRaises(avatar_media.AvatarRejected):
                    avatar_media.inspect(data)
        for data in (webp(), webp_anim(), gif(), mp4(), webm()):
            for cut in range(0, len(data) - 1, 3):
                with self.assertRaises(avatar_media.AvatarRejected, msg=f"{data[:4]!r} cut at {cut}"):
                    avatar_media.inspect(data[:cut])

    def test_rejects_long_audio_and_big(self) -> None:
        for data in (gif(delay_cs=300), webp_anim(ms=3000), mp4(6), webm(6000)):
            self._reject(data, "avatar_too_long")
        # Header berbohong pendek, tabel sampel / blok panjang.
        self._reject(mp4(1, stts_seconds=60), "avatar_too_long")
        self._reject(webm(1000, block_ms=30000), "avatar_too_long")
        self._reject(mp4(audio=True), "avatar_has_audio")
        self._reject(webm(audio=True), "avatar_has_audio")
        for data in (webp(513, 64), gif(width=600), mp4(width=600), webm(width=600)):
            self._reject(data, "avatar_dimensions")

    def test_rejects_unknown_duration(self) -> None:
        self._reject(webm(duration=False), "avatar_duration_unknown")
        self._reject(mp4(0), "avatar_duration_unknown")
        self._reject(mp4(fragmented=True), "avatar_duration_unknown")
        unknown_size = el(0x1A45DFA3, el(0x4282, b"webm")) + b"\x18\x53\x80\x67\x01" + b"\xff" * 7
        self._reject(unknown_size, "avatar_duration_unknown")

    def test_lying_lengths_and_zero_sizes_terminate(self) -> None:
        ftyp = box(b"ftyp", b"isom")
        for data in (
            riff(b"VP8L\xff\xff\xff\xff"),
            ftyp + b"\x00\x00\x00\x00moov",
            ftyp + b"\x00\x00\x00\x01moov" + b"\xff" * 8,
            ftyp + b"\x00\x00\x00\x04moov",
            ftyp + box(b"moov", box(b"trak", b"\xff\xff\xff\xffmdia")),
            el(0x1A45DFA3, el(0x4282, b"webm")) + b"\x18\x53\x80\x67\x01\x00\x00\x00\x7f\xff\xff\xff",
            el(0x1A45DFA3, b"\x00" * 16),
            riff(chunk(b"JUNK", b"") * 30000),
        ):
            with self.subTest(data=data[:24]):
                with self.assertRaises(avatar_media.AvatarRejected):
                    avatar_media.inspect(data)


class AvatarApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(
            os.environ,
            {"WORKS_DATA_DIR": self.tmp.name, "WORKS_API_TOKEN": "t", "WORKS_DISABLE_LOCAL_ACCESS": ""},
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)
        self.client = TestClient(main.app, base_url="http://127.0.0.1")
        self.headers = {"Authorization": "Bearer t"}
        self.team = bot_teams.create_team("tim", "Tim")

    def _upload(self, data: bytes, poster: bytes | None = None):
        body = {"data": base64.b64encode(data).decode()}
        if poster is not None:
            body["poster"] = base64.b64encode(poster).decode()
        return self.client.post("/api/bot-avatars", json=body, headers=self.headers)

    def _files(self) -> list[str]:
        return sorted(p.name for p in bots.avatar_dir().iterdir()) if bots.avatar_dir().exists() else []

    def test_upload_serve_and_auth(self) -> None:
        response = self._upload(mp4(), webp())
        self.assertEqual(response.status_code, 201, response.text)
        avatar = response.json()
        self.assertEqual(avatar["avatar_kind"], "animation")
        url = f"/api/bot-avatars/{avatar['avatar_ref']}"
        served = self.client.get(url, headers=self.headers)
        self.assertEqual(served.content, mp4())
        self.assertEqual(served.headers["content-type"], "video/mp4")
        self.assertEqual(served.headers["x-content-type-options"], "nosniff")
        self.assertEqual(self.client.get(url).status_code, 401)
        self.assertEqual(self.client.post("/api/bot-avatars", json={}).status_code, 401)

    def test_rejections_write_nothing(self) -> None:
        for data, poster, code in (
            (b"<svg/>", None, "avatar_unsupported"),
            (mp4(), None, "avatar_poster_required"),
            (mp4(), b"<svg/>", "avatar_unsupported"),
            (mp4(), gif(), "avatar_poster_invalid"),
            (webp(), webp(), "avatar_poster_invalid"),
        ):
            response = self._upload(data, poster)
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (400, code), response.text)
        huge = self.client.post("/api/bot-avatars", content=b"x" * 6_000_000, headers=self.headers)
        self.assertEqual(huge.status_code, 413)
        chunked = self.client.post("/api/bot-avatars", content=iter([b"x" * 1_000_000] * 6), headers=self.headers)
        self.assertEqual(chunked.status_code, 413)
        self.assertEqual(self._files(), [])

    def test_path_traversal(self) -> None:
        Path(self.tmp.name, "secret.webp").write_bytes(webp())
        for name in ("..%2Fsecret.webp", "..%5Csecret.webp", "secret.webp", "C:%5Csecret.webp"):
            self.assertEqual(self.client.get(f"/api/bot-avatars/{name}", headers=self.headers).status_code, 404, name)
        response = self.client.post(
            "/api/bots",
            headers=self.headers,
            json={"team_id": self.team["id"], "slug": "a", "name": "A", "avatar_kind": "image",
                  "avatar_ref": "secret.webp"},
        )
        self.assertEqual(response.json()["detail"]["code"], "avatar_missing")

    def test_replace_keeps_old_on_failure_and_shared_files(self) -> None:
        first = self._upload(webp()).json()
        created = self.client.post(
            "/api/bots", headers=self.headers, json={"team_id": self.team["id"], "slug": "a", "name": "A", **_refs(first)}
        ).json()["bot"]
        copy = bots.duplicate_bot(created["id"], self.team["id"], "b", "B")

        with mock.patch("routers.bot_avatars.os.replace", side_effect=OSError("disk full")):
            self.assertEqual(self._upload(webp(32, 32)).status_code, 500)
        self.assertEqual(self._files(), [first["avatar_ref"]])

        second = self._upload(webp(32, 32)).json()
        url = f"/api/bots/{created['id']}"
        self.assertEqual(self.client.patch(url, headers=self.headers, json=_refs(second)).status_code, 200)
        self.assertIn(first["avatar_ref"], self._files())  # masih dipakai duplikat
        self.client.delete(f"/api/bots/{copy['id']}?hard=true", headers=self.headers)
        self.assertEqual(self._files(), [second["avatar_ref"]])

    def test_team_list_keeps_the_cutout_mark(self) -> None:
        avatar = _refs(self._upload(webp()).json())
        avatar["avatar_meta"] = {**avatar["avatar_meta"], "cutout": True}
        created = self.client.post(
            "/api/bots", headers=self.headers, json={"team_id": self.team["id"], "slug": "c", "name": "C", **avatar}
        ).json()["bot"]
        teams = self.client.get("/api/bot-teams", headers=self.headers).json()["teams"]
        row = next(b for t in teams for b in t["bots"] if b["id"] == created["id"])
        self.assertTrue(row["avatar_meta"]["cutout"])


def _refs(avatar: dict) -> dict:
    return {key: value for key, value in avatar.items() if key.startswith("avatar_")}


if __name__ == "__main__":
    unittest.main()
