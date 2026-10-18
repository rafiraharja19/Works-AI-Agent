"""Uji ekspor dokumen dan endpoint tanpa membaca .env atau layanan eksternal."""

import asyncio
import base64
import threading
import unittest
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO
from pathlib import Path
from typing import cast
from unittest import mock
from urllib.parse import quote
from zipfile import ZipFile, is_zipfile

from docx import Document
from fastapi.testclient import TestClient
from xhtml2pdf.config.resources import ResourceAccessPolicy

import document_export
from document_export import markdown_to_docx_bytes, markdown_to_pdf_bytes


_fake_supabase = mock.Mock(name="supabase_offline")
_fake_supabase.table.side_effect = AssertionError("Ekspor tidak boleh mengakses Supabase.")
_fake_supabase.rpc.side_effect = AssertionError("Ekspor tidak boleh mengakses RPC Supabase.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Autentikasi harus dipalsukan.")
_fake_gemini = mock.Mock(name="gemini_offline")
_fake_gemini.models.generate_content.side_effect = AssertionError("Ekspor tidak boleh memanggil Gemini.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Ekspor tidak boleh memanggil Gemini.")

# Konfigurasi dummy diberikan oleh perintah pengujian; klien impor dipalsukan.
with (
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    import auth
    from routers import exports as export_routes


_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII="
)


class _LoopbackServer(HTTPServer):
    """Catat request pada satu server uji lokal dengan port acak."""

    def __init__(self) -> None:
        self.requests: list[str] = []
        super().__init__(("127.0.0.1", 0), _RequestRecorder)


class _RequestRecorder(BaseHTTPRequestHandler):
    """Layani gambar kecil agar regresi pengambilan gambar mudah teramati."""

    def do_GET(self) -> None:
        cast(_LoopbackServer, self.server).requests.append(self.path)
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(_PNG)))
        self.end_headers()
        self.wfile.write(_PNG)

    def log_message(self, format: str, *args: object) -> None:
        pass


