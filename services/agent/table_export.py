"""Konversi data tabel (columns + rows) ke Excel (.xlsx).

Dipakai oleh endpoint /api/export/table. Modul ini murni fungsi
transformasi in-memory -- tidak ada I/O ke DB/Storage/network.
"""

from io import BytesIO
import re

from openpyxl import Workbook
from openpyxl.styles import Font


def table_to_xlsx_bytes(title: str, columns: list[str], rows: list[list[str]]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = re.sub(r"[\\*?:/\[\]]", "_", title or "")[:31] or "Tabel"

    sheet.append(columns)
    for cell in sheet[1]:
        cell.font = Font(bold=True)

    for row in rows:
        sheet.append(row)

    for row in sheet.iter_rows():
        for cell in row:
            if isinstance(cell.value, str) and cell.value.startswith("="):
                cell.data_type = "s"

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
