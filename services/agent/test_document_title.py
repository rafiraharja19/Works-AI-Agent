"""Phase 280: judul dokumen tidak digandakan di PDF/DOCX bila isi sudah diawali heading level 1."""

import unittest
from io import BytesIO
from unittest import mock

from docx import Document

import document_export


def h1_paragraphs(docx_bytes: bytes) -> list[str]:
    return [p.text for p in Document(BytesIO(docx_bytes)).paragraphs if p.style.name == "Heading 1"]


def captured_pdf_html(title: str, content: str) -> str:
    seen: dict[str, str] = {}
    from xhtml2pdf import pisa  # dimuat di dalam fungsi ekspor (31e.1); patch modul yang sama

    real = pisa.CreatePDF

    def spy(*args, **kwargs):
        seen["html"] = kwargs.get("src") or args[0]
        return real(*args, **kwargs)

    with mock.patch.object(pisa, "CreatePDF", side_effect=spy):
        document_export.markdown_to_pdf_bytes(title, content)
    return seen["html"]


class StartsWithHeadingTests(unittest.TestCase):
    def test_detects_a_leading_level_one_heading(self) -> None:
        for content in ("# Judul\n\nIsi", "\n\n  # Judul\nIsi", "#  Judul"):
            with self.subTest(content=content):
                self.assertTrue(document_export._starts_with_heading(content))

    def test_other_openings_do_not_count(self) -> None:
        for content in ("Paragraf dulu\n# Judul", "## Subjudul\nIsi", "#TanpaSpasi", "", "   \n  ", "- butir\n# Judul"):
            with self.subTest(content=content):
                self.assertFalse(document_export._starts_with_heading(content))


class DocxTitleTests(unittest.TestCase):
    def test_title_is_added_when_content_has_no_leading_heading(self) -> None:
        data = document_export.markdown_to_docx_bytes("Laporan", "Paragraf biasa.\n\n## Bagian")
        self.assertEqual(h1_paragraphs(data), ["Laporan"])

    def test_title_is_not_duplicated_when_content_starts_with_h1(self) -> None:
        data = document_export.markdown_to_docx_bytes("Laporan", "# Laporan: Rinci\n\nIsi.")
        headings = h1_paragraphs(data)
        self.assertEqual(headings, ["Laporan: Rinci"])


class PdfTitleTests(unittest.TestCase):
    def test_pdf_adds_the_title_heading_only_when_needed(self) -> None:
        with_title = captured_pdf_html("Laporan", "Paragraf biasa.")
        self.assertEqual(with_title.count("<h1>Laporan</h1>"), 1)
        without = captured_pdf_html("Laporan", "# Laporan: Rinci\n\nIsi.")
        self.assertNotIn("<h1>Laporan</h1>", without)
        self.assertEqual(without.count("<h1"), 1)

    def test_title_is_still_html_escaped(self) -> None:
        html = captured_pdf_html("<b>x</b> & y", "Isi")
        self.assertIn("&lt;b&gt;x&lt;/b&gt; &amp; y", html)
        self.assertNotIn("<b>x</b>", html)


if __name__ == "__main__":
    unittest.main()
