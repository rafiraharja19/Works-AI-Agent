"""
Validasi ekspresi matematika dari model SEBELUM dikirim ke frontend.

Backend TIDAK mengevaluasi ekspresi (Python tidak punya mathjs) -- ini
cuma gatekeeper karakter/identifier, lapis pertama pertahanan. Evaluasi
sesungguhnya + lapis kedua validasi (identik) terjadi di frontend lewat
mathjs (lihat src/lib/safe-math.ts di tasku-buddy-frontend). Berbeda dari
web-app yang jalan di iframe ter-sandbox (allow-scripts tanpa
allow-same-origin, terisolasi dari sesi app), evaluasi formula ini jalan
di origin yang SAMA dengan aplikasi -- jadi validasi ketat di KEDUA sisi
bukan sekadar nice-to-have.
"""

import ast
import re
from decimal import Decimal, DivisionByZero, InvalidOperation, localcontext
from typing import Optional, Set

MAX_EXPRESSION_LENGTH = 200

ALLOWED_FUNCTIONS: Set[str] = {
    "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
    "sqrt", "abs", "exp", "log", "log10", "log2",
    "pow", "min", "max", "floor", "ceil", "round", "sign",
    "sinh", "cosh", "tanh",
}
ALLOWED_CONSTANTS: Set[str] = {"pi", "e", "tau"}

# Cuma angka, operator dasar (+-*/^%), kurung, koma, titik, spasi, dan
# huruf/underscore utk nama variabel/fungsi. TIDAK ada ";", "{", "}",
# "=", kutip, backtick -- blokir kemungkinan injeksi assignment/statement
# ganda sejak level karakter, sebelum sempat dicek identifier-nya.
ALLOWED_CHARS_PATTERN = re.compile(r"^[a-zA-Z0-9_+\-*/^%.,()\s]*$")
IDENTIFIER_PATTERN = re.compile(r"[a-zA-Z_][a-zA-Z0-9_]*")


def validate_expression(
    expression: str,
    allowed_variables: Set[str],
    max_length: int = MAX_EXPRESSION_LENGTH,
    extra_functions: Set[str] = frozenset(),
) -> Optional[str]:
    """
    Return None kalau ekspresi valid & aman, atau pesan error (Bahasa
    Indonesia) kalau ditolak. `allowed_variables` HARUS persis nama
    parameter yang dideklarasikan pemanggil (mis. {"A", "B", "C", "x"})
    -- identifier lain di luar whitelist fungsi/konstanta bawaan ditolak.
    `max_length` default 200 (grafik); model rumus interaktif (calc) memakai 400 dan menambah `extra_functions` (NPV, FACT, ...).
    """

    trimmed = expression.strip()

    if not trimmed:
        return "Ekspresi kosong."

    if len(trimmed) > max_length:
        return f"Ekspresi melebihi {max_length} karakter."

    if not ALLOWED_CHARS_PATTERN.match(trimmed):
        return "Ekspresi mengandung karakter yang tidak diizinkan."

    allowed_identifiers = allowed_variables | ALLOWED_FUNCTIONS | ALLOWED_CONSTANTS | set(extra_functions)

    for identifier in IDENTIFIER_PATTERN.findall(trimmed):
        if identifier not in allowed_identifiers:
            return f'Identifier "{identifier}" tidak diizinkan dalam ekspresi.'

    return None


# ============================================================
# Evaluator Decimal deterministik (Phase 6)
# ============================================================
#
# Dipakai `tools_calculator` (tool `calculate`) dan `calculation_verifier` (verifikasi
# pra-final). Hanya konstanta angka dan operator + - * / % ** (dan unary +/-) yang
# diterima lewat allowlist AST; tidak ada nama, panggilan, atribut, atau kode lain,
# dan TIDAK pernah memakai `eval`/`exec`.

MAX_DECIMAL_EXPRESSION_LENGTH = 300
MAX_AST_DEPTH = 32
MAX_ABS_EXPONENT = Decimal("1000")
MAX_ABS_RESULT = Decimal("1e100")


class CalculationError(ValueError):
    """Ekspresi tidak valid, tidak aman, atau di luar batas kalkulator."""


def _eval_node(node: ast.AST, depth: int = 0) -> Decimal:
    if depth > MAX_AST_DEPTH:
        raise CalculationError("Ekspresi terlalu dalam.")
    if isinstance(node, ast.Expression):
        return _eval_node(node.body, depth + 1)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return Decimal(str(node.value))
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = _eval_node(node.operand, depth + 1)
        return value if isinstance(node.op, ast.UAdd) else -value
    if not isinstance(node, ast.BinOp):
        raise CalculationError("Hanya operasi aritmetika yang diizinkan.")

    left = _eval_node(node.left, depth + 1)
    right = _eval_node(node.right, depth + 1)
    try:
        if isinstance(node.op, ast.Add):
            result = left + right
        elif isinstance(node.op, ast.Sub):
            result = left - right
        elif isinstance(node.op, ast.Mult):
            result = left * right
        elif isinstance(node.op, ast.Div):
            result = left / right
        elif isinstance(node.op, ast.Mod):
            result = left % right
        elif isinstance(node.op, ast.Pow):
            if abs(right) > MAX_ABS_EXPONENT:
                raise CalculationError("Eksponen di luar batas.")
            if right != right.to_integral_value() and left < 0:
                raise CalculationError("Pangkat pecahan untuk basis negatif tidak didukung.")
            if right == right.to_integral_value():
                result = left ** int(right)
            else:
                result = Decimal(str(float(left) ** float(right)))
        else:
            raise CalculationError("Operator tidak didukung.")
    except (DivisionByZero, InvalidOperation, ZeroDivisionError, OverflowError) as exc:
        raise CalculationError("Operasi matematika tidak valid.") from exc
    if not result.is_finite() or abs(result) > MAX_ABS_RESULT:
        raise CalculationError("Hasil di luar batas.")
    return result


def evaluate_decimal(expression: str) -> Decimal:
    """Evaluasi satu ekspresi aritmetika dengan presisi tinggi (40 digit)."""

    normalized = (expression or "").strip().replace("^", "**")
    if not normalized:
        raise CalculationError("Ekspresi kosong.")
    if len(normalized) > MAX_DECIMAL_EXPRESSION_LENGTH:
        raise CalculationError("Ekspresi terlalu panjang.")
    try:
        tree = ast.parse(normalized, mode="eval")
    except SyntaxError as exc:
        raise CalculationError("Sintaks ekspresi tidak valid.") from exc
    with localcontext() as context:
        context.prec = 40
        return +_eval_node(tree)