class DocumentExportTests(unittest.TestCase):
    def assert_valid_export(self, result: bytes, export_format: str) -> None:
        if export_format == "pdf":
            self.assertTrue(result.startswith(b"%PDF"))
        else:
            self.assertTrue(is_zipfile(BytesIO(result)))
            with ZipFile(BytesIO(result)) as archive:
                self.assertIsNone(archive.testzip())
                self.assertIn("word/document.xml", archive.namelist())

    def test_images_and_title_injection_never_request_loopback_server(self) -> None:
        server = _LoopbackServer()
        worker = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        worker.start()
        try:
            base_url = f"http://127.0.0.1:{server.server_port}"
            title = f'</h1><img src="{base_url}/c.png"><h1>'
            content = (
                f'<img src="{base_url}/a.png">\n\n'
                f"![x]({base_url}/b.png)\n\n"
                "| Gambar |\n| --- |\n"
                f"| ![dalam tabel]({base_url}/tabel.png) |\n\n"
                "![referensi][gambar]\n\n![pintas]\n\n"
                f"[gambar]: {base_url}/referensi.png\n"
                f"[pintas]: {base_url}/pintas.png\n"
            )
            for export_format, converter in (("pdf", markdown_to_pdf_bytes), ("docx", markdown_to_docx_bytes)):
                with self.subTest(format=export_format):
                    self.assert_valid_export(converter(title, content), export_format)
                    self.assertEqual(server.requests, [])
        finally:
            server.shutdown()
            server.server_close()
            worker.join(timeout=2)

    def test_image_paths_never_reach_local_resource_readers(self) -> None:
        path = Path(__file__).resolve().as_posix()
        title = f'</h1><img src="{path}"><h1>'
        content = (
            f'<img src="{path}">\n\n![lokal](<{path}>)\n\n'
            f"| Gambar |\n| --- |\n| ![lokal](<{path}>) |\n\n"
            f"![referensi][gambar]\n\n[gambar]: <{path}>\n"
        )
        with (
            mock.patch("docx.image.image.Image.from_file", side_effect=AssertionError("Berkas gambar tidak boleh dibaca.")) as docx_read,
            mock.patch("xhtml2pdf.files.LocalFileURI.extract_data", side_effect=AssertionError("Berkas lokal tidak boleh dibaca.")) as pdf_read,
            mock.patch("xhtml2pdf.files.LocalProtocolURI.extract_data", side_effect=AssertionError("URI file tidak boleh dibaca.")) as pdf_file_read,
            mock.patch("htmldocx.h2d.fetch_image", side_effect=AssertionError("Gambar tidak boleh diambil.")) as fetch,
        ):
            for export_format, converter in (("pdf", markdown_to_pdf_bytes), ("docx", markdown_to_docx_bytes)):
                with self.subTest(format=export_format):
                    self.assert_valid_export(converter(title, content), export_format)
        docx_read.assert_not_called()
        pdf_read.assert_not_called()
        pdf_file_read.assert_not_called()
        fetch.assert_not_called()

    def test_pdf_css_resources_are_denied_before_network_or_file_io(self) -> None:
        remote = "http://127.0.0.1:9/latar.png"
        local_path = Path(__file__).resolve()
        content = (
            'Gaya remote\n{: style="background-image: url(' + remote + ')"}\n\n'
            'Gaya lokal\n{: style="background-image: url(' + local_path.as_posix() + ')"}\n\n'
            'Gaya URI file\n{: style="background-image: url(' + local_path.as_uri() + ')"}\n'
        )
        self.assertIn("background-image", document_export._markdown_to_html(content))
        check_url = ResourceAccessPolicy.check_url
        check_path = ResourceAccessPolicy.check_path
        with (
            mock.patch.object(ResourceAccessPolicy, "check_url", autospec=True, side_effect=check_url) as url_checks,
            mock.patch.object(ResourceAccessPolicy, "check_path", autospec=True, side_effect=check_path) as path_checks,
            mock.patch("socket.getaddrinfo", side_effect=AssertionError("DNS tidak boleh dipanggil.")) as dns,
            mock.patch("http.client.HTTPConnection.connect", side_effect=AssertionError("HTTP tidak boleh terhubung.")) as http_connect,
            mock.patch("http.client.HTTPSConnection.connect", side_effect=AssertionError("HTTPS tidak boleh terhubung.")) as https_connect,
            mock.patch("xhtml2pdf.files.open", create=True, side_effect=AssertionError("Berkas lokal tidak boleh dibaca.")) as file_open,
            mock.patch.object(Path, "read_bytes", side_effect=AssertionError("URI file tidak boleh dibaca.")) as file_read,
        ):
            self.assert_valid_export(markdown_to_pdf_bytes("Gaya", content), "pdf")
        self.assertTrue(any(call.args[1] == remote for call in url_checks.call_args_list))
        self.assertGreaterEqual(path_checks.call_count, 2)
        dns.assert_not_called()
        http_connect.assert_not_called()
        https_connect.assert_not_called()
        file_open.assert_not_called()
        file_read.assert_not_called()

    def test_markdown_heading_list_and_table_still_render(self) -> None:
        content = "# Heading Markdown\n\n- Butir pertama\n- Butir kedua\n\n| Nama | Nilai |\n| --- | --- |\n| Rafi | 7 |"
        document = Document(BytesIO(markdown_to_docx_bytes("Judul", content)))
        self.assertGreaterEqual(len(document.tables), 1)
        heading = next(paragraph for paragraph in document.paragraphs if "Heading Markdown" in paragraph.text)
        self.assertTrue(heading.style.name.startswith("Heading"))
        self.assertTrue(any("Butir pertama" in paragraph.text and paragraph.style.name == "List Bullet" for paragraph in document.paragraphs))
        self.assertEqual(document.tables[0].cell(1, 0).text, "Rafi")

    def test_raw_html_is_literal_text(self) -> None:
        document = Document(BytesIO(markdown_to_docx_bytes("Judul", "<b>HTML mentah</b>")))
        paragraph = next(paragraph for paragraph in document.paragraphs if "HTML mentah" in paragraph.text)
        self.assertIn("<b>", paragraph.text)
        self.assertFalse(any(run.bold for run in paragraph.runs))

    def test_markdown_reference_state_does_not_leak_between_calls(self) -> None:
        first = document_export._markdown_to_html("[tautan][id]\n\n[id]: https://contoh.invalid/")
        second = document_export._markdown_to_html("[tautan][id]")
        self.assertIn('href="https://contoh.invalid/"', first)
        self.assertNotIn("href=", second)
        self.assertIn("[tautan][id]", second)

    def test_resource_callback_only_returns_inline_data_uri(self) -> None:
        inline = "data:image/png;base64,AA=="
        self.assertEqual(document_export._deny_external_resource(inline), inline)
        for uri in ("http://127.0.0.1/a.png", "https://127.0.0.1/a.png", "file:///gambar.png", "gambar.png", ""):
            with self.subTest(uri=uri):
                self.assertEqual(document_export._deny_external_resource(uri), "")


class DocumentExportEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: lambda: {"user_id": "u1"}}))
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client = stack.enter_context(TestClient(main.app))

    def test_unicode_emoji_and_ascii_titles_return_valid_documents(self) -> None:
        for title in ("Laporan — Akhir", "Laporan 😀", "Laporan Akhir"):
            for export_format in ("pdf", "docx"):
                with self.subTest(title=title, format=export_format):
                    response = self.client.post("/api/export/document", json={"title": title, "content": "# Isi\n\nLaporan uji.", "format": export_format})
                    self.assertEqual(response.status_code, 200, response.text[:200] if response.status_code != 200 else "")
                    filename = f"{title}.{export_format}"
                    self.assertIn(f"filename*=UTF-8''{quote(filename, safe='')}", response.headers["content-disposition"])
                    if export_format == "pdf":
                        self.assertTrue(response.content.startswith(b"%PDF"))
                    else:
                        self.assertTrue(is_zipfile(BytesIO(response.content)))

    def test_export_converter_runs_without_an_event_loop_in_its_thread(self) -> None:
        # PDF dirender di subproses (Phase 269): router memanggil `render_pdf_isolated`, bukan renderer in-process.
        for export_format, function, patched_name in (
            ("pdf", markdown_to_pdf_bytes, "render_pdf_isolated"),
            ("docx", markdown_to_docx_bytes, "markdown_to_docx_bytes"),
        ):
            with self.subTest(format=export_format):
                def convert(title: str, content: str) -> bytes:
                    with self.assertRaises(RuntimeError):
                        asyncio.get_running_loop()
                    return function(title, content)

                with mock.patch.object(export_routes, patched_name, side_effect=convert) as converter:
                    response = self.client.post("/api/export/document", json={"title": "Judul", "content": "Isi", "format": export_format})
                self.assertEqual(response.status_code, 200)
                converter.assert_called_once_with("Judul", "Isi")

    def test_content_disposition_ascii_fallback_and_encoding(self) -> None:
        for filename, fallback in (
            ("Laporan — Akhir.pdf", "Laporan  Akhir.pdf"),
            ("😀.docx", "dokumen.docx"),
            ("Résumé.pdf", "Resume.pdf"),
            ('Laporan "Akir".pdf', "Laporan Akir.pdf"),
            ("Laporan\r\n\x7f.pdf", "Laporan.pdf"),
        ):
            with self.subTest(filename=filename):
                header = export_routes._content_disposition(filename)
                self.assertEqual(header, f'attachment; filename="{fallback}"; filename*=UTF-8\'\'{quote(filename, safe="")}')
                self.assertTrue(header.isascii())
                self.assertFalse(any(ord(character) < 32 or ord(character) == 127 for character in header))


if __name__ == "__main__":
    unittest.main()
