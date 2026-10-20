"""Deterministic, read-only calculator tool for Gemini function calling.

The model chooses the mathematical expression, but Python evaluates it with a
strict AST whitelist and Decimal arithmetic. No names, calls, assignments, or
other executable Python constructs are accepted.
"""

from __future__ import annotations

import ast
import re
from decimal import Decimal, DivisionByZero, InvalidOperation, localcontext
from typing import Any, Dict, Optional, Tuple

from providers.tools import FunctionDeclaration, Tool

from safe_math import (  # noqa: F401  (diekspor ulang untuk kompatibilitas)
    MAX_ABS_EXPONENT,
    MAX_ABS_RESULT,
    MAX_AST_DEPTH,
    CalculationError,
    evaluate_decimal,
)


MAX_EXPRESSIONS = 20
MAX_EXPRESSION_LENGTH = 300


CALCULATOR_DECL = FunctionDeclaration(
    name="calculate",
    description=(
        "Evaluate arithmetic deterministically. MUST be called before answering "
        "any multi-step or high-risk numerical calculation. Submit the complete "
        "final expression using the user's original, unrounded inputs, PLUS one "
        "separate labeled expression for every intermediate value you intend to show "
        "the user (e.g. each year's present value), so you can copy the returned "
        "values instead of computing them yourself. Treat returned values as the "
        "source of truth. Each item is {label, expression}; a plain string "
        "\"label = expression\" is also accepted. Supports +, -, *, /, %, "
        "parentheses, and ^ or ** powers."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "expressions": {
                "type": "ARRAY",
                "description": (
                    "One or more labeled arithmetic expressions. Include a labeled "
                    "final expression that directly computes the requested result."
                ),
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "label": {"type": "STRING"},
                        "expression": {"type": "STRING"},
                    },
                    "required": ["label", "expression"],
                },
            }
        },
        "required": ["expressions"],
    },
)

CALCULATOR_TOOL = Tool(function_declarations=[CALCULATOR_DECL])
CALCULATOR_TOOL_NAMES = {"calculate"}


def evaluate_expression(expression: str) -> Decimal:
    """Safely evaluate one arithmetic expression with high precision (lihat `safe_math`)."""

    return evaluate_decimal(expression)


def _display_id(value: Decimal) -> str:
    """Bentuk siap-salin (2 desimal, titik ribuan, koma desimal) agar model tidak mengetik ulang digit."""

    # Presisi bawaan (28 digit) membuat quantize() melempar InvalidOperation untuk hasil besar (mis. 2^100 atau
    # Fibonacci ke-100), yang sebelumnya membatalkan seluruh chat. Batas hasil 1e100 + 2 desimal muat di 120 digit.
    with localcontext() as context:
        context.prec = 120
        quantized = value.quantize(Decimal("0.01"))
        integer, _, fraction = format(abs(quantized), "f").partition(".")
    grouped = f"{int(integer):,}".replace(",", ".")
    sign = "-" if quantized < 0 else ""
    return f"{sign}{grouped},{fraction or '00'}"


def _decimal_text(value: Decimal) -> str:
    text = format(value, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


_LABEL_EQUALS_RE = re.compile(r"^\s*([A-Za-z_][\w .\-]{0,79}?)\s*=\s*(?!=)(.+)$", re.DOTALL)


def _parse_string_item(text: str, index: int) -> Dict[str, str]:
    """Terima item berbentuk string: "label = ekspresi" atau ekspresi saja.

    Model kecil sering mengirim daftar string alih-alih object {label, expression};
    tanpa toleransi ini seluruh panggilan gagal dan rincian tidak pernah dihitung.
    """

    match = _LABEL_EQUALS_RE.match(text)
    if match:
        return {"label": match.group(1).strip(), "expression": match.group(2).strip()}
    return {"label": f"item_{index}", "expression": text.strip()}


def dispatch_calculator_tool_call(
    name: str,
    args: Dict[str, Any],
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Execute a calculator call without side effects or staged operations."""

    if name not in CALCULATOR_TOOL_NAMES:
        return {"error": f"Tool tidak dikenal: {name}"}, None
    expressions = (args or {}).get("expressions")
    if not isinstance(expressions, list) or not expressions:
        return {"error": "expressions wajib berupa array yang tidak kosong."}, None
    if len(expressions) > MAX_EXPRESSIONS:
        return {"error": f"Maksimal {MAX_EXPRESSIONS} ekspresi per panggilan."}, None

    results: list[dict[str, str]] = []
    errors: list[dict[str, str]] = []
    labels: set[str] = set()
    for index, item in enumerate(expressions, start=1):
        if isinstance(item, str):
            item = _parse_string_item(item, index)
        if not isinstance(item, dict):
            errors.append({"label": f"item_{index}", "error": "Item bukan object."})
            continue
        label = str(item.get("label") or f"item_{index}").strip()[:80]
        expression = str(item.get("expression") or "").strip()
        if label in labels:
            errors.append({"label": label, "error": "Label duplikat."})
            continue
        labels.add(label)
        try:
            value = evaluate_expression(expression)
            display = _display_id(value)
        except CalculationError as exc:
            errors.append({"label": label, "error": str(exc)})
            continue
        except InvalidOperation:
            # Kegagalan tampilan satu item tidak boleh menjatuhkan seluruh panggilan tool.
            errors.append({"label": label, "error": "Hasil tidak dapat ditampilkan."})
            continue
        results.append(
            {
                "label": label,
                "expression": expression,
                "value": _decimal_text(value),
                "value_id_2dp": display,
            }
        )

    return {
        "status": "ok" if not errors else ("partial" if results else "error"),
        "precision_digits": 40,
        "rounding_rule": (
            "Use unrounded values for totals; round only the final displayed result. "
            "value_id_2dp is a copy-ready display form (2 decimals, Indonesian separators): "
            "copy it character by character when showing a value, and never use it in further arithmetic."
        ),
        "results": results,
        "errors": errors,
    }, None
