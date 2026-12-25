"""Pembuat berkas uji 34.18b-2: `python -I 34-18b-2-media-berkas.py <folder> <spek>...`.

Spek: png-<MB>, piksel-<sisi>, pdf-<MB>, docx-gambar-<MB>, docx-teks-<MB XML>, xlsx-<MB>, pptx-teks-<MB XML>,
docx-word-<MB XML>, pptx-word-<MB XML> (markup setebal keluaran Office asli; `-teks` = kasus terburuk, hampir teks saja),
contoh (berkas kecil yang layak dilihat). Hanya pustaka yang sudah ada di venv; isinya karangan.
"""

import io
import os
import random
import sys
import zipfile

MB = 1024 * 1024
OOXML = "application/vnd.openxmlformats-officedocument"
WORDS = "bed seed soil water harvest lettuce radish bean compost mulch row week sun shade tool".split()


def sentence(count=14):
    return " ".join(random.choice(WORDS) for _ in range(count)).capitalize() + "."


def noise_png(path_or_buffer, width, height):
    from PIL import Image

    Image.frombytes("RGB", (width, height), os.urandom(width * height * 3)).save(path_or_buffer, "PNG", compress_level=1)


def pdf(path, megabytes):
    from reportlab import rl_config
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfgen.canvas import Canvas

    rl_config.useA85 = 0
    page = Canvas(path)
    for number in range(megabytes):
        buffer = io.BytesIO()
        noise_png(buffer, 590, 590)  # kira-kira 1 MB per halaman
        buffer.seek(0)
        page.drawString(72, 800, f"Page {number + 1}")
        page.drawImage(ImageReader(buffer), 72, 200, 450, 450)
        page.showPage()
    page.save()


def docx_images(path, megabytes):
    from docx import Document
    from docx.shared import Inches

    document = Document()
    for number in range(megabytes):
        buffer = io.BytesIO()
        noise_png(buffer, 590, 590)
        buffer.seek(0)
        document.add_paragraph(f"Photo {number + 1}")
        document.add_picture(buffer, width=Inches(5))
    document.save(path)


# Atribut yang ditulis Word dan PowerPoint di tiap run; teks jadi sebagian kecil XML, seperti berkas asli.
WORD_RUN = '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:color w:val="1F1F1F"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr>'
SLIDE_RUN = '<a:rPr lang="en-US" sz="1800" dirty="0"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:rPr>'


def word_paragraph():
    runs = "".join(f'<w:r w:rsidRPr="00A1B2C3">{WORD_RUN}<w:t xml:space="preserve">{sentence(5)} </w:t></w:r>' for _ in range(3))
    return f'<w:p w:rsidR="00A1B2C3" w:rsidRDefault="00D4E5F6"><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr>{runs}</w:p>'


def dense_paragraph():
    return f'<w:p><w:r><w:t xml:space="preserve">{sentence()} </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>{sentence(4)}</w:t></w:r></w:p>'


def docx_text(path, megabytes, paragraph=dense_paragraph):
    """`megabytes` = ukuran XML sesudah mengembang (yang diurai renderer), bukan ukuran berkas."""
    from docx import Document

    Document().save(path)
    parts, size = [], 0
    while size < megabytes * MB:
        part = paragraph()
        parts.append(part)
        size += len(part)
    with zipfile.ZipFile(path) as source:
        entries = [(item.filename, source.read(item.filename)) for item in source.infolist()]
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as target:
        for name, data in entries:
            if name == "word/document.xml":
                data = data.replace(b"<w:body>", b"<w:body>" + "".join(parts).encode(), 1)
            target.writestr(name, data)


def xlsx(path, megabytes):
    from openpyxl import Workbook

    book = Workbook(write_only=True)
    sheet = book.create_sheet("Harvest")
    # Kira-kira 7.700 baris x 8 angka acak per MB berkas.
    for row in range(int(megabytes * 14_500)):
        sheet.append([row, random.choice(WORDS)] + [round(random.random() * 1000, 3) for _ in range(6)])
    book.save(path)


def pptx(path, slides, run_properties=""):
    """PPTX minimal: pratinjau hanya membaca teks `ppt/slides/slideN.xml`."""
    a = "http://schemas.openxmlformats.org/drawingml/2006/main"
    p = "http://schemas.openxmlformats.org/presentationml/2006/main"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as target:
        target.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        target.writestr("ppt/presentation.xml", f'<p:presentation xmlns:p="{p}"/>')
        for number, paragraphs in enumerate(slides, 1):
            wrap = (lambda t: f'<a:p><a:pPr marL="285750" indent="-285750"><a:buFont typeface="Arial"/><a:buChar char="&#8226;"/></a:pPr><a:r>{run_properties}<a:t>{t}</a:t></a:r></a:p>') if run_properties else (lambda t: f"<a:p><a:r><a:t>{t}</a:t></a:r></a:p>")
            body = "".join(wrap(text) for text in paragraphs)
            target.writestr(f"ppt/slides/slide{number}.xml", f'<p:sld xmlns:p="{p}" xmlns:a="{a}"><p:cSld><p:spTree><p:sp><p:txBody>{body}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>')


def pptx_text(path, megabytes, run_properties=""):
    per_slide = max(1, int(megabytes * MB / 100 / (420 if run_properties else 130)))
    pptx(path, [[sentence() for _ in range(per_slide)] for _ in range(100)], run_properties)


