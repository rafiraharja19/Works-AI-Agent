"""Fase 12.4: galat API selalu berbentuk {code, message} dan pesannya bahasa Inggris."""

import re
import unittest
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import main
from api_errors import api_error, detail_message, error_body, normalize_http_exception
from starlette.exceptions import HTTPException as StarletteHTTPException
from store import db

AI_DIR = Path(__file__).resolve().parent
INDONESIAN = re.compile(r"\b(tidak|yang|dengan|untuk|belum|gagal|atau|sudah|harus|silakan|pesan|ditemukan|butuh|wajib|diisi|tiap|tujuan|sumber|maksimal|kendala|memproses|kosong|perubahan|permintaan|memori|berkas|mohon|maaf|ditolak|dibatalkan|diizinkan|tersedia|tersimpan|disimpan|dikirim|pengguna|batas|selesai)\b", re.IGNORECASE)


class ShapeTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def assert_shape(self, response, status):
        self.assertEqual(response.status_code, status)
        detail = response.json()["detail"]
        self.assertIsInstance(detail, dict)
        self.assertTrue(detail["code"] and detail["message"], detail)
        return detail

    def test_router_errors_carry_a_stable_code_and_an_english_message(self):
        detail = self.assert_shape(self.client.get("/api/tasks/tidak-ada"), 404)
        self.assertEqual((detail["code"], detail["message"]), ("task_not_found", "Task not found."))
        detail = self.assert_shape(self.client.get("/api/conversations/tidak-ada"), 404)
        self.assertEqual(detail["code"], "conversation_not_found")

    def test_unknown_route_and_method_are_wrapped_too(self):
        self.assertEqual(self.assert_shape(self.client.get("/api/tidak-ada-sama-sekali"), 404)["code"], "http_404")
        self.assertEqual(self.assert_shape(self.client.delete("/health"), 405)["code"], "http_405")

    def test_legacy_string_details_are_wrapped_not_lost(self):
        app = FastAPI()
        app.add_exception_handler(StarletteHTTPException, normalize_http_exception)

        @app.get("/lama")
        def lama():
            raise HTTPException(status_code=409, detail="Teks lama.")

        @app.get("/baru")
        def baru():
            raise api_error(400, "bad_thing", "Bad thing.", headers={"Retry-After": "5"})

        client = TestClient(app)
        self.assertEqual(client.get("/lama").json()["detail"], {"code": "http_409", "message": "Teks lama."})
        response = client.get("/baru")
        self.assertEqual(response.json()["detail"], {"code": "bad_thing", "message": "Bad thing."})
        self.assertEqual(response.headers["retry-after"], "5")

    def test_helpers(self):
        self.assertEqual(detail_message({"code": "x", "message": "Pesan"}), "Pesan")
        self.assertEqual(detail_message("teks"), "teks")
        self.assertEqual(error_body(422, [{"loc": ["body"]}])["code"], "validation_error")


class SourceScanTests(unittest.TestCase):
    def test_routers_do_not_raise_plain_string_details(self):
        offenders = []
        for path in sorted((AI_DIR / "routers").glob("*.py")):
            for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
                if re.search(r'detail=f?"', line):
                    offenders.append(f"{path.name}:{number}")
        self.assertEqual(offenders, [], "gunakan api_error(status, code, message) di routers/")

    def test_api_error_messages_in_routers_are_english(self):
        offenders = []
        for path in sorted((AI_DIR / "routers").glob("*.py")):
            text = path.read_text(encoding="utf-8")
            patterns = (r'api_error\(\s*\d+\s*,\s*"[a-z_0-9]+"\s*,\s*f?"([^"]*)"', r'"message":\s*f?"([^"]*)"')
            for pattern in patterns:
                for match in re.finditer(pattern, text):
                    if INDONESIAN.search(match.group(1)):
                        offenders.append(f"{path.name}: {match.group(1)[:60]}")
        self.assertEqual(offenders, [])


    def test_tool_error_messages_are_english(self):
        """14b.B2d: pesan galat tool (yang dilihat model, UI, dan Audit log) berbahasa Inggris; UI menampilkan teks dari `code`."""
        offenders = []
        paths = sorted(AI_DIR.glob("tools_*.py")) + [AI_DIR / "tool_runtime.py", AI_DIR / "gemini_client.py"]
        patterns = (
            r'_error\(\s*"[a-z_0-9]+"\s*,\s*f?"([^"]*)"',
            r'"(?:message|error|detail)":\s*f?"([^"]*)"',
            r'(?:audit_event|_audit)\([^\n"]*(?:"[a-z_]+",\s*){1,2}f?"([^"]*)"',  # teks ringkasan yang tampil di Audit log
            r'(?:raise \w*(?:Error|Unavailable\w*)|return)\(\s*f?"([^"]*)"',
        )
        for path in paths:
            text = path.read_text(encoding="utf-8")
            for pattern in patterns:
                for match in re.finditer(pattern, text):
                    if INDONESIAN.search(match.group(1)):
                        offenders.append(f"{path.name}: {match.group(1)[:60]}")
        self.assertEqual(offenders, [])
