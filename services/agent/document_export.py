"""Konversi konten dokumen (markdown mentah) ke PDF/Word.

Dipakai oleh endpoint /api/export/document. Modul ini murni fungsi
transformasi in-memory -- tidak ada I/O ke DB/Storage/network.
"""

import re
from html import escape
from io import BytesIO

import markdown as _markdown

# xhtml2pdf, python-docx, dan htmldocx dimuat di dalam fungsi (31e.1): impor modul ini tidak boleh membayar biayanya.
_MD_EXTENSIONS = ["extra", "sane_lists"]

_PDF_HTML_TEMPLATE = """<html>
<head>
<style>
  body {{ font-family: Helvetica, sans-serif; font-size: 11pt; line-height: 1.5; }}
  h1 {{ font-size: 18pt; margin-bottom: 12pt; }}
  h2 {{ font-size: 15pt; margin-top: 16pt; margin-bottom: 8pt; }}
  h3 {{ font-size: 13pt; margin-top: 12pt; margin-bottom: 6pt; }}
  p {{ margin: 0 0 8pt 0; }}
  table {{ border-collapse: collapse; width: 100%; margin: 8pt 0; }}
  th, td {{ border: 1px solid #999999; padding: 4pt 6pt; font-size: 10pt; }}
  code {{ font-family: Courier, monospace; background-color: #f0f0f0; }}
  pre {{ font-family: Courier, monospace; background-color: #f0f0f0; padding: 6pt; }}
</style>
</head>
<body>
{heading}
{body}
</body>
</html>"""


class DocumentExportError(Exception):
    """Dilempar ketika konversi markdown ke PDF/Word gagal."""


def _starts_with_heading(content: str) -> bool:
    """True bila baris tak kosong pertama adalah heading level 1 (`# Judul`): judul dokumen sudah ada di isi, jangan digandakan."""
    for line in content.splitlines():
        stripped = line.strip()
        if stripped:
            return bool(re.match(r"#(?!#)\s+\S", stripped))  # "# Judul" dengan spasi/tab apa pun; "## Sub" dan "#tag" bukan (21.7-4, E-20)
    return False


def _markdown_to_html(content: str) -> str:
    """Konversi markdown dengan instance terpisah dan HTML/gambar sebagai teks."""

    md = _markdown.Markdown(extensions=_MD_EXTENSIONS)
    if "html_block" in md.preprocessors:
        md.preprocessors.deregister("html_block")
    for pattern in ("html", "image_link", "image_reference", "short_image_ref"):
        if pattern in md.inlinePatterns:
            md.inlinePatterns.deregister(pattern)
    return md.convert(content)


def _deny_external_resource(uri: str, relative: str | None = None) -> str:
    """Izinkan hanya sumber daya yang sudah terkandung dalam URI data."""

    return uri if uri.startswith("data:") else ""


def markdown_to_pdf_bytes(title: str, content: str) -> bytes:
    from xhtml2pdf import pisa
    from xhtml2pdf.config.resources import ResourceAccessPolicy

    body_html = _markdown_to_html(content)
    heading = "" if _starts_with_heading(content) else f"<h1>{escape(title)}</h1>"
    full_html = _PDF_HTML_TEMPLATE.format(heading=heading, body=body_html)
    buffer = BytesIO()
    result = pisa.CreatePDF(
        src=full_html,
        dest=buffer,
        link_callback=_deny_external_resource,
        resource_policy=ResourceAccessPolicy(allow_remote=False, base_dir=None, max_resource_bytes=None),
    )
    if result.err:
        raise DocumentExportError("Could not create a PDF from the document content.")
    return buffer.getvalue()


def markdown_to_docx_bytes(title: str, content: str) -> bytes:
    from docx import Document
    from htmldocx import HtmlToDocx

    body_html = _markdown_to_html(content)
    document = Document()
    if not _starts_with_heading(content):
        document.add_heading(title, level=1)
    parser = HtmlToDocx()
    parser.options["images"] = False
    parser.add_html_to_document(body_html, document)
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
