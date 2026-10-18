"""Verifikasi perhitungan pada jawaban model (deterministik, tanpa eval).

Dua pemeriksaan tanpa mempercayai model:
1. **Persamaan tertulis**: pola ``<ekspresi> = <angka>`` di teks jawaban diekstrak, ekspresinya dievaluasi
   ulang dengan evaluator Decimal berallowlist AST (`safe_math.evaluate_decimal`), lalu dibandingkan dengan
   angka yang ditulis dalam toleransi pembulatan yang didefinisikan per kasus (jumlah desimal yang ditampilkan).
2. **Grounding ke hasil kalkulator**: bila tool ``calculate`` dipakai, hasilnya adalah sumber kebenaran;
   jawaban wajib memuat nilai hasil dan tidak boleh memberi angka lain untuk label yang sama.

Modul ini TIDAK menjalankan kode dari model: teks hanya di-tokenisasi menjadi angka/operator; token lain
membuat persamaan itu dilewati (status ``not_verified``), tidak pernah dieksekusi. Kebutuhan di luar
allowlist (variabel, fungsi, dsb.) diberi status ``NOT VERIFIED`` dan tidak boleh dianggap terverifikasi.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Iterable, Optional

from safe_math import CalculationError, evaluate_decimal

STATUS_VERIFIED = "verified"
STATUS_FAILED = "failed"
STATUS_NOT_VERIFIED = "NOT VERIFIED"
STATUS_NOT_APPLICABLE = "not_applicable"

_MULTIPLIERS = {"ribu": Decimal("1e3"), "rb": Decimal("1e3"), "k": Decimal("1e3"),
                "juta": Decimal("1e6"), "jt": Decimal("1e6"), "miliar": Decimal("1e9"),
                "milyar": Decimal("1e9"), "triliun": Decimal("1e12")}

# Keluarga satuan untuk pemeriksaan unit (mismatch = kesalahan material, mis. mg vs g pada dosis).
_UNIT_FAMILY = {
    "kg": "massa", "g": "massa", "mg": "massa", "mcg": "massa", "µg": "massa",
    "km": "panjang", "m": "panjang", "cm": "panjang", "mm": "panjang",
    "l": "volume", "ml": "volume",
    "jam": "waktu", "menit": "waktu", "detik": "waktu", "hari": "waktu", "bulan": "waktu", "tahun": "waktu",
    "rp": "mata_uang", "usd": "mata_uang", "$": "mata_uang", "eur": "mata_uang",
}
_UNIT_RE = "|".join(sorted((re.escape(u) for u in _UNIT_FAMILY if u not in {"rp", "$"}), key=len, reverse=True))
_MULT_RE = "|".join(sorted((re.escape(m) for m in _MULTIPLIERS), key=len, reverse=True))

_NUM = r"\d[\d.,]*"
_OP = r"[+\-*/^×÷]"
_TOKEN = re.compile(
    r"(?P<num>(?:(?P<cur>Rp\.?|USD|EUR|\$)\s*)?(?P<val>" + _NUM + r")"
    r"(?:\s*(?P<pct>%)|\s*(?P<mult>" + _MULT_RE + r")\b|\s*(?P<unit>" + _UNIT_RE + r")\b)?)"
    r"|(?P<op>[+\-*/^×÷])|(?P<lp>\()|(?P<rp>\))",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class EquationCheck:
    raw: str
    lhs_value: Optional[Decimal]
    rhs_value: Optional[Decimal]
    ok: bool
    reason: str = ""


@dataclass
class Verification:
    status: str
    checks: list[EquationCheck] = field(default_factory=list)
    issues: list[str] = field(default_factory=list)

    @property
    def failed(self) -> bool:
        return self.status == STATUS_FAILED

    def failures(self) -> list[str]:
        return list(self.issues)


# ------------------------------------------------------------------
# Normalisasi teks (LaTeX/markdown -> teks aritmetika polos)
# ------------------------------------------------------------------

def normalize_math_text(text: str) -> str:
    s = text or ""
    s = s.replace("{,}", ",").replace("\\%", "%")
    for _ in range(3):
        s = re.sub(r"\\frac\{([^{}]*)\}\{([^{}]*)\}", r"(\1)/(\2)", s)
    s = re.sub(r"\\text(?:bf|it|rm)?\{([^{}]*)\}", r"\1", s)
    s = s.replace("\\times", "*").replace("\\cdot", "*").replace("\\div", "/")
    s = s.replace("\\left", "").replace("\\right", "").replace("\\,", " ").replace("\\;", " ").replace("\\ ", " ")
    s = s.replace("**", "").replace("__", "")
    s = s.replace("−", "-").replace("–", "-").replace("—", "-")
    s = re.sub(r"(?<=[\d)])\s*[xX]\s*(?=[\d(Rp$])", " × ", s)
    # "17 + 28 adalah 45" / "sama dengan" diperlakukan sebagai tanda sama dengan
    s = re.sub(r"(?<=[\d)%])\s+(?:adalah|sama dengan|hasilnya|yaitu|equals)\s+(?=(?:Rp\.?\s*|\$\s*)?\d)", " = ", s, flags=re.IGNORECASE)
    return s


# ------------------------------------------------------------------
# Parsing angka gaya Indonesia (titik ribuan, koma desimal) dan Inggris
# ------------------------------------------------------------------

def parse_number(raw: str) -> tuple[Optional[Decimal], int]:
    """(nilai, jumlah desimal yang ditampilkan). None bila tidak dapat diparse."""

    t = raw.strip().strip(".,")
    if not t or not re.fullmatch(r"\d[\d.,]*", t):
        return None, 0
    has_dot, has_comma = "." in t, "," in t
    if has_dot and has_comma:
        decimal_sep = "." if t.rfind(".") > t.rfind(",") else ","
    elif has_comma:
        parts = t.split(",")
        decimal_sep = "," if len(parts) == 2 and len(parts[1]) != 3 else ("," if len(parts) == 2 else None)
        if len(parts) > 2:
            decimal_sep = None
    elif has_dot:
        parts = t.split(".")
        # satu titik dengan tepat 3 digit di belakang -> pemisah ribuan (konvensi Indonesia)
        if len(parts) == 2 and len(parts[1]) != 3:
            decimal_sep = "."
        else:
            decimal_sep = None
    else:
        decimal_sep = None
    if decimal_sep:
        integer, _, frac = t.rpartition(decimal_sep)
        integer = re.sub(r"[.,]", "", integer)
        digits = f"{integer}.{frac}"
        shown = len(frac)
    else:
        digits = re.sub(r"[.,]", "", t)
        shown = 0
    try:
        return Decimal(digits), shown
    except Exception:  # noqa: BLE001
        return None, 0


@dataclass(frozen=True)
class _Operand:
    value: Decimal
    unit: str
    percent: bool
    shown_decimals: int
    scale: Decimal = Decimal(1)


def _operand_from_match(match: re.Match) -> Optional[_Operand]:
    value, shown = parse_number(match.group("val"))
    if value is None:
        return None
    unit = ""
    scale = Decimal(1)
    cur = (match.group("cur") or "").strip(". ").lower()
    if cur:
        unit = "usd" if cur == "$" else cur
    if match.group("unit"):
        unit = match.group("unit").lower()
    if match.group("mult"):
        scale = _MULTIPLIERS[match.group("mult").lower()]
        value = value * scale
    return _Operand(value, unit, bool(match.group("pct")), shown, scale)


# ------------------------------------------------------------------
# Ekstraksi + evaluasi persamaan
# ------------------------------------------------------------------

def _build_expression(tokens: list[tuple[str, Any]]) -> tuple[str, list[_Operand]]:
    parts: list[str] = []
    operands: list[_Operand] = []
    for kind, payload in tokens:
        if kind == "num":
            op: _Operand = payload
            operands.append(op)
            number = format(op.value, "f")
            parts.append(f"({number}/100)" if op.percent else number)
        elif kind == "op":
            parts.append({"×": "*", "÷": "/"}.get(payload, payload))
        else:
            parts.append(payload)
    # Spasi antar-token: dua operand bersebelahan tanpa operator (mis. nomor daftar "1. 100 + 200")
    # menjadi sintaks tidak valid, bukan digabung diam-diam menjadi angka lain.
    return " ".join(parts), operands


def _unit_problem(tokens: list[tuple[str, Any]], rhs: _Operand) -> str:
    """Kembalikan kode masalah unit ('' bila aman). Hanya untuk rantai tambah/kurang murni."""

    kinds = [payload for kind, payload in tokens if kind == "op"]
    operands = [payload for kind, payload in tokens if kind == "num"]
    if not operands:
        return ""
    additive = all(o in {"+", "-"} for o in kinds)
    if additive and len(operands) >= 2:
        units = [o.unit for o in operands if o.unit and not o.percent]
        families = {_UNIT_FAMILY.get(u) for u in units}
        if len(families) > 1:
            return "unit_family_conflict"
        if len(set(units)) > 1:
            return "unit_scale_mismatch"
        if units and rhs.unit and not rhs.percent:
            if _UNIT_FAMILY.get(rhs.unit) != _UNIT_FAMILY.get(units[0]) or rhs.unit != units[0]:
                return "unit_result_mismatch"
    return ""


def _half_ulp(operand: _Operand) -> Decimal:
    """Setengah satuan digit terakhir yang ditampilkan (galat pembulatan tampilan)."""

    shown = operand.shown_decimals + (2 if operand.percent else 0)
    return Decimal(1).scaleb(-shown) / 2 * operand.scale


def _rounding_slack(tokens: list[tuple[str, Any]], result: Decimal) -> Decimal:
    """Galat pembulatan tampilan: hanya untuk rantai tambah/kurang (jumlah suku yang sudah dibulatkan).

    Perkalian/pembagian tidak diberi kelonggaran karena operandnya biasanya masukan eksak (mis. 1,12).
    """

    operands = [payload for kind, payload in tokens if kind == "num" and payload.shown_decimals > 0]
    additive = all(payload in {"+", "-"} for kind, payload in tokens if kind == "op")
    if not operands or not additive:
        return Decimal(0)
    return sum((_half_ulp(o) for o in operands), Decimal(0))


def _within_tolerance(
    lhs: Decimal,
    rhs: _Operand,
    approx: bool,
    tokens: Optional[list[tuple[str, Any]]] = None,
    truncated: bool = False,
) -> bool:
    # Kalimat seperti "40/(1,12) = Rp 35,71 juta" menulis LHS dalam juta tanpa pengali: terima kedua skala.
    scales = [rhs.scale] + ([Decimal(1)] if rhs.scale != 1 else [])
    for scale in scales:
        target = (rhs.value / rhs.scale * scale) / (Decimal(100) if rhs.percent else Decimal(1))
        shown = rhs.shown_decimals + (2 if rhs.percent else 0)
        if approx:
            if abs(lhs - target) <= max(abs(target), Decimal("1")) * Decimal("0.01"):
                return True
            continue
        quantum = Decimal(1).scaleb(-shown) * scale
        slack = _rounding_slack(tokens or [], lhs)
        allowed = (quantum if truncated else quantum / 2) + slack + Decimal("1e-12")
        if abs(lhs - target) <= allowed:
            return True
    return False


def _candidate_lhs_variants(tokens: list[tuple[str, Any]]) -> Iterable[list[tuple[str, Any]]]:
    """Coba seluruh ekspresi, lalu buang token paling kiri satu per satu (mis. nomor daftar '1. ')."""

    for start in range(len(tokens)):
        yield tokens[start:]


_EQ_SIGNS = ("=", "≈", "≃")


def _left_chain(before: str) -> list[tuple[str, Any]]:
    """Token aritmetika yang bersambung (hanya dipisah spasi) tepat di kiri tanda sama dengan."""

    spans: list[tuple[int, int, str, Any]] = []
    for m in _TOKEN.finditer(before):
        if m.group("num"):
            operand = _operand_from_match(m)
            if operand is None:
                spans.append((m.start(), m.end(), "bad", None))
                continue
            spans.append((m.start(), m.end(), "num", operand))
        elif m.group("op"):
            spans.append((m.start(), m.end(), "op", m.group("op")))
        elif m.group("lp"):
            spans.append((m.start(), m.end(), "(", "("))
        elif m.group("rp"):
            spans.append((m.start(), m.end(), ")", ")"))
    chain: list[tuple[str, Any]] = []
    cursor = len(before)
    for start, end, kind, payload in reversed(spans):
        gap_text = before[end:cursor]
        if gap_text.strip() or "\n" in gap_text:
            break
        if kind == "bad":
            break
        chain.append((kind, payload))
        cursor = start
    chain.reverse()
    return chain


def _right_chain(after: str) -> tuple[list[tuple[str, Any]], int]:
    """Token aritmetika yang bersambung tepat di kanan tanda sama dengan; (token, panjang teks terpakai)."""

    tokens: list[tuple[str, Any]] = []
    pos = len(after) - len(after.lstrip())
    while pos < len(after):
        m = _TOKEN.match(after, pos)
        if not m:
            break
        if m.group("num"):
            operand = _operand_from_match(m)
            if operand is None:
                break
            tokens.append(("num", operand))
        elif m.group("op"):
            tokens.append(("op", m.group("op")))
        elif m.group("lp"):
            tokens.append(("(", "("))
        else:
            tokens.append((")", ")"))
        pos = m.end()
        rest = after[pos:]
        stripped = rest.lstrip(" \t")
        if stripped[:1] in {"\n", "\r"}:
            break  # rantai persamaan tidak melintasi baris (mis. bullet "* Hasil")
        pos = len(after) - len(stripped)
    # buang operator/kurung buka yang menggantung di ujung
    while tokens and tokens[-1][0] in {"op", "("}:
        tokens.pop()
    return tokens, pos


def check_equations(text: str) -> list[EquationCheck]:
    normalized = normalize_math_text(text)
    checks: list[EquationCheck] = []
    for idx, ch in enumerate(normalized):
        if ch not in _EQ_SIGNS:
            continue
        if ch == "=" and (
            (idx + 1 < len(normalized) and normalized[idx + 1] == "=")
            or (idx > 0 and normalized[idx - 1] in "=<>!:")
        ):
            continue
        after = normalized[idx + 1: idx + 120]
        right_tokens, used_len = _right_chain(after)
        if not right_tokens or right_tokens[0][0] != "num":
            continue
        tokens = _left_chain(normalized[max(0, idx - 200): idx])
        if not tokens:
            continue
        rhs_has_op = any(kind == "op" for kind, _ in right_tokens)
        rhs_operand: Optional[_Operand] = None
        rhs_value: Optional[Decimal] = None
        if rhs_has_op:
            try:
                expr, _ops = _build_expression(right_tokens)
                rhs_value = evaluate_decimal(expr)
            except CalculationError:
                continue
            decimals = max((o.shown_decimals for k, o in right_tokens if k == "num"), default=0)
            rhs_operand = _Operand(rhs_value, "", False, decimals)
        else:
            rhs_operand = right_tokens[0][1]
            rhs_value = rhs_operand.value
        raw = (normalized[max(0, idx - 80): idx] + ch + " " + after[:used_len].strip()).strip()
        result: Optional[Decimal] = None
        used: list[tuple[str, Any]] = []
        for variant in _candidate_lhs_variants(tokens):
            if not any(kind == "op" for kind, _ in variant):
                break
            expression, _operands = _build_expression(variant)
            try:
                result = evaluate_decimal(expression)
            except CalculationError:
                result = None
                continue
            used = variant
            break
        if result is None:
            if any(kind == "op" for kind, _ in tokens):
                checks.append(EquationCheck(raw, None, rhs_value, False, "not_evaluable"))
            continue
        if not rhs_has_op:
            problem = _unit_problem(used, rhs_operand)
            if problem:
                checks.append(EquationCheck(raw, result, rhs_value, False, problem))
                continue
        tail = after[used_len:used_len + 3]
        last_num = next((m for m in reversed(right_tokens) if m[0] == "num"), None)
        truncated = (
            tail.startswith("...") or tail.startswith("…")
            or (last_num is not None and after[:used_len].rstrip().endswith(".."))
        )
        slack_tokens = used + ([("op", "*")] if rhs_has_op else [])
        ok = _within_tolerance(result, rhs_operand, ch in {"≈", "≃"}, used, truncated)
        checks.append(EquationCheck(raw, result, rhs_value, ok, "" if ok else "value_mismatch"))
    return checks


# ------------------------------------------------------------------
# Grounding ke hasil tool kalkulator
# ------------------------------------------------------------------

def _forms(value: Decimal) -> set[str]:
    """Bentuk tampilan yang wajar dari satu nilai (Indonesia/Inggris, 0-2 desimal)."""

    forms: set[str] = set()
    for places in (0, 1, 2):
        q = value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)
        plain = format(q, "f")
        integer, _, frac = plain.partition(".")
        sign = "-" if integer.startswith("-") else ""
        digits = integer.lstrip("-")
        grouped_id = f"{int(digits):,}".replace(",", ".")
        grouped_en = f"{int(digits):,}"
        forms.add(plain)
        forms.add(plain.replace(".", ","))
        forms.add(sign + grouped_id + (f",{frac}" if frac else ""))
        forms.add(sign + grouped_en + (f".{frac}" if frac else ""))
    text = format(value.normalize(), "f")
    forms.add(text)
    forms.add(text.replace(".", ","))
    return {f for f in forms if f}


def _digits_only(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def _first_amount_after(text: str, start: int, window: int = 90) -> Optional[Decimal]:
    segment = text[start:start + window]
    m = re.search(r"(?:Rp\.?\s*|\$\s*)?(\d[\d.,]*)", segment)
    if not m:
        return None
    value, _ = parse_number(m.group(1))
    return value


def calculator_results(tool_records: Iterable[dict[str, Any]]) -> tuple[list[dict[str, str]], list[str]]:
    """Kumpulkan hasil dan pesan error dari respons tool `calculate`."""

    results: list[dict[str, str]] = []
    errors: list[str] = []
    for record in tool_records or []:
        response = (record or {}).get("response") if "response" in (record or {}) else record
        if not isinstance(response, dict):
            continue
        for item in response.get("results") or []:
            if isinstance(item, dict) and item.get("value") is not None:
                results.append(item)
        if response.get("status") in {"error", "partial"} or response.get("errors") or response.get("error"):
            errors.append(str(response.get("error") or response.get("errors") or response.get("status"))[:120])
    return results, errors


def check_tool_grounding(text: str, results: list[dict[str, str]]) -> list[str]:
    """Masalah grounding: hasil kalkulator tidak muncul, atau angka lain dipakai untuk label yang sama."""

    issues: list[str] = []
    if not results:
        return issues
    normalized = normalize_math_text(text)
    flat = _digits_only(normalized)
    values: list[tuple[dict[str, str], Decimal]] = []
    for item in results:
        try:
            values.append((item, Decimal(str(item["value"]))))
        except Exception:  # noqa: BLE001
            continue
    if not values:
        return issues
    if not any(any(form in flat for form in _forms(v)) for _, v in values):
        issues.append("ungrounded_result")
    lowered = flat.casefold()
    for item, value in values:
        label = str(item.get("label") or "").strip().casefold()
        if len(label) < 4 or label.startswith("item_"):
            continue
        idx = lowered.find(label)
        if idx < 0:
            continue
        shown = _first_amount_after(flat, idx + len(label))
        if shown is None:
            continue
        tolerance = max(Decimal("0.005"), abs(value) * Decimal("0.0005"))
        if abs(shown - value) > tolerance:
            issues.append(f"tool_value_mismatch:{item.get('label')}")
    return issues


# ------------------------------------------------------------------
# Titik masuk
# ------------------------------------------------------------------

def verify_answer(
    text: str,
    tool_records: Optional[Iterable[dict[str, Any]]] = None,
    calculation_required: bool = False,
) -> Verification:
    """Verifikasi menyeluruh sebuah jawaban.

    - ``failed``: ada persamaan salah / unit tidak cocok / nilai tool dilanggar / kalkulator error.
    - ``verified``: ada bukti terverifikasi dan tidak ada kegagalan.
    - ``NOT VERIFIED``: perhitungan dibutuhkan tetapi tidak ada yang dapat diverifikasi (di luar allowlist).
    - ``not_applicable``: tidak ada perhitungan yang perlu diverifikasi.
    """

    checks = check_equations(text)
    issues: list[str] = []
    for check in checks:
        if not check.ok and check.reason != "not_evaluable":
            issues.append(f"{check.reason}:{check.raw[:80]}")
    results, errors = calculator_results(tool_records or [])
    issues.extend(check_tool_grounding(text, results))
    for error in errors:
        issues.append(f"calculator_error:{error}")

    verified_equations = [c for c in checks if c.ok]
    if issues:
        return Verification(STATUS_FAILED, checks, issues)
    if verified_equations or results:
        return Verification(STATUS_VERIFIED, checks, issues)
    if calculation_required:
        return Verification(STATUS_NOT_VERIFIED, checks, ["no_verifiable_calculation"])
    return Verification(STATUS_NOT_APPLICABLE, checks, issues)
