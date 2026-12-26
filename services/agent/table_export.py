"""Konversi data tabel (columns + rows) ke Excel (.xlsx).

Dipakai oleh endpoint /api/export/table. Modul ini murni fungsi
transformasi in-memory -- tidak ada I/O ke DB/Storage/network.
"""

from io import BytesIO
import re


def _clean_cell(value):
    """Karakter kontrol yang ditolak openpyxl dibuang dan sel dipotong ke batas Excel (32.767 karakter); bukan teks dibiarkan (21.7-4, E-19)."""
    if not isinstance(value, str):
        return value
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE

    return ILLEGAL_CHARACTERS_RE.sub("", value)[:32_767]


def table_to_xlsx_bytes(title: str, columns: list[str], rows: list[list[str]]) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = re.sub(r"[\\*?:/\[\]]", "_", title or "").strip("'")[:31] or "Tabel"  # nama sheet tidak boleh diawali/diakhiri kutip (21.7-4, E-19)

    sheet.append([_clean_cell(column) for column in columns])
    for cell in sheet[1]:
        cell.font = Font(bold=True)

    for row in rows:
        sheet.append([_clean_cell(cell) for cell in row])

    for row in sheet.iter_rows():
        for cell in row:
            if isinstance(cell.value, str) and cell.value.startswith("="):
                cell.data_type = "s"

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