def samples(folder):
    from docx import Document
    from docx.opc.constants import RELATIONSHIP_TYPE
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from openpyxl import Workbook
    from PIL import Image, ImageDraw
    from reportlab.pdfgen.canvas import Canvas

    image = Image.new("RGB", (1600, 1000), (236, 244, 230))
    draw = ImageDraw.Draw(image)
    for bed in range(4):
        left = 100 + bed * 370
        draw.rounded_rectangle((left, 180, left + 300, 820), 24, fill=(150, 105, 70))
        for plant in range(18):
            x, y = left + 60 + (plant % 3) * 90, 250 + (plant // 3) * 100
            draw.ellipse((x - 30, y - 30, x + 30, y + 30), fill=(80, 150 - bed * 12, 70))
        draw.text((left + 20, 850), f"Bed {bed + 1}", fill=(40, 40, 40), font_size=44)
    draw.text((100, 70), "Garden plan 2026", fill=(30, 60, 30), font_size=64)
    image.save(os.path.join(folder, "garden.png"))

    page = Canvas(os.path.join(folder, "plan.pdf"))
    # JavaScript saat dibuka dan tautan: keduanya tidak boleh bereaksi sendiri.
    from reportlab.pdfbase.pdfdoc import PDFDictionary, PDFString

    page._doc._catalog.OpenAction = PDFDictionary({"S": "/JavaScript", "JS": PDFString("app.alert('pdf-javascript-ran'); app.launchURL('http://example.com/js-ran')")})
    for number in (1, 2, 3):
        page.setFont("Helvetica-Bold", 26)
        page.drawString(72, 770, f"Raised bed plan, page {number}")
        page.setFont("Helvetica", 12)
        for line in range(24):
            page.drawString(72, 720 - line * 20, sentence(10))
        if number == 1:
            page.setFillColorRGB(0, 0, 0.8)
            page.drawString(72, 200, "Open the planting guide")
            page.linkURL("http://example.com/planting-guide", (72, 195, 260, 215))
            page.drawString(72, 170, "Open a local file")
            page.linkURL("file:///C:/Windows/win.ini", (72, 165, 260, 185))
            page.setFillColorRGB(0, 0, 0)
        page.showPage()
    page.save()

    document = Document()
    document.add_heading("Raised bed plan", 0)
    document.add_paragraph("Four raised beds, planted from March to June.")
    # Tautan: kliknya tidak boleh mengosongkan pratinjau.
    link = OxmlElement("w:hyperlink")
    link.set(qn("r:id"), document.part.relate_to("https://example.com/planting-guide", RELATIONSHIP_TYPE.HYPERLINK, is_external=True))
    run = OxmlElement("w:r")
    text = OxmlElement("w:t")
    text.text = "Open the planting guide"
    run.append(text)
    link.append(run)
    document.add_paragraph()._p.append(link)
    document.add_heading("Beds", 1)
    table = document.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    for row in [("Bed", "Crop", "Days"), ("1", "Lettuce", "40"), ("2", "Radish", "28")]:
        cells = table.add_row().cells if row[0] != "Bed" else table.rows[0].cells
        for cell, value in zip(cells, row):
            cell.text = value
    for _ in range(30):
        document.add_paragraph(sentence(22))
    document.save(os.path.join(folder, "plan.docx"))

    book = Workbook()
    for index, title in enumerate(["Harvest", "Seeds", "Costs"]):
        sheet = book.active if index == 0 else book.create_sheet()
        sheet.title = title
        sheet.append(["Item", "Week", "Amount"])
        for row in range(1, 61):
            sheet.append([f"{title} {row}", row, round(row * 1.35 + index, 2)])
    book.save(os.path.join(folder, "harvest.xlsx"))

    pptx(os.path.join(folder, "season.pptx"), [[f"Season review, part {n}", sentence(), sentence(), sentence()] for n in range(1, 9)])


def build(folder, spec):
    if spec == "contoh":
        return samples(folder)
    kind, _, amount = spec.rpartition("-")
    amount = float(amount) if kind.endswith(("teks", "word", "xlsx")) else int(amount)
    target = lambda extension: os.path.join(folder, f"{spec}.{extension}")
    if kind == "png":
        side = int((amount * MB / 3) ** 0.5)
        noise_png(target("png"), side, side)
    elif kind == "piksel":
        from PIL import Image

        Image.new("RGB", (amount, amount), (120, 160, 90)).save(target("png"))
    elif kind == "pdf":
        pdf(target("pdf"), amount)
    elif kind == "docx-gambar":
        docx_images(target("docx"), amount)
    elif kind == "docx-teks":
        docx_text(target("docx"), amount)
    elif kind == "docx-word":
        docx_text(target("docx"), amount, word_paragraph)
    elif kind == "xlsx":
        xlsx(target("xlsx"), amount)
    elif kind == "pptx-teks":
        pptx_text(target("pptx"), amount)
    elif kind == "pptx-word":
        pptx_text(target("pptx"), amount, SLIDE_RUN)
    else:
        raise SystemExit(f"spek tidak dikenal: {spec}")


if __name__ == "__main__":
    for requested in sys.argv[2:]:
        build(sys.argv[1], requested)
