"""Uji ekspor Excel dengan judul aman dan sel formula sebagai teks."""

import asyncio
import unittest
from contextlib import ExitStack
from io import BytesIO
from unittest import mock

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from table_export import table_to_xlsx_bytes


_fake_supabase = mock.Mock(name="supabase_offline")
_fake_supabase.table.side_effect = AssertionError("Ekspor tidak boleh mengakses Supabase.")
_fake_supabase.rpc.side_effect = AssertionError("Ekspor tidak boleh mengakses RPC Supabase.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Autentikasi harus dipalsukan.")
_fake_gemini = mock.Mock(name="gemini_offline")
_fake_gemini.models.generate_content.side_effect = AssertionError("Ekspor tidak boleh memanggil Gemini.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Ekspor tidak boleh memanggil Gemini.")

# Env dummy disediakan perintah uji; .env dan klien layanan asli tidak digunakan.
with (
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    import auth
    from routers import exports as export_routes


class TableExportTests(unittest.TestCase):
    def test_sheet_titles_are_valid_after_save_and_reload(self) -> None:
        cases = (
            ("Jadwal 2026/2027", "Jadwal 2026_2027"),
            ("Rencana: Minggu [1]", "Rencana_ Minggu _1_"),
            ("[]:*?/" + chr(92), "_______"),
            ("A" * 40, "A" * 31),
            ("", "Tabel"),
        )
        for title, expected in cases:
            with self.subTest(title=title):
                exported = table_to_xlsx_bytes(title, ["Kolom"], [["Isi"]])
                workbook = load_workbook(BytesIO(exported))
                self.addCleanup(workbook.close)
                sheet = workbook.active
                self.assertEqual(sheet.title, expected)
                self.assertLessEqual(len(sheet.title), 31)
                self.assertFalse(set(sheet.title) & set("[]:*?/" + chr(92)))

    def test_formula_values_in_headers_and_rows_remain_text(self) -> None:
        values = ["=1+1", "+1", "-5", "teks"]
        exported = table_to_xlsx_bytes("Tabel", values, [values])
        workbook = load_workbook(BytesIO(exported), data_only=False)
        self.addCleanup(workbook.close)
        sheet = workbook.active
        for row in sheet.iter_rows():
            for cell, expected in zip(row, values):
                with self.subTest(cell=cell.coordinate):
                    self.assertEqual(cell.value, expected)
                    self.assertEqual(cell.data_type, "s")


class TableExportEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(
            mock.patch.dict(
                main.app.dependency_overrides,
                {auth.get_current_user: lambda: {"user_id": "offline-user"}},
            )
        )
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client = stack.enter_context(TestClient(main.app))

    def test_title_with_slash_and_unicode_returns_xlsx(self) -> None:
        response = self.client.post(
            "/api/export/table",
            json={
                "title": "Jadwal 2026/2027 — Akhir",
                "columns": ["Kolom"],
                "rows": [["=1+1"]],
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("filename*=UTF-8''", response.headers["content-disposition"])
        workbook = load_workbook(BytesIO(response.content), data_only=False)
        self.addCleanup(workbook.close)
        sheet = workbook.active
        self.assertEqual(sheet.title, "Jadwal 2026_2027 — Akhir")
        self.assertEqual(sheet["A2"].value, "=1+1")
        self.assertEqual(sheet["A2"].data_type, "s")

    def test_converter_runs_in_threadpool_without_event_loop(self) -> None:
        running_loops: list[bool] = []

        def convert(title: str, columns: list[str], rows: list[list[str]]) -> bytes:
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                running_loops.append(False)
            else:
                running_loops.append(True)
            return table_to_xlsx_bytes(title, columns, rows)

        with mock.patch.object(export_routes, "table_to_xlsx_bytes", side_effect=convert):
            response = self.client.post(
                "/api/export/table",
                json={"title": "Tabel", "columns": ["Kolom"], "rows": [["Isi"]]},
            )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(running_loops, [False])


if __name__ == "__main__":
    unittest.main()
